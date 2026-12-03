import { Router } from 'express';
import db from '../db/database.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const router = Router();

// GET /api/settings — Get all settings
router.get('/', (req, res) => {
  try {
    const settings = db.prepare('SELECT * FROM settings').all();
    const result = {};
    settings.forEach(s => { result[s.key] = s.value; });

    // Read .env for API keys (masked)
    const envPath = path.join(__dirname, '..', '..', '.env');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
      result.apollo_api_key = process.env.APOLLO_API_KEY ? maskKey(process.env.APOLLO_API_KEY) : '';
      result.anthropic_api_key = process.env.ANTHROPIC_API_KEY ? maskKey(process.env.ANTHROPIC_API_KEY) : '';
      result.gmail_connected = !!(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_REFRESH_TOKEN);
      result.has_apollo_key = process.env.APOLLO_API_KEY && process.env.APOLLO_API_KEY !== 'your_key_here';
      result.has_anthropic_key = process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'your_key_here';
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/settings — Update settings
router.put('/', (req, res) => {
  try {
    const { daily_email_limit, apollo_api_key, anthropic_api_key, gmail_client_id, gmail_client_secret } = req.body;

    // Update DB settings
    const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    
    if (daily_email_limit !== undefined) {
      upsert.run('daily_email_limit', String(Math.min(20, Math.max(1, parseInt(daily_email_limit)))));
    }

    // Update .env file for API keys
    const envPath = path.join(__dirname, '..', '..', '.env');
    let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';

    if (apollo_api_key) envContent = updateEnvVar(envContent, 'APOLLO_API_KEY', apollo_api_key);
    if (anthropic_api_key) envContent = updateEnvVar(envContent, 'ANTHROPIC_API_KEY', anthropic_api_key);
    if (gmail_client_id) envContent = updateEnvVar(envContent, 'GMAIL_CLIENT_ID', gmail_client_id);
    if (gmail_client_secret) envContent = updateEnvVar(envContent, 'GMAIL_CLIENT_SECRET', gmail_client_secret);

    fs.writeFileSync(envPath, envContent);
    
    // Reload env
    dotenv.config({ path: envPath, override: true });

    res.json({ success: true, message: 'Settings updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function maskKey(key) {
  if (!key || key === 'your_key_here') return '';
  if (key.length <= 8) return '****';
  return key.substring(0, 4) + '****' + key.substring(key.length - 4);
}

function updateEnvVar(content, key, value) {
  const regex = new RegExp(`^${key}=.*$`, 'm');
  if (regex.test(content)) {
    return content.replace(regex, `${key}=${value}`);
  }
  return content + `\n${key}=${value}`;
}

export default router;
