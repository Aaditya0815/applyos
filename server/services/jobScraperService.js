import axios from 'axios';
import * as cheerio from 'cheerio';
import db from '../db/database.js';
import { getUserProfile } from '../config/userProfile.js';
import { cleanDomain, detectAtsFromHtml } from './apolloService.js';

const HTTP_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/html;q=0.9,*/*;q=0.8'
};

// Core role relevance keywords for Robotics / Edge AI / Embedded / SWE Internships
const HIGH_SIGNAL_TERMS = [
  'intern', 'internship', 'co-op', 'student', 'new grad', 'graduate', 'trainee', 'apprentice',
  'robotics', 'embedded', 'firmware', 'autonomy', 'autonomous', 'perception', 'computer vision',
  'ros', 'ros2', 'jetson', 'drone', 'uav', 'avionics', 'gnc', 'guidance', 'navigation', 'control',
  'mechatronics', 'slam', 'sensor fusion', 'lidar', 'kalman', 'motion planning', 'kinematics',
  'c++', 'python', 'machine learning', 'ml ', 'ai ', 'deep learning', 'tensorrt', 'cuda', 'edge ai'
];

const EXCLUDE_ROLE_TERMS = [
  'senior staff', 'principal', 'director', 'vp ', 'vice president', 'chief ', 'head of ',
  'account executive', 'sales representative', 'recruiter', 'payroll', 'bookkeeper',
  'nurse', 'therapist', 'attorney', 'counsel', 'janitor', 'chef', 'driver', 'warehouse associate'
];

export function computeMatchScore(listing, profile) {
  const hay = `${listing.role_title || ''} ${listing.company_name || ''} ${listing.tags || ''} ${listing.location || ''} ${listing.requirements || ''}`.toLowerCase();
  let score = 20;

  if (/\b(intern|internship|co-op|summer 202[678]|student)\b/.test(hay)) score += 28;
  else if (/\b(junior|entry|graduate|new grad|associate|engineer i)\b/.test(hay)) score += 14;

  const profileKeywords = profile?.targetKeywords || [];
  let hits = 0;
  for (const kw of profileKeywords) {
    const clean = kw.toLowerCase().trim();
    if (clean.length >= 2 && hay.includes(clean)) hits++;
  }
  score += Math.min(38, hits * 9);

  if (/\b(india|bangalore|bengaluru|delhi|noida|gurugram|hyderabad|pune|mumbai|chennai|remote)\b/.test(hay)) {
    score += 12;
  }
  if (/\b(senior|staff|lead|manager|architect)\b/.test(hay) && !/intern/.test(hay)) {
    score -= 22;
  }

  return Math.max(5, Math.min(99, score));
}

function isRelevantEngineeringRole(title, extraText = '') {
  const text = `${title || ''} ${extraText || ''}`.toLowerCase();
  if (!title || title.length < 4 || title.length > 140) return false;
  if (EXCLUDE_ROLE_TERMS.some(bad => text.includes(bad))) return false;
  return HIGH_SIGNAL_TERMS.some(term => text.includes(term));
}

// 1. Direct ATS JSON Feeds (Greenhouse, Lever, Ashby) — zero auth, 100% live real openings
async function fetchAtsBoard(company) {
  const { ats_provider, ats_slug } = company;
  if (!ats_provider || !ats_slug) return [];

  const listings = [];
  try {
    if (ats_provider === 'greenhouse') {
      const res = await axios.get(`https://boards-api.greenhouse.io/v1/boards/${ats_slug}/jobs`, {
        headers: HTTP_HEADERS, timeout: 9000
      });
      const jobs = res.data?.jobs || [];
      for (const j of jobs) {
        const title = j.title || '';
        const dept = (j.departments || []).map(d => d.name).join(', ');
        if (!isRelevantEngineeringRole(title, dept)) continue;
        // Prioritize internships & robotics/autonomy/embedded roles (cap per company so feed stays balanced)
        listings.push({
          company_id: company.id,
          company_name: company.name,
          role_title: title,
          location: j.location?.name || 'Check listing',
          apply_link: j.absolute_url || '',
          employment_type: /intern/i.test(title) ? 'Internship' : 'Full-Time / Engineering',
          tags: [company.category, 'greenhouse', dept].filter(Boolean).join(', '),
          source: 'greenhouse'
        });
      }
    } else if (ats_provider === 'lever') {
      const res = await axios.get(`https://api.lever.co/v0/postings/${ats_slug}?mode=json`, {
        headers: HTTP_HEADERS, timeout: 9000
      });
      const jobs = Array.isArray(res.data) ? res.data : [];
      for (const j of jobs) {
        const title = j.text || '';
        const team = j.categories?.team || j.categories?.department || '';
        if (!isRelevantEngineeringRole(title, team)) continue;
        listings.push({
          company_id: company.id,
          company_name: company.name,
          role_title: title,
          location: j.categories?.location || 'Check listing',
          apply_link: j.hostedUrl || j.applyUrl || '',
          employment_type: j.categories?.commitment || (/intern/i.test(title) ? 'Internship' : 'Engineering'),
          tags: [company.category, 'lever', team].filter(Boolean).join(', '),
          source: 'lever'
        });
      }
    } else if (ats_provider === 'ashby') {
      const res = await axios.get(`https://api.ashbyhq.com/posting-api/job-board/${ats_slug}`, {
        headers: HTTP_HEADERS, timeout: 9000
      });
      const jobs = res.data?.jobs || [];
      for (const j of jobs) {
        const title = j.title || '';
        const dept = j.department || j.team || '';
        if (!isRelevantEngineeringRole(title, dept)) continue;
        listings.push({
          company_id: company.id,
          company_name: company.name,
          role_title: title,
          location: j.location || (j.isRemote ? 'Remote' : 'Check listing'),
          apply_link: j.jobUrl || j.applyUrl || '',
          employment_type: j.employmentType || (/intern/i.test(title) ? 'Internship' : 'Engineering'),
          tags: [company.category, 'ashby', dept].filter(Boolean).join(', '),
          source: 'ashby'
        });
      }
    }
  } catch (err) {
    console.error(`ATS fetch failed for ${company.name} (${ats_provider}/${ats_slug}):`, err.message);
  }

  // Keep highest-signal listings per company (internships first, then robotics/embedded/AI)
  return listings
    .sort((a, b) => (/intern/i.test(b.role_title) ? 1 : 0) - (/intern/i.test(a.role_title) ? 1 : 0))
    .slice(0, 8);
}

// 2. SimplifyJobs Curated Engineering Internships JSON (GitHub Open Source Feed)
async function fetchSimplifyInternships() {
  const urls = [
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json',
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json'
  ];

  for (const url of urls) {
    try {
      const res = await axios.get(url, { headers: HTTP_HEADERS, timeout: 10000 });
      const raw = Array.isArray(res.data) ? res.data : [];
      const active = raw.filter(item =>
        item && item.active !== false && item.is_visible !== false && item.url &&
        isRelevantEngineeringRole(item.title, (item.terms || []).join(' '))
      );

      // Sort newest first & take top 40 relevant robotics/AI/hardware/SWE internships
      active.sort((a, b) => (b.date_updated || b.date_posted || 0) - (a.date_updated || a.date_posted || 0));

      const prioritized = [
        ...active.filter(i => /robot|embed|drone|uav|hardware|vision|autonom|firmware|c\+\+|ml|ai/i.test(`${i.title} ${i.company_name}`)).slice(0, 25),
        ...active.filter(i => !/robot|embed|drone|uav|hardware|vision|autonom|firmware|c\+\+|ml|ai/i.test(`${i.title} ${i.company_name}`)).slice(0, 15)
      ];

      return prioritized.map(item => ({
        company_name: item.company_name || 'Unknown',
        role_title: item.title || 'Engineering Intern',
        location: Array.isArray(item.locations) ? item.locations.slice(0, 2).join(', ') : (item.locations || 'Check listing'),
        apply_link: item.url,
        employment_type: 'Internship',
        tags: ['internship', ...(item.terms || []).slice(0, 2), item.category || ''].filter(Boolean).join(', '),
        source: 'simplify_github'
      }));
    } catch {
      // Try next year's list
    }
  }
  return [];
}

// 3. Remotive Public JSON API (Remote Tech & AI/ML Jobs)
async function fetchRemotiveJobs() {
  try {
    const res = await axios.get('https://remotive.com/api/remote-jobs?limit=60', {
      headers: HTTP_HEADERS, timeout: 9000
    });
    const jobs = res.data?.jobs || [];
    return jobs
      .filter(j => isRelevantEngineeringRole(j.title, `${j.category || ''} ${(j.tags || []).join(' ')}`))
      .slice(0, 15)
      .map(j => ({
        company_name: j.company_name || 'Unknown',
        role_title: j.title,
        location: j.candidate_required_location || 'Remote',
        apply_link: j.url || '',
        employment_type: j.job_type || 'Remote',
        tags: (j.tags || []).slice(0, 4).join(', '),
        source: 'remotive'
      }));
  } catch (err) {
    console.error('Remotive fetch failed:', err.message);
    return [];
  }
}

// 4. Arbeitnow Public JSON API (Engineering / AI / Robotics)
async function fetchArbeitnowJobs() {
  try {
    const res = await axios.get('https://www.arbeitnow.com/api/job-board-api', {
      headers: HTTP_HEADERS, timeout: 9000
    });
    const jobs = res.data?.data || [];
    return jobs
      .filter(j => isRelevantEngineeringRole(j.title, (j.tags || []).join(' ')))
      .slice(0, 15)
      .map(j => ({
        company_name: j.company_name || 'Unknown',
        role_title: j.title,
        location: j.remote ? `Remote · ${j.location || ''}` : (j.location || 'Europe/Remote'),
        apply_link: j.url || '',
        employment_type: (j.job_types || [])[0] || 'Engineering',
        tags: (j.tags || []).slice(0, 4).join(', '),
        source: 'arbeitnow'
      }));
  } catch (err) {
    console.error('Arbeitnow fetch failed:', err.message);
    return [];
  }
}

// 5. Smart Indian Company Career Page Scanner (HTTP + Cheerio — strict job links only, NO nav junk!)
async function scanCompanyCareerPages(companies) {
  const results = [];
  const targets = companies.filter(c => !c.ats_provider && c.website).slice(0, 14);

  const scanOne = async (company) => {
    const domain = cleanDomain(company.website);
    if (!domain) return;
    const careerUrls = [`https://${domain}/careers`, `https://${domain}/jobs`];

    for (const url of careerUrls) {
      try {
        const res = await axios.get(url, {
          headers: HTTP_HEADERS,
          timeout: 6000,
          maxRedirects: 3,
          validateStatus: s => s >= 200 && s < 400
        });
        if (typeof res.data !== 'string') continue;

        // Auto-discover embedded ATS board!
        const ats = detectAtsFromHtml(res.data);
        if (ats) {
          db.prepare('UPDATE companies SET ats_provider = ?, ats_slug = ? WHERE id = ?')
            .run(ats.provider, ats.slug, company.id);
          const atsJobs = await fetchAtsBoard({ ...company, ats_provider: ats.provider, ats_slug: ats.slug });
          results.push(...atsJobs);
          return;
        }

        const $ = cheerio.load(res.data);
        $('nav, header, footer, script, style').remove();

        const seenTitles = new Set();
        $('a[href]').each((_, el) => {
          const href = ($(el).attr('href') || '').trim();
          const text = $(el).text().replace(/\s+/g, ' ').trim();
          if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:')) return;
          if (text.length < 8 || text.length > 90) return;

          const hrefLower = href.toLowerCase();
          const looksLikeJobUrl = /\/(job|jobs|career|careers|opening|openings|position|positions|apply|intern|role|vacancy)/i.test(hrefLower) ||
            /(greenhouse|lever|ashby|workable|zohorecruit|darwinbox|keka|bamboohr|smartrecruiters|myworkdayjobs)/i.test(hrefLower);

          if (looksLikeJobUrl && isRelevantEngineeringRole(text) && !seenTitles.has(text.toLowerCase())) {
            seenTitles.add(text.toLowerCase());
            const fullUrl = href.startsWith('http') ? href : `https://${domain}${href.startsWith('/') ? '' : '/'}${href}`;
            results.push({
              company_id: company.id,
              company_name: company.name,
              role_title: text,
              location: 'India / Check listing',
              apply_link: fullUrl,
              employment_type: /intern/i.test(text) ? 'Internship' : 'Engineering',
              tags: `${company.category}, career_page`,
              source: 'career_page'
            });
          }
        });
        if (seenTitles.size > 0) return;
      } catch {
        // Career page unavailable
      }
    }
  };

  // Run in parallel batches of 5 for speed
  for (let i = 0; i < targets.length; i += 5) {
    await Promise.allSettled(targets.slice(i, i + 5).map(scanOne));
  }

  return results.slice(0, 30);
}

export async function scrapeJobs(options = {}) {
  const { onProgress, sources = ['ats', 'simplify', 'remotive', 'arbeitnow', 'career_pages'] } = options;
  const profile = getUserProfile();
  const companies = db.prepare('SELECT * FROM companies').all();
  const bySource = { ats: 0, simplify_github: 0, remotive: 0, arbeitnow: 0, career_page: 0 };
  const allResults = [];

  const report = (stage, percent) => {
    if (typeof onProgress === 'function') onProgress({ stage, percent });
  };

  // 1. Direct ATS JSON boards (parallel)
  if (sources.includes('ats')) {
    report('Fetching live Greenhouse, Lever & Ashby job boards...', 20);
    const atsCompanies = companies.filter(c => c.ats_provider && c.ats_slug);
    const atsBatches = await Promise.allSettled(atsCompanies.map(fetchAtsBoard));
    for (const r of atsBatches) {
      if (r.status === 'fulfilled' && r.value.length > 0) {
        allResults.push(...r.value);
        bySource.ats += r.value.length;
      }
    }
  }

  // 2. Public Internship & Remote Engineering JSON APIs (parallel)
  report('Pulling SimplifyJobs internships, Remotive & Arbeitnow feeds...', 55);
  const publicPromises = [];
  if (sources.includes('simplify')) publicPromises.push(fetchSimplifyInternships().then(r => { bySource.simplify_github = r.length; return r; }));
  if (sources.includes('remotive')) publicPromises.push(fetchRemotiveJobs().then(r => { bySource.remotive = r.length; return r; }));
  if (sources.includes('arbeitnow')) publicPromises.push(fetchArbeitnowJobs().then(r => { bySource.arbeitnow = r.length; return r; }));

  const publicRes = await Promise.allSettled(publicPromises);
  for (const r of publicRes) {
    if (r.status === 'fulfilled') allResults.push(...r.value);
  }

  // 3. Smart career page scanning
  if (sources.includes('career_pages')) {
    report('Scanning Indian robotics & drone company career pages...', 80);
    const careerListings = await scanCompanyCareerPages(companies);
    bySource.career_page = careerListings.length;
    allResults.push(...careerListings);
  }

  report('Scoring relevance & saving listings...', 92);

  // Store & deduplicate inside a SQLite transaction
  const insertListing = db.prepare(`
    INSERT INTO job_listings
      (company_id, company_name, role_title, location, apply_link, employment_type, tags, match_score, source, is_new)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const updateCompanyListing = db.prepare(`
    UPDATE companies SET listing_found = 1, listing_role = ?, listing_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `);

  let totalStored = 0;

  const saveTx = db.transaction(() => {
    for (const listing of allResults) {
      if (!listing.role_title) continue;

      let companyId = listing.company_id || null;
      if (!companyId && listing.company_name) {
        const match = db.prepare('SELECT id FROM companies WHERE lower(name) LIKE ? LIMIT 1')
          .get(`%${listing.company_name.toLowerCase()}%`);
        if (match) companyId = match.id;
      }

      const existing = db.prepare(
        'SELECT id FROM job_listings WHERE lower(role_title) = ? AND lower(company_name) = ? AND source = ?'
      ).get(listing.role_title.toLowerCase(), (listing.company_name || 'Unknown').toLowerCase(), listing.source);

      if (!existing) {
        const matchScore = computeMatchScore(listing, profile);
        insertListing.run(
          companyId,
          listing.company_name || 'Unknown',
          listing.role_title,
          listing.location || 'Check listing',
          listing.apply_link || '',
          listing.employment_type || 'Engineering',
          listing.tags || '',
          matchScore,
          listing.source
        );
        totalStored++;

        if (companyId) {
          updateCompanyListing.run(listing.role_title, listing.apply_link || '', companyId);
        }
      }
    }
  });

  saveTx();

  const now = new Date().toISOString();
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('last_scrape', ?)").run(now);

  report('Complete', 100);

  return {
    ...bySource,
    totalFound: allResults.length,
    totalStored,
    timestamp: now
  };
}
