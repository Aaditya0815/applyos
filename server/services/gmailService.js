import { google } from 'googleapis';
import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import db from '../db/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RESUME_DIR = path.join(__dirname, '..', '..', 'resumes');

const RESUME_FILES = {
  Resume1: 'Resume1_Robotics_Embedded.pdf',
  Resume2: 'Resume2_AI_Software.pdf',
  Resume4: 'Resume4_Defence.pdf'
};

export function getOAuth2Client() {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  
  if (!clientId || !clientSecret || clientId === 'your_google_oauth_client_id') {
    return null;
  }

  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    'http://localhost:3001/auth/gmail/callback'
  );

  if (process.env.GMAIL_REFRESH_TOKEN && process.env.GMAIL_REFRESH_TOKEN !== 'generated_after_oauth_flow') {
    oauth2Client.setCredentials({
      refresh_token: process.env.GMAIL_REFRESH_TOKEN
    });
  }

  return oauth2Client;
}

export function getAuthUrl() {
  const client = getOAuth2Client();
  if (!client) throw new Error('Gmail OAuth not configured. Set CLIENT_ID and CLIENT_SECRET in Settings.');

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

  // Save refresh token to .env
  if (tokens.refresh_token) {
    const envPath = path.join(__dirname, '..', '..', '.env');
    let envContent = fs.readFileSync(envPath, 'utf-8');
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

export async function sendEmail(to, subject, body, resumeKey) {
  // Check daily limit
  const today = new Date().toISOString().split('T')[0];
  const emailsToday = db.prepare("SELECT COUNT(*) as count FROM email_log WHERE date(sent_at) = ?").get(today).count;
  const dailyLimit = parseInt(db.prepare("SELECT value FROM settings WHERE key = 'daily_email_limit'").get()?.value || '15');

  if (emailsToday >= dailyLimit) {
    throw new Error(`Daily email limit reached (${dailyLimit}). Try again tomorrow.`);
  }

  const client = getOAuth2Client();
  if (!client || !process.env.GMAIL_REFRESH_TOKEN || process.env.GMAIL_REFRESH_TOKEN === 'generated_after_oauth_flow') {
    // Return mailto fallback
    return {
      sent: false,
      fallback: true,
      mailtoUrl: buildMailtoUrl(to, subject, body),
      message: 'Gmail not connected. Use the mailto link to send manually.'
    };
  }

  try {
    const accessToken = await client.getAccessToken();

    const senderEmail = process.env.GMAIL_USER || 'you@example.com';
    const senderName = process.env.SENDER_NAME || 'Your Name';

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

    const mailOptions = {
      from: `${senderName} <${senderEmail}>`,
      to,
      subject,
      text: body,
      attachments: []
    };

    // Attach resume if specified
    if (resumeKey && RESUME_FILES[resumeKey]) {
      const resumePath = path.join(RESUME_DIR, RESUME_FILES[resumeKey]);
      if (fs.existsSync(resumePath)) {
        mailOptions.attachments.push({
          filename: RESUME_FILES[resumeKey],
          path: resumePath
        });
      }
    }

    const result = await transporter.sendMail(mailOptions);

    // Log the email
    db.prepare("INSERT INTO email_log (company_id, contact_email) VALUES (?, ?)").run(null, to);

    return {
      sent: true,
      messageId: result.messageId,
      timestamp: new Date().toISOString(),
      emailsRemaining: dailyLimit - emailsToday - 1
    };
  } catch (err) {
    console.error('Gmail send error:', err.message);
    return {
      sent: false,
      fallback: true,
      mailtoUrl: buildMailtoUrl(to, subject, body),
      error: err.message,
      message: 'Gmail send failed. Use the mailto link to send manually.'
    };
  }
}

function buildMailtoUrl(to, subject, body) {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function getEmailStats() {
  const today = new Date().toISOString().split('T')[0];
  const emailsToday = db.prepare("SELECT COUNT(*) as count FROM email_log WHERE date(sent_at) = ?").get(today).count;
  const dailyLimit = parseInt(db.prepare("SELECT value FROM settings WHERE key = 'daily_email_limit'").get()?.value || '15');
  const lastEmail = db.prepare("SELECT sent_at FROM email_log ORDER BY sent_at DESC LIMIT 1").get();

  return {
    emailsToday,
    dailyLimit,
    remaining: dailyLimit - emailsToday,
    lastEmailAt: lastEmail?.sent_at || null,
    canSend: emailsToday < dailyLimit
  };
}
