import { Router } from 'express';
import db from '../db/database.js';

const router = Router();

// GET /api/contacts — List all contacts
router.get('/', (req, res) => {
  try {
    const { company_id } = req.query;
    let query = `
      SELECT c.*, co.name as company_name, co.category as company_category 
      FROM contacts c 
      JOIN companies co ON c.company_id = co.id
    `;
    const params = [];

    if (company_id) {
      query += ' WHERE c.company_id = ?';
      params.push(company_id);
    }

    query += ' ORDER BY c.confidence_score DESC';
    const contacts = db.prepare(query).all(...params);
    res.json(contacts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/contacts — Add new contact
router.post('/', (req, res) => {
  try {
    const { company_id, name, title, email, linkedin_url, confidence_score, source } = req.body;
    if (!company_id || !email) return res.status(400).json({ error: 'company_id and email required' });

    const result = db.prepare(
      'INSERT INTO contacts (company_id, name, title, email, linkedin_url, confidence_score, source) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(company_id, name, title, email, linkedin_url, confidence_score || 0, source || 'manual');

    const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(contact);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/contacts/:id — Update contact
router.put('/:id', (req, res) => {
  try {
    const { name, title, email, linkedin_url, confidence_score, source } = req.body;
    const updates = [];
    const params = [];

    if (name !== undefined) { updates.push('name = ?'); params.push(name); }
    if (title !== undefined) { updates.push('title = ?'); params.push(title); }
    if (email !== undefined) { updates.push('email = ?'); params.push(email); }
    if (linkedin_url !== undefined) { updates.push('linkedin_url = ?'); params.push(linkedin_url); }
    if (confidence_score !== undefined) { updates.push('confidence_score = ?'); params.push(confidence_score); }
    if (source !== undefined) { updates.push('source = ?'); params.push(source); }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    params.push(req.params.id);
    db.prepare(`UPDATE contacts SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(req.params.id);
    res.json(contact);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/contacts/:id
router.delete('/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM contacts WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
