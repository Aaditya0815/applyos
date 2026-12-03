import { Router } from 'express';
import db from '../db/database.js';
import { checkGmailReplies } from '../services/replyDetectorService.js';

const router = Router();

// POST /api/applications/check-replies — Scan Gmail IMAP for recruiter replies
router.post('/check-replies', async (req, res) => {
  try {
    const result = await checkGmailReplies();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/applications — List all applications
router.get('/', (req, res) => {
  try {
    const { status, company_id } = req.query;
    let query = `
      SELECT a.*, c.name as company_name, c.category as company_category, c.website as company_website,
             ct.name as contact_name, ct.email as contact_email, ct.title as contact_title
      FROM applications a
      JOIN companies c ON a.company_id = c.id
      LEFT JOIN contacts ct ON a.contact_id = ct.id
    `;
    const conditions = [];
    const params = [];

    if (status) { conditions.push('a.status = ?'); params.push(status); }
    if (company_id) { conditions.push('a.company_id = ?'); params.push(company_id); }

    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
    query += ' ORDER BY a.last_updated DESC';

    const applications = db.prepare(query).all(...params);
    res.json(applications);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/applications/stats — Status counts for kanban
router.get('/stats', (req, res) => {
  try {
    const stats = db.prepare(`
      SELECT status, COUNT(*) as count 
      FROM applications 
      GROUP BY status
    `).all();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/applications — Create application
router.post('/', (req, res) => {
  try {
    const { company_id, contact_id, resume_used, email_subject, email_body, status, notes } = req.body;
    if (!company_id) return res.status(400).json({ error: 'company_id required' });

    const result = db.prepare(`
      INSERT INTO applications (company_id, contact_id, resume_used, email_subject, email_body, status, notes, last_updated)
      VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(company_id, contact_id, resume_used, email_subject, email_body, status || 'not_started', notes);

    const app = db.prepare(`
      SELECT a.*, c.name as company_name, c.category as company_category
      FROM applications a JOIN companies c ON a.company_id = c.id
      WHERE a.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(app);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/applications/:id — Update application
router.put('/:id', (req, res) => {
  try {
    const { status, notes, follow_up_date, email_subject, email_body, resume_used, sent_at, contact_id } = req.body;
    const updates = ['last_updated = CURRENT_TIMESTAMP'];
    const params = [];

    if (status !== undefined) { updates.push('status = ?'); params.push(status); }
    if (notes !== undefined) { updates.push('notes = ?'); params.push(notes); }
    if (follow_up_date !== undefined) { updates.push('follow_up_date = ?'); params.push(follow_up_date); }
    if (email_subject !== undefined) { updates.push('email_subject = ?'); params.push(email_subject); }
    if (email_body !== undefined) { updates.push('email_body = ?'); params.push(email_body); }
    if (resume_used !== undefined) { updates.push('resume_used = ?'); params.push(resume_used); }
    if (sent_at !== undefined) { updates.push('sent_at = ?'); params.push(sent_at); }
    if (contact_id !== undefined) { updates.push('contact_id = ?'); params.push(contact_id); }

    params.push(req.params.id);
    db.prepare(`UPDATE applications SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    
    const app = db.prepare(`
      SELECT a.*, c.name as company_name, c.category as company_category,
             ct.name as contact_name, ct.email as contact_email
      FROM applications a 
      JOIN companies c ON a.company_id = c.id
      LEFT JOIN contacts ct ON a.contact_id = ct.id
      WHERE a.id = ?
    `).get(req.params.id);
    res.json(app);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/applications/:id
router.delete('/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM applications WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/applications/export — Export as CSV
router.post('/export', (req, res) => {
  try {
    const applications = db.prepare(`
      SELECT a.*, c.name as company_name, c.category, c.website,
             ct.name as contact_name, ct.email as contact_email, ct.title as contact_title
      FROM applications a
      JOIN companies c ON a.company_id = c.id
      LEFT JOIN contacts ct ON a.contact_id = ct.id
      ORDER BY a.last_updated DESC
    `).all();

    const headers = ['Company', 'Category', 'Contact', 'Email', 'Status', 'Resume', 'Subject', 'Sent At', 'Notes'];
    const rows = applications.map(a => [
      a.company_name, a.category, a.contact_name || '', a.contact_email || '',
      a.status, a.resume_used || '', a.email_subject || '', a.sent_at || '', a.notes || ''
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${(v || '').replace(/"/g, '""')}"`).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=applyos_applications.csv');
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
