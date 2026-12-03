import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../App';

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Categories' },
  { value: 'robotics', label: 'Robotics' },
  { value: 'drone', label: 'Drone / UAV' },
  { value: 'defence', label: 'Defence' },
  { value: 'aerospace', label: 'Aerospace' },
  { value: 'ai_software', label: 'AI / Software' },
  { value: 'research_lab', label: 'Research Labs (IIT/IISc/DRDO)' },
];

export default function Companies() {
  const [searchParams] = useSearchParams();
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(searchParams.get('category') || 'all');
  const [miningId, setMiningId] = useState(null);
  const [batchStatus, setBatchStatus] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('name,category,website,description,email\n');
  const [importingCsv, setImportingCsv] = useState(false);
  const [contactModalCompany, setContactModalCompany] = useState(null);
  const [newContact, setNewContact] = useState({ name: '', title: '', email: '', linkedin_url: '' });
  const [newCompany, setNewCompany] = useState({
    name: '', category: 'robotics', website: '', description: '', ats_provider: '', ats_slug: ''
  });
  const pollRef = useRef(null);
  const navigate = useNavigate();
  const addToast = useToast();

  useEffect(() => { fetchCompanies(); }, [category, search]);
  useEffect(() => {
    checkBatchStatus();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  async function fetchCompanies() {
    try {
      const params = new URLSearchParams();
      if (category !== 'all') params.set('category', category);
      if (search) params.set('search', search);
      const res = await fetch(`/api/companies?${params}`);
      const data = await res.json();
      setCompanies(data);
      if (contactModalCompany) {
        const refreshed = data.find(c => c.id === contactModalCompany.id);
        if (refreshed) setContactModalCompany(refreshed);
      }
    } catch {
      addToast('Failed to load companies', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function checkBatchStatus() {
    try {
      const res = await fetch('/api/mine/status');
      const data = await res.json();
      setBatchStatus(data);
      if (data.batch?.inProgress && !pollRef.current) {
        startBatchPolling();
      }
    } catch { /* ignore */ }
  }

  function startBatchPolling() {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch('/api/mine/status');
        const data = await res.json();
        setBatchStatus(data);
        if (!data.batch?.inProgress) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          fetchCompanies();
          addToast(`Batch mining finished — ${data.batch?.contactsStored || 0} new contacts stored!`, 'success');
        }
      } catch {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }, 2000);
  }

  async function mineContacts(companyId) {
    setMiningId(companyId);
    try {
      const res = await fetch(`/api/mine/${companyId}`, { method: 'POST' });
      const data = await res.json();
      if (data.error) {
        addToast(data.error, 'error');
      } else {
        addToast(`${data.company}: ${data.summary || `${data.contactsStored} contacts stored`}`, 'success');
        fetchCompanies();
      }
    } catch (err) {
      addToast('Mining failed: ' + err.message, 'error');
    } finally {
      setMiningId(null);
    }
  }

  async function mineBatch() {
    try {
      const res = await fetch('/api/mine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 15 })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Batch mining already running', 'error');
        return;
      }
      addToast(data.message, 'info');
      if (data.status === 'started') startBatchPolling();
    } catch {
      addToast('Batch mining failed', 'error');
    }
  }

  async function stopBatch() {
    await fetch('/api/mine/stop', { method: 'POST' });
    addToast('Stopping after current company...', 'info');
  }

  async function addCompany() {
    try {
      const res = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCompany)
      });
      if (res.ok) {
        addToast('Company added', 'success');
        setShowAddModal(false);
        setNewCompany({ name: '', category: 'robotics', website: '', description: '', ats_provider: '', ats_slug: '' });
        fetchCompanies();
      }
    } catch {
      addToast('Failed to add company', 'error');
    }
  }

  async function importCsv() {
    if (!csvText.trim()) return;
    setImportingCsv(true);
    try {
      const res = await fetch('/api/companies/import-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText })
      });
      const data = await res.json();
      if (res.ok) {
        addToast(data.message, 'success');
        setShowCsvModal(false);
        setCsvText('name,category,website,description,email\n');
        fetchCompanies();
      } else {
        addToast(data.error || 'CSV import failed', 'error');
      }
    } finally {
      setImportingCsv(false);
    }
  }

  async function deleteCompany(id, name) {
    if (!window.confirm(`Remove ${name} from your target list?`)) return;
    await fetch(`/api/companies/${id}`, { method: 'DELETE' });
    addToast(`Removed ${name}`, 'info');
    fetchCompanies();
  }

  async function addManualContact() {
    if (!contactModalCompany || !newContact.email.trim()) return;
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company_id: contactModalCompany.id,
        ...newContact,
        confidence_score: 95,
        source: 'manual'
      })
    });
    if (res.ok) {
      addToast('Contact added', 'success');
      setNewContact({ name: '', title: '', email: '', linkedin_url: '' });
      fetchCompanies();
    } else {
      addToast('Failed to add contact', 'error');
    }
  }

  async function deleteContact(contactId) {
    await fetch(`/api/contacts/${contactId}`, { method: 'DELETE' });
    addToast('Contact deleted', 'info');
    fetchCompanies();
  }

  function getConfidenceStyle(score) {
    if (score >= 75) return 'confidence-high';
    if (score >= 45) return 'confidence-medium';
    return 'confidence-low';
  }

  const batchActive = batchStatus?.batch?.inProgress;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Target Companies</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">
            {companies.length} companies · Fast website + DNS MX contact intelligence (Apollo/Hunter optional)
          </p>
        </div>
        <div className="flex gap-2">
          {batchActive ? (
            <button className="btn btn-danger btn-sm" onClick={stopBatch}>Stop Batch</button>
          ) : (
            <button className="btn btn-secondary btn-sm" onClick={mineBatch}>Mine Next 15 Contacts</button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => setShowCsvModal(true)}>Import CSV</button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowAddModal(true)}>+ Add Company</button>
        </div>
      </div>

      {/* Live Batch Progress Bar */}
      {batchActive && (
        <div className="glass-accent rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span>
              Scanning <strong>{batchStatus.batch.currentCompany || '...'}</strong> ({batchStatus.batch.processed}/{batchStatus.batch.total})
            </span>
            <span className="text-xs text-[var(--color-success)]">
              +{batchStatus.batch.contactsStored} contacts stored
            </span>
          </div>
          <div className="h-2 bg-[var(--color-bg-input)] rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--color-accent)] transition-all duration-300"
              style={{ width: `${Math.max(5, Math.round((batchStatus.batch.processed / Math.max(1, batchStatus.batch.total)) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <input
            type="text"
            placeholder="Search by name, domain, or focus..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10"
          />
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        </div>
        <select value={category} onChange={e => setCategory(e.target.value)} className="w-48">
          {CATEGORY_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
      </div>

      {/* Company Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => <div key={i} className="h-52 skeleton" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {companies.map((company) => (
            <div key={company.id} className="glass rounded-xl p-5 hover:border-[var(--color-accent)] transition-all duration-200 flex flex-col">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <h3 className="font-semibold text-[var(--color-text-primary)] truncate">{company.name}</h3>
                  {company.website && (
                    <a href={`https://${company.website}`} target="_blank" rel="noreferrer" className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-accent)]">
                      {company.website}
                    </a>
                  )}
                </div>
                <span className={`badge badge-${company.category} shrink-0`}>{company.category}</span>
              </div>

              {company.description && (
                <p className="text-xs text-[var(--color-text-secondary)] line-clamp-2 mb-3">{company.description}</p>
              )}

              {/* Signals Row */}
              <div className="flex flex-wrap gap-1.5 mb-3">
                {company.ats_provider && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 uppercase">
                    ATS: {company.ats_provider}
                  </span>
                )}
                {company.mx_verified ? (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-500/30">
                    MX: {company.mail_provider || 'Verified'}
                  </span>
                ) : null}
                {company.open_listings_count > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                    {company.open_listings_count} open role{company.open_listings_count > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {/* Contacts Preview */}
              {company.contacts?.length > 0 ? (
                <div className="space-y-1.5 mb-3">
                  {company.contacts.slice(0, 2).map((contact) => (
                    <div key={contact.id} className="flex items-center justify-between text-xs bg-[var(--color-bg-card)] rounded-lg px-3 py-2 gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--color-text-primary)] truncate">{contact.name || contact.email}</div>
                        <div className="text-[11px] text-[var(--color-text-muted)] truncate">
                          {contact.name ? contact.email : (contact.title || contact.source)}
                        </div>
                      </div>
                      <span className={`text-xs font-semibold shrink-0 ${getConfidenceStyle(contact.confidence_score)}`}>
                        {contact.confidence_score}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[var(--color-text-muted)] mb-3 py-1.5">
                  No contacts yet — click Mine or Contacts to add.
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 mt-auto pt-3 border-t border-[var(--color-border)]">
                <button
                  className="btn btn-primary btn-sm flex-1"
                  onClick={() => navigate(`/compose?company=${company.id}`)}
                >
                  Compose
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  title="Mine contacts via Website + DNS MX (+ Apollo/Hunter if configured)"
                  onClick={() => mineContacts(company.id)}
                  disabled={miningId === company.id}
                >
                  {miningId === company.id ? '...' : 'Mine'}
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setContactModalCompany(company)}
                >
                  Contacts ({company.contacts?.length || 0})
                </button>
                <button
                  className="btn btn-ghost btn-sm text-[var(--color-danger)]"
                  title="Delete company"
                  onClick={() => deleteCompany(company.id, company.name)}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Contacts Management Modal */}
      {contactModalCompany && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setContactModalCompany(null)}>
          <div className="glass rounded-2xl p-6 w-full max-w-lg space-y-4 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">{contactModalCompany.name} — Contacts</h2>
                <p className="text-xs text-[var(--color-text-muted)]">{contactModalCompany.website}</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setContactModalCompany(null)}>✕</button>
            </div>

            {contactModalCompany.contacts?.length > 0 ? (
              <div className="space-y-2">
                {contactModalCompany.contacts.map(c => (
                  <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-bg-card)] gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{c.name || c.email}</div>
                      <div className="text-xs text-[var(--color-text-secondary)] truncate">{c.email}</div>
                      <div className="text-[11px] text-[var(--color-text-muted)]">
                        {c.title || 'Contact'} · {c.source} · <span className={getConfidenceStyle(c.confidence_score)}>{c.confidence_score}%</span>
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => navigate(`/compose?company=${contactModalCompany.id}&contact=${c.id}`)}
                      >
                        Email
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => deleteContact(c.id)}>Del</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--color-text-muted)]">No contacts yet for this company.</p>
            )}

            <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
              <h3 className="text-sm font-semibold">Add Contact Manually</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input placeholder="Email (required)*" value={newContact.email} onChange={e => setNewContact({ ...newContact, email: e.target.value })} />
                <input placeholder="Name (e.g. Priya Sharma)" value={newContact.name} onChange={e => setNewContact({ ...newContact, name: e.target.value })} />
                <input placeholder="Title (e.g. Robotics Lead)" value={newContact.title} onChange={e => setNewContact({ ...newContact, title: e.target.value })} />
                <input placeholder="LinkedIn URL (optional)" value={newContact.linkedin_url} onChange={e => setNewContact({ ...newContact, linkedin_url: e.target.value })} />
              </div>
              <button className="btn btn-primary btn-sm w-full" onClick={addManualContact} disabled={!newContact.email.trim()}>
                + Save Contact
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowCsvModal(false)}>
          <div className="glass rounded-2xl p-6 w-full max-w-xl space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">Bulk Import Companies / Labs (CSV)</h2>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Columns: <code>name,category,website,description,email,ats_provider,ats_slug</code>
                </p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowCsvModal(false)}>✕</button>
            </div>
            <textarea
              rows={8}
              className="font-mono text-xs"
              value={csvText}
              onChange={e => setCsvText(e.target.value)}
              placeholder="name,category,website,description,email&#10;My Robotics Lab,research_lab,lab.edu,Legged locomotion,prof@lab.edu"
            />
            <div className="flex justify-between items-center">
              <label className="btn btn-secondary btn-sm cursor-pointer">
                Load .csv File
                <input
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) file.text().then(setCsvText);
                  }}
                />
              </label>
              <div className="flex gap-2">
                <button className="btn btn-secondary btn-sm" onClick={() => setShowCsvModal(false)}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={importCsv} disabled={importingCsv}>
                  {importingCsv ? 'Importing...' : 'Import Companies'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Company Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowAddModal(false)}>
          <div className="glass rounded-2xl p-6 w-full max-w-md space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold">Add Target Company</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Company Name*</label>
                <input value={newCompany.name} onChange={e => setNewCompany({ ...newCompany, name: e.target.value })} placeholder="e.g. Boston Dynamics" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Category</label>
                  <select value={newCompany.category} onChange={e => setNewCompany({ ...newCompany, category: e.target.value })}>
                    {CATEGORY_OPTIONS.filter(o => o.value !== 'all').map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Website Domain</label>
                  <input value={newCompany.website} onChange={e => setNewCompany({ ...newCompany, website: e.target.value })} placeholder="bostondynamics.com" />
                </div>
              </div>
              <div>
                <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Engineering Focus (used by Email Writer)</label>
                <input value={newCompany.description} onChange={e => setNewCompany({ ...newCompany, description: e.target.value })} placeholder="Legged robotics, perception, locomotion" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[var(--color-text-muted)] mb-1 block">ATS Feed (optional)</label>
                  <select value={newCompany.ats_provider} onChange={e => setNewCompany({ ...newCompany, ats_provider: e.target.value })}>
                    <option value="">None / Auto-detect</option>
                    <option value="greenhouse">Greenhouse</option>
                    <option value="lever">Lever</option>
                    <option value="ashby">Ashby</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-[var(--color-text-muted)] mb-1 block">ATS Board Slug</label>
                  <input value={newCompany.ats_slug} onChange={e => setNewCompany({ ...newCompany, ats_slug: e.target.value })} placeholder="e.g. skydio" />
                </div>
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <button className="btn btn-secondary btn-sm" onClick={() => setShowAddModal(false)}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={addCompany} disabled={!newCompany.name.trim()}>Add Company</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
