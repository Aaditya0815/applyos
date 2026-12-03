import { Router } from 'express';
import multer from 'multer';
import db from '../db/database.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getUserProfile, saveUserProfile } from '../config/userProfile.js';
import { getActiveAIProvider, testAIConnection } from '../services/emailWriter.js';
import { getDeliveryStatus, verifySmtpConnection, RESUME_DIR } from '../services/gmailService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const router = Router();

// Ensure resume directory exists
if (!fs.existsSync(RESUME_DIR)) {
  fs.mkdirSync(RESUME_DIR, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, RESUME_DIR),
    filename: (_, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, safe.endsWith('.pdf') ? safe : `${safe}.pdf`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are supported'));
    }
  }
});

const hasRealValue = (v) => Boolean(v && !['your_key_here', 'your_google_oauth_client_id', 'your_google_oauth_secret', 'generated_after_oauth_flow', 'your_app_password_here'].includes(v));

// GET /api/settings — Get all settings, provider statuses & resume list
router.get('/', (req, res) => {
  try {
    const settings = db.prepare('SELECT * FROM settings').all();
    const result = {};
    settings.forEach(s => {
      if (s.key !== 'user_profile_json') result[s.key] = s.value;
    });

    const envPath = path.join(__dirname, '..', '..', '.env');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }

    result.has_apollo_key = hasRealValue(process.env.APOLLO_API_KEY);
    result.has_hunter_key = hasRealValue(process.env.HUNTER_API_KEY);
    result.has_anthropic_key = hasRealValue(process.env.ANTHROPIC_API_KEY);
    result.has_gemini_key = hasRealValue(process.env.GEMINI_API_KEY);
    result.has_groq_key = hasRealValue(process.env.GROQ_API_KEY);
    result.has_openai_key = hasRealValue(process.env.OPENAI_API_KEY);
    result.ollama_base_url = process.env.OLLAMA_BASE_URL || '';
    result.openai_base_url = process.env.OPENAI_BASE_URL || '';

    result.active_ai = getActiveAIProvider();
    result.delivery = getDeliveryStatus();
    result.gmail_connected = result.delivery.connected;
    result.profile = getUserProfile();
    result.resumes = listResumeFiles();

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/settings — Update settings & env keys
router.put('/', (req, res) => {
  try {
    const {
      daily_email_limit,
      ai_provider,
      ai_model,
      apollo_api_key,
      hunter_api_key,
      anthropic_api_key,
      gemini_api_key,
      groq_api_key,
      openai_api_key,
      openai_base_url,
      ollama_base_url,
      smtp_host,
      smtp_port,
      smtp_user,
      smtp_pass,
      gmail_client_id,
      gmail_client_secret
    } = req.body;

    const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    if (daily_email_limit !== undefined) {
      upsert.run('daily_email_limit', String(Math.min(50, Math.max(1, parseInt(daily_email_limit, 10) || 15))));
    }
    if (ai_provider !== undefined) upsert.run('ai_provider', String(ai_provider));
    if (ai_model !== undefined) upsert.run('ai_model', String(ai_model).trim());

    const envPath = path.join(__dirname, '..', '..', '.env');
    let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';

    const envUpdates = {
      APOLLO_API_KEY: apollo_api_key,
      HUNTER_API_KEY: hunter_api_key,
      ANTHROPIC_API_KEY: anthropic_api_key,
      GEMINI_API_KEY: gemini_api_key,
      GROQ_API_KEY: groq_api_key,
      OPENAI_API_KEY: openai_api_key,
      OPENAI_BASE_URL: openai_base_url,
      OLLAMA_BASE_URL: ollama_base_url,
      SMTP_HOST: smtp_host,
      SMTP_PORT: smtp_port,
      SMTP_USER: smtp_user,
      SMTP_PASS: smtp_pass,
      GMAIL_CLIENT_ID: gmail_client_id,
      GMAIL_CLIENT_SECRET: gmail_client_secret
    };

    let envChanged = false;
    for (const [k, v] of Object.entries(envUpdates)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        envContent = updateEnvVar(envContent, k, String(v).trim());
        process.env[k] = String(v).trim();
        envChanged = true;
      }
    }

    if (envChanged) {
      fs.writeFileSync(envPath, envContent.trimStart());
      dotenv.config({ path: envPath, override: true });
    }

    res.json({
      success: true,
      message: 'Settings saved',
      active_ai: getActiveAIProvider(),
      delivery: getDeliveryStatus()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/profile
router.get('/profile', (req, res) => {
  res.json(getUserProfile());
});

// PUT /api/settings/profile — Edit candidate profile directly from UI
router.put('/profile', (req, res) => {
  try {
    const updated = saveUserProfile(req.body || {});
    res.json({ success: true, profile: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/test-ai — Live AI provider ping
router.post('/test-ai', async (req, res) => {
  try {
    const result = await testAIConnection();
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// POST /api/settings/test-smtp — Verify SMTP / Gmail App Password
router.post('/test-smtp', async (req, res) => {
  try {
    const result = await verifySmtpConnection();
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// GET /api/settings/resumes — List uploaded PDF resumes
router.get('/resumes', (req, res) => {
  res.json(listResumeFiles());
});

// POST /api/settings/resumes — Upload new PDF resume
router.post('/resumes', upload.single('resume'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No PDF file uploaded' });
  res.status(201).json({
    success: true,
    filename: req.file.filename,
    size: req.file.size,
    url: `/resumes/${req.file.filename}`,
    resumes: listResumeFiles()
  });
});

// DELETE /api/settings/resumes/:filename — Remove PDF resume
router.delete('/resumes/:filename', (req, res) => {
  try {
    const safe = path.basename(req.params.filename);
    const full = path.join(RESUME_DIR, safe);
    if (!fs.existsSync(full)) return res.status(404).json({ error: 'Resume not found' });
    fs.unlinkSync(full);
    res.json({ success: true, resumes: listResumeFiles() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function listResumeFiles() {
  if (!fs.existsSync(RESUME_DIR)) return [];
  return fs.readdirSync(RESUME_DIR)
    .filter(f => f.toLowerCase().endsWith('.pdf'))
    .map(f => {
      const stat = fs.statSync(path.join(RESUME_DIR, f));
      return {
        filename: f,
        sizeKb: Math.round(stat.size / 1024),
        updatedAt: stat.mtime.toISOString(),
        url: `/resumes/${f}`
      };
    });
}

function updateEnvVar(content, key, value) {
  const regex = new RegExp(`^${key}=.*$`, 'm');
  if (regex.test(content)) {
    return content.replace(regex, `${key}=${value}`);
  }
  return `${content.trimEnd()}\n${key}=${value}\n`;
}

export default router;
