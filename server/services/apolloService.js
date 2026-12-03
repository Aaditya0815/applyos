import axios from 'axios';
import * as cheerio from 'cheerio';
import dns from 'dns/promises';
import db from '../db/database.js';

const APOLLO_BASE_URL = 'https://api.apollo.io/api/v1';

const PRIORITY_TITLES = [
  ["Head of Engineering", "VP Engineering", "CTO", "Co-founder", "Founder"],
  ["HR Manager", "Talent Acquisition", "People Operations", "HR Head", "Recruiter"],
  ["Robotics Engineer", "Embedded Engineer", "ML Engineer", "Engineering Manager"]
];

const BLOCKED_EMAIL_FRAGMENTS = [
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.css', '.js', '.woff', '.pdf',
  'wixpress.com', 'sentry.io', 'example.com', 'yourdomain', 'domain.com', 'email.com',
  'schema.org', 'w3.org', 'openxmlformats', 'cloudflare', 'google-analytics', 'gravatar.com',
  'noreply@', 'no-reply@', 'donotreply@', 'mailer-daemon@', 'postmaster@', 'abuse@',
  'dmca@', 'privacy@', 'legal@', 'unsubscribe@', 'webpack', 'babel@', 'react@', 'bootstrap@'
];

const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]{2,64}@[a-zA-Z0-9.-]{2,253}\.[a-zA-Z]{2,12}\b/g;
const OBFUSCATED_EMAIL_REGEX = /\b([a-zA-Z0-9._%+-]{2,64})\s*(?:\[at\]|\(at\)|\sat\s)\s*([a-zA-Z0-9.-]{2,253})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-zA-Z]{2,10})\b/gi;

const HTTP_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9'
};

export function cleanDomain(website) {
  if (!website) return '';
  return website
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .toLowerCase();
}

export function isValidContactEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const lower = email.trim().toLowerCase();
  if (lower.length < 6 || lower.length > 120) return false;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(lower)) return false;
  for (const bad of BLOCKED_EMAIL_FRAGMENTS) {
    if (lower.includes(bad)) return false;
  }
  return true;
}

export async function verifyDomainMx(domain) {
  const clean = cleanDomain(domain);
  if (!clean) return { hasMx: false, mailProvider: null, records: [] };
  try {
    const records = await dns.resolveMx(clean);
    if (!records || records.length === 0) {
      return { hasMx: false, mailProvider: null, records: [] };
    }
    const exchanges = records.map(r => (r.exchange || '').toLowerCase()).join(' ');
    let mailProvider = 'Custom Mail Server';
    if (exchanges.includes('google.com') || exchanges.includes('googlemail.com') || exchanges.includes('aspmx.l.google')) {
      mailProvider = 'Google Workspace';
    } else if (exchanges.includes('outlook.com') || exchanges.includes('protection.outlook.com') || exchanges.includes('microsoft')) {
      mailProvider = 'Microsoft 365';
    } else if (exchanges.includes('zoho')) {
      mailProvider = 'Zoho Mail';
    } else if (exchanges.includes('protonmail')) {
      mailProvider = 'Proton Mail';
    } else if (exchanges.includes('secureserver.net')) {
      mailProvider = 'GoDaddy';
    } else if (exchanges.includes('mimecast') || exchanges.includes('pphosted')) {
      mailProvider = 'Enterprise Relay';
    }
    return { hasMx: true, mailProvider, records: records.slice(0, 3).map(r => r.exchange) };
  } catch {
    return { hasMx: false, mailProvider: null, records: [] };
  }
}

export function detectAtsFromHtml(html) {
  const patterns = [
    { provider: 'greenhouse', regex: /boards(?:-api)?\.greenhouse\.io\/(?:v1\/boards\/)?([a-zA-Z0-9_-]+)/i },
    { provider: 'greenhouse', regex: /job-boards\.greenhouse\.io\/([a-zA-Z0-9_-]+)/i },
    { provider: 'lever', regex: /jobs\.lever\.co\/([a-zA-Z0-9_-]+)/i },
    { provider: 'ashby', regex: /jobs\.ashbyhq\.com\/([a-zA-Z0-9_-]+)/i }
  ];
  for (const { provider, regex } of patterns) {
    const match = html.match(regex);
    if (match?.[1] && !['embed', 'v1', 'api'].includes(match[1].toLowerCase())) {
      return { provider, slug: match[1] };
    }
  }
  return null;
}

function scoreWebsiteEmail(email, domain, hasMx) {
  const lower = email.toLowerCase();
  const [localPart, emailDomain] = lower.split('@');
  let score = hasMx ? 65 : 45;
  if (emailDomain === domain || emailDomain.endsWith('.' + domain)) score += 15;
  if (/^(careers|jobs|hr|talent|hiring|intern|internships|recruiting|recruitment|people)$/.test(localPart)) {
    score += 12;
  } else if (/^(info|hello|contact|support|sales|admin)$/.test(localPart)) {
    score -= 10;
  }
  return Math.max(25, Math.min(92, score));
}

function inferRoleTitleFromEmail(email) {
  const local = email.split('@')[0].toLowerCase();
  if (/career|job|hiring|recruit/.test(local)) return 'Careers / Hiring Team';
  if (/^hr$|talent|people/.test(local)) return 'HR / Talent Acquisition';
  if (/intern/.test(local)) return 'Internship Coordinator';
  if (/founder|ceo|cto/.test(local)) return 'Leadership';
  if (/info|hello|contact/.test(local)) return 'General Inquiries';
  return 'Company Contact';
}

// Modern Apollo.io v1 API (X-Api-Key header + mixed_people/api_search + bulk_match)
export async function searchApolloContacts(companyId) {
  const apiKey = process.env.APOLLO_API_KEY;
  if (!apiKey || apiKey === 'your_key_here') {
    throw new Error('Apollo API key not configured');
  }

  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  const domain = cleanDomain(company.website);
  if (!domain) throw new Error('Company has no website domain');

  const headers = {
    'X-Api-Key': apiKey,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache'
  };

  let candidatePeople = [];
  for (const titleGroup of PRIORITY_TITLES) {
    try {
      const response = await axios.post(
        `${APOLLO_BASE_URL}/mixed_people/api_search`,
        {
          q_organization_domains_list: [domain],
          person_titles: titleGroup,
          page: 1,
          per_page: 5
        },
        { headers, timeout: 10000 }
      );

      const people = response.data?.people || [];
      if (people.length > 0) {
        candidatePeople.push(...people);
      }
    } catch (err) {
      const status = err.response?.status;
      console.error(`Apollo api_search error for ${company.name} (${status || err.message})`);
      if (status === 401 || status === 403) {
        throw new Error(`Apollo API key rejected (HTTP ${status})`);
      }
    }
    if (candidatePeople.length >= 3) break;
  }

  // Enrich top matches via people/bulk_match to reveal emails when needed
  let enriched = [];
  const needEnrichIds = candidatePeople.filter(p => !p.email && p.id).slice(0, 3).map(p => ({ id: p.id }));
  if (needEnrichIds.length > 0) {
    try {
      const matchRes = await axios.post(
        `${APOLLO_BASE_URL}/people/bulk_match`,
        { details: needEnrichIds, reveal_personal_emails: false },
        { headers, timeout: 10000 }
      );
      enriched = matchRes.data?.matches || [];
    } catch (err) {
      console.error(`Apollo bulk_match warning for ${company.name}:`, err.message);
    }
  }

  const combined = [...enriched, ...candidatePeople]
    .filter(p => p && isValidContactEmail(p.email))
    .map(p => ({
      name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.name || '',
      title: p.title || '',
      email: p.email.toLowerCase(),
      linkedin_url: p.linkedin_url || '',
      confidence_score: p.email_status === 'verified' ? 95 : p.email_status === 'guessed' ? 65 : 50,
      verified: p.email_status === 'verified' ? 1 : 0,
      source: 'apollo'
    }));

  // Update Apollo credits counter
  const credits = db.prepare("SELECT value FROM settings WHERE key = 'apollo_credits_used'").get();
  const newCredits = parseInt(credits?.value || '0', 10) + Math.max(1, needEnrichIds.length);
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('apollo_credits_used', ?)").run(String(newCredits));

  const stored = storeContacts(companyId, combined.slice(0, 3));
  db.prepare('UPDATE companies SET apollo_searched = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(companyId);

  return {
    company: company.name,
    contactsFound: combined.length,
    contactsStored: stored.length,
    contacts: stored,
    method: 'apollo'
  };
}

// Optional Hunter.io Domain Search (Free tier: 25 searches/month)
export async function searchHunterContacts(companyId) {
  const apiKey = process.env.HUNTER_API_KEY;
  if (!apiKey || apiKey === 'your_key_here') return null;

  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) return null;
  const domain = cleanDomain(company.website);
  if (!domain) return null;

  const res = await axios.get('https://api.hunter.io/v2/domain-search', {
    params: { domain, api_key: apiKey, limit: 10 },
    timeout: 10000
  });

  const emails = res.data?.data?.emails || [];
  const rolePriority = (pos = '', dept = '') => {
    const t = `${pos} ${dept}`.toLowerCase();
    if (/r&d|research|robotics|embedded|autonom|engineering|cto|vp eng|head of eng|founder|co-founder/.test(t)) return 3;
    if (/hr|human resource|talent|recruit|people|campus|intern/.test(t)) return 2;
    if (/sales|marketing|account|business dev/.test(t)) return 0;
    return 1;
  };

  const parsed = emails
    .filter(e => isValidContactEmail(e.value))
    .map(e => ({
      name: `${e.first_name || ''} ${e.last_name || ''}`.trim(),
      title: e.position || e.department || 'Team Member',
      email: e.value.toLowerCase(),
      linkedin_url: e.linkedin || '',
      confidence_score: Math.min(95, e.confidence || 70),
      verified: (e.verification?.status === 'valid' || e.confidence >= 85) ? 1 : 0,
      source: 'hunter',
      _prio: rolePriority(e.position, e.department)
    }))
    .sort((a, b) => (b._prio - a._prio) || (b.confidence_score - a.confidence_score))
    .map(({ _prio, ...rest }) => rest);

  const stored = storeContacts(companyId, parsed.slice(0, 3));
  return { contactsFound: parsed.length, contactsStored: stored.length, contacts: stored, method: 'hunter' };
}

// Fast Zero-Puppeteer HTTP + Cheerio Website Intelligence & DNS MX Verification
export async function scrapeWebsiteContacts(companyId) {
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  const domain = cleanDomain(company.website);
  if (!domain) {
    db.prepare('UPDATE companies SET apollo_searched = 1 WHERE id = ?').run(companyId);
    return { company: company.name, emailsFound: 0, contactsStored: 0, contacts: [], hasMx: false };
  }

  // 1. Verify DNS MX records in parallel with page fetches
  const mxPromise = verifyDomainMx(domain);

  const candidatePaths = ['', '/careers', '/contact', '/contact-us', '/about', '/about-us', '/team'];
  const foundEmails = new Map(); // email -> { source, title, linkedin }
  let detectedDescription = null;
  let detectedAts = null;
  let detectedLinkedin = null;
  let pagesReached = 0;

  const fetchOne = async (suffix) => {
    const url = `https://${domain}${suffix}`;
    try {
      const res = await axios.get(url, {
        headers: HTTP_HEADERS,
        timeout: 6500,
        maxRedirects: 4,
        validateStatus: s => s >= 200 && s < 400
      });
      if (typeof res.data !== 'string') return;
      pagesReached++;
      const html = res.data;
      const $ = cheerio.load(html);

      if (!detectedDescription && suffix === '') {
        const metaDesc = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content');
        if (metaDesc && metaDesc.trim().length > 20) {
          detectedDescription = metaDesc.trim().substring(0, 260);
        }
      }

      if (!detectedAts) {
        detectedAts = detectAtsFromHtml(html);
      }

      // Extract mailto: links (highest reliability)
      $('a[href^="mailto:"]').each((_, el) => {
        const raw = ($(el).attr('href') || '').replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase();
        if (isValidContactEmail(raw)) {
          foundEmails.set(raw, { source: 'website_mailto', title: inferRoleTitleFromEmail(raw) });
        }
      });

      // Extract company LinkedIn link if present
      if (!detectedLinkedin) {
        $('a[href*="linkedin.com/company/"]').each((_, el) => {
          const href = $(el).attr('href');
          if (href && !detectedLinkedin) detectedLinkedin = href;
        });
      }

      // Extract JSON-LD structured contact emails
      $('script[type="application/ld+json"]').each((_, el) => {
        const txt = $(el).text();
        const matches = txt.match(EMAIL_REGEX) || [];
        for (const m of matches) {
          const clean = m.toLowerCase();
          if (isValidContactEmail(clean) && !foundEmails.has(clean)) {
            foundEmails.set(clean, { source: 'website_jsonld', title: inferRoleTitleFromEmail(clean) });
          }
        }
      });

      // Extract visible text emails (strip scripts/styles first to avoid code artifacts)
      $('script, style, noscript, svg').remove();
      const bodyText = $('body').text();
      const textMatches = bodyText.match(EMAIL_REGEX) || [];
      for (const m of textMatches) {
        const clean = m.toLowerCase();
        if (isValidContactEmail(clean) && !foundEmails.has(clean)) {
          foundEmails.set(clean, { source: 'website_scraped', title: inferRoleTitleFromEmail(clean) });
        }
      }

      // Extract obfuscated "hr [at] company [dot] com"
      let obf;
      OBFUSCATED_EMAIL_REGEX.lastIndex = 0;
      while ((obf = OBFUSCATED_EMAIL_REGEX.exec(bodyText)) !== null) {
        const reconstructed = `${obf[1]}@${obf[2]}.${obf[3]}`.toLowerCase();
        if (isValidContactEmail(reconstructed) && !foundEmails.has(reconstructed)) {
          foundEmails.set(reconstructed, { source: 'website_scraped', title: inferRoleTitleFromEmail(reconstructed) });
        }
      }
    } catch {
      // Page unavailable / timeout — skip silently
    }
  };

  // Run home + key pages concurrently (fast: ~2-6s total per company!)
  await Promise.allSettled(candidatePaths.map(fetchOne));
  const mx = await mxPromise;

  // Update company intelligence metadata
  db.prepare(`
    UPDATE companies
    SET apollo_searched = 1,
        mx_verified = ?,
        mail_provider = ?,
        description = COALESCE(description, ?),
        ats_provider = COALESCE(ats_provider, ?),
        ats_slug = COALESCE(ats_slug, ?),
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    mx.hasMx ? 1 : 0,
    mx.mailProvider,
    detectedDescription,
    detectedAts?.provider || null,
    detectedAts?.slug || null,
    companyId
  );

  // Build ranked contact list
  const ranked = [...foundEmails.entries()]
    .map(([email, meta]) => ({
      name: null,
      title: meta.title,
      email,
      linkedin_url: detectedLinkedin || '',
      confidence_score: scoreWebsiteEmail(email, domain, mx.hasMx),
      verified: mx.hasMx ? 1 : 0,
      source: meta.source
    }))
    .sort((a, b) => b.confidence_score - a.confidence_score);

  // If no direct emails found on site, ONLY add MX-verified role contacts if domain actually accepts email
  let fallbacksAdded = 0;
  if (ranked.length === 0 && mx.hasMx) {
    ranked.push(
      {
        name: null,
        title: 'Careers / Recruiting (MX Verified Domain)',
        email: `careers@${domain}`,
        linkedin_url: detectedLinkedin || '',
        confidence_score: 38,
        verified: 0,
        source: 'mx_inferred'
      },
      {
        name: null,
        title: 'HR / Talent (MX Verified Domain)',
        email: `hr@${domain}`,
        linkedin_url: detectedLinkedin || '',
        confidence_score: 35,
        verified: 0,
        source: 'mx_inferred'
      }
    );
    fallbacksAdded = 2;
  }

  const stored = storeContacts(companyId, ranked.slice(0, 4));

  return {
    company: company.name,
    domain,
    pagesReached,
    hasMx: mx.hasMx,
    mailProvider: mx.mailProvider,
    detectedAts,
    emailsFound: foundEmails.size,
    fallbacksAdded,
    contactsStored: stored.length,
    contacts: stored,
    method: foundEmails.size > 0 ? 'website_crawl' : mx.hasMx ? 'mx_inferred' : 'none'
  };
}

// Unified Contact Intelligence Orchestrator: Apollo -> Hunter -> Fast Website Crawl + DNS MX
export async function mineCompanyContacts(companyId) {
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  const notes = [];
  let totalStored = 0;
  let storedContacts = [];

  // 1. Try Apollo if key is configured
  if (process.env.APOLLO_API_KEY && process.env.APOLLO_API_KEY !== 'your_key_here') {
    try {
      const apollo = await searchApolloContacts(companyId);
      totalStored += apollo.contactsStored;
      storedContacts.push(...apollo.contacts);
      notes.push(`Apollo: ${apollo.contactsFound} found`);
    } catch (err) {
      notes.push(`Apollo skipped (${err.message})`);
    }
  }

  // 2. Try Hunter.io if key is configured and we still need contacts
  if (storedContacts.length < 2 && process.env.HUNTER_API_KEY && process.env.HUNTER_API_KEY !== 'your_key_here') {
    try {
      const hunter = await searchHunterContacts(companyId);
      if (hunter) {
        totalStored += hunter.contactsStored;
        storedContacts.push(...hunter.contacts);
        notes.push(`Hunter: ${hunter.contactsFound} found`);
      }
    } catch (err) {
      notes.push(`Hunter skipped (${err.message})`);
    }
  }

  // 3. Always run fast website intelligence + DNS MX check if < 2 contacts found
  let webResult = null;
  if (storedContacts.length < 2) {
    webResult = await scrapeWebsiteContacts(companyId);
    totalStored += webResult.contactsStored;
    storedContacts.push(...webResult.contacts);
    notes.push(
      `Web crawl: ${webResult.emailsFound} direct email(s), MX ${webResult.hasMx ? `verified (${webResult.mailProvider})` : 'not found'}`
    );
  }

  return {
    company: company.name,
    companyId,
    contactsStored: totalStored,
    contacts: storedContacts,
    hasMx: webResult?.hasMx ?? Boolean(company.mx_verified),
    mailProvider: webResult?.mailProvider ?? company.mail_provider,
    detectedAts: webResult?.detectedAts ?? null,
    summary: notes.join(' · ')
  };
}

function storeContacts(companyId, contacts) {
  const insertContact = db.prepare(
    'INSERT INTO contacts (company_id, name, title, email, linkedin_url, confidence_score, verified, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const stored = [];
  for (const contact of contacts) {
    if (!contact?.email) continue;
    const email = contact.email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM contacts WHERE company_id = ? AND lower(email) = ?').get(companyId, email);
    if (!existing) {
      const result = insertContact.run(
        companyId,
        contact.name || null,
        contact.title || null,
        email,
        contact.linkedin_url || null,
        contact.confidence_score || 0,
        contact.verified ? 1 : 0,
        contact.source || 'manual'
      );
      stored.push({ id: result.lastInsertRowid, ...contact, email });
    }
  }
  return stored;
}
