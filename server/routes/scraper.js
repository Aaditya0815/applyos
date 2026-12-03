import { Router } from 'express';
import db from '../db/database.js';
import { scrapeJobs } from '../services/jobScraperService.js';

const router = Router();
let scrapeInProgress = false;
let lastScrapeResult = null;

// POST /api/scraper/run — Trigger scrape
router.post('/run', async (req, res) => {
  if (scrapeInProgress) {
    return res.status(429).json({ error: 'Scrape already in progress' });
  }

  scrapeInProgress = true;
  res.json({ message: 'Scrape started', status: 'running' });

  try {
    lastScrapeResult = await scrapeJobs();
    console.log('Scrape completed:', lastScrapeResult);
  } catch (err) {
    console.error('Scrape error:', err.message);
    lastScrapeResult = { error: err.message };
  } finally {
    scrapeInProgress = false;
  }
});

// GET /api/scraper/status — Check scrape status
router.get('/status', (req, res) => {
  res.json({
    inProgress: scrapeInProgress,
    lastResult: lastScrapeResult,
    lastScrape: db.prepare("SELECT value FROM settings WHERE key = 'last_scrape'").get()?.value || 'Never'
  });
});

// GET /api/scraper/listings — Get all job listings
router.get('/listings', (req, res) => {
  try {
    const { source, is_new, company_id } = req.query;
    let query = 'SELECT * FROM job_listings';
    const conditions = [];
    const params = [];

    if (source) { conditions.push('source = ?'); params.push(source); }
    if (is_new !== undefined) { conditions.push('is_new = ?'); params.push(is_new === 'true' ? 1 : 0); }
    if (company_id) { conditions.push('company_id = ?'); params.push(company_id); }

    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
    query += ' ORDER BY scraped_at DESC';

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
