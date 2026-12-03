import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../App';

const KANBAN_COLUMNS = [
  { id: 'not_started', label: 'Not Started', color: '#64748B' },
  { id: 'email_drafted', label: 'Drafted', color: '#F59E0B' },
  { id: 'sent', label: 'Sent', color: '#3B82F6' },
  { id: 'replied', label: 'Replied', color: '#22C55E' },
  { id: 'interview', label: 'Interview', color: '#A855F7' },
  { id: 'offer', label: 'Offer', color: '#10B981' },
  { id: 'rejected', label: 'Closed', color: '#EF4444' },
];

export default function Tracker() {
  const [applications, setApplications] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [view, setView] = useState('kanban');
  const [loading, setLoading] = useState(true);
  const [draggedApp, setDraggedApp] = useState(null);
  const [activeApp, setActiveApp] = useState(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [followUpDraft, setFollowUpDraft] = useState(null);
  const [generatingFU, setGeneratingFU] = useState(false);
  const [sendingFU, setSendingFU] = useState(false);
  const [checkingReplies, setCheckingReplies] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newApp, setNewApp] = useState({ company_id: '', status: 'not_started', notes: '' });
  const navigate = useNavigate();
  const addToast = useToast();

  useEffect(() => {
    fetchApplications();
    fetch('/api/companies').then(r => r.json()).then(setCompanies).catch(() => {});
  }, []);

  async function fetchApplications() {
    try {
      const res = await fetch('/api/applications');
      const data = await res.json();
      setApplications(data);
      if (activeApp) {
        const refreshed = data.find(a => a.id === activeApp.id);
        if (refreshed) setActiveApp(refreshed);
      }
    } catch {
      addToast('Failed to load applications', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function updateApplication(appId, payload) {
    try {
      const res = await fetch(`/api/applications/${appId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        fetchApplications();
        addToast('Application updated', 'success');
      }
    } catch {
      addToast('Failed to update application', 'error');
    }
  }

  async function deleteApplication(appId) {
    if (!window.confirm('Delete this application record?')) return;
    await fetch(`/api/applications/${appId}`, { method: 'DELETE' });
    setActiveApp(null);
    setFollowUpDraft(null);
    addToast('Application deleted', 'info');
    fetchApplications();
  }

  async function createManualApplication() {
    if (!newApp.company_id) return;
    const res = await fetch('/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newApp, company_id: parseInt(newApp.company_id, 10) })
    });
    if (res.ok) {
      setShowNewModal(false);
      setNewApp({ company_id: '', status: 'not_started', notes: '' });
      addToast('Application added to tracker', 'success');
      fetchApplications();
    }
  }

  async function generateFollowUp(app) {
    setActiveApp(app);
    setNotesDraft(app.notes || '');
    setGeneratingFU(true);
    try {
      const res = await fetch('/api/email/follow-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ application_id: app.id })
      });
      const data = await res.json();
      if (data.error) {
        addToast(data.error, 'error');
      } else {
        setFollowUpDraft({
          to: data.to || app.contact_email || (app.company_website ? `careers@${app.company_website}` : ''),
          subject: data.subject || '',
          body: data.body || '',
          provider: data.provider_used || 'smart_local'
        });
        addToast('Follow-up email ready to review & send!', 'success');
      }
    } catch {
      addToast('Follow-up generation failed', 'error');
    } finally {
      setGeneratingFU(false);
    }
  }

  async function sendFollowUp(markManual = false) {
    if (!activeApp || !followUpDraft) return;
    setSendingFU(true);
    try {
      const res = await fetch('/api/email/send-follow-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          application_id: activeApp.id,
          to: followUpDraft.to,
          subject: followUpDraft.subject,
          body: followUpDraft.body,
          mark_manual: markManual
        })
      });
      const data = await res.json();
      if (data.sent) {
        addToast(`Follow-up sent to ${activeApp.company_name}!`, 'success');
        setFollowUpDraft(null);
        fetchApplications();
      } else if (data.fallback) {
        window.open(data.gmailComposeUrl || data.mailtoUrl, '_blank');
        addToast('Opened Gmail Web — click "Log Manual Follow-Up" after sending.', 'info');
      } else {
        addToast(data.error || 'Follow-up send failed', 'error');
      }
    } finally {
      setSendingFU(false);
    }
  }

  async function checkReplies() {
    setCheckingReplies(true);
    try {
      const res = await fetch('/api/applications/check-replies', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Reply check failed', 'error');
      } else {
        addToast(data.message, data.repliesFound > 0 ? 'success' : 'info');
        if (data.repliesFound > 0) fetchApplications();
      }
    } catch {
      addToast('Failed to check Gmail replies', 'error');
    } finally {
      setCheckingReplies(false);
    }
  }

  async function exportCSV() {
    try {
      const res = await fetch('/api/applications/export', { method: 'POST' });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'applyos_applications.csv';
      a.click();
      URL.revokeObjectURL(url);
      addToast('CSV exported', 'success');
    } catch {
      addToast('Export failed', 'error');
    }
  }

  function handleDragStart(e, app) {
    setDraggedApp(app);
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleDrop(e, status) {
    e.preventDefault();
    if (draggedApp && draggedApp.status !== status) {
      updateApplication(draggedApp.id, { status });
    }
    setDraggedApp(null);
  }

  function daysSince(dateStr) {
    if (!dateStr) return null;
    return Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24)));
  }

  function openDetail(app) {
    setActiveApp(app);
    setNotesDraft(app.notes || '');
    setFollowUpDraft(null);
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-48 skeleton" />
        <div className="h-96 skeleton" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Application Tracker</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">{applications.length} applications · Drag cards across columns or click any card for details & follow-ups</p>
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-lg overflow-hidden border border-[var(--color-border)]">
            <button
              className={`px-3 py-1.5 text-sm ${view === 'kanban' ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]'}`}
              onClick={() => setView('kanban')}
            >
              Kanban
            </button>
            <button
              className={`px-3 py-1.5 text-sm ${view === 'list' ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]'}`}
              onClick={() => setView('list')}
            >
              List
            </button>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={checkReplies} disabled={checkingReplies}>
            {checkingReplies ? 'Scanning Inbox...' : 'Check Gmail Replies'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={exportCSV}>Export CSV</button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowNewModal(true)}>+ Track Application</button>
        </div>
      </div>

      {applications.length === 0 ? (
        <div className="glass rounded-xl text-center py-20 text-[var(--color-text-muted)]">
          <p className="text-lg font-medium text-[var(--color-text-secondary)]">No applications tracked yet</p>
          <p className="text-sm mt-2">
            Draft or send an email in <button onClick={() => navigate('/compose')} className="text-[var(--color-accent)] hover:underline">Compose</button>, or click <strong>+ Track Application</strong>.
          </p>
        </div>
      ) : view === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4" style={{ minHeight: '520px' }}>
          {KANBAN_COLUMNS.map(col => {
            const colApps = applications.filter(a => a.status === col.id);
            return (
              <div
                key={col.id}
                className="flex-shrink-0 w-[265px]"
                onDrop={e => handleDrop(e, col.id)}
                onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
              >
                <div className="flex items-center gap-2 mb-3 px-1">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: col.color }} />
                  <span className="font-semibold text-sm">{col.label}</span>
                  <span className="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-card)] px-1.5 py-0.5 rounded-full">{colApps.length}</span>
                </div>

                <div className="space-y-3 min-h-[240px] p-2 rounded-xl bg-[var(--color-bg-card)]/30 border border-[var(--color-border)]/40">
                  {colApps.map(app => {
                    const days = daysSince(app.sent_at);
                    return (
                      <div
                        key={app.id}
                        draggable
                        onDragStart={e => handleDragStart(e, app)}
                        onClick={() => openDetail(app)}
                        className="glass rounded-lg p-3.5 cursor-pointer hover:border-[var(--color-accent)] transition-all duration-200"
                      >
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <span className="font-medium text-sm leading-tight">{app.company_name}</span>
                          <span className={`badge badge-${app.company_category}`} style={{ fontSize: '9px' }}>{app.company_category}</span>
                        </div>
                        {app.contact_email && (
                          <p className="text-xs text-[var(--color-text-muted)] truncate">{app.contact_name || app.contact_email}</p>
                        )}
                        {app.resume_used && (
                          <p className="text-[11px] text-[var(--color-text-secondary)] truncate mt-1">{app.resume_used}</p>
                        )}
                        {app.sent_at && (
                          <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
                            Sent {days}d ago{app.follow_up_count > 0 ? ` · ${app.follow_up_count} follow-up${app.follow_up_count > 1 ? 's' : ''}` : ''}
                          </p>
                        )}
                        {app.status === 'sent' && days !== null && days >= 7 && (
                          <button
                            className="btn btn-secondary btn-sm mt-2 text-[var(--color-warning)] w-full"
                            onClick={e => { e.stopPropagation(); generateFollowUp(app); }}
                          >
                            Generate Follow-Up
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="glass rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)]">
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Company</th>
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Category</th>
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Contact</th>
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Resume</th>
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Status</th>
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Sent</th>
                <th className="text-left p-4 text-[var(--color-text-muted)] font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {applications.map(app => (
                <tr key={app.id} className="border-b border-[var(--color-border)] hover:bg-[var(--color-bg-card-hover)] transition-colors">
                  <td className="p-4 font-medium cursor-pointer hover:text-[var(--color-accent)]" onClick={() => openDetail(app)}>
                    {app.company_name}
                  </td>
                  <td className="p-4"><span className={`badge badge-${app.company_category}`}>{app.company_category}</span></td>
                  <td className="p-4 text-[var(--color-text-secondary)]">{app.contact_name || app.contact_email || '—'}</td>
                  <td className="p-4 text-[var(--color-text-secondary)]">{app.resume_used || '—'}</td>
                  <td className="p-4">
                    <select
                      value={app.status}
                      onChange={e => updateApplication(app.id, { status: e.target.value })}
                      className="text-xs py-1 px-2 w-32"
                    >
                      {KANBAN_COLUMNS.map(col => <option key={col.id} value={col.id}>{col.label}</option>)}
                    </select>
                  </td>
                  <td className="p-4 text-[var(--color-text-muted)]">{app.sent_at ? `${daysSince(app.sent_at)}d ago` : '—'}</td>
                  <td className="p-4 flex gap-1.5">
                    <button className="btn btn-secondary btn-sm" onClick={() => openDetail(app)}>Details</button>
                    <button className="btn btn-ghost btn-sm text-[var(--color-warning)]" onClick={() => generateFollowUp(app)}>Follow-Up</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Application Detail & Follow-Up Modal */}
      {activeApp && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setActiveApp(null)}>
          <div className="glass rounded-2xl p-6 w-full max-w-2xl space-y-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">{activeApp.company_name}</h2>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {activeApp.contact_email || 'No contact email'} · Resume: {activeApp.resume_used || 'Not set'}
                </p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setActiveApp(null)}>✕</button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Stage</label>
                <select
                  value={activeApp.status}
                  onChange={e => updateApplication(activeApp.id, { status: e.target.value })}
                >
                  {KANBAN_COLUMNS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <button
                  className="btn btn-secondary btn-sm flex-1"
                  onClick={() => navigate(`/compose?company=${activeApp.company_id}`)}
                >
                  Open in Compose
                </button>
                <button
                  className="btn btn-primary btn-sm flex-1"
                  onClick={() => generateFollowUp(activeApp)}
                  disabled={generatingFU}
                >
                  {generatingFU ? 'Generating...' : 'Draft Follow-Up'}
                </button>
              </div>
            </div>

            {activeApp.email_subject && (
              <div className="bg-[var(--color-bg-card)] rounded-lg p-3.5 space-y-1.5">
                <div className="text-xs text-[var(--color-text-muted)]">Original Subject: <strong className="text-[var(--color-text-primary)]">{activeApp.email_subject}</strong></div>
                <pre className="text-xs text-[var(--color-text-secondary)] whitespace-pre-wrap font-mono max-h-40 overflow-y-auto">
                  {activeApp.email_body}
                </pre>
              </div>
            )}

            {/* Generated Follow-Up Composer */}
            {followUpDraft && (
              <div className="glass-accent rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--color-accent)]">Follow-Up Email ({followUpDraft.provider})</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => setFollowUpDraft(null)}>Dismiss</button>
                </div>
                <input
                  placeholder="Recipient email"
                  value={followUpDraft.to}
                  onChange={e => setFollowUpDraft({ ...followUpDraft, to: e.target.value })}
                />
                <input
                  placeholder="Subject"
                  value={followUpDraft.subject}
                  onChange={e => setFollowUpDraft({ ...followUpDraft, subject: e.target.value })}
                />
                <textarea
                  rows={6}
                  className="font-mono text-xs"
                  value={followUpDraft.body}
                  onChange={e => setFollowUpDraft({ ...followUpDraft, body: e.target.value })}
                />
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary btn-sm flex-1" onClick={() => sendFollowUp(false)} disabled={sendingFU}>
                    {sendingFU ? 'Sending...' : 'Send Follow-Up'}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => sendFollowUp(true)} disabled={sendingFU}>
                    Log Manual Follow-Up
                  </button>
                </div>
              </div>
            )}

            {/* Notes */}
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Interview / Outreach Notes</label>
              <textarea
                rows={3}
                placeholder="Add interview dates, recruiter phone numbers, technical round notes..."
                value={notesDraft}
                onChange={e => setNotesDraft(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--color-border)]">
              <button className="btn btn-danger btn-sm" onClick={() => deleteApplication(activeApp.id)}>Delete</button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => updateApplication(activeApp.id, { notes: notesDraft })}
              >
                Save Notes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Track Application Modal */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowNewModal(false)}>
          <div className="glass rounded-2xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold">Track New Application</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Company*</label>
                <select value={newApp.company_id} onChange={e => setNewApp({ ...newApp, company_id: e.target.value })}>
                  <option value="">Select company...</option>
                  {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Initial Stage</label>
                <select value={newApp.status} onChange={e => setNewApp({ ...newApp, status: e.target.value })}>
                  {KANBAN_COLUMNS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Notes</label>
                <textarea rows={3} value={newApp.notes} onChange={e => setNewApp({ ...newApp, notes: e.target.value })} placeholder="Applied via portal / referral..." />
              </div>
              <div className="flex justify-end gap-2">
                <button className="btn btn-secondary btn-sm" onClick={() => setShowNewModal(false)}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={createManualApplication} disabled={!newApp.company_id}>Add to Tracker</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
