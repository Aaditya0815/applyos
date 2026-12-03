import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useToast } from '../App';

export default function Compose() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [selectedContact, setSelectedContact] = useState(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [selectedResume, setSelectedResume] = useState('Resume1_Robotics_Embedded.pdf');
  const [customNote, setCustomNote] = useState('');
  const [angleIndex, setAngleIndex] = useState(0);
  const [metaNote, setMetaNote] = useState('');
  const [editedSubject, setEditedSubject] = useState('');
  const [editedBody, setEditedBody] = useState('');
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailStats, setEmailStats] = useState(null);
  const [listingId, setListingId] = useState(null);
  const addToast = useToast();

  useEffect(() => {
    fetchInitial();
  }, []);

  async function fetchInitial() {
    try {
      const [compRes, statsRes, resFiles] = await Promise.all([
        fetch('/api/companies'),
        fetch('/api/email/stats'),
        fetch('/api/settings/resumes')
      ]);
      const comps = await compRes.json();
      setCompanies(comps);
      setEmailStats(await statsRes.json());
      const files = await resFiles.json();
      setResumes(files);
      if (files.length > 0 && !files.some(f => f.filename === selectedResume)) {
        setSelectedResume(files[0].filename);
      }
    } catch {
      addToast('Failed to load compose data', 'error');
    }
  }

  useEffect(() => {
    const companyId = searchParams.get('company');
    const contactParam = searchParams.get('contact');
    const listingParam = searchParams.get('listing');
    if (listingParam) setListingId(parseInt(listingParam, 10));

    if (companyId && companies.length > 0) {
      const company = companies.find(c => c.id === parseInt(companyId, 10));
      if (company) {
        selectCompany(company, contactParam ? parseInt(contactParam, 10) : null);
      }
    }
  }, [searchParams, companies]);

  function selectCompany(company, preferredContactId = null) {
    setSelectedCompany(company);
    const contact = preferredContactId
      ? company.contacts?.find(c => c.id === preferredContactId) || company.contacts?.[0] || null
      : company.contacts?.[0] || null;
    setSelectedContact(contact);
    setRecipientEmail(contact?.email || (company.website ? `careers@${company.website}` : ''));

    const recFile = company.recommended_resume?.filename;
    if (recFile) setSelectedResume(recFile);

    setAngleIndex(0);
    // Auto-load existing saved draft if available!
    if (company.latest_application?.email_body) {
      setEditedSubject(company.latest_application.email_subject || '');
      setEditedBody(company.latest_application.email_body || '');
      setMetaNote(`Loaded existing ${company.latest_application.status.replace('_', ' ')} email for ${company.name}.`);
    } else {
      setEditedSubject('');
      setEditedBody('');
      setMetaNote('');
    }
  }

  async function generateEmail(nextAngle = 0) {
    if (!selectedCompany) return;
    setGenerating(true);
    try {
      const res = await fetch('/api/email/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: selectedCompany.id,
          contact_id: selectedContact?.id || null,
          angle_index: nextAngle,
          job_listing_id: listingId,
          custom_instructions: customNote
        })
      });
      const data = await res.json();
      if (data.error) {
        addToast(data.error, 'error');
        return;
      }
      setEditedSubject(data.subject || '');
      setEditedBody(data.body || '');
      setMetaNote(data.confidence_note || '');
      setAngleIndex(nextAngle);
      if (data.resume_info?.filename) setSelectedResume(data.resume_info.filename);
      addToast(`Draft generated via ${data.provider_used || 'ApplyOS Engine'}`, 'success');
    } catch {
      addToast('Email generation failed', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function sendEmail() {
    if (!selectedCompany || !recipientEmail.trim() || !editedSubject.trim() || !editedBody.trim()) {
      addToast('Recipient email, subject, and body are required', 'error');
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: recipientEmail.trim(),
          subject: editedSubject.trim(),
          body: editedBody.trim(),
          resume_key: selectedResume,
          company_id: selectedCompany.id,
          contact_id: selectedContact?.id || null
        })
      });
      const data = await res.json();
      if (data.sent) {
        addToast(`Sent to ${recipientEmail} via ${data.method}${data.attachedResume ? ` (attached ${data.attachedResume})` : ''}!`, 'success');
        const statsRes = await fetch('/api/email/stats');
        setEmailStats(await statsRes.json());
      } else if (data.fallback) {
        window.open(data.gmailComposeUrl || data.mailtoUrl, '_blank');
        addToast('Opened Gmail Web compose! Attach your PDF and click "Log as Sent" to track it.', 'info');
      } else {
        addToast(data.error || 'Send failed', 'error');
      }
    } catch (err) {
      addToast('Send failed: ' + err.message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function openGmailWeb() {
    if (!recipientEmail.trim() || !editedSubject.trim()) {
      addToast('Enter recipient & subject first', 'error');
      return;
    }
    const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(recipientEmail.trim())}&su=${encodeURIComponent(editedSubject)}&body=${encodeURIComponent(editedBody)}`;
    window.open(url, '_blank');
  }

  async function logAsSent() {
    if (!selectedCompany) return;
    const res = await fetch('/api/email/mark-sent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: recipientEmail.trim(),
        subject: editedSubject.trim(),
        body: editedBody.trim(),
        resume_key: selectedResume,
        company_id: selectedCompany.id,
        contact_id: selectedContact?.id || null
      })
    });
    if (res.ok) {
      addToast(`Logged ${selectedCompany.name} as Sent in Tracker!`, 'success');
      const statsRes = await fetch('/api/email/stats');
      setEmailStats(await statsRes.json());
    } else {
      addToast('Could not log sent email', 'error');
    }
  }

  async function saveDraft() {
    if (!selectedCompany) return;
    const res = await fetch('/api/email/save-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company_id: selectedCompany.id,
        contact_id: selectedContact?.id || null,
        job_listing_id: listingId,
        resume_used: selectedResume,
        email_subject: editedSubject,
        email_body: editedBody
      })
    });
    if (res.ok) addToast('Draft saved to Tracker', 'success');
    else addToast('Failed to save draft', 'error');
  }

  function copyToClipboard() {
    navigator.clipboard.writeText(`To: ${recipientEmail}\nSubject: ${editedSubject}\n\n${editedBody}`);
    addToast('Email copied to clipboard', 'success');
  }

  const wordCount = editedBody.trim() ? editedBody.trim().split(/\s+/).length : 0;
  const deliveryConnected = emailStats?.delivery?.connected;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Compose Outreach</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">
            Grounded engineering cold-email builder with automatic resume routing
          </p>
        </div>
        {emailStats && (
          <div className="flex items-center gap-4 text-sm">
            <span className="text-[var(--color-text-muted)]">
              Today: <strong className="text-[var(--color-text-primary)]">{emailStats.emailsToday}/{emailStats.dailyLimit}</strong>
            </span>
            <span className={`text-xs px-2.5 py-1 rounded-full ${deliveryConnected ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-300'}`}>
              {deliveryConnected ? `Direct Send Ready (${emailStats.delivery.activeMethod.toUpperCase()})` : 'Manual Gmail Web Mode'}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Panel — Target & Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div className="glass rounded-xl p-5 space-y-4">
            <div>
              <label className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider mb-1.5 block">1. Target Company</label>
              <select
                value={selectedCompany?.id || ''}
                onChange={e => {
                  const company = companies.find(c => c.id === parseInt(e.target.value, 10));
                  if (company) selectCompany(company);
                }}
              >
                <option value="">Select a company...</option>
                {companies.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.category}){c.contacts?.length ? ` · ${c.contacts.length} contact` : ''}
                  </option>
                ))}
              </select>
            </div>

            {selectedCompany && (
              <div className="space-y-4 pt-2 border-t border-[var(--color-border)] animate-fade-in">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-base">{selectedCompany.name}</h2>
                    {selectedCompany.website && (
                      <a href={`https://${selectedCompany.website}`} target="_blank" rel="noreferrer" className="text-xs text-[var(--color-accent)] hover:underline">
                        {selectedCompany.website} ↗
                      </a>
                    )}
                  </div>
                  <span className={`badge badge-${selectedCompany.category}`}>{selectedCompany.category}</span>
                </div>

                {selectedCompany.description && (
                  <p className="text-xs text-[var(--color-text-secondary)] bg-[var(--color-bg-card)] rounded-lg p-2.5">
                    {selectedCompany.description}
                  </p>
                )}

                {/* Contact Selector + Editable Recipient Email */}
                <div className="space-y-2">
                  <label className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider block">2. Recipient</label>
                  {selectedCompany.contacts?.length > 0 && (
                    <select
                      value={selectedContact?.id || ''}
                      onChange={e => {
                        const c = selectedCompany.contacts.find(x => x.id === parseInt(e.target.value, 10));
                        setSelectedContact(c || null);
                        if (c?.email) setRecipientEmail(c.email);
                      }}
                    >
                      {selectedCompany.contacts.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name ? `${c.name} — ` : ''}{c.email} ({c.confidence_score}%)
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="email"
                    placeholder="Recipient email address (e.g. hiring@company.com)"
                    value={recipientEmail}
                    onChange={e => setRecipientEmail(e.target.value)}
                  />
                </div>

                {/* Resume Selector */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider">3. Resume Attachment</label>
                    {selectedResume && (
                      <a href={`/resumes/${selectedResume}`} target="_blank" rel="noreferrer" className="text-xs text-[var(--color-accent)] hover:underline">
                        Preview PDF ↗
                      </a>
                    )}
                  </div>
                  <select value={selectedResume} onChange={e => setSelectedResume(e.target.value)}>
                    {resumes.length > 0 ? (
                      resumes.map(r => (
                        <option key={r.filename} value={r.filename}>{r.filename} ({r.sizeKb} KB)</option>
                      ))
                    ) : (
                      <option value="">No PDF uploaded (add in Settings)</option>
                    )}
                  </select>
                  {selectedCompany.recommended_resume && (
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1">
                      Suggested: <span className="text-[var(--color-accent)]">{selectedCompany.recommended_resume.label}</span>
                    </p>
                  )}
                </div>

                {/* Optional custom instruction */}
                <div>
                  <label className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider mb-1 block">Custom Angle / Note (Optional)</label>
                  <input
                    placeholder="e.g. Mention their new warehouse AMR or mutual alumni"
                    value={customNote}
                    onChange={e => setCustomNote(e.target.value)}
                  />
                </div>

                <div className="flex gap-2">
                  <button className="btn btn-primary flex-1" onClick={() => generateEmail(0)} disabled={generating}>
                    {generating ? 'Drafting...' : 'Generate Tailored Email'}
                  </button>
                  <button
                    className="btn btn-secondary"
                    title="Cycle to a different hook/angle"
                    onClick={() => generateEmail(angleIndex + 1)}
                    disabled={generating}
                  >
                    New Angle
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel — Always-Editable Email Workspace */}
        <div className="lg:col-span-7">
          <div className="glass rounded-xl p-5 space-y-4">
            {metaNote && (
              <div className="text-xs text-[var(--color-accent)] bg-[var(--color-accent-dim)] rounded-lg px-3.5 py-2.5">
                {metaNote}
              </div>
            )}

            <div>
              <label className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider mb-1 block">Subject Line</label>
              <input
                placeholder="Click 'Generate Tailored Email' or write your own subject..."
                value={editedSubject}
                onChange={e => setEditedSubject(e.target.value)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider">Email Body</label>
                <span className={`text-xs font-mono ${wordCount > 200 ? 'text-[var(--color-danger)]' : wordCount > 0 ? 'text-[var(--color-success)]' : 'text-[var(--color-text-muted)]'}`}>
                  {wordCount} / 200 words
                </span>
              </div>
              <textarea
                value={editedBody}
                onChange={e => setEditedBody(e.target.value)}
                rows={13}
                placeholder="Select a company on the left and click 'Generate Tailored Email' — works immediately even without paid API keys!"
                className="w-full resize-y font-mono text-sm leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-border)]">
              <button
                className="btn btn-primary flex-1 min-w-[160px]"
                onClick={sendEmail}
                disabled={sending || !selectedCompany || !editedBody.trim() || (emailStats?.emailsToday >= emailStats?.dailyLimit)}
              >
                {sending ? 'Sending...' : deliveryConnected ? 'Send Direct + Attach PDF' : 'Open in Gmail Web'}
              </button>
              {deliveryConnected && (
                <button className="btn btn-secondary btn-sm" onClick={openGmailWeb} disabled={!editedBody.trim()}>
                  Gmail Web ↗
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={logAsSent} disabled={!selectedCompany || !editedBody.trim()}>
                Log as Sent
              </button>
              <button className="btn btn-secondary btn-sm" onClick={saveDraft} disabled={!selectedCompany}>
                Save Draft
              </button>
              <button className="btn btn-secondary btn-sm" onClick={copyToClipboard} disabled={!editedBody.trim()}>
                Copy
              </button>
            </div>

            {!deliveryConnected && (
              <div className="text-xs text-[var(--color-text-secondary)] bg-[var(--color-bg-card)] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span>Want 1-click direct sending with automatic PDF resume attachments? Add a Gmail App Password in Settings (takes 60s).</span>
                <button className="text-[var(--color-accent)] hover:underline shrink-0" onClick={() => navigate('/settings')}>
                  Setup SMTP →
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
