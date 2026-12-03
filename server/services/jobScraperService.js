import db from '../db/database.js';

export async function scrapeJobs() {
  // Lazy import to avoid startup cost
  const puppeteer = (await import('puppeteer')).default;
  const cheerio = (await import('cheerio')).default;
  
  const results = { internshala: [], unstop: [], careerPages: [] };
  let browser;

  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    // 1. Scrape Internshala
    try {
      await page.goto('https://internshala.com/internships/keywords-robotics,embedded-systems,machine-learning/', {
        waitUntil: 'domcontentloaded', timeout: 15000
      });
      await page.waitForSelector('.internship_meta', { timeout: 5000 }).catch(() => {});
      const content = await page.content();
      const $ = cheerio.load(content);
      
      $('.individual_internship, .internship_meta').each((i, el) => {
        const title = $(el).find('.company h3, .job-title-href, .profile').text().trim();
        const company = $(el).find('.company_name, .company-name').text().trim();
        const location = $(el).find('.location_link, .locations').text().trim();
        const link = $(el).find('a').first().attr('href');
        
        if (title || company) {
          results.internshala.push({
            role_title: title || 'Internship',
            company_name: company,
            location: location || 'India',
            apply_link: link ? `https://internshala.com${link}` : '',
            source: 'internshala'
          });
        }
      });
    } catch (err) {
      console.error('Internshala scrape error:', err.message);
    }

    // 2. Scrape Unstop
    try {
      await page.goto('https://unstop.com/internships', {
        waitUntil: 'domcontentloaded', timeout: 15000
      });
      await new Promise(resolve => setTimeout(resolve, 3000));
      const content = await page.content();
      const $ = cheerio.load(content);
      
      $('.single_profile, .opp-card, [class*="opportunity"]').each((i, el) => {
        const title = $(el).find('.title, h3, .opp-title').text().trim();
        const company = $(el).find('.company, .org-name').text().trim();
        const link = $(el).find('a').first().attr('href');
        
        if (title) {
          results.unstop.push({
            role_title: title,
            company_name: company,
            location: 'India',
            apply_link: link ? (link.startsWith('http') ? link : `https://unstop.com${link}`) : '',
            source: 'unstop'
          });
        }
      });
    } catch (err) {
      console.error('Unstop scrape error:', err.message);
    }

    // 3. Scrape company career pages
    const companies = db.prepare('SELECT * FROM companies').all();
    for (const company of companies.slice(0, 10)) { // Limit to first 10 to avoid timeout
      try {
        const careerUrl = `https://${company.website}/careers`;
        await page.goto(careerUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });
        const content = await page.content();
        const $ = cheerio.load(content);
        
        // Look for intern/robotics related listings
        const keywords = ['intern', 'robotics', 'engineer', 'embedded', 'software', 'AI', 'machine learning'];
        $('a, li, div, p').each((i, el) => {
          const text = $(el).text().toLowerCase();
          if (keywords.some(kw => text.includes(kw)) && text.length < 200) {
            const link = $(el).find('a').attr('href') || $(el).attr('href');
            results.careerPages.push({
              role_title: $(el).text().trim().substring(0, 100),
              company_name: company.name,
              company_id: company.id,
              location: 'Check listing',
              apply_link: link ? (link.startsWith('http') ? link : `https://${company.website}${link}`) : careerUrl,
              source: 'career_page'
            });
          }
        });
      } catch (err) {
        // Skip — career page not found
      }
    }
  } catch (err) {
    console.error('Scraper error:', err.message);
  } finally {
    if (browser) await browser.close();
  }

  // Store results in database
  const insertListing = db.prepare(`
    INSERT INTO job_listings (company_id, company_name, role_title, location, apply_link, source, is_new)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);

  let totalStored = 0;
  const allResults = [...results.internshala, ...results.unstop, ...results.careerPages];

  for (const listing of allResults) {
    // Try to match with existing company
    let companyId = listing.company_id || null;
    if (!companyId && listing.company_name) {
      const match = db.prepare('SELECT id FROM companies WHERE name LIKE ?').get(`%${listing.company_name}%`);
      if (match) companyId = match.id;
    }

    // Check for duplicates
    const existing = db.prepare(
      'SELECT id FROM job_listings WHERE role_title = ? AND company_name = ? AND source = ?'
    ).get(listing.role_title, listing.company_name, listing.source);

    if (!existing) {
      insertListing.run(
        companyId, listing.company_name || 'Unknown', listing.role_title,
        listing.location, listing.apply_link, listing.source
      );
      totalStored++;
    }
  }

  // Update last scrape time
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('last_scrape', ?)").run(new Date().toISOString());

  return {
    internshala: results.internshala.length,
    unstop: results.unstop.length,
    careerPages: results.careerPages.length,
    totalFound: allResults.length,
    totalStored,
    timestamp: new Date().toISOString()
  };
}
