import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../App';

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Categories' },
  { value: 'robotics', label: '🤖 Robotics' },
  { value: 'drone', label: '🚁 Drone' },
  { value: 'defence', label: '🛡️ Defence' },
  { value: 'aerospace', label: '🚀 Aerospace' },
  { value: 'ai_software', label: '🧠 AI/Software' },
];

export default function Companies() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [miningId, setMiningId] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCompany, setNewCompany] = useState({ name: '', category: 'robotics', website: '' });
  const navigate = useNavigate();
  const addToast = useToast();

  useEffect(() => { fetchCompanies(); }, [category, search]);

  async function fetchCompanies() {
    try {
      const params = new URLSearchParams();
      if (category !== 'all') params.set('category', category);
      if (search) params.set('search', search);
      const res = await fetch(`/api/companies?${params}`);
      setCompanies(await res.json());
    } catch (err) {
      addToast('Failed to load companies', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function mineContacts(companyId) {
    setMiningId(companyId);
    try {
      const res = await fetch(`/api/mine/${companyId}`, { method: 'POST' });
      const data = await res.json();
      if (data.error) {
        addToast(data.error, 'error');
      } else {
        addToast(`Found ${data.contactsStored || data.contacts?.length || 0} contacts for ${data.company}`, 'success');
        fetchCompanies();
      }
    } catch (err) {
      addToast('Mining failed: ' + err.message, 'error');
    } finally {
      setMiningId(null);
    }
  }

  async function mineAll() {
    try {
      const res = await fetch('/api/mine', { method: 'POST' });
      const data = await res.json();
      addToast(data.message, 'info');
    } catch (err) {
      addToast('Batch mining failed', 'error');
    }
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
        setNewCompany({ name: '', category: 'robotics', website: '' });
        fetchCompanies();
      }
    } catch (err) {
      addToast('Failed to add company', 'error');
    }
  }

  function getConfidenceStyle(score) {
    if (score >= 80) return 'confidence-high';
    if (score >= 50) return 'confidence-medium';
    return 'confidence-low';
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Companies</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">{companies.length} companies in database</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary" onClick={mineAll}>⛏️ Mine All Contacts</button>
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>+ Add Company</button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 items-center">
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            placeholder="Search companies..."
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
          {[...Array(6)].map((_, i) => <div key={i} className="h-48 skeleton" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {companies.map((company, i) => (
            <div key={company.id}
                 className="glass rounded-xl p-5 hover:border-[var(--color-accent)] transition-all duration-300 group"
                 style={{ animationDelay: `${i * 30}ms` }}>
              {/* Header */}
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-[var(--color-text-primary)] group-hover:text-[var(--color-accent)] transition-colors">{company.name}</h3>
                  <a href={`https://${company.website}`} target="_blank" rel="noopener" className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-accent)]">
                    {company.website}
                  </a>
                </div>
                <span className={`badge badge-${company.category}`}>{company.category}</span>
              </div>

              {/* Resume */}
              <div className="text-xs text-[var(--color-text-muted)] mb-3 flex items-center gap-1">
                📄 {company.recommended_resume?.label}
              </div>

              {/* Contacts */}
              {company.contacts?.length > 0 ? (
                <div className="space-y-2 mb-3">
                  {company.contacts.slice(0, 2).map((contact, j) => (
                    <div key={j} className="flex items-center justify-between text-sm bg-[var(--color-bg-card)] rounded-lg px-3 py-2">
                      <div>
                        <div className="font-medium text-[var(--color-text-primary)]">{contact.name || contact.email}</div>
                        {contact.title && <div className="text-xs text-[var(--color-text-muted)]">{contact.title}</div>}
                      </div>
                      <span className={`text-xs font-semibold ${getConfidenceStyle(contact.confidence_score)}`}>
                        {contact.confidence_score}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-[var(--color-text-muted)] mb-3 py-2">No contacts mined yet</div>
              )}

              {/* Status */}
              {company.latest_application && (
                <div className="text-xs text-[var(--color-text-muted)] mb-3">
                  Status: <span className="font-medium text-[var(--color-text-primary)]">{company.latest_application.status.replace('_', ' ')}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 mt-auto pt-2 border-t border-[var(--color-border)]">
                <button className="btn btn-primary btn-sm flex-1"
                        onClick={() => navigate(`/compose?company=${company.id}`)}>
                  ✉️ Generate Email
                </button>
                <button className="btn btn-secondary btn-sm"
                        onClick={() => mineContacts(company.id)}
                        disabled={miningId === company.id}>
                  {miningId === company.id ? '⏳' : '⛏️'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Company Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 animate-fade-in" onClick={() => setShowAddModal(false)}>
          <div className="glass rounded-2xl p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold mb-4">Add Company</h2>
            <div className="space-y-4">
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Company Name</label>
                <input value={newCompany.name} onChange={e => setNewCompany({...newCompany, name: e.target.value})} placeholder="e.g. Tesla" />
              </div>
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Category</label>
                <select value={newCompany.category} onChange={e => setNewCompany({...newCompany, category: e.target.value})}>
                  {CATEGORY_OPTIONS.filter(o => o.value !== 'all').map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Website</label>
                <input value={newCompany.website} onChange={e => setNewCompany({...newCompany, website: e.target.value})} placeholder="e.g. tesla.com" />
              </div>
              <div className="flex gap-2 justify-end">
                <button className="btn btn-secondary" onClick={() => setShowAddModal(false)}>Cancel</button>
                <button className="btn btn-primary" onClick={addCompany} disabled={!newCompany.name}>Add Company</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
