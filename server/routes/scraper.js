import { Router } from 'express';
import db from '../db/database.js';
import { scrapeJobs } from '../services/jobScraperService.js';

const router = Router();
let scrapeInProgress = false;
let scrapeProgress = { stage: 'Idle', percent: 0 };
let lastScrapeResult = null;

// POST /api/scraper/run — Trigger live multi-source job aggregation
router.post('/run', async (req, res) => {
  if (scrapeInProgress) {
    return res.status(429).json({ error: 'Scrape already in progress', progress: scrapeProgress });
  }

  const sources = Array.isArray(req.body?.sources) && req.body.sources.length > 0
    ? req.body.sources
    : ['ats', 'simplify', 'remotive', 'arbeitnow', 'career_pages'];

  scrapeInProgress = true;
  scrapeProgress = { stage: 'Starting job aggregator...', percent: 5 };
  res.json({ message: 'Live job aggregation started', status: 'running', sources });

  try {
    lastScrapeResult = await scrapeJobs({
      sources,
      onProgress: (p) => { scrapeProgress = p; }
    });
    console.log('Scrape completed:', lastScrapeResult);
  } catch (err) {
    console.error('Scrape error:', err.message);
    lastScrapeResult = { error: err.message };
  } finally {
    scrapeInProgress = false;
    scrapeProgress = { stage: 'Idle', percent: 100 };
  }
});

// GET /api/scraper/status — Check scrape status & live progress
router.get('/status', (req, res) => {
  res.json({
    inProgress: scrapeInProgress,
    progress: scrapeProgress,
    lastResult: lastScrapeResult,
    lastScrape: db.prepare("SELECT value FROM settings WHERE key = 'last_scrape'").get()?.value || 'Never'
  });
});

// GET /api/scraper/listings — Get job listings with filters & sorting
router.get('/listings', (req, res) => {
  try {
    const { source, is_new, company_id, search, saved, sort } = req.query;
    let query = 'SELECT * FROM job_listings';
    const conditions = [];
    const params = [];

    if (source && source !== 'all') { conditions.push('source = ?'); params.push(source); }
    if (is_new !== undefined) { conditions.push('is_new = ?'); params.push(is_new === 'true' ? 1 : 0); }
    if (saved === 'true') { conditions.push('saved = 1'); }
    if (company_id) { conditions.push('company_id = ?'); params.push(company_id); }
    if (search) {
      conditions.push('(role_title LIKE ? OR company_name LIKE ? OR location LIKE ? OR tags LIKE ?)');
      const pat = `%${search}%`;
      params.push(pat, pat, pat, pat);
    }

    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
    if (sort === 'newest') {
      query += ' ORDER BY scraped_at DESC, match_score DESC';
    } else {
      query += ' ORDER BY match_score DESC, scraped_at DESC';
    }
    query += ' LIMIT 250';

    const listings = db.prepare(query).all(...params);
    res.json(listings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/scraper/listings/:id/read — Mark listing as read
router.put('/listings/:id/read', (req, res) => {
  try {
    db.prepare('UPDATE job_listings SET is_new = 0 WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/scraper/listings/read-all — Mark all listings as read
router.put('/listings/read-all', (req, res) => {
  try {
    db.prepare('UPDATE job_listings SET is_new = 0').run();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/scraper/listings/:id/save — Toggle bookmark
router.put('/listings/:id/save', (req, res) => {
  try {
    const existing = db.prepare('SELECT saved FROM job_listings WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Listing not found' });
    const next = existing.saved ? 0 : 1;
    db.prepare('UPDATE job_listings SET saved = ?, is_new = 0 WHERE id = ?').run(next, req.params.id);
    res.json({ success: true, saved: Boolean(next) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/scraper/listings/:id/prepare-outreach — Ensure company exists & return company_id for Compose
router.post('/listings/:id/prepare-outreach', (req, res) => {
  try {
    const listing = db.prepare('SELECT * FROM job_listings WHERE id = ?').get(req.params.id);
    if (!listing) return res.status(404).json({ error: 'Listing not found' });

    let companyId = listing.company_id;
    if (!companyId) {
      const match = db.prepare('SELECT id FROM companies WHERE lower(name) = ? LIMIT 1')
        .get((listing.company_name || '').toLowerCase());
      if (match) {
        companyId = match.id;
      } else {
        // Infer category from role/tags
        const hay = `${listing.role_title} ${listing.tags || ''} ${listing.company_name}`.toLowerCase();
        const cat = /drone|uav|aerial/.test(hay) ? 'drone'
          : /defen[cs]e|military|tactical/.test(hay) ? 'defence'
          : /space|rocket|satellite|aero/.test(hay) ? 'aerospace'
          : /robot|embedded|firmware|hardware|mechatron|autonom/.test(hay) ? 'robotics'
          : 'ai_software';
        let host = '';
        try { host = new URL(listing.apply_link).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
        if (/greenhouse|lever|ashby|simplify|remotive|arbeitnow|workday|linkedin/.test(host)) host = '';

        const inserted = db.prepare(
          'INSERT INTO companies (name, category, website, listing_found, listing_role, listing_url) VALUES (?, ?, ?, 1, ?, ?)'
        ).run(listing.company_name || 'Target Company', cat, host, listing.role_title, listing.apply_link || '');
        companyId = inserted.lastInsertRowid;
      }
      db.prepare('UPDATE job_listings SET company_id = ?, is_new = 0 WHERE id = ?').run(companyId, listing.id);
    }

    res.json({ company_id: companyId, listing_id: listing.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/scraper/listings/:id
router.delete('/listings/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM job_listings WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
