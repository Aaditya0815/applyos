import { Router } from 'express';
import { getAuthUrl, handleCallback } from '../services/gmailService.js';

const router = Router();

// GET /auth/gmail — Start OAuth flow
router.get('/gmail', (req, res) => {
  try {
    const url = getAuthUrl();
    res.redirect(url);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /auth/gmail/callback — OAuth callback
router.get('/gmail/callback', async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return res.status(400).send('No auth code provided');

    await handleCallback(code);
    
    // Redirect to settings page with success
    res.send(`
      <html>
        <body style="background:#0A0A0F;color:#fff;font-family:Inter,sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;">
          <div style="text-align:center;">
            <h1 style="color:#6C63FF;">✅ Gmail Connected!</h1>
            <p>You can now send emails directly from ApplyOS.</p>
            <p>You can close this window and return to ApplyOS.</p>
            <script>setTimeout(() => window.close(), 3000);</script>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    res.status(500).send(`
      <html>
        <body style="background:#0A0A0F;color:#fff;font-family:Inter,sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;">
          <div style="text-align:center;">
            <h1 style="color:#FF6363;">❌ Gmail Connection Failed</h1>
            <p>${err.message}</p>
            <p>Please try again from the Settings page.</p>
          </div>
        </body>
      </html>
    `);
  }
});

// GET /auth/gmail/status — Check connection
router.get('/gmail/status', (req, res) => {
  const connected = !!(process.env.GMAIL_REFRESH_TOKEN && process.env.GMAIL_REFRESH_TOKEN !== 'generated_after_oauth_flow');
  res.json({ connected });
});

export default router;
