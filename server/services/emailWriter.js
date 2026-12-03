import Anthropic from '@anthropic-ai/sdk';
import { getUserProfile, selectResume } from '../config/userProfile.js';
import db from '../db/database.js';

const CATEGORY_DESCRIPTIONS = {
  robotics: 'autonomous robotics, perception, and real-time control systems',
  drone: 'unmanned aerial vehicles (UAVs), onboard perception, and flight autonomy',
  defence: 'defense autonomy, tactical robotics, and ruggedized embedded systems',
  aerospace: 'aerospace avionics, GNC, propulsion, and mission-critical flight software',
  ai_software: 'applied machine learning, real-time computer vision, and systems engineering',
  research_lab: 'academic robotics, autonomous systems, perception, and embedded AI research'
};

export function getActiveAIProvider() {
  const configured = db.prepare("SELECT value FROM settings WHERE key = 'ai_provider'").get()?.value || 'auto';
  const modelOverride = db.prepare("SELECT value FROM settings WHERE key = 'ai_model'").get()?.value || '';

  const hasKey = (v) => Boolean(v && v !== 'your_key_here' && v.trim().length > 4);

  if (configured !== 'auto') {
    return { provider: configured, model: modelOverride };
  }

  if (hasKey(process.env.GEMINI_API_KEY)) return { provider: 'gemini', model: modelOverride || 'gemini-3.5-flash-lite' };
  if (hasKey(process.env.GROQ_API_KEY)) return { provider: 'groq', model: modelOverride || 'llama-3.3-70b-versatile' };
  if (hasKey(process.env.ANTHROPIC_API_KEY)) return { provider: 'anthropic', model: modelOverride || 'claude-sonnet-4-20250514' };
  if (hasKey(process.env.OPENAI_API_KEY)) return { provider: 'openai', model: modelOverride || 'gpt-4o-mini' };
  if (hasKey(process.env.OLLAMA_BASE_URL)) return { provider: 'ollama', model: modelOverride || 'llama3.2' };

  return { provider: 'smart_local', model: 'grounded-template-v2' };
}

function buildSystemPrompt(profile) {
  const expList = (profile.keyExperience || []).map(e => `- ${e}`).join('\n');
  const workshops = (profile.workshops || []).map(w => `- ${w}`).join('\n');
  return `You are writing a sharp, grounded cold internship application email on behalf of ${profile.name}, a ${profile.year} ${profile.degree} student at ${profile.university}. CGPA: ${profile.cgpa}.

CONTACT DETAILS FOR SIGN-OFF (use ONLY these exact details if signing off; NEVER invent a phone number or link):
- Name: ${profile.name}
- Degree & University: ${profile.degree}, ${profile.university}
${profile.email ? `- Email: ${profile.email}` : ''}
${profile.phone ? `- Phone: ${profile.phone}` : ''}
${profile.github ? `- GitHub: ${profile.github}` : ''}
${profile.portfolio ? `- Portfolio: ${profile.portfolio}` : ''}

VERIFIED ASSETS (use ONLY these, never invent metrics or projects):
${expList}
${profile.ncc ? `- ${profile.ncc}` : ''}
${profile.leadership ? `- ${profile.leadership}` : ''}
${workshops}

STRICT RULES:
- Do NOT use the word "passionate" anywhere.
- Do NOT say "I am writing to express my interest" or "Hope this email finds you well".
- Reference something specific about the target company's engineering work.
- Pick only the 2 most relevant verified projects for this company (do not dump a full resume).
- Keep the email body under 175 words (excluding subject line).
- Sound like a grounded, capable engineer — concise, direct, zero fluff.
- End with one clear, low-friction ask (a brief 15-minute call or internship team referral).
- Never mention CGPA unless the listing explicitly requires it.

OUTPUT FORMAT (return valid JSON only, no markdown fences):
{
  "subject": "...",
  "body": "...",
  "resume_to_attach": "Resume1",
  "confidence_note": "one sentence explaining why this angle fits the company"
}`;
}

async function callLLM({ provider, model, systemPrompt, userPrompt, maxTokens = 900 }) {
  if (provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey || apiKey === 'your_key_here') throw new Error('Anthropic API key not configured');
    const client = new Anthropic({ apiKey });
    const response = await client.messages.create({
      model: model || 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }]
    });
    return response.content?.[0]?.text || '';
  }

  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'your_key_here') throw new Error('Gemini API key not configured');
    const candidates = model
      ? [model]
      : ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
    let lastError = null;
    for (const m of candidates) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: maxTokens, responseMimeType: 'application/json' }
        })
      });
      const data = await res.json();
      if (res.ok) {
        return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      }
      lastError = data.error?.message || `Gemini HTTP ${res.status}`;
      if (!/no longer available|not found|deprecated/i.test(lastError)) break;
    }
    throw new Error(lastError || 'Gemini request failed');
  }

  if (provider === 'groq' || provider === 'openai' || provider === 'ollama') {
    let baseUrl = 'https://api.openai.com/v1';
    let apiKey = process.env.OPENAI_API_KEY || '';
    let defaultModel = 'gpt-4o-mini';

    if (provider === 'groq') {
      baseUrl = 'https://api.groq.com/openai/v1';
      apiKey = process.env.GROQ_API_KEY || '';
      defaultModel = 'llama-3.3-70b-versatile';
    } else if (provider === 'openai' && process.env.OPENAI_BASE_URL) {
      baseUrl = process.env.OPENAI_BASE_URL.replace(/\/$/, '');
    } else if (provider === 'ollama') {
      baseUrl = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1').replace(/\/$/, '');
      apiKey = 'ollama';
      defaultModel = 'llama3.2';
    }

    if (provider !== 'ollama' && (!apiKey || apiKey === 'your_key_here')) {
      throw new Error(`${provider.toUpperCase()} API key not configured`);
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
      },
      body: JSON.stringify({
        model: model || defaultModel,
        temperature: 0.7,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `${provider} HTTP ${res.status}`);
    return data.choices?.[0]?.message?.content || '';
  }

  throw new Error(`Unsupported AI provider: ${provider}`);
}

// Built-in Smart Grounded Generator (Works 100% offline with ZERO API keys!)
function generateSmartLocalEmail({ profile, company, contact, resume, listing, angleIndex = 0 }) {
  const firstName = contact?.name ? contact.name.split(' ')[0] : null;
  const greeting = firstName ? `Hi ${firstName},` : `Hi ${company.name} Engineering Team,`;
  const focus = company.description || CATEGORY_DESCRIPTIONS[company.category] || 'engineering systems';
  const cat = company.category || 'robotics';

  // Pick two DISTINCT category-matched verified highlights dynamically from userProfile
  const exp = profile.keyExperience || [];
  const findExp = (regex, fallbackIdx, exclude = null) => {
    const found = exp.find(e => e !== exclude && regex.test(e));
    if (found) return found;
    return exp.find((e, idx) => e !== exclude && idx >= fallbackIdx) || exp.find(e => e !== exclude) || '';
  };

  let proof1, proof2;
  if (cat === 'drone') {
    proof1 = findExp(/IoTechWorld|Jetson|TensorRT|UAV|drone/i, 0);
    proof2 = findExp(/Drone Delivery|Goldman|Routing|ELC|Surveillance/i, 4, proof1);
  } else if (cat === 'defence' || cat === 'aerospace') {
    proof1 = findExp(/IoTechWorld|Defense|Swarm|PranaSense/i, 0);
    proof2 = findExp(/Jet Engine|ELC|Surveillance|SolidWorks|PranaSense/i, 3, proof1);
  } else if (cat === 'ai_software') {
    proof1 = findExp(/Jet Engine|C-MAPSS|Braking|CAN-bus/i, 3);
    proof2 = findExp(/Goldman|Drone Delivery|C\+\+17|IoTechWorld/i, 4, proof1);
  } else {
    proof1 = findExp(/UR5e|Orangewood|ROS 2|Quadruped/i, 1);
    proof2 = findExp(/IoTechWorld|Jetson|ELC|PCB/i, 0, proof1);
  }

  // Distill long experience bullets cleanly without dangling punctuation
  const condense = (line) => {
    if (!line) return '';
    const cleaned = line.replace(/\s+/g, ' ').trim();
    if (cleaned.length <= 170) return cleaned.endsWith('.') ? cleaned : `${cleaned}.`;
    const slice = cleaned.slice(0, 170);
    const commaBreak = slice.lastIndexOf(',');
    const cut = commaBreak > 105 ? slice.slice(0, commaBreak) : slice.replace(/\s+\S*$/, '');
    return cut.replace(/[,;:\s&/+—-]+$/, '') + '.';
  };

  const p1 = condense(proof1);
  const p2 = condense(proof2);
  const resumeShortName = (resume.label.split('—')[1] || resume.label || '').trim();
  const resumePhrase = /resume/i.test(resumeShortName) ? resumeShortName : `${resumeShortName} resume`;
  const signOff = [
    'Best,',
    profile.name,
    `${profile.degree}, ${profile.university}`,
    [profile.github, profile.portfolio].filter(Boolean).join(' | ')
  ].filter(Boolean).join('\n');

  const angles = [
    {
      name: 'Technical Proof & Direct Ask',
      subject: listing
        ? `${listing.role_title} — ${profile.name} (${profile.headline?.split('(')[0]?.trim() || 'Robotics & AI'})`
        : `Engineering Internship Inquiry (${cat.replace('_', '/').toUpperCase()}) — ${profile.name}`,
      body: `${greeting}

I've been following ${company.name}'s work in ${focus}${listing ? ` and saw your opening for ${listing.role_title}` : ''}. I'm a ${profile.year} ${profile.degree} student at ${profile.university} building real-time perception, embedded, and C++/Python systems.

Two directly relevant builds:
• ${p1}
• ${p2}

I've attached my ${resumePhrase} for context. Are you bringing on engineering interns for the upcoming cycle, or could we do a quick 15-minute call to see if I can contribute to your team?

${signOff}`
    },
    {
      name: 'Systems & Latency Hook',
      subject: listing
        ? `Applying for ${listing.role_title} | C++ / Edge AI & Robotics — ${profile.name}`
        : `Real-time systems & ${cat === 'ai_software' ? 'ML' : 'robotics'} intern for ${company.name}?`,
      body: `${greeting}

Building reliable ${focus} usually comes down to tight latency budgets and hardware-software integration — that's the exact intersection I've focused on during my ${profile.degree} at ${profile.university}.

Recently, I delivered:
• ${p1}
• ${p2}
${cat === 'defence' && profile.ncc ? `\nOutside the lab, I also serve as ${profile.ncc}.\n` : ''}
${listing ? `I'd love to be considered for the ${listing.role_title} role.` : `If ${company.name} has room for a hands-on engineering intern this season, I'd welcome a 15-minute chat with your engineering team.`} Resume attached.

${signOff}`
    },
    {
      name: 'Ultra-Short Builder Note',
      subject: listing
        ? `${listing.role_title} @ ${company.name} — ${profile.name}`
        : `Quick question re: engineering internships at ${company.name}`,
      body: `${greeting}

Quick note — ${company.name}'s focus on ${focus} lines up closely with what I build.

Highlights from my recent work:
• ${p1}
• ${p2}

${listing ? `Would love to connect regarding ${listing.role_title}.` : `Do you have internship openings on your engineering team over the next few months?`} Happy to share code demos or hop on a brief 15-minute call. Resume attached.

${signOff}`
    }
  ];

  const chosen = angles[Math.abs(angleIndex) % angles.length];
  const angleLabel = chosen.name;

  return {
    subject: chosen.subject,
    body: chosen.body.replace(/\n{3,}/g, '\n\n').trim(),
    resume_to_attach: resume.key || 'Resume1',
    confidence_note: `Smart Local Engine (${angleLabel}) — matched ${cat} focus with your top verified projects. Add a free Gemini/Groq key in Settings for custom LLM rewrites.`,
    provider_used: 'smart_local'
  };
}

export async function generateColdEmail(companyId, contactId = null, options = {}) {
  const { angleIndex = 0, jobListingId = null, customInstructions = '' } = options;
  const profile = getUserProfile();

  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  let contact = null;
  if (contactId) {
    contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(contactId);
  } else {
    contact = db.prepare('SELECT * FROM contacts WHERE company_id = ? ORDER BY confidence_score DESC LIMIT 1').get(companyId);
  }

  const resume = selectResume(company.category);
  const listing = jobListingId
    ? db.prepare('SELECT * FROM job_listings WHERE id = ?').get(jobListingId)
    : db.prepare('SELECT * FROM job_listings WHERE company_id = ? ORDER BY match_score DESC, scraped_at DESC LIMIT 1').get(companyId);

  const { provider, model } = getActiveAIProvider();
  let emailData;

  if (provider === 'smart_local') {
    emailData = generateSmartLocalEmail({ profile, company, contact, resume, listing, angleIndex });
  } else {
    const angleHints = [
      'Lead with a sharp technical hook tied to the company product and two concrete builds.',
      'Lead with hardware-software integration / real-time performance optimization metrics.',
      'Keep it ultra-concise (under 130 words) like a founder-to-engineer note.'
    ];

    const userPrompt = `COMPANY CONTEXT:
- Company Name: ${company.name}
- Category: ${company.category}
- Website: ${company.website || 'N/A'}
- Engineering Focus: ${company.description || CATEGORY_DESCRIPTIONS[company.category] || 'Technology & Engineering'}
- Contact: ${contact?.name ? `${contact.name}${contact.title ? ` (${contact.title})` : ''}` : 'Engineering / Hiring Team'}
${listing ? `- Specific Open Role: ${listing.role_title} (${listing.location || 'Check listing'})` : '- No specific open listing — cold internship outreach'}
- Resume Attached: ${resume.label} (${resume.key})
- Angle Instruction: ${angleHints[Math.abs(angleIndex) % angleHints.length]}
${customInstructions ? `- Extra User Note: ${customInstructions}` : ''}

Write the email now as valid JSON with keys: subject, body, resume_to_attach, confidence_note.`;

    try {
      const text = await callLLM({
        provider,
        model,
        systemPrompt: buildSystemPrompt(profile),
        userPrompt
      });
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('LLM did not return valid JSON');
      emailData = JSON.parse(jsonMatch[0]);
      emailData.provider_used = `${provider} (${model})`;
    } catch (llmErr) {
      console.warn(`LLM (${provider}) failed (${llmErr.message}); falling back to Smart Local Engine.`);
      emailData = generateSmartLocalEmail({ profile, company, contact, resume, listing, angleIndex });
      emailData.confidence_note = `Fallback to Smart Local Engine (${provider} error: ${llmErr.message})`;
    }
  }

  return {
    ...emailData,
    resume_to_attach: emailData.resume_to_attach || resume.key || 'Resume1',
    company: company.name,
    company_id: company.id,
    contact: contact ? { id: contact.id, name: contact.name, email: contact.email, title: contact.title } : null,
    resume_info: resume,
    has_listing: Boolean(listing),
    listing: listing || null
  };
}

export async function generateFollowUp(applicationId) {
  const profile = getUserProfile();
  const app = db.prepare(`
    SELECT a.*, c.name as company_name, c.category as company_category,
           ct.name as contact_name, ct.email as contact_email
    FROM applications a
    JOIN companies c ON a.company_id = c.id
    LEFT JOIN contacts ct ON a.contact_id = ct.id
    WHERE a.id = ?
  `).get(applicationId);

  if (!app) throw new Error('Application not found');

  const daysSince = app.sent_at
    ? Math.max(1, Math.floor((Date.now() - new Date(app.sent_at).getTime()) / (1000 * 60 * 60 * 24)))
    : 7;

  const firstName = app.contact_name ? app.contact_name.split(' ')[0] : null;
  const origSubject = app.email_subject || `Engineering Internship Inquiry — ${profile.name}`;
  const reSubject = origSubject.toLowerCase().startsWith('re:') ? origSubject : `Re: ${origSubject}`;

  const buildLocalFollowUp = () => ({
    subject: reSubject,
    body: `${firstName ? `Hi ${firstName},` : `Hi ${app.company_name} Team,`}

Bumping my note from ${daysSince} days ago regarding engineering internship opportunities at ${app.company_name}. I'm still keen to contribute and happy to share a quick demo of my recent work if helpful.

Would a brief 10-minute chat this week work, or is there someone else on the engineering team I should reach out to?

Best,
${profile.name}
${profile.github || ''}`.trim(),
    application_id: app.id,
    company_id: app.company_id,
    company_name: app.company_name,
    to: app.contact_email || '',
    resume_used: app.resume_used || 'Resume1',
    provider_used: 'smart_local'
  });

  const { provider, model } = getActiveAIProvider();
  if (provider === 'smart_local') {
    return buildLocalFollowUp();
  }

  try {
    const text = await callLLM({
      provider,
      model,
      maxTokens: 400,
      systemPrompt: 'You write brief, confident 3-sentence engineering follow-up emails. Return valid JSON only: { "subject": "...", "body": "..." }.',
      userPrompt: `Write a polite 3-sentence follow-up for ${profile.name}'s internship outreach to ${app.company_name}.
Original subject: "${origSubject}"
Days since original email: ${daysSince}
Contact: ${app.contact_name || 'Hiring Team'}
Rules: max 3 sentences, no fluff, reference the original note, soft direct ask.`
    });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { subject: reSubject, body: text };
    return {
      ...parsed,
      application_id: app.id,
      company_id: app.company_id,
      company_name: app.company_name,
      to: app.contact_email || '',
      resume_used: app.resume_used || 'Resume1',
      provider_used: `${provider} (${model})`
    };
  } catch {
    return buildLocalFollowUp();
  }
}

export async function testAIConnection() {
  const { provider, model } = getActiveAIProvider();
  if (provider === 'smart_local') {
    return {
      ok: true,
      provider: 'smart_local',
      model: 'grounded-template-v2',
      message: 'Built-in Smart Local Engine is active and ready (zero API keys needed).'
    };
  }
  const reply = await callLLM({
    provider,
    model,
    maxTokens: 60,
    systemPrompt: 'Reply with a short JSON object: {"status":"ok"}',
    userPrompt: 'Ping'
  });
  return {
    ok: true,
    provider,
    model,
    message: `Connected to ${provider} (${model})`,
    sample: reply.slice(0, 120)
  };
}
