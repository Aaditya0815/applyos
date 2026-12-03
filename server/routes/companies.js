import { Router } from 'express';
import db from '../db/database.js';
import { selectResume } from '../config/userProfile.js';
import { getActiveAIProvider } from '../services/emailWriter.js';
import { getDeliveryStatus } from '../services/gmailService.js';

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
      conditions.push('(name LIKE ? OR website LIKE ? OR description LIKE ?)');
      const pat = `%${search}%`;
      params.push(pat, pat, pat);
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

    const contactsStmt = db.prepare('SELECT * FROM contacts WHERE company_id = ? ORDER BY confidence_score DESC');
    const appStmt = db.prepare('SELECT * FROM applications WHERE company_id = ? ORDER BY last_updated DESC LIMIT 1');
    const listingCountStmt = db.prepare('SELECT COUNT(*) as count FROM job_listings WHERE company_id = ?');

    const enriched = companies.map(company => ({
      ...company,
      recommended_resume: selectResume(company.category),
      contacts: contactsStmt.all(company.id),
      latest_application: appStmt.get(company.id) || null,
      open_listings_count: listingCountStmt.get(company.id).count
    }));

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/companies/stats — Full Dashboard stats & funnel
router.get('/stats', (req, res) => {
  try {
    const totalCompanies = db.prepare('SELECT COUNT(*) as count FROM companies').get().count;
    const contactsFound = db.prepare('SELECT COUNT(DISTINCT company_id) as count FROM contacts').get().count;
    const totalContacts = db.prepare('SELECT COUNT(*) as count FROM contacts').get().count;
    const drafted = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status = 'email_drafted'").get().count;
    const emailsSent = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status IN ('sent','replied','interview','offer','rejected')").get().count;
    const replies = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status IN ('replied','interview','offer')").get().count;
    const interviews = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status = 'interview'").get().count;
    const offers = db.prepare("SELECT COUNT(*) as count FROM applications WHERE status = 'offer'").get().count;
    const apolloCredits = db.prepare("SELECT value FROM settings WHERE key = 'apollo_credits_used'").get();
    const lastScrape = db.prepare("SELECT value FROM settings WHERE key = 'last_scrape'").get();
    const totalListings = db.prepare('SELECT COUNT(*) as count FROM job_listings').get().count;
    const newListings = db.prepare('SELECT COUNT(*) as count FROM job_listings WHERE is_new = 1').get().count;
    const atsConnected = db.prepare('SELECT COUNT(*) as count FROM companies WHERE ats_provider IS NOT NULL').get().count;

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const followUpsDue = db.prepare(`
      SELECT a.id, a.sent_at, c.name as company_name, ct.email as contact_email
      FROM applications a
      JOIN companies c ON a.company_id = c.id
      LEFT JOIN contacts ct ON a.contact_id = ct.id
      WHERE a.status = 'sent' AND a.sent_at <= ?
      ORDER BY a.sent_at ASC
    `).all(sevenDaysAgo);

    const today = new Date().toISOString().split('T')[0];
    const emailsToday = db.prepare('SELECT COUNT(*) as count FROM email_log WHERE date(sent_at) = ?').get(today).count;
    const dailyLimit = db.prepare("SELECT value FROM settings WHERE key = 'daily_email_limit'").get();
    const categories = db.prepare('SELECT category, COUNT(*) as count FROM companies GROUP BY category').all();

    res.json({
      totalCompanies,
      atsConnected,
      contactsFound,
      totalContacts,
      drafted,
      emailsSent,
      replies,
      interviews,
      offers,
      followUpsDue,
      apolloCreditsUsed: apolloCredits?.value || '0',
      lastScrape: lastScrape?.value || 'Never',
      totalListings,
      newListings,
      emailsToday,
      dailyEmailLimit: parseInt(dailyLimit?.value || '15', 10),
      categories,
      activeAI: getActiveAIProvider(),
      delivery: getDeliveryStatus()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/companies/:id — Single company with full context
router.get('/:id', (req, res) => {
  try {
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.params.id);
    if (!company) return res.status(404).json({ error: 'Company not found' });

    const contacts = db.prepare('SELECT * FROM contacts WHERE company_id = ? ORDER BY confidence_score DESC').all(company.id);
    const applications = db.prepare('SELECT * FROM applications WHERE company_id = ? ORDER BY last_updated DESC').all(company.id);
    const listings = db.prepare('SELECT * FROM job_listings WHERE company_id = ? ORDER BY match_score DESC').all(company.id);
    const resume = selectResume(company.category);

    res.json({ ...company, contacts, applications, listings, recommended_resume: resume });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/companies/import-csv — Bulk import companies (and optional contact emails) from CSV
router.post('/import-csv', (req, res) => {
  try {
    const { csvText } = req.body;
    if (!csvText || typeof csvText !== 'string') {
      return res.status(400).json({ error: 'csvText is required' });
    }

    const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return res.status(400).json({ error: 'CSV is empty' });

    const parseRow = (line) => {
      const cells = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') { inQuotes = !inQuotes; }
        else if (ch === ',' && !inQuotes) { cells.push(cur.trim()); cur = ''; }
        else { cur += ch; }
      }
      cells.push(cur.trim());
      return cells;
    };

    const firstRow = parseRow(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
    const hasHeader = firstRow.includes('name') || firstRow.includes('company') || firstRow.includes('website');
    const headers = hasHeader ? firstRow : ['name', 'category', 'website', 'description', 'email', 'ats_provider', 'ats_slug'];
    const dataLines = hasHeader ? lines.slice(1) : lines;

    const validCategories = new Set(['robotics', 'drone', 'defence', 'aerospace', 'ai_software', 'research_lab']);
    const insertCo = db.prepare(
      'INSERT INTO companies (name, category, website, description, ats_provider, ats_slug) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const insertContact = db.prepare(
      'INSERT INTO contacts (company_id, name, title, email, confidence_score, source) VALUES (?, ?, ?, ?, 90, ?)'
    );

    let imported = 0;
    let skipped = 0;
    let contactsAdded = 0;

    const tx = db.transaction(() => {
      for (const line of dataLines) {
        const cols = parseRow(line);
        const get = (...keys) => {
          for (const k of keys) {
            const idx = headers.indexOf(k);
            if (idx !== -1 && cols[idx]) return cols[idx].trim();
          }
          return '';
        };

        const name = get('name', 'company', 'companyname', 'lab');
        if (!name) { skipped++; continue; }

        const rawCat = (get('category', 'sector', 'type') || 'robotics').toLowerCase().replace(/[\s/-]+/g, '_');
        const category = validCategories.has(rawCat) ? rawCat : 'robotics';
        const website = get('website', 'domain', 'url').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '');
        const description = get('description', 'focus', 'notes') || null;
        const atsProvider = get('ats_provider', 'ats') || null;
        const atsSlug = get('ats_slug', 'slug') || null;
        const email = get('email', 'contact_email', 'contactemail').toLowerCase();
        const contactName = get('contact_name', 'contactname', 'professor', 'person') || null;

        let existing = db.prepare('SELECT id FROM companies WHERE lower(name) = ?').get(name.toLowerCase());
        let companyId;
        if (existing) {
          companyId = existing.id;
          skipped++;
        } else {
          const r = insertCo.run(name, category, website, description, atsProvider, atsSlug);
          companyId = r.lastInsertRowid;
          imported++;
        }

        if (email && email.includes('@')) {
          const existingCt = db.prepare('SELECT id FROM contacts WHERE company_id = ? AND lower(email) = ?').get(companyId, email);
          if (!existingCt) {
            insertContact.run(companyId, contactName, 'Imported Contact', email, 'csv_import');
            contactsAdded++;
          }
        }
      }
    });

    tx();
    res.status(201).json({
      success: true,
      imported,
      skipped,
      contactsAdded,
      message: `Imported ${imported} companies${contactsAdded ? ` and ${contactsAdded} contacts` : ''}${skipped ? ` (${skipped} duplicates skipped)` : ''}.`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/companies — Add new company
router.post('/', (req, res) => {
  try {
    const { name, category, website, description, ats_provider, ats_slug } = req.body;
    if (!name || !category) return res.status(400).json({ error: 'Name and category required' });

    const cleanSite = (website || '').trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
    const result = db.prepare(
      'INSERT INTO companies (name, category, website, description, ats_provider, ats_slug) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(name.trim(), category, cleanSite, description || null, ats_provider || null, ats_slug || null);

    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(company);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/companies/:id — Update company
router.put('/:id', (req, res) => {
  try {
    const { name, category, website, description, ats_provider, ats_slug, listing_found, listing_url, listing_role, listing_deadline } = req.body;
    const updates = [];
    const params = [];

    if (name !== undefined) { updates.push('name = ?'); params.push(name); }
    if (category !== undefined) { updates.push('category = ?'); params.push(category); }
    if (website !== undefined) { updates.push('website = ?'); params.push(website); }
    if (description !== undefined) { updates.push('description = ?'); params.push(description); }
    if (ats_provider !== undefined) { updates.push('ats_provider = ?'); params.push(ats_provider || null); }
    if (ats_slug !== undefined) { updates.push('ats_slug = ?'); params.push(ats_slug || null); }
    if (listing_found !== undefined) { updates.push('listing_found = ?'); params.push(listing_found ? 1 : 0); }
    if (listing_url !== undefined) { updates.push('listing_url = ?'); params.push(listing_url); }
    if (listing_role !== undefined) { updates.push('listing_role = ?'); params.push(listing_role); }
    if (listing_deadline !== undefined) { updates.push('listing_deadline = ?'); params.push(listing_deadline); }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });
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
