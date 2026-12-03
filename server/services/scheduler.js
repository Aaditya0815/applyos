import cron from 'node-cron';
import db from '../db/database.js';

let schedulerStarted = false;

export function startScheduler() {
  if (schedulerStarted) return;

  // Run scraper every 48 hours (at 6 AM every other day)
  cron.schedule('0 6 */2 * *', async () => {
    console.log(`[${new Date().toISOString()}] Auto-scrape triggered by scheduler`);
    try {
      const { scrapeJobs } = await import('./jobScraperService.js');
      const result = await scrapeJobs();
      console.log(`[SCHEDULER] Scrape complete:`, result);
    } catch (err) {
      console.error(`[SCHEDULER] Scrape failed:`, err.message);
    }
  });

  // Check for follow-ups needed (daily at 9 AM)
  cron.schedule('0 9 * * *', () => {
    try {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const needsFollowUp = db.prepare(`
        SELECT a.id, c.name as company_name, ct.email as contact_email
        FROM applications a
        JOIN companies c ON a.company_id = c.id
        LEFT JOIN contacts ct ON a.contact_id = ct.id
        WHERE a.status = 'sent' 
        AND a.sent_at < ?
        AND a.follow_up_date IS NULL
      `).all(sevenDaysAgo);

      if (needsFollowUp.length > 0) {
        console.log(`[SCHEDULER] ${needsFollowUp.length} applications need follow-up`);
        // Set follow-up dates
        for (const app of needsFollowUp) {
          db.prepare("UPDATE applications SET follow_up_date = date('now') WHERE id = ?").run(app.id);
        }
      }
    } catch (err) {
      console.error(`[SCHEDULER] Follow-up check failed:`, err.message);
    }
  });

  // Check Gmail IMAP for replies every 6 hours (only when SMTP/App Password is configured)
  cron.schedule('0 */6 * * *', async () => {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return;
    try {
      const { checkGmailReplies } = await import('./replyDetectorService.js');
      const result = await checkGmailReplies();
      if (result.repliesFound > 0) {
        console.log(`[SCHEDULER] Auto-detected ${result.repliesFound} recruiter replies!`);
      }
    } catch (err) {
      console.error(`[SCHEDULER] Reply check failed:`, err.message);
    }
  });

  schedulerStarted = true;
  console.log('📅 Scheduler started: scrape every 48h, follow-up check daily, IMAP reply check every 6h');
}
