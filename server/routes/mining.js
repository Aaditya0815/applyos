import { Router } from 'express';
import db from '../db/database.js';
import { searchApolloContacts, scrapeWebsiteContacts } from '../services/apolloService.js';

const router = Router();

// POST /api/mine/:companyId — Mine contacts for a single company
router.post('/:companyId', async (req, res) => {
  try {
    const companyId = parseInt(req.params.companyId);
    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
    if (!company) return res.status(404).json({ error: 'Company not found' });

    let result;
    try {
      // Try Apollo first
      result = await searchApolloContacts(companyId);
      
      // If low confidence or no results, try website scraping
      if (result.contactsStored === 0) {
        const scrapeResult = await scrapeWebsiteContacts(companyId);
        result = {
          ...result,
          scrapeResult,
          fallbackUsed: true
        };
      }
    } catch (apolloErr) {
      // Apollo failed, use website scraping fallback
      console.error('Apollo failed, using website fallback:', apolloErr.message);
      try {
        const scrapeResult = await scrapeWebsiteContacts(companyId);
        result = {
          company: company.name,
          apolloError: apolloErr.message,
          fallbackUsed: true,
          ...scrapeResult
        };
      } catch (scrapeErr) {
        return res.status(500).json({
          error: `Could not mine contacts for ${company.name}. Apollo: ${apolloErr.message}. Scraping: ${scrapeErr.message}`,
          suggestion: 'Try entering contacts manually'
        });
      }
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/mine/all — Mine contacts for all companies
router.post('/', async (req, res) => {
  try {
    const companies = db.prepare('SELECT * FROM companies WHERE apollo_searched = 0').all();
    
    res.json({ 
      message: `Starting contact mining for ${companies.length} companies`,
      totalCompanies: companies.length,
      status: 'started'
    });

    // Process in background (non-blocking)
    processAllCompanies(companies).catch(err => {
      console.error('Batch mining error:', err.message);
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/mine/status — Mining progress
router.get('/status', (req, res) => {
  try {
    const total = db.prepare('SELECT COUNT(*) as count FROM companies').get().count;
    const searched = db.prepare('SELECT COUNT(*) as count FROM companies WHERE apollo_searched = 1').get().count;
    const contactsFound = db.prepare('SELECT COUNT(*) as count FROM contacts').get().count;

    res.json({
      total,
      searched,
      remaining: total - searched,
      contactsFound,
      progress: total > 0 ? Math.round((searched / total) * 100) : 0
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function processAllCompanies(companies) {
  for (const company of companies) {
    try {
      await searchApolloContacts(company.id);
      // Rate limit: wait 1 second between requests
      await new Promise(resolve => setTimeout(resolve, 1000));
    } catch (err) {
      console.error(`Mining failed for ${company.name}:`, err.message);
      try {
        await scrapeWebsiteContacts(company.id);
      } catch (scrapeErr) {
        console.error(`Scraping also failed for ${company.name}:`, scrapeErr.message);
      }
    }
  }
}

export default router;
