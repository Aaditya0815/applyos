import { useState, useEffect } from 'react';
import { useToast } from '../App';

const KANBAN_COLUMNS = [
  { id: 'not_started', label: 'Not Started', color: '#5A5A6A' },
  { id: 'email_drafted', label: 'Drafted', color: '#F59E0B' },
  { id: 'sent', label: 'Sent', color: '#3B82F6' },
  { id: 'replied', label: 'Replied', color: '#22C55E' },
  { id: 'interview', label: 'Interview', color: '#A855F7' },
  { id: 'rejected', label: 'Closed', color: '#EF4444' },
];

export default function Tracker() {
  const [applications, setApplications] = useState([]);
  const [view, setView] = useState('kanban');
  const [loading, setLoading] = useState(true);
  const [draggedApp, setDraggedApp] = useState(null);
  const addToast = useToast();

  useEffect(() => { fetchApplications(); }, []);

  async function fetchApplications() {
    try {
      const res = await fetch('/api/applications');
      setApplications(await res.json());
    } catch (err) {
      addToast('Failed to load applications', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(appId, newStatus) {
    try {
      await fetch(`/api/applications/${appId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      fetchApplications();
      addToast(`Status updated to ${newStatus.replace('_', ' ')}`, 'success');
    } catch (err) {
      addToast('Failed to update status', 'error');
    }
  }

  async function generateFollowUp(appId) {
    try {
      const res = await fetch('/api/email/follow-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ application_id: appId })
      });
      const data = await res.json();
      if (data.error) {
        addToast(data.error, 'error');
      } else {
        addToast('Follow-up email generated! Check the Compose page.', 'success');
      }
    } catch (err) {
      addToast('Follow-up generation failed', 'error');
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
    } catch (err) {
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
      updateStatus(draggedApp.id, status);
    }
    setDraggedApp(null);
  }

  function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }

  function daysSince(dateStr) {
    if (!dateStr) return null;
    return Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Application Tracker</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">{applications.length} applications tracked</p>
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-lg overflow-hidden border border-[var(--color-border)]">
            <button className={`px-3 py-1.5 text-sm ${view === 'kanban' ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]'}`}
                    onClick={() => setView('kanban')}>Kanban</button>
            <button className={`px-3 py-1.5 text-sm ${view === 'list' ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)]'}`}
                    onClick={() => setView('list')}>List</button>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={exportCSV}>📥 Export CSV</button>
        </div>
      </div>

      {applications.length === 0 ? (
        <div className="text-center py-20 text-[var(--color-text-muted)]">
          <p className="text-5xl mb-4">📋</p>
          <p className="text-lg">No applications yet</p>
          <p className="text-sm mt-2">Go to <span className="text-[var(--color-accent)]">Compose</span> to start generating and sending emails</p>
        </div>
      ) : view === 'kanban' ? (
        /* Kanban View */
        <div className="flex gap-4 overflow-x-auto pb-4" style={{ minHeight: '500px' }}>
          {KANBAN_COLUMNS.map(col => {
            const colApps = applications.filter(a => a.status === col.id || (col.id === 'rejected' && (a.status === 'rejected' || a.status === 'offer')));
            return (
              <div key={col.id}
                   className="flex-shrink-0 w-[280px]"
                   onDrop={e => handleDrop(e, col.id)}
                   onDragOver={handleDragOver}>
                {/* Column Header */}
                <div className="flex items-center gap-2 mb-3 px-1">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: col.color }} />
                  <span className="font-semibold text-sm">{col.label}</span>
                  <span className="text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-card)] px-1.5 py-0.5 rounded-full">{colApps.length}</span>
                </div>

                {/* Cards */}
                <div className="space-y-3 min-h-[200px] p-2 rounded-xl bg-[var(--color-bg-card)]/30">
                  {colApps.map(app => (
                    <div key={app.id}
                         draggable
                         onDragStart={e => handleDragStart(e, app)}
                         className="glass rounded-lg p-4 cursor-grab active:cursor-grabbing hover:border-[var(--color-accent)] transition-all duration-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-medium text-sm">{app.company_name}</span>
                        <span className={`badge badge-${app.company_category}`} style={{ fontSize: '9px' }}>{app.company_category}</span>
                      </div>
                      {app.contact_name && (
                        <p className="text-xs text-[var(--color-text-muted)]">👤 {app.contact_name}</p>
                      )}
                      {app.resume_used && (
                        <p className="text-xs text-[var(--color-text-muted)]">📄 {app.resume_used}</p>
                      )}
                      {app.sent_at && (
                        <p className="text-xs text-[var(--color-text-muted)] mt-1">
                          📅 Sent {daysSince(app.sent_at)}d ago
                        </p>
                      )}
                      {app.status === 'sent' && daysSince(app.sent_at) >= 7 && (
                        <button className="btn btn-ghost btn-sm mt-2 text-[var(--color-warning)] w-full"
                                onClick={() => generateFollowUp(app.id)}>
                          🔄 Generate Follow-Up
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* List View */
        <div className="glass rounded-xl overflow-hidden">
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
                  <td className="p-4 font-medium">{app.company_name}</td>
                  <td className="p-4"><span className={`badge badge-${app.company_category}`}>{app.company_category}</span></td>
                  <td className="p-4 text-[var(--color-text-secondary)]">{app.contact_name || app.contact_email || '—'}</td>
                  <td className="p-4 text-[var(--color-text-secondary)]">{app.resume_used || '—'}</td>
                  <td className="p-4">
                    <select value={app.status} onChange={e => updateStatus(app.id, e.target.value)}
                            className="text-xs py-1 px-2">
                      {KANBAN_COLUMNS.map(col => (
                        <option key={col.id} value={col.id}>{col.label}</option>
                      ))}
                      <option value="offer">Offer</option>
                    </select>
                  </td>
                  <td className="p-4 text-[var(--color-text-muted)]">
                    {app.sent_at ? `${daysSince(app.sent_at)}d ago` : '—'}
                  </td>
                  <td className="p-4">
                    {app.status === 'sent' && daysSince(app.sent_at) >= 7 && (
                      <button className="btn btn-ghost btn-sm text-[var(--color-warning)]"
                              onClick={() => generateFollowUp(app.id)}>
                        Follow Up
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
