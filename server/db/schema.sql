CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  website TEXT,
  description TEXT,
  ats_provider TEXT,
  ats_slug TEXT,
  mx_verified BOOLEAN DEFAULT 0,
  mail_provider TEXT,
  apollo_searched BOOLEAN DEFAULT 0,
  listing_found BOOLEAN DEFAULT 0,
  listing_url TEXT,
  listing_role TEXT,
  listing_deadline TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL,
  name TEXT,
  title TEXT,
  email TEXT,
  linkedin_url TEXT,
  confidence_score INTEGER DEFAULT 0,
  verified BOOLEAN DEFAULT 0,
  source TEXT DEFAULT 'manual',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL,
  contact_id INTEGER,
  job_listing_id INTEGER,
  resume_used TEXT,
  email_subject TEXT,
  email_body TEXT,
  sent_at DATETIME,
  status TEXT DEFAULT 'not_started',
  follow_up_date DATE,
  follow_up_count INTEGER DEFAULT 0,
  last_follow_up_at DATETIME,
  notes TEXT,
  last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS job_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER,
  company_name TEXT,
  role_title TEXT,
  location TEXT,
  deadline TEXT,
  apply_link TEXT,
  requirements TEXT,
  employment_type TEXT,
  tags TEXT,
  match_score INTEGER DEFAULT 0,
  source TEXT,
  scraped_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  is_new BOOLEAN DEFAULT 1,
  saved BOOLEAN DEFAULT 0,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  company_id INTEGER,
  contact_email TEXT,
  subject TEXT,
  delivery_method TEXT DEFAULT 'smtp'
);
