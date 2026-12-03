# ApplyOS v2 — Local-First Internship Discovery & Cold Outreach Workbench

![CI](https://github.com/Aaditya0815/applyos/actions/workflows/ci.yml/badge.svg)

A full-stack internship pipeline built with **React 19**, **Tailwind CSS v4**, **Node.js / Express**, and **SQLite (`better-sqlite3`)**. Works **100% out of the box with zero paid API keys**, and optionally plugs into **Google Gemini**, **Groq**, **Anthropic Claude**, **OpenAI / OpenRouter**, **Local Ollama**, **Apollo.io / Hunter.io**, and **Gmail SMTP / OAuth2**.

---

## What Works Out of the Box (Zero API Keys Required)

1. **Live Multi-Source Job Aggregator (`Job Feed`)**
   - Pulls live engineering & internship postings directly from unauthenticated public JSON feeds: **Greenhouse**, **Lever**, **Ashby** (15+ flagship robotics/drone/AI/aerospace boards pre-mapped), **SimplifyJobs GitHub Internships**, **Remotive**, **Arbeitnow**, plus a smart HTTP+Cheerio career-page scanner.
   - Scores every listing (`0–99% fit`) against your editable candidate profile and lets you jump from any job directly into a tailored cold-email draft.

2. **Fast Contact Intelligence (`Companies`)**
   - Zero-Puppeteer HTTP + Cheerio website crawler extracting `mailto:`, JSON-LD, and de-obfuscated emails while filtering out image/tracker noise.
   - Built-in **DNS MX record verification** (identifies Google Workspace, Microsoft 365, Zoho Mail) and automatic ATS board discovery.
   - Full manual contact CRUD + optional **Apollo.io v1 (`X-Api-Key` / `mixed_people/api_search`)** and **Hunter.io** integration.

3. **Multi-Provider Cold Email Writer (`Compose`)**
   - **Built-in Smart Local Engine** works offline with zero keys, weaving your verified projects, company focus, and open job listing into `<200`-word engineer-to-engineer notes across 3 distinct angles.
   - Plug in a free **Google Gemini** or **Groq** key, **Claude**, **OpenAI/OpenRouter**, or local **Ollama** in Settings for custom LLM rewrites.
   - Automatic category-based resume selection + live PDF uploader (`multer`).

4. **Multi-Mode Delivery + 7-Column Kanban Tracker (`Tracker`)**
   - Send directly with PDF resume attachments via **Gmail App Password / SMTP** (60-second setup) or **Gmail OAuth2**, OR dispatch via **1-click Gmail Web Compose / `mailto:`** + **Log as Sent**.
   - 7-column drag-and-drop Kanban (`Not Started → Drafted → Sent → Replied → Interview → Offer → Closed`), notes editor, working **7-day Follow-Up generator & sender**, and CSV export.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Copy environment template
cp .env.example .env

# 3. Start development servers (Vite :5173 + Express API :3001)
npm run dev

# Or build & serve everything on a single port (:3001)
npm run build && npm start

# Run automated backend API & service tests
npm test
```

The SQLite database (`data/applyos.db`) auto-initializes, migrates safely, and seeds 70+ robotics, drone, aerospace, defence, and AI companies on first startup.

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router
- **Backend:** Node.js, Express 5, SQLite (`better-sqlite3`), `node-cron`, `multer`
- **Data & Intelligence:** Direct ATS JSON APIs (Greenhouse, Lever, Ashby), SimplifyJobs JSON, Remotive, Arbeitnow, Axios + Cheerio, Node `dns/promises` MX verification
- **AI & Delivery:** Built-in Smart Grounded Engine, Gemini, Groq, Anthropic Claude, OpenAI/OpenRouter, Ollama, Nodemailer (SMTP / Gmail App Password / Gmail OAuth2)

## License

Released under the [MIT License](LICENSE).
