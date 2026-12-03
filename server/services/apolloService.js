import axios from 'axios';
import db from '../db/database.js';

const APOLLO_BASE_URL = 'https://api.apollo.io/v1';

const PRIORITY_TITLES = [
  ["Head of Engineering", "VP Engineering", "CTO", "Co-founder", "Founder"],
  ["HR Manager", "Talent Acquisition", "People Operations", "HR Head", "Head of HR"],
  ["Robotics Engineer", "Embedded Engineer", "ML Engineer", "Software Engineer", "Engineering Manager"]
];

export async function searchApolloContacts(companyId) {
  const apiKey = process.env.APOLLO_API_KEY;
  if (!apiKey || apiKey === 'your_key_here') {
    throw new Error('Apollo API key not configured. Set it in Settings.');
  }

  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  const domain = company.website;
  let allContacts = [];

  for (const titleGroup of PRIORITY_TITLES) {
    try {
      const response = await axios.post(`${APOLLO_BASE_URL}/mixed_people/search`, {
        api_key: apiKey,
        q_organization_domains: domain,
        person_titles: titleGroup,
        page: 1,
        per_page: 5
      });

      if (response.data?.people) {
        const people = response.data.people.map(p => ({
          name: `${p.first_name || ''} ${p.last_name || ''}`.trim(),
          title: p.title || '',
          email: p.email || '',
          linkedin_url: p.linkedin_url || '',
          confidence_score: p.email_status === 'verified' ? 95 :
                           p.email_status === 'guessed' ? 60 : 30,
          source: 'apollo'
        })).filter(p => p.email);

        allContacts.push(...people);
      }
    } catch (err) {
      console.error(`Apollo search error for ${company.name} (${titleGroup[0]}):`, err.message);
    }

    if (allContacts.length >= 2) break;
  }

  // Update Apollo credits
  const credits = db.prepare("SELECT value FROM settings WHERE key = 'apollo_credits_used'").get();
  const newCredits = parseInt(credits?.value || '0') + 1;
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('apollo_credits_used', ?)").run(String(newCredits));

  // Mark company as searched
  db.prepare('UPDATE companies SET apollo_searched = 1 WHERE id = ?').run(companyId);

  // Store top 2 contacts
  const insertContact = db.prepare(
    'INSERT INTO contacts (company_id, name, title, email, linkedin_url, confidence_score, source) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );

  const stored = [];
  for (const contact of allContacts.slice(0, 2)) {
    // Check if contact already exists
    const existing = db.prepare('SELECT id FROM contacts WHERE company_id = ? AND email = ?').get(companyId, contact.email);
    if (!existing) {
      const result = insertContact.run(
        companyId, contact.name, contact.title, contact.email,
        contact.linkedin_url, contact.confidence_score, contact.source
      );
      stored.push({ id: result.lastInsertRowid, ...contact });
    }
  }

  return {
    company: company.name,
    contactsFound: allContacts.length,
    contactsStored: stored.length,
    contacts: stored
  };
}

export async function scrapeWebsiteContacts(companyId) {
  // Lazy import puppeteer to avoid startup cost
  const puppeteer = (await import('puppeteer')).default;
  
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  const domain = company.website;
  const emails = new Set();
  const urlsToTry = [
    `https://${domain}/careers`,
    `https://${domain}/about`,
    `https://${domain}/contact`,
    `https://www.${domain}/careers`,
    `https://www.${domain}/about`,
  ];

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    for (const url of urlsToTry) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });
        const content = await page.content();
        const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
        const found = content.match(emailRegex) || [];
        found.forEach(e => emails.add(e.toLowerCase()));
      } catch (e) {
        // Page not found or timeout, skip
      }
    }
  } catch (err) {
    console.error(`Puppeteer error for ${company.name}:`, err.message);
  } finally {
    if (browser) await browser.close();
  }

  // Add common fallback patterns
  const fallbackEmails = [
    `hr@${domain}`,
    `careers@${domain}`,
    `intern@${domain}`,
    `hello@${domain}`,
    `info@${domain}`
  ];

  // Store scraped emails
  const insertContact = db.prepare(
    'INSERT INTO contacts (company_id, name, title, email, confidence_score, source) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const stored = [];
  const allEmails = [...emails, ...fallbackEmails];

  for (const email of allEmails.slice(0, 3)) {
    const existing = db.prepare('SELECT id FROM contacts WHERE company_id = ? AND email = ?').get(companyId, email);
    if (!existing) {
      const isScraped = emails.has(email);
      const result = insertContact.run(
        companyId, null, null, email,
        isScraped ? 40 : 20, 'website_scraped'
      );
      stored.push({ id: result.lastInsertRowid, email, confidence_score: isScraped ? 40 : 20 });
    }
  }

  return {
    company: company.name,
    emailsFound: emails.size,
    fallbacksAdded: Math.max(0, stored.length - emails.size),
    contacts: stored
  };
}
