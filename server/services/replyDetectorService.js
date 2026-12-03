import tls from 'tls';
import db from '../db/database.js';
import { cleanDomain } from './apolloService.js';

// Zero-dependency lightweight IMAP4rev1 client over TLS (works with Gmail App Password!)
function connectImap({ host, port, user, pass }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: 12000 });
    let buffer = '';
    let tagNum = 0;
    let pending = null;

    socket.on('error', (err) => {
      if (pending) {
        const p = pending;
        pending = null;
        p.reject(err);
      } else {
        reject(err);
      }
    });

    socket.on('timeout', () => {
      socket.destroy(new Error('IMAP connection timed out'));
    });

    function handleData(chunk) {
      buffer += chunk.toString('utf8');
      if (!pending) {
        // Initial server greeting (* OK ...)
        const nl = buffer.indexOf('\r\n');
        if (nl !== -1) {
          const greeting = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 2);
          if (greeting.startsWith('* OK')) {
            resolve(client);
          } else {
            reject(new Error(`Unexpected IMAP greeting: ${greeting}`));
          }
        }
        return;
      }

      const { tag } = pending;
      const doneRegex = new RegExp(`^${tag} (OK|NO|BAD) (.*)$`, 'm');
      const match = buffer.match(doneRegex);
      if (match) {
        const endIdx = match.index + match[0].length;
        const responseText = buffer.slice(0, endIdx);
        buffer = buffer.slice(endIdx).replace(/^\r\n/, '');
        const p = pending;
        pending = null;
        if (match[1] === 'OK') {
          p.resolve(responseText);
        } else {
          p.reject(new Error(`IMAP ${match[1]}: ${match[2]}`));
        }
      }
    }

    socket.on('data', handleData);

    const client = {
      command(cmd) {
        return new Promise((res, rej) => {
          tagNum++;
          const tag = `A${String(tagNum).padStart(4, '0')}`;
          pending = { tag, resolve: res, reject: rej };
          socket.write(`${tag} ${cmd}\r\n`);
        });
      },
      async login() {
        const esc = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
        await this.command(`LOGIN ${esc(user)} ${esc(pass)}`);
      },
      async close() {
        try { await this.command('LOGOUT'); } catch { /* ignore */ }
        socket.end();
      }
    };
  });
}

function formatImapDate(date) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()}-${months[date.getMonth()]}-${date.getFullYear()}`;
}

export async function checkGmailReplies() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const smtpHost = (process.env.SMTP_HOST || 'smtp.gmail.com').toLowerCase();
  const imapHost = process.env.IMAP_HOST || (smtpHost.includes('gmail') ? 'imap.gmail.com' : smtpHost.replace(/^smtp\./, 'imap.'));
  const imapPort = parseInt(process.env.IMAP_PORT || '993', 10);

  if (!user || !pass || pass === 'your_app_password_here') {
    throw new Error('Configure Gmail / SMTP email & App Password in Settings first.');
  }

  // Only inspect applications currently awaiting reply
  const sentApps = db.prepare(`
    SELECT a.id, a.company_id, a.notes, a.email_subject,
           c.name as company_name, c.website as company_website,
           ct.email as contact_email
    FROM applications a
    JOIN companies c ON a.company_id = c.id
    LEFT JOIN contacts ct ON a.contact_id = ct.id
    WHERE a.status = 'sent'
  `).all();

  if (sentApps.length === 0) {
    return {
      checked: 0,
      repliesFound: 0,
      updated: [],
      message: 'Connected — no applications currently in "Sent" stage waiting for replies.'
    };
  }

  const client = await connectImap({ host: imapHost, port: imapPort, user, pass });
  const updated = [];

  try {
    await client.login();
    await client.command('EXAMINE INBOX');

    const sinceDate = formatImapDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
    const searchRes = await client.command(`SEARCH SINCE ${sinceDate}`);
    const searchLine = searchRes.split('\r\n').find(l => l.startsWith('* SEARCH')) || '';
    const msgIds = searchLine.replace('* SEARCH', '').trim().split(/\s+/).filter(Boolean);

    if (msgIds.length === 0) {
      return { checked: 0, repliesFound: 0, updated: [], message: 'Inbox checked — no recent messages in last 30 days.' };
    }

    // Fetch From/Subject/Date headers of the latest 120 messages in one round-trip
    const recentIds = msgIds.slice(-120);
    const seqSet = `${recentIds[0]}:${recentIds[recentIds.length - 1]}`;
    const fetchRes = await client.command(`FETCH ${seqSet} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])`);

    // Parse message header blocks
    const messages = [];
    const blocks = fetchRes.split(/\*\s+\d+\s+FETCH/i).slice(1);
    for (const block of blocks) {
      const fromMatch = block.match(/^From:\s*(.+)$/im);
      const subjMatch = block.match(/^Subject:\s*(.+)$/im);
      const dateMatch = block.match(/^Date:\s*(.+)$/im);
      if (!fromMatch) continue;
      const from = fromMatch[1].trim().toLowerCase();
      if (from.includes(user.toLowerCase())) continue; // Ignore own sent echoes
      if (/mailer-daemon|postmaster|noreply|no-reply/.test(from)) continue; // Ignore bounces/auto
      messages.push({
        from,
        subject: (subjMatch?.[1] || '').trim(),
        date: (dateMatch?.[1] || '').trim()
      });
    }

    // Match incoming emails against sent applications (by exact contact email OR company domain)
    for (const app of sentApps) {
      const targetEmail = (app.contact_email || '').toLowerCase();
      const targetDomain = cleanDomain(app.company_website);

      const match = messages.find(m => {
        if (targetEmail && m.from.includes(targetEmail)) return true;
        if (targetDomain && targetDomain.length > 3 && m.from.includes(`@${targetDomain}`)) return true;
        return false;
      });

      if (match) {
        const noteLine = `[Auto-Reply Detected ${new Date().toLocaleDateString()}] From: ${match.from} | Subject: ${match.subject || '(no subject)'}`;
        const nextNotes = app.notes ? `${app.notes}\n${noteLine}` : noteLine;
        db.prepare(`
          UPDATE applications
          SET status = 'replied', notes = ?, last_updated = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(nextNotes, app.id);

        updated.push({
          application_id: app.id,
          company_name: app.company_name,
          from: match.from,
          subject: match.subject
        });
      }
    }

    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('last_reply_check', ?)")
      .run(new Date().toISOString());

    return {
      checked: messages.length,
      sentApplicationsScanned: sentApps.length,
      repliesFound: updated.length,
      updated,
      message: updated.length > 0
        ? `Found ${updated.length} new repl${updated.length > 1 ? 'ies' : 'y'}! Moved to Replied column.`
        : `Scanned ${messages.length} inbox emails against ${sentApps.length} sent applications — no new replies yet.`
    };
  } finally {
    await client.close();
  }
}
