import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Use isolated in-memory SQLite DB and test mode before importing app
process.env.NODE_ENV = 'test';
process.env.APPLYOS_DB_PATH = ':memory:';
process.env.GEMINI_API_KEY = '';
process.env.GROQ_API_KEY = '';
process.env.ANTHROPIC_API_KEY = '';
process.env.OPENAI_API_KEY = '';

const { default: app } = await import('../server/index.js');
const { isValidContactEmail, detectAtsFromHtml } = await import('../server/services/apolloService.js');
const { computeMatchScore } = await import('../server/services/jobScraperService.js');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function api(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json, text };
}

test('GET /api/health returns ok v2', async () => {
  const r = await api('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.status, 'ok');
  assert.equal(r.json.version, '2.0.0');
});

test('Database seeds companies including live ATS boards', async () => {
  const r = await api('/api/companies');
  assert.equal(r.status, 200);
  assert.ok(r.json.length >= 65, `Expected >=65 seeded companies, got ${r.json.length}`);
  const atsCount = r.json.filter(c => c.ats_provider && c.ats_slug).length;
  assert.ok(atsCount >= 10, `Expected >=10 ATS-mapped companies, got ${atsCount}`);
});

test('Email validation filters garbage and accepts real emails', () => {
  assert.equal(isValidContactEmail('careers@addverb.com'), true);
  assert.equal(isValidContactEmail('hr@skydio.com'), true);
  assert.equal(isValidContactEmail('icon@2x.png'), false);
  assert.equal(isValidContactEmail('noreply@company.com'), false);
  assert.equal(isValidContactEmail('error@sentry.io'), false);
  assert.equal(isValidContactEmail('not-an-email'), false);
});

test('ATS HTML detector identifies Greenhouse, Lever, and Ashby embeds', () => {
  assert.deepEqual(
    detectAtsFromHtml('<iframe src="https://boards.greenhouse.io/figureai/jobs"></iframe>'),
    { provider: 'greenhouse', slug: 'figureai' }
  );
  assert.deepEqual(
    detectAtsFromHtml('<a href="https://jobs.lever.co/zoox/1234">Apply</a>'),
    { provider: 'lever', slug: 'zoox' }
  );
  assert.deepEqual(
    detectAtsFromHtml('<a href="https://jobs.ashbyhq.com/skydio">Careers</a>'),
    { provider: 'ashby', slug: 'skydio' }
  );
});

test('Job relevance scorer ranks robotics internships higher than unrelated roles', () => {
  const profile = { targetKeywords: ['robotics', 'ros', 'c++', 'embedded', 'jetson', 'intern'] };
  const high = computeMatchScore({ role_title: 'Robotics Embedded Software Intern (C++ / ROS 2)', location: 'Bengaluru, India' }, profile);
  const low = computeMatchScore({ role_title: 'Senior Accounting Manager', location: 'London' }, profile);
  assert.ok(high >= 75, `Expected high score >=75, got ${high}`);
  assert.ok(low < 40, `Expected low score <40, got ${low}`);
});

test('Built-in Smart Local Email Writer works with zero API keys and respects tone rules', async () => {
  const comps = await api('/api/companies');
  const droneCo = comps.json.find(c => c.category === 'drone');
  assert.ok(droneCo);

  const g0 = await api('/api/email/generate', {
    method: 'POST',
    body: JSON.stringify({ company_id: droneCo.id, angle_index: 0 })
  });
  assert.equal(g0.status, 200);
  assert.equal(g0.json.provider_used, 'smart_local');
  assert.ok(g0.json.subject.length > 5);
  assert.ok(g0.json.body.length > 50);
  assert.equal(g0.json.body.toLowerCase().includes('passionate'), false);
  assert.equal(g0.json.body.toLowerCase().includes('i am writing to express my interest'), false);
  const words = g0.json.body.trim().split(/\s+/).length;
  assert.ok(words <= 200, `Email too long: ${words} words`);
  const bullets = g0.json.body.split('\n').filter(l => l.trim().startsWith('•'));
  assert.equal(bullets.length, 2);
  assert.notEqual(bullets[0], bullets[1], 'Generated highlights must be distinct');

  // Regenerating with angle_index=1 produces a distinct email
  const g1 = await api('/api/email/regenerate', {
    method: 'POST',
    body: JSON.stringify({ company_id: droneCo.id, angle_index: 1 })
  });
  assert.equal(g1.status, 200);
  assert.notEqual(g0.json.body, g1.json.body);
});

test('End-to-end Company -> Contact -> Draft -> Mark Sent -> Follow-Up -> CSV Export flow', async () => {
  // 1. Add custom company
  const cRes = await api('/api/companies', {
    method: 'POST',
    body: JSON.stringify({ name: 'TestBot Labs', category: 'robotics', website: 'testbotlabs.io', description: 'Quadruped locomotion' })
  });
  assert.equal(cRes.status, 201);
  const companyId = cRes.json.id;

  // 2. Add manual contact
  const ctRes = await api('/api/contacts', {
    method: 'POST',
    body: JSON.stringify({ company_id: companyId, name: 'Riya Verma', title: 'Robotics Lead', email: 'riya@testbotlabs.io', confidence_score: 95 })
  });
  assert.equal(ctRes.status, 201);
  const contactId = ctRes.json.id;

  // 3. Save draft
  const draftRes = await api('/api/email/save-draft', {
    method: 'POST',
    body: JSON.stringify({ company_id: companyId, contact_id: contactId, resume_used: 'Resume1_Robotics_Embedded.pdf', email_subject: 'Test Subject', email_body: 'Test Body' })
  });
  assert.equal(draftRes.status, 200);
  const appId = draftRes.json.id;

  // 4. Mark sent manually (logs to tracker + email_log)
  const sentRes = await api('/api/email/mark-sent', {
    method: 'POST',
    body: JSON.stringify({ company_id: companyId, contact_id: contactId, to: 'riya@testbotlabs.io', subject: 'Test Subject', body: 'Test Body', resume_key: 'Resume1_Robotics_Embedded.pdf' })
  });
  assert.equal(sentRes.status, 200);

  // 5. Generate & log follow-up
  const fuGen = await api('/api/email/follow-up', {
    method: 'POST',
    body: JSON.stringify({ application_id: appId })
  });
  assert.equal(fuGen.status, 200);
  assert.ok(fuGen.json.subject.startsWith('Re:'));

  const fuSend = await api('/api/email/send-follow-up', {
    method: 'POST',
    body: JSON.stringify({ application_id: appId, to: 'riya@testbotlabs.io', subject: fuGen.json.subject, body: fuGen.json.body, mark_manual: true })
  });
  assert.equal(fuSend.status, 200);
  assert.equal(fuSend.json.sent, true);

  // 6. Verify CSV export contains TestBot Labs
  const csvRes = await api('/api/applications/export', { method: 'POST' });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.text.includes('TestBot Labs'));

  // 7. Verify dashboard stats reflect sent email
  const stats = await api('/api/companies/stats');
  assert.equal(stats.status, 200);
  assert.ok(stats.json.emailsSent >= 1);
  assert.ok(stats.json.emailsToday >= 2); // initial + follow-up
});

test('Settings profile update persists and test-ai succeeds in smart_local mode', async () => {
  const upd = await api('/api/settings/profile', {
    method: 'PUT',
    body: JSON.stringify({ headline: 'Custom Robotics Engineer' })
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.profile.headline, 'Custom Robotics Engineer');

  const aiTest = await api('/api/settings/test-ai', { method: 'POST' });
  assert.equal(aiTest.status, 200);
  assert.equal(aiTest.json.ok, true);
});

test('CSV bulk importer creates companies and contacts and skips duplicates', async () => {
  const csv = [
    'name,category,website,description,email',
    'CSV Demo Robotics,robotics,csvdemo.io,Custom AMRs,hiring@csvdemo.io',
    'CSV Demo Lab,research_lab,csvlab.edu,Legged control,prof@csvlab.edu',
    'CSV Demo Robotics,robotics,csvdemo.io,Duplicate row,hiring@csvdemo.io'
  ].join('\n');

  const r = await api('/api/companies/import-csv', {
    method: 'POST',
    body: JSON.stringify({ csvText: csv })
  });
  assert.equal(r.status, 201);
  assert.equal(r.json.imported, 2);
  assert.equal(r.json.skipped, 1);
  assert.equal(r.json.contactsAdded, 2);
});
