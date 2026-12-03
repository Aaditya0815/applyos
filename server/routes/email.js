import { Router } from 'express';
import db from '../db/database.js';
import { generateColdEmail, generateFollowUp } from '../services/emailWriter.js';
import { sendEmail, getEmailStats } from '../services/gmailService.js';

const router = Router();

// POST /api/email/generate — Generate cold email
router.post('/generate', async (req, res) => {
  try {
    const { company_id, contact_id } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const email = await generateColdEmail(company_id, contact_id);
    res.json(email);
  } catch (err) {
    res.status(500).json({ 
      error: err.message,
      suggestion: err.message.includes('API key') ? 'Set your Anthropic API key in Settings' : 'Try again or write manually'
    });
  }
});

// POST /api/email/regenerate — Regenerate with different angle
router.post('/regenerate', async (req, res) => {
  try {
    const { company_id, contact_id } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const email = await generateColdEmail(company_id, contact_id);
    res.json(email);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/send — Send email via Gmail
router.post('/send', async (req, res) => {
  try {
    const { to, subject, body, resume_key, company_id, contact_id } = req.body;
    if (!to || !subject || !body) return res.status(400).json({ error: 'to, subject, and body required' });

    const result = await sendEmail(to, subject, body, resume_key);

    // Create/update application record
    if (result.sent || !result.fallback) {
      const existingApp = db.prepare('SELECT id FROM applications WHERE company_id = ?').get(company_id);
      
      if (existingApp) {
        db.prepare(`
          UPDATE applications SET status = 'sent', email_subject = ?, email_body = ?, 
          resume_used = ?, sent_at = CURRENT_TIMESTAMP, contact_id = ?, last_updated = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(subject, body, resume_key, contact_id, existingApp.id);
      } else {
        db.prepare(`
          INSERT INTO applications (company_id, contact_id, resume_used, email_subject, email_body, sent_at, status, last_updated)
          VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 'sent', CURRENT_TIMESTAMP)
        `).run(company_id, contact_id, resume_key, subject, body);
      }
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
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

// GET /api/email/stats — Email sending stats
router.get('/stats', (req, res) => {
  try {
    const stats = getEmailStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/save-draft — Save email as draft (without sending)
router.post('/save-draft', (req, res) => {
  try {
    const { company_id, contact_id, resume_used, email_subject, email_body } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const existingApp = db.prepare('SELECT id FROM applications WHERE company_id = ?').get(company_id);
    
    if (existingApp) {
      db.prepare(`
        UPDATE applications SET status = 'email_drafted', email_subject = ?, email_body = ?, 
        resume_used = ?, contact_id = ?, last_updated = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(email_subject, email_body, resume_used, contact_id, existingApp.id);
    } else {
      db.prepare(`
        INSERT INTO applications (company_id, contact_id, resume_used, email_subject, email_body, status, last_updated)
        VALUES (?, ?, ?, ?, ?, 'email_drafted', CURRENT_TIMESTAMP)
      `).run(company_id, contact_id, resume_used, email_subject, email_body);
    }

    res.json({ success: true, message: 'Draft saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
