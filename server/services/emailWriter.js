import Anthropic from '@anthropic-ai/sdk';
import { USER_PROFILE, selectResume } from '../config/userProfile.js';
import db from '../db/database.js';

const SYSTEM_PROMPT = `You are writing a cold internship application email on behalf of Aaditya Sabharwal, a 2nd-year B.E. Robotics & AI student at Thapar University (TIET), Patiala. CGPA: 7.62.

AADITYA'S STRONGEST ASSETS (use these, do not invent others):
- 6-week formal internship at TIET's Experiential Learning Centre: designed and FEA-validated a modular reconfigurable surveillance robot in SolidWorks (Factor of Safety ~16), assisted in ESP32 + motor driver hardware integration, contributed to C++ differential drive firmware. Certificate: ELC-SI/30July2025/1007.
- Built a fully autonomous line-following buggy: designed 3 PCBs in Eagle CAD, hand-soldered all boards (ATtiny85, LM358P, LM311N, NE555), verified on DSO. Robot completed all tasks.
- Truss bridge: physically built, withstood 80kg load, full hand-calculated structural analysis.
- CREO FEA: C-Clamp BIS IS 9181-1988 compliance, 4-bar kinematic mechanism.
- Braking variability analysis: 40,000+ CAN bus samples, PELT/CUSUM, AUC 0.85.
- IIT Ropar SERB/ANRF-funded robotics workshop.
- Drone bootcamp: MeitY, Govt. of India, with NIT Jalandhar.
- NCC Senior Cadet, 5 Punjab Battalion. Selected for Republic Day Parade (reviewed by CM Punjab).
- Active college badminton team player.

TONE RULES (follow strictly):
- Do NOT use the word "passionate" anywhere.
- Do NOT say "I am writing to express my interest." Start differently every time.
- Do NOT be generic. Every email must reference something specific about the company.
- Keep it under 200 words total (excluding subject line and sign-off).
- Sound like a confident engineer, not a desperate student.
- End with one specific, direct ask: a 20-minute call or an internship opportunity.
- Never mention CGPA unless the company explicitly requires it.
- Write in first person, professional but not stiff.

OUTPUT FORMAT (return as JSON only, no markdown, no code fences):
{
  "subject": "...",
  "body": "...",
  "resume_to_attach": "Resume1/Resume2/Resume4",
  "confidence_note": "one sentence on why this email angle was chosen"
}`;

export async function generateColdEmail(companyId, contactId = null) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === 'your_key_here') {
    throw new Error('Anthropic API key not configured. Set it in Settings.');
  }

  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new Error('Company not found');

  let contact = null;
  if (contactId) {
    contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(contactId);
  } else {
    contact = db.prepare('SELECT * FROM contacts WHERE company_id = ? ORDER BY confidence_score DESC LIMIT 1').get(companyId);
  }

  const resume = selectResume(company.category);
  const listing = db.prepare('SELECT * FROM job_listings WHERE company_id = ? ORDER BY scraped_at DESC LIMIT 1').get(companyId);

  // Build context for Claude
  const companyContext = `
COMPANY CONTEXT:
- Company Name: ${company.name}
- Category: ${company.category}
- Website: ${company.website}
- Known Focus Area: ${getCategoryDescription(company.category)}
${contact ? `- Contact Name: ${contact.name || 'Unknown'}` : '- Contact: General HR/Hiring'}
${contact?.title ? `- Contact Title: ${contact.title}` : ''}
${listing ? `- Open Position Found: ${listing.role_title}` : '- No specific listing found — this is a pure cold email asking if internship opportunities exist'}

RESUME BEING ATTACHED: ${resume.label}
Resume selection reason: ${resume.reason}

${listing ? 'This email should reference the specific open position.' : 'This is a cold outreach email. Ask if summer internship opportunities are available for a 2nd-year robotics engineering student.'}

Write the email now. Remember: under 200 words, no "passionate", start with a unique hook related to the company's work.`;

  const client = new Anthropic({ apiKey });
  
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: companyContext
      }
    ],
    system: SYSTEM_PROMPT
  });

  const text = response.content[0].text;
  
  // Parse JSON response
  let emailData;
  try {
    // Try to extract JSON from the response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      emailData = JSON.parse(jsonMatch[0]);
    } else {
      throw new Error('No JSON found in response');
    }
  } catch (parseErr) {
    // Fallback: treat entire response as email body
    emailData = {
      subject: `Internship Inquiry — ${company.name}`,
      body: text,
      resume_to_attach: resume.key === 'defence' ? 'Resume4' : resume.key === 'ai_software' ? 'Resume2' : 'Resume1',
      confidence_note: 'Generated from raw response (JSON parsing failed)'
    };
  }

  return {
    ...emailData,
    company: company.name,
    company_id: company.id,
    contact: contact ? { id: contact.id, name: contact.name, email: contact.email, title: contact.title } : null,
    resume_info: resume,
    has_listing: !!listing,
    listing: listing || null
  };
}

export async function generateFollowUp(applicationId) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || apiKey === 'your_key_here') {
    throw new Error('Anthropic API key not configured.');
  }

  const app = db.prepare(`
    SELECT a.*, c.name as company_name, ct.name as contact_name, ct.email as contact_email
    FROM applications a
    JOIN companies c ON a.company_id = c.id
    LEFT JOIN contacts ct ON a.contact_id = ct.id
    WHERE a.id = ?
  `).get(applicationId);

  if (!app) throw new Error('Application not found');

  const daysSince = Math.floor((Date.now() - new Date(app.sent_at).getTime()) / (1000 * 60 * 60 * 24));

  const client = new Anthropic({ apiKey });

  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 512,
    messages: [{
      role: 'user',
      content: `Write a polite 3-line follow-up email for Aaditya Sabharwal's internship application to ${app.company_name}.
Original subject: "${app.email_subject}"
Days since original email: ${daysSince}
Contact: ${app.contact_name || 'Hiring Team'}

Rules: Max 3 sentences. Professional but brief. Reference the original email. Don't be pushy. End with a soft ask.

Return JSON only: { "subject": "Re: ...", "body": "..." }`
    }],
    system: 'You write brief, professional follow-up emails. Return JSON only, no markdown.'
  });

  const text = response.content[0].text;
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    return JSON.parse(jsonMatch[0]);
  } catch {
    return { subject: `Re: ${app.email_subject}`, body: text };
  }
}

function getCategoryDescription(category) {
  const descriptions = {
    robotics: 'Robotics, automation, and robotic systems development',
    drone: 'Drone/UAV technology, aerial systems, and unmanned vehicles',
    defence: 'Defence technology, military systems, and strategic electronics',
    aerospace: 'Space technology, satellite systems, and aerospace engineering',
    ai_software: 'Artificial Intelligence, software development, and data science'
  };
  return descriptions[category] || 'Technology and engineering';
}
