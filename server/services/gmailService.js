import { google } from 'googleapis';
import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import db from '../db/database.js';
import { getUserProfile } from '../config/userProfile.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const RESUME_DIR = path.join(__dirname, '..', '..', 'resumes');

const DEFAULT_RESUME_MAP = {
  Resume1: 'Resume1_Robotics_Embedded.pdf',
  Resume2: 'Resume2_AI_Software.pdf',
  Resume4: 'Resume4_Defence.pdf'
};

export function resolveResumeFile(resumeKeyOrFile) {
  if (!resumeKeyOrFile) return null;
  if (!fs.existsSync(RESUME_DIR)) return null;

  // Direct filename match (supports user-uploaded PDFs)
  const safeBase = path.basename(resumeKeyOrFile);
  const directPath = path.join(RESUME_DIR, safeBase);
  if (fs.existsSync(directPath)) {
    return { filename: safeBase, fullPath: directPath };
  }

  // Profile mapping or legacy Resume1/2/4 keys
  const profile = getUserProfile();
  const profileResumes = Object.values(profile.resumes || {});
  const matched = profileResumes.find(r => r.key === resumeKeyOrFile || r.filename === resumeKeyOrFile);
  const candidateName = matched?.filename || DEFAULT_RESUME_MAP[resumeKeyOrFile];
  if (candidateName) {
    const p = path.join(RESUME_DIR, path.basename(candidateName));
    if (fs.existsSync(p)) return { filename: path.basename(candidateName), fullPath: p };
  }
  return null;
}

export function getOAuth2Client() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;

  if (!clientId || !clientSecret || clientId === 'your_google_oauth_client_id') {
    return null;
  }

  const port = process.env.PORT || 3001;
  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    `http://localhost:${port}/auth/gmail/callback`
  );

  if (process.env.GMAIL_REFRESH_TOKEN && process.env.GMAIL_REFRESH_TOKEN !== 'generated_after_oauth_flow') {
    oauth2Client.setCredentials({ refresh_token: process.env.GMAIL_REFRESH_TOKEN });
  }

  return oauth2Client;
}

export function getAuthUrl() {
  const client = getOAuth2Client();
  if (!client) throw new Error('Gmail OAuth not configured. Set CLIENT_ID and CLIENT_SECRET in Settings first.');

  return client.generateAuthUrl({
    access_type: 'offline',
    scope: [
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/gmail.readonly'
    ],
    prompt: 'consent'
  });
}

export async function handleCallback(code) {
  const client = getOAuth2Client();
  if (!client) throw new Error('Gmail OAuth not configured');

  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  if (tokens.refresh_token) {
    const envPath = path.join(__dirname, '..', '..', '.env');
    let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf-8') : '';
    const regex = /^GMAIL_REFRESH_TOKEN=.*$/m;
    if (regex.test(envContent)) {
      envContent = envContent.replace(regex, `GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
    } else {
      envContent += `\nGMAIL_REFRESH_TOKEN=${tokens.refresh_token}`;
    }
    fs.writeFileSync(envPath, envContent);
    process.env.GMAIL_REFRESH_TOKEN = tokens.refresh_token;
  }

  return tokens;
}

export function getDeliveryStatus() {
  const smtpConfigured = Boolean(
    process.env.SMTP_USER &&
    process.env.SMTP_PASS &&
    process.env.SMTP_PASS !== 'your_app_password_here'
  );
  const oauthConfigured = Boolean(
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_ID !== 'your_google_oauth_client_id' &&
    process.env.GMAIL_REFRESH_TOKEN &&
    process.env.GMAIL_REFRESH_TOKEN !== 'generated_after_oauth_flow'
  );

  return {
    smtpConfigured,
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: parseInt(process.env.SMTP_PORT || '465', 10),
    smtpUser: process.env.SMTP_USER || '',
    oauthConfigured,
    connected: smtpConfigured || oauthConfigured,
    activeMethod: smtpConfigured ? 'smtp' : oauthConfigured ? 'gmail_oauth' : 'manual'
  };
}

function createSmtpTransporter() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

export async function verifySmtpConnection() {
  const status = getDeliveryStatus();
  if (!status.smtpConfigured) {
    throw new Error('SMTP not configured. Enter your Gmail address and 16-character Google App Password in Settings.');
  }
  const transporter = createSmtpTransporter();
  await transporter.verify();
  return { ok: true, message: `SMTP verified (${status.smtpUser} via ${status.smtpHost}:${status.smtpPort})` };
}

export function buildMailtoUrl(to, subject, body) {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildGmailComposeUrl(to, subject, body) {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function sendEmail(to, subject, body, resumeKey, companyId = null) {
  const today = new Date().toISOString().split('T')[0];
  const emailsToday = db.prepare("SELECT COUNT(*) as count FROM email_log WHERE date(sent_at) = ?").get(today).count;
  const dailyLimit = parseInt(db.prepare("SELECT value FROM settings WHERE key = 'daily_email_limit'").get()?.value || '15', 10);

  if (emailsToday >= dailyLimit) {
    throw new Error(`Daily email limit reached (${dailyLimit}). Try again tomorrow or adjust limit in Settings.`);
  }

  const profile = getUserProfile();
  const delivery = getDeliveryStatus();
  const senderName = process.env.SENDER_NAME || profile.name || 'Candidate';
  const senderEmail = process.env.SMTP_USER || process.env.GMAIL_USER || profile.email || 'you@example.com';

  const attachments = [];
  const resolvedResume = resolveResumeFile(resumeKey);
  if (resolvedResume) {
    attachments.push({ filename: resolvedResume.filename, path: resolvedResume.fullPath });
  }

  // Path 1: Direct SMTP / Gmail App Password (easiest 1-minute setup!)
  if (delivery.smtpConfigured) {
    try {
      const transporter = createSmtpTransporter();
      const result = await transporter.sendMail({
        from: `"${senderName}" <${senderEmail}>`,
        to,
        subject,
        text: body,
        attachments
      });

      db.prepare("INSERT INTO email_log (company_id, contact_email, subject, delivery_method) VALUES (?, ?, ?, 'smtp')")
        .run(companyId, to, subject);

      return {
        sent: true,
        method: 'smtp',
        attachedResume: resolvedResume?.filename || null,
        messageId: result.messageId,
        timestamp: new Date().toISOString(),
        emailsRemaining: dailyLimit - emailsToday - 1
      };
    } catch (err) {
      console.error('SMTP send error:', err.message);
      return {
        sent: false,
        fallback: true,
        mailtoUrl: buildMailtoUrl(to, subject, body),
        gmailComposeUrl: buildGmailComposeUrl(to, subject, body),
        error: err.message,
        message: `SMTP failed (${err.message}). Opened manual compose fallback.`
      };
    }
  }

  // Path 2: Gmail OAuth2
  const client = getOAuth2Client();
  if (client && delivery.oauthConfigured) {
    try {
      const accessToken = await client.getAccessToken();
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          type: 'OAuth2',
          user: senderEmail,
          clientId: process.env.GMAIL_CLIENT_ID,
          clientSecret: process.env.GMAIL_CLIENT_SECRET,
          refreshToken: process.env.GMAIL_REFRESH_TOKEN,
          accessToken: accessToken.token
        }
      });

      const result = await transporter.sendMail({
        from: `"${senderName}" <${senderEmail}>`,
        to,
        subject,
        text: body,
        attachments
      });

      db.prepare("INSERT INTO email_log (company_id, contact_email, subject, delivery_method) VALUES (?, ?, ?, 'gmail_oauth')")
        .run(companyId, to, subject);

      return {
        sent: true,
        method: 'gmail_oauth',
        attachedResume: resolvedResume?.filename || null,
        messageId: result.messageId,
        timestamp: new Date().toISOString(),
        emailsRemaining: dailyLimit - emailsToday - 1
      };
    } catch (err) {
      console.error('Gmail OAuth send error:', err.message);
      return {
        sent: false,
        fallback: true,
        mailtoUrl: buildMailtoUrl(to, subject, body),
        gmailComposeUrl: buildGmailComposeUrl(to, subject, body),
        error: err.message,
        message: `Gmail OAuth failed (${err.message}). Use Gmail Web or mailto fallback.`
      };
    }
  }

  // Path 3: Zero-Config Instant Fallback (Gmail Web Compose + mailto)
  return {
    sent: false,
    fallback: true,
    mailtoUrl: buildMailtoUrl(to, subject, body),
    gmailComposeUrl: buildGmailComposeUrl(to, subject, body),
    attachedResume: resolvedResume?.filename || null,
    message: 'No SMTP/OAuth configured — open in Gmail Web or Mail app, then click "Log as Sent".'
  };
}

export function logManualSend(companyId, to, subject) {
  db.prepare("INSERT INTO email_log (company_id, contact_email, subject, delivery_method) VALUES (?, ?, ?, 'manual')")
    .run(companyId, to || '', subject || '');
}

export function getEmailStats() {
  const today = new Date().toISOString().split('T')[0];
  const emailsToday = db.prepare("SELECT COUNT(*) as count FROM email_log WHERE date(sent_at) = ?").get(today).count;
  const dailyLimit = parseInt(db.prepare("SELECT value FROM settings WHERE key = 'daily_email_limit'").get()?.value || '15', 10);
  const lastEmail = db.prepare("SELECT sent_at FROM email_log ORDER BY sent_at DESC LIMIT 1").get();

  return {
    emailsToday,
    dailyLimit,
    remaining: Math.max(0, dailyLimit - emailsToday),
    lastEmailAt: lastEmail?.sent_at || null,
    canSend: emailsToday < dailyLimit,
    delivery: getDeliveryStatus()
  };
}
