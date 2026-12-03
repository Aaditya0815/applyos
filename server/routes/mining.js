import { Router } from 'express';
import db from '../db/database.js';
import { mineCompanyContacts } from '../services/apolloService.js';

const router = Router();

let batchState = {
  inProgress: false,
  stopRequested: false,
  total: 0,
  processed: 0,
  contactsStored: 0,
  currentCompany: null,
  startedAt: null,
  finishedAt: null
};

// POST /api/mine/stop — Stop running batch job
router.post('/stop', (req, res) => {
  batchState.stopRequested = true;
  res.json({ success: true, message: 'Stop requested — finishing current company...' });
});

// GET /api/mine/status — Mining progress
router.get('/status', (req, res) => {
  try {
    const total = db.prepare('SELECT COUNT(*) as count FROM companies').get().count;
    const searched = db.prepare('SELECT COUNT(*) as count FROM companies WHERE apollo_searched = 1').get().count;
    const contactsFound = db.prepare('SELECT COUNT(*) as count FROM contacts').get().count;
    const companiesWithContacts = db.prepare('SELECT COUNT(DISTINCT company_id) as count FROM contacts').get().count;

    res.json({
      total,
      searched,
      remaining: total - searched,
      contactsFound,
      companiesWithContacts,
      progress: total > 0 ? Math.round((searched / total) * 100) : 0,
      batch: batchState
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/mine/:companyId — Mine contacts for a single company
router.post('/:companyId', async (req, res) => {
  try {
    const companyId = parseInt(req.params.companyId, 10);
    if (Number.isNaN(companyId)) return res.status(400).json({ error: 'Invalid companyId' });

    const result = await mineCompanyContacts(companyId);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      suggestion: 'You can always add contacts manually on the company card.'
    });
  }
});

// POST /api/mine — Batch mine contacts for unsearched companies
router.post('/', async (req, res) => {
  try {
    if (batchState.inProgress) {
      return res.status(429).json({ error: 'Batch contact mining is already running', batch: batchState });
    }

    const limit = Math.min(30, Math.max(1, parseInt(req.body?.limit || '15', 10)));
    const companies = db.prepare('SELECT * FROM companies WHERE apollo_searched = 0 ORDER BY id ASC LIMIT ?').all(limit);

    if (companies.length === 0) {
      return res.json({
        message: 'All companies have already been scanned! Use single-company mine to refresh any company.',
        totalCompanies: 0,
        status: 'complete'
      });
    }

    batchState = {
      inProgress: true,
      stopRequested: false,
      total: companies.length,
      processed: 0,
      contactsStored: 0,
      currentCompany: companies[0]?.name || null,
      startedAt: new Date().toISOString(),
      finishedAt: null
    };

    res.json({
      message: `Mining contacts for ${companies.length} companies (fast web + DNS MX${process.env.APOLLO_API_KEY && process.env.APOLLO_API_KEY !== 'your_key_here' ? ' + Apollo' : ''})...`,
      totalCompanies: companies.length,
      status: 'started',
      batch: batchState
    });

    processCompaniesBatch(companies).catch(err => {
      console.error('Batch mining fatal error:', err.message);
      batchState.inProgress = false;
      batchState.finishedAt = new Date().toISOString();
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function processCompaniesBatch(companies) {
  try {
    for (const company of companies) {
      if (batchState.stopRequested) break;
      batchState.currentCompany = company.name;
      try {
        const r = await mineCompanyContacts(company.id);
        batchState.contactsStored += r.contactsStored || 0;
      } catch (err) {
        console.error(`Mining failed for ${company.name}:`, err.message);
      }
      batchState.processed++;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  } finally {
    batchState.inProgress = false;
    batchState.currentCompany = null;
    batchState.finishedAt = new Date().toISOString();
  }
}

export default router;
