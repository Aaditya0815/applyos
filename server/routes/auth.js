import { Router } from 'express';
import { getAuthUrl, handleCallback, getDeliveryStatus } from '../services/gmailService.js';

const router = Router();

// GET /auth/gmail — Start OAuth flow
router.get('/gmail', (req, res) => {
  try {
    const url = getAuthUrl();
    res.redirect(url);
  } catch (err) {
    res.status(400).send(`
      <html>
        <body style="background:#0A0A0F;color:#fff;font-family:Inter,sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;">
          <div style="text-align:center;max-width:480px;padding:24px;">
            <h2 style="color:#F59E0B;">Gmail OAuth Not Configured</h2>
            <p style="color:#8A8A9A;">${err.message}</p>
            <p style="color:#8A8A9A;font-size:13px;">Tip: Using a Gmail App Password (SMTP) in Settings takes 60 seconds and needs no Google Cloud project.</p>
          </div>
        </body>
      </html>
    `);
  }
});

// GET /auth/gmail/callback — OAuth callback
router.get('/gmail/callback', async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return res.status(400).send('No auth code provided');

    await handleCallback(code);

    res.send(`
      <html>
        <body style="background:#0A0A0F;color:#fff;font-family:Inter,sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;">
          <div style="text-align:center;">
            <h1 style="color:#22C55E;">Gmail Connected</h1>
            <p>You can now send emails directly from ApplyOS. Closing window...</p>
            <script>setTimeout(() => window.close(), 2500);</script>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    res.status(500).send(`
      <html>
        <body style="background:#0A0A0F;color:#fff;font-family:Inter,sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;">
          <div style="text-align:center;">
            <h1 style="color:#EF4444;">Gmail Connection Failed</h1>
            <p>${err.message}</p>
          </div>
        </body>
      </html>
    `);
  }
});

// GET /auth/gmail/status — Check email delivery status (SMTP or OAuth2)
router.get('/gmail/status', (req, res) => {
  res.json(getDeliveryStatus());
});

export default router;
