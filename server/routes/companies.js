import { Router } from 'express';
import db from '../db/database.js';
import { selectResume } from '../config/userProfile.js';

const router = Router();

// GET /api/companies — List all companies with optional filters
router.get('/', (req, res) => {
  try {
    const { category, search, sort } = req.query;
    let query = 'SELECT * FROM companies';
    const conditions = [];
    const params = [];

    if (category && category !== 'all') {
      conditions.push('category = ?');
      params.push(category);
    }
    if (search) {
      conditions.push('name LIKE ?');
      params.push(`%${search}%`);
    }
    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    const sortField = sort || 'name';
    const validSorts = ['name', 'category', 'created_at'];
    if (validSorts.includes(sortField)) {
      query += ` ORDER BY ${sortField}`;
    }

    const companies = db.prepare(query).all(...params);
    
    // Attach recommended resume and contacts for each company
    const contactsStmt = db.prepare('SELECT * FROM contacts WHERE company_id = ?');
    const appStmt = db.prepare('SELECT * FROM applications WHERE company_id = ? ORDER BY created_at DESC LIMIT 1');
    
    const enriched = companies.map(company => {
      const resume = selectResume(company.category);
      const contacts = contactsStmt.all(company.id);
      const latestApp = appStmt.get(company.id);
      return { 
        ...company, 
        recommended_resume: resume,
        contacts,
        latest_application: latestApp || null
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/companies/stats — Dashboard stats
router.get('/stats', (req, res) => {
  try {
    const totalCompanies = db.prepare('SELECT COUNT(*) as count FROM companies').get().count;
    const contactsFound = db.prepare('SELECT COUNT(DISTINCT company_id) as count FROM contacts').get().count;
    const totalContacts = db.prepare('SELECT COUNT(*) as count FROM contacts').get().count;
    const emailsSent = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status != 'not_started' AND status != 'email_drafted'").get().count;
    const replies = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status = 'replied' OR status = 'interview' OR status = 'offer'").get().count;
    const interviews = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status = 'interview'").get().count;
    const apolloCredits = db.prepare("SELECT value FROM settings WHERE key = 'apollo_credits_used'").get();
    const lastScrape = db.prepare("SELECT value FROM settings WHERE key = 'last_scrape'").get();
    const newListings = db.prepare("SELECT COUNT(*) as count FROM job_listings WHERE is_new = 1").get().count;

    // Today's email count
    const today = new Date().toISOString().split('T')[0];
    const emailsToday = db.prepare("SELECT COUNT(*) as count FROM email_log WHERE date(sent_at) = ?").get(today).count;
    const dailyLimit = db.prepare("SELECT value FROM settings WHERE key = 'daily_email_limit'").get();

    // Category breakdown
    const categories = db.prepare('SELECT category, COUNT(*) as count FROM companies GROUP BY category').all();

    res.json({
      totalCompanies,
      contactsFound,
      totalContacts,
      emailsSent,
      replies,
      interviews,
      apolloCreditsUsed: apolloCredits?.value || '0',
      lastScrape: lastScrape?.value || 'Never',
      newListings,
      emailsToday,
      dailyEmailLimit: parseInt(dailyLimit?.value || '15'),
      categories
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/companies/:id — Single company
router.get('/:id', (req, res) => {
  try {
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.params.id);
    if (!company) return res.status(404).json({ error: 'Company not found' });

    const contacts = db.prepare('SELECT * FROM contacts WHERE company_id = ?').all(company.id);
    const applications = db.prepare('SELECT * FROM applications WHERE company_id = ? ORDER BY created_at DESC').all(company.id);
    const listings = db.prepare('SELECT * FROM job_listings WHERE company_id = ?').all(company.id);
    const resume = selectResume(company.category);

    res.json({ ...company, contacts, applications, listings, recommended_resume: resume });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/companies — Add new company
router.post('/', (req, res) => {
  try {
    const { name, category, website } = req.body;
    if (!name || !category) return res.status(400).json({ error: 'Name and category required' });
    
    const result = db.prepare('INSERT INTO companies (name, category, website) VALUES (?, ?, ?)').run(name, category, website);
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(company);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/companies/:id — Update company
router.put('/:id', (req, res) => {
  try {
    const { name, category, website, listing_found, listing_url, listing_role, listing_deadline } = req.body;
    const updates = [];
    const params = [];

    if (name !== undefined) { updates.push('name = ?'); params.push(name); }
    if (category !== undefined) { updates.push('category = ?'); params.push(category); }
    if (website !== undefined) { updates.push('website = ?'); params.push(website); }
    if (listing_found !== undefined) { updates.push('listing_found = ?'); params.push(listing_found ? 1 : 0); }
    if (listing_url !== undefined) { updates.push('listing_url = ?'); params.push(listing_url); }
    if (listing_role !== undefined) { updates.push('listing_role = ?'); params.push(listing_role); }
    if (listing_deadline !== undefined) { updates.push('listing_deadline = ?'); params.push(listing_deadline); }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(req.params.id);

    db.prepare(`UPDATE companies SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.params.id);
    res.json(company);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/companies/:id
router.delete('/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM companies WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
