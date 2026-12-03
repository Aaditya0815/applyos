import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { seedDatabase } from './db/seed.js';
import companiesRouter from './routes/companies.js';
import contactsRouter from './routes/contacts.js';
import applicationsRouter from './routes/applications.js';
import settingsRouter from './routes/settings.js';
import miningRouter from './routes/mining.js';
import scraperRouter from './routes/scraper.js';
import emailRouter from './routes/email.js';
import authRouter from './routes/auth.js';
import { startScheduler } from './services/scheduler.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve resume PDFs
app.use('/resumes', express.static(path.join(__dirname, '..', 'resumes')));

// API Routes
app.use('/api/companies', companiesRouter);
app.use('/api/contacts', contactsRouter);
app.use('/api/applications', applicationsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/mine', miningRouter);
app.use('/api/scraper', scraperRouter);
app.use('/api/email', emailRouter);
app.use('/auth', authRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '2.0.0', timestamp: new Date().toISOString() });
});

// Serve built React frontend in production (`npm run build && npm start`)
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/(api|auth|resumes)\b).*/, (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(`[ERROR] ${new Date().toISOString()} — ${err.message}`);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    timestamp: new Date().toISOString()
  });
});

// Initialize DB seed
seedDatabase();

// Only start cron & HTTP listener outside automated test imports
if (process.env.NODE_ENV !== 'test') {
  startScheduler();
  app.listen(PORT, () => {
    console.log(`\n🚀 ApplyOS v2 Server running on http://localhost:${PORT}`);
    if (fs.existsSync(distDir)) {
      console.log(`🖥️  Serving production UI at http://localhost:${PORT}`);
    }
    console.log(`📊 SQLite database synced & ready\n`);
  });
}

export default app;
