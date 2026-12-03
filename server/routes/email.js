import { Router } from 'express';
import db from '../db/database.js';
import { generateColdEmail, generateFollowUp } from '../services/emailWriter.js';
import { sendEmail, getEmailStats, logManualSend, buildGmailComposeUrl, buildMailtoUrl } from '../services/gmailService.js';

const router = Router();

// POST /api/email/generate — Generate cold email (AI or Built-in Smart Local Engine)
router.post('/generate', async (req, res) => {
  try {
    const { company_id, contact_id, angle_index = 0, job_listing_id = null, custom_instructions = '' } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const email = await generateColdEmail(company_id, contact_id, {
      angleIndex: angle_index,
      jobListingId: job_listing_id,
      customInstructions: custom_instructions
    });
    res.json(email);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/regenerate — Regenerate with next angle
router.post('/regenerate', async (req, res) => {
  try {
    const { company_id, contact_id, angle_index = 1, job_listing_id = null, custom_instructions = '' } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const email = await generateColdEmail(company_id, contact_id, {
      angleIndex: angle_index,
      jobListingId: job_listing_id,
      customInstructions: custom_instructions
    });
    res.json(email);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/send — Send via SMTP / Gmail OAuth2, or return Gmail Web + mailto fallback
router.post('/send', async (req, res) => {
  try {
    const { to, subject, body, resume_key, company_id, contact_id, application_id } = req.body;
    if (!to || !subject || !body) return res.status(400).json({ error: 'to, subject, and body required' });

    const result = await sendEmail(to, subject, body, resume_key, company_id || null);

    if (result.sent && company_id) {
      upsertApplicationStatus({ company_id, contact_id, resume_key, subject, body, status: 'sent', application_id });
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/mark-sent — Log a manually sent email (Gmail Web / mailto) into Tracker + email_log
router.post('/mark-sent', (req, res) => {
  try {
    const { to, subject, body, resume_key, company_id, contact_id, application_id } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    logManualSend(company_id, to, subject);
    const appId = upsertApplicationStatus({
      company_id, contact_id, resume_key, subject, body, status: 'sent', application_id
    });

    res.json({ success: true, application_id: appId, message: 'Logged as sent in Application Tracker' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/compose-links — Get Gmail Web & mailto links without calling SMTP
router.post('/compose-links', (req, res) => {
  const { to = '', subject = '', body = '' } = req.body || {};
  res.json({
    mailtoUrl: buildMailtoUrl(to, subject, body),
    gmailComposeUrl: buildGmailComposeUrl(to, subject, body)
  });
});

// POST /api/email/follow-up — Generate follow-up email
router.post('/follow-up', async (req, res) => {
  try {
    const { application_id } = req.body;
    if (!application_id) return res.status(400).json({ error: 'application_id required' });

    const followUp = await generateFollowUp(application_id);
    res.json(followUp);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/send-follow-up — Send or log a follow-up email
router.post('/send-follow-up', async (req, res) => {
  try {
    const { application_id, to, subject, body, mark_manual = false } = req.body;
    if (!application_id || !subject || !body) {
      return res.status(400).json({ error: 'application_id, subject, and body required' });
    }

    const app = db.prepare('SELECT * FROM applications WHERE id = ?').get(application_id);
    if (!app) return res.status(404).json({ error: 'Application not found' });

    let result;
    if (mark_manual) {
      logManualSend(app.company_id, to, subject);
      result = { sent: true, method: 'manual' };
    } else {
      if (!to) return res.status(400).json({ error: 'Recipient email (to) is required' });
      result = await sendEmail(to, subject, body, null, app.company_id);
    }

    if (result.sent) {
      db.prepare(`
        UPDATE applications
        SET follow_up_count = COALESCE(follow_up_count, 0) + 1,
            last_follow_up_at = CURRENT_TIMESTAMP,
            follow_up_date = date('now', '+7 days'),
            last_updated = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(application_id);
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/email/stats — Email sending stats & delivery status
router.get('/stats', (req, res) => {
  try {
    res.json(getEmailStats());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/save-draft — Save email as draft
router.post('/save-draft', (req, res) => {
  try {
    const { company_id, contact_id, resume_used, email_subject, email_body, job_listing_id = null } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const existingApp = db.prepare('SELECT id FROM applications WHERE company_id = ?').get(company_id);
    let appId;
    if (existingApp) {
      db.prepare(`
        UPDATE applications SET status = 'email_drafted', email_subject = ?, email_body = ?,
        resume_used = ?, contact_id = ?, job_listing_id = COALESCE(?, job_listing_id), last_updated = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(email_subject, email_body, resume_used, contact_id || null, job_listing_id, existingApp.id);
      appId = existingApp.id;
    } else {
      const r = db.prepare(`
        INSERT INTO applications (company_id, contact_id, job_listing_id, resume_used, email_subject, email_body, status, last_updated)
        VALUES (?, ?, ?, ?, ?, ?, 'email_drafted', CURRENT_TIMESTAMP)
      `).run(company_id, contact_id || null, job_listing_id, resume_used, email_subject, email_body);
      appId = r.lastInsertRowid;
    }

    res.json({ success: true, id: appId, message: 'Draft saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function upsertApplicationStatus({ company_id, contact_id, resume_key, subject, body, status, application_id }) {
  const existing = application_id
    ? db.prepare('SELECT id FROM applications WHERE id = ?').get(application_id)
    : db.prepare('SELECT id FROM applications WHERE company_id = ?').get(company_id);

  if (existing) {
    db.prepare(`
      UPDATE applications
      SET status = ?, email_subject = ?, email_body = ?, resume_used = ?,
          sent_at = COALESCE(sent_at, CURRENT_TIMESTAMP),
          follow_up_date = date('now', '+7 days'),
          contact_id = COALESCE(?, contact_id),
          last_updated = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(status, subject, body, resume_key || null, contact_id || null, existing.id);
    return existing.id;
  }

  const r = db.prepare(`
    INSERT INTO applications (company_id, contact_id, resume_used, email_subject, email_body, sent_at, follow_up_date, status, last_updated)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, date('now', '+7 days'), ?, CURRENT_TIMESTAMP)
  `).run(company_id, contact_id || null, resume_key || null, subject, body, status);
  return r.lastInsertRowid;
}

export default router;
