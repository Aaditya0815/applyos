import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../App';

const SOURCE_FILTERS = [
  { value: 'all', label: 'All Sources' },
  { value: 'saved', label: 'Saved' },
  { value: 'new', label: 'Unread' },
  { value: 'greenhouse', label: 'Greenhouse' },
  { value: 'ashby', label: 'Ashby' },
  { value: 'lever', label: 'Lever' },
  { value: 'simplify_github', label: 'SimplifyJobs' },
  { value: 'remotive', label: 'Remotive' },
  { value: 'arbeitnow', label: 'Arbeitnow' },
  { value: 'career_page', label: 'Career Pages' },
];

export default function Scraper() {
  const [listings, setListings] = useState([]);
  const [status, setStatus] = useState(null);
  const [scraping, setScraping] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('match');
  const pollRef = useRef(null);
  const navigate = useNavigate();
  const addToast = useToast();

  useEffect(() => {
    fetchListings();
    fetchStatus();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [sort]);

  async function fetchListings() {
    try {
      const res = await fetch(`/api/scraper/listings?sort=${sort}`);
      setListings(await res.json());
    } catch { /* ignore */ }
  }

  async function fetchStatus() {
    try {
      const res = await fetch('/api/scraper/status');
      const data = await res.json();
      setStatus(data);
      if (data.inProgress && !pollRef.current) {
        setScraping(true);
        startPolling();
      }
    } catch { /* ignore */ }
  }

  function startPolling() {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch('/api/scraper/status');
        const data = await res.json();
        setStatus(data);
        if (!data.inProgress) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setScraping(false);
          fetchListings();
          const stored = data.lastResult?.totalStored ?? 0;
          const found = data.lastResult?.totalFound ?? 0;
          addToast(`Job sync complete: ${found} live roles scanned, ${stored} new stored!`, 'success');
        }
      } catch {
        clearInterval(pollRef.current);
        pollRef.current = null;
        setScraping(false);
      }
    }, 1500);
  }

  async function startScrape() {
    setScraping(true);
    addToast('Syncing live ATS feeds (Greenhouse, Lever, Ashby, SimplifyJobs, Remotive, Arbeitnow)...', 'info');
    try {
      const res = await fetch('/api/scraper/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) {
        const d = await res.json();
        addToast(d.error || 'Scrape already running', 'error');
      }
      startPolling();
    } catch (err) {
      setScraping(false);
      addToast('Scrape failed: ' + err.message, 'error');
    }
  }

  async function toggleSave(id) {
    const res = await fetch(`/api/scraper/listings/${id}/save`, { method: 'PUT' });
    if (res.ok) {
      const { saved } = await res.json();
      setListings(prev => prev.map(l => l.id === id ? { ...l, saved: saved ? 1 : 0, is_new: 0 } : l));
    }
  }

  async function deleteListing(id) {
    await fetch(`/api/scraper/listings/${id}`, { method: 'DELETE' });
    setListings(prev => prev.filter(l => l.id !== id));
  }

  async function markAllRead() {
    await fetch('/api/scraper/listings/read-all', { method: 'PUT' });
    setListings(prev => prev.map(l => ({ ...l, is_new: 0 })));
    addToast('All listings marked as read', 'info');
  }

  async function draftOutreach(listing) {
    try {
      const res = await fetch(`/api/scraper/listings/${listing.id}/prepare-outreach`, { method: 'POST' });
      const data = await res.json();
      if (data.company_id) {
        navigate(`/compose?company=${data.company_id}&listing=${listing.id}`);
      }
    } catch {
      addToast('Could not open composer for listing', 'error');
    }
  }

  const filtered = listings.filter(l => {
    if (filter === 'saved' && !l.saved) return false;
    if (filter === 'new' && !l.is_new) return false;
    if (!['all', 'saved', 'new'].includes(filter) && l.source !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${l.role_title} ${l.company_name} ${l.location} ${l.tags}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const newCount = listings.filter(l => l.is_new).length;

  function scoreBadgeClass(score) {
    if (score >= 70) return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    if (score >= 45) return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    return 'bg-[var(--color-bg-input)] text-[var(--color-text-muted)] border-[var(--color-border)]';
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Live Job & Internship Feed</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">
            {listings.length} roles indexed · Ranked by profile fit · Last sync: {status?.lastScrape && status.lastScrape !== 'Never' ? new Date(status.lastScrape).toLocaleString() : 'Never'}
          </p>
        </div>
        <div className="flex gap-2">
          {newCount > 0 && (
            <button className="btn btn-secondary btn-sm" onClick={markAllRead}>Mark All Read ({newCount})</button>
          )}
          <button className="btn btn-primary" onClick={startScrape} disabled={scraping}>
            {scraping ? (
              <><span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" /> Syncing Live Feeds...</>
            ) : (
              <>Sync Live Jobs</>
            )}
          </button>
        </div>
      </div>

      {/* Live Progress */}
      {scraping && (
        <div className="glass-accent rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span>{status?.progress?.stage || 'Fetching public ATS & internship feeds...'}</span>
            <span className="font-mono text-xs text-[var(--color-accent)]">{status?.progress?.percent || 10}%</span>
          </div>
          <div className="h-2 bg-[var(--color-bg-input)] rounded-full overflow-hidden">
            <div className="h-full bg-[var(--color-accent)] transition-all duration-300" style={{ width: `${status?.progress?.percent || 15}%` }} />
          </div>
        </div>
      )}

      {/* Search + Sort */}
      <div className="flex flex-wrap gap-3 items-center">
        <input
          type="text"
          placeholder="Filter by role, company, location (e.g. intern, robotics, India, remote, C++)..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[240px]"
        />
        <select value={sort} onChange={e => setSort(e.target.value)} className="w-44">
          <option value="match">Sort: Best Match %</option>
          <option value="newest">Sort: Newest First</option>
        </select>
      </div>

      {/* Source Filter Pills */}
      <div className="flex gap-2 flex-wrap">
        {SOURCE_FILTERS.map(f => {
          const count = f.value === 'all' ? listings.length
            : f.value === 'saved' ? listings.filter(l => l.saved).length
            : f.value === 'new' ? newCount
            : listings.filter(l => l.source === f.value).length;
          return (
            <button
              key={f.value}
              className={`btn btn-sm ${filter === f.value ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilter(f.value)}
            >
              {f.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Listings Grid */}
      {filtered.length === 0 ? (
        <div className="glass rounded-xl text-center py-16 text-[var(--color-text-muted)]">
          <p className="text-lg font-medium text-[var(--color-text-secondary)]">No matching job listings yet</p>
          <p className="text-sm mt-2">Click <strong>Sync Live Jobs</strong> to pull real-time robotics, drone, AI, and engineering internships from Greenhouse, Lever, Ashby, SimplifyJobs, Remotive & Arbeitnow.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((listing) => (
            <div key={listing.id} className="glass rounded-xl p-5 hover:border-[var(--color-accent)] transition-all duration-200 flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {listing.is_new ? <span className="text-[10px] bg-[var(--color-accent)] text-white px-1.5 py-0.5 rounded font-bold">NEW</span> : null}
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${scoreBadgeClass(listing.match_score || 0)}`}>
                      {listing.match_score || 0}% fit
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)] bg-[var(--color-bg-input)] px-2 py-0.5 rounded">
                      {listing.source.replace('_', ' ')}
                    </span>
                  </div>
                  <h3 className="font-semibold text-[var(--color-text-primary)] mt-2 leading-snug">{listing.role_title}</h3>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">{listing.company_name}</p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button
                    className={`btn btn-ghost btn-sm ${listing.saved ? 'text-amber-400' : ''}`}
                    title={listing.saved ? 'Unsave' : 'Save listing'}
                    onClick={() => toggleSave(listing.id)}
                  >
                    {listing.saved ? '★' : '☆'}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm text-[var(--color-text-muted)] hover:text-[var(--color-danger)]"
                    title="Dismiss listing"
                    onClick={() => deleteListing(listing.id)}
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-text-muted)] mt-2 mb-4">
                <span>{listing.location || 'Check listing'}</span>
                {listing.employment_type && <span>· {listing.employment_type}</span>}
                <span>· {new Date(listing.scraped_at).toLocaleDateString()}</span>
              </div>

              <div className="flex gap-2 mt-auto pt-3 border-t border-[var(--color-border)]">
                <button className="btn btn-primary btn-sm flex-1" onClick={() => draftOutreach(listing)}>
                  Draft Tailored Email →
                </button>
                {listing.apply_link && (
                  <a href={listing.apply_link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                    Open Posting ↗
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
