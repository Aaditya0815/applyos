# ApplyOS — Full-Stack Internship Outreach & Pipeline Automation

A full-stack outreach workbench built with **React**, **Express**, **SQLite**, **Anthropic Claude**, **Puppeteer**, and **Gmail OAuth2**. It consolidates company prospecting (58 pre-seeded Indian robotics, drone, aerospace, defense, and AI companies), job scraping, domain-aware resume selection, grounded cold-email drafting, rate-limited Gmail dispatch, and a drag-and-drop Kanban tracker into a single local web app.

---

## Architecture

```text
React + Tailwind v4 Frontend (Vite :5173)
  ├── Dashboard   — Daily outreach quotas, pipeline metrics & follow-up alerts
  ├── Companies   — 5-category target directory + Apollo / Puppeteer contact mining
  ├── Compose     — Grounded Claude Sonnet email generator (<200 words) + human review
  ├── Tracker     — 6-column HTML5 drag-and-drop Kanban + 7-day follow-up triggers + CSV export
  └── Scraper     — Automated Internshala / Unstop listing aggregator (48h node-cron)
          │
          ▼  REST API (/api/*)
Node.js + Express Backend (:3001)
  ├── SQLite (better-sqlite3) — auto-initialized schema & 58-company seed
  ├── Anthropic SDK           — grounded prompt + deterministic resume routing
  ├── Apollo API + Puppeteer  — 3-tier contact discovery with fallback
  └── Gmail OAuth2            — rate-limited dispatch (default 15/day cap)
```

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure API credentials
cp .env.example .env

# 3. Customize your profile & add PDF resumes under resumes/
#    Edit: server/config/userProfile.js

# 4. Run frontend (:5173) and backend (:3001) concurrently
npm run dev
```

The SQLite database (`data/applyos.db`) is automatically created and seeded on first startup.

---

## Environment Variables (`.env`)

| Variable | Required | Purpose |
| :--- | :---: | :--- |
| `ANTHROPIC_API_KEY` | Yes (drafting) | Claude API key for grounded cold-email generation |
| `APOLLO_API_KEY` | Optional | Contact enrichment (falls back to Puppeteer / role addresses) |
| `GMAIL_CLIENT_ID` | Optional | Google Cloud OAuth2 client ID for direct Gmail sending |
| `GMAIL_CLIENT_SECRET` | Optional | Google Cloud OAuth2 client secret |
| `GMAIL_REFRESH_TOKEN` | Auto | Stored after completing `/auth/gmail/callback` OAuth flow |
| `PORT` | Optional | Backend port (default `3001`) |
| `DAILY_EMAIL_LIMIT` | Optional | Safety cap for daily outbound emails (default `15`) |

---

## License

Released under the [MIT License](LICENSE).
