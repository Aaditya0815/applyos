import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = process.env.APPLYOS_DB_PATH || path.join(__dirname, '..', '..', 'data', 'applyos.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

if (DB_PATH !== ':memory:') {
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
}

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize base schema
const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
db.exec(schema);

// Safe idempotent column migrations for existing databases
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('companies', 'description', 'TEXT');
ensureColumn('companies', 'ats_provider', 'TEXT');
ensureColumn('companies', 'ats_slug', 'TEXT');
ensureColumn('companies', 'mx_verified', 'BOOLEAN DEFAULT 0');
ensureColumn('companies', 'mail_provider', 'TEXT');

ensureColumn('contacts', 'verified', 'BOOLEAN DEFAULT 0');

ensureColumn('applications', 'job_listing_id', 'INTEGER');
ensureColumn('applications', 'follow_up_count', 'INTEGER DEFAULT 0');
ensureColumn('applications', 'last_follow_up_at', 'DATETIME');

ensureColumn('job_listings', 'employment_type', 'TEXT');
ensureColumn('job_listings', 'tags', 'TEXT');
ensureColumn('job_listings', 'match_score', 'INTEGER DEFAULT 0');
ensureColumn('job_listings', 'saved', 'BOOLEAN DEFAULT 0');

ensureColumn('email_log', 'subject', 'TEXT');
ensureColumn('email_log', 'delivery_method', "TEXT DEFAULT 'smtp'");

export default db;
