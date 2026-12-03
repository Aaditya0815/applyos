import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useToast } from '../App';

const RESUME_OPTIONS = [
  { value: 'Resume1', label: 'Resume 1 — Robotics & Embedded' },
  { value: 'Resume2', label: 'Resume 2 — AI / Software' },
  { value: 'Resume4', label: 'Resume 4 — Defence' },
];

export default function Compose() {
  const [searchParams] = useSearchParams();
  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [selectedContact, setSelectedContact] = useState(null);
  const [email, setEmail] = useState(null);
  const [editedSubject, setEditedSubject] = useState('');
  const [editedBody, setEditedBody] = useState('');
  const [selectedResume, setSelectedResume] = useState('Resume1');
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailStats, setEmailStats] = useState(null);
  const addToast = useToast();

  useEffect(() => {
    fetchCompanies();
    fetchEmailStats();
  }, []);

  useEffect(() => {
    const companyId = searchParams.get('company');
    if (companyId && companies.length > 0) {
      const company = companies.find(c => c.id === parseInt(companyId));
      if (company) selectCompany(company);
    }
  }, [searchParams, companies]);

  async function fetchCompanies() {
    const res = await fetch('/api/companies');
    setCompanies(await res.json());
  }

  async function fetchEmailStats() {
    try {
      const res = await fetch('/api/email/stats');
      setEmailStats(await res.json());
    } catch (err) { console.error(err); }
  }

  function selectCompany(company) {
    setSelectedCompany(company);
    setSelectedContact(company.contacts?.[0] || null);
    setSelectedResume(company.recommended_resume?.key === 'defence' ? 'Resume4' : 
                      company.recommended_resume?.key === 'ai_software' ? 'Resume2' : 'Resume1');
    setEmail(null);
    setEditedSubject('');
    setEditedBody('');
  }

  async function generateEmail() {
    if (!selectedCompany) return;
    setGenerating(true);
    try {
      const res = await fetch('/api/email/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          company_id: selectedCompany.id, 
          contact_id: selectedContact?.id 
        })
      });
      const data = await res.json();
      if (data.error) {
        addToast(data.error, 'error');
        return;
      }
      setEmail(data);
      setEditedSubject(data.subject);
      setEditedBody(data.body);
      if (data.resume_to_attach) setSelectedResume(data.resume_to_attach);
      addToast('Email generated!', 'success');
    } catch (err) {
      addToast('Email generation failed', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function sendEmail() {
    if (!selectedContact?.email && !selectedCompany) return;
    setSending(true);
    try {
      const res = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: selectedContact?.email || `hr@${selectedCompany.website}`,
          subject: editedSubject,
          body: editedBody,
          resume_key: selectedResume,
          company_id: selectedCompany.id,
          contact_id: selectedContact?.id
        })
      });
      const data = await res.json();
      if (data.sent) {
        addToast(`Email sent to ${selectedContact?.email || selectedCompany.name}! 🚀`, 'success');
        fetchEmailStats();
      } else if (data.fallback) {
        window.open(data.mailtoUrl, '_blank');
        addToast(data.message, 'info');
      } else {
        addToast(data.error || 'Send failed', 'error');
      }
    } catch (err) {
      addToast('Send failed: ' + err.message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function saveDraft() {
    try {
      await fetch('/api/email/save-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: selectedCompany.id,
          contact_id: selectedContact?.id,
          resume_used: selectedResume,
          email_subject: editedSubject,
          email_body: editedBody
        })
      });
      addToast('Draft saved', 'success');
    } catch (err) {
      addToast('Failed to save draft', 'error');
    }
  }

  function copyToClipboard() {
    navigator.clipboard.writeText(`Subject: ${editedSubject}\n\n${editedBody}`);
    addToast('Email copied to clipboard', 'success');
  }

  const wordCount = editedBody.split(/\s+/).filter(Boolean).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Compose Email</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">AI-powered cold email generator</p>
        </div>
        {emailStats && (
          <div className="text-sm text-[var(--color-text-muted)] flex items-center gap-4">
            <span>📧 Today: {emailStats.emailsToday}/{emailStats.dailyLimit}</span>
            {emailStats.emailsToday >= emailStats.dailyLimit && (
              <span className="text-[var(--color-danger)] font-medium">Daily limit reached!</span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Panel — Company Selection */}
        <div className="space-y-4">
          {/* Company Selector */}
          <div className="glass rounded-xl p-5">
            <h2 className="font-semibold mb-3">Select Company</h2>
            <select 
              value={selectedCompany?.id || ''} 
              onChange={e => {
                const company = companies.find(c => c.id === parseInt(e.target.value));
                if (company) selectCompany(company);
              }}
              className="w-full"
            >
              <option value="">Choose a company...</option>
              {companies.map(c => (
                <option key={c.id} value={c.id}>{c.name} ({c.category})</option>
              ))}
            </select>
          </div>

          {/* Company Info */}
          {selectedCompany && (
            <div className="glass rounded-xl p-5 space-y-4 animate-fade-in">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-lg">{selectedCompany.name}</h2>
                <span className={`badge badge-${selectedCompany.category}`}>{selectedCompany.category}</span>
              </div>
              
              <a href={`https://${selectedCompany.website}`} target="_blank" rel="noopener" 
                 className="text-sm text-[var(--color-accent)] hover:underline block">
                🌐 {selectedCompany.website}
              </a>

              {/* Contact */}
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Contact</label>
                {selectedCompany.contacts?.length > 0 ? (
                  <select value={selectedContact?.id || ''} onChange={e => {
                    const contact = selectedCompany.contacts.find(c => c.id === parseInt(e.target.value));
                    setSelectedContact(contact);
                  }}>
                    {selectedCompany.contacts.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name || c.email} {c.title ? `(${c.title})` : ''} — {c.confidence_score}%
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-sm text-[var(--color-text-muted)] italic">No contacts mined. Will use hr@{selectedCompany.website}</p>
                )}
              </div>

              {/* Resume Selector */}
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Resume to Attach</label>
                <select value={selectedResume} onChange={e => setSelectedResume(e.target.value)}>
                  {RESUME_OPTIONS.map(r => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
                <p className="text-xs text-[var(--color-accent)] mt-1">
                  Recommended: {selectedCompany.recommended_resume?.label}
                </p>
              </div>

              {/* Generate Button */}
              <button className="btn btn-primary w-full" onClick={generateEmail} disabled={generating}>
                {generating ? (
                  <><span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" /> Generating...</>
                ) : (
                  <>🤖 Generate Email with Claude</>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Right Panel — Email Preview */}
        <div className="space-y-4">
          {email ? (
            <div className="glass rounded-xl p-5 space-y-4 animate-fade-in">
              {/* Confidence note */}
              {email.confidence_note && (
                <div className="text-xs text-[var(--color-accent)] bg-[var(--color-accent-dim)] rounded-lg px-3 py-2">
                  💡 {email.confidence_note}
                </div>
              )}

              {/* Subject */}
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Subject Line</label>
                <input value={editedSubject} onChange={e => setEditedSubject(e.target.value)} />
              </div>

              {/* Body */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm text-[var(--color-text-muted)]">Email Body</label>
                  <span className={`text-xs ${wordCount > 200 ? 'text-[var(--color-danger)]' : 'text-[var(--color-text-muted)]'}`}>
                    {wordCount} words
                  </span>
                </div>
                <textarea 
                  value={editedBody} 
                  onChange={e => setEditedBody(e.target.value)}
                  rows={12}
                  className="w-full resize-y font-mono text-sm"
                />
              </div>

              {/* Actions */}
              <div className="flex gap-2 flex-wrap">
                <button className="btn btn-primary flex-1" onClick={sendEmail} disabled={sending || (emailStats?.emailsToday >= emailStats?.dailyLimit)}>
                  {sending ? '⏳ Sending...' : '📤 Send via Gmail'}
                </button>
                <button className="btn btn-secondary" onClick={generateEmail} disabled={generating}>🔄 Regenerate</button>
                <button className="btn btn-secondary" onClick={copyToClipboard}>📋 Copy</button>
                <button className="btn btn-secondary" onClick={saveDraft}>💾 Save Draft</button>
              </div>

              {/* Email rate limit warning */}
              {emailStats && emailStats.emailsToday >= emailStats.dailyLimit - 3 && (
                <div className="text-xs text-[var(--color-warning)] bg-yellow-500/10 rounded-lg px-3 py-2">
                  ⚠️ {emailStats.dailyLimit - emailStats.emailsToday} emails remaining today. Space them at least 30 minutes apart.
                </div>
              )}
            </div>
          ) : (
            <div className="glass rounded-xl p-10 text-center text-[var(--color-text-muted)]">
              <p className="text-5xl mb-4">✉️</p>
              <p className="text-lg">Select a company and generate an email</p>
              <p className="text-sm mt-2">Claude will write a personalized cold email tailored to the company's focus area</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
