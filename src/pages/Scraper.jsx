import { useState, useEffect } from 'react';
import { useToast } from '../App';

export default function Scraper() {
  const [listings, setListings] = useState([]);
  const [status, setStatus] = useState(null);
  const [scraping, setScraping] = useState(false);
  const [filter, setFilter] = useState('all');
  const addToast = useToast();

  useEffect(() => { fetchListings(); fetchStatus(); }, []);

  async function fetchListings() {
    try {
      const res = await fetch('/api/scraper/listings');
      setListings(await res.json());
    } catch (err) { console.error(err); }
  }

  async function fetchStatus() {
    try {
      const res = await fetch('/api/scraper/status');
      setStatus(await res.json());
    } catch (err) { console.error(err); }
  }

  async function startScrape() {
    setScraping(true);
    addToast('Scrape started — this may take a few minutes...', 'info');
    try {
      await fetch('/api/scraper/run', { method: 'POST' });
      // Poll for completion
      const poll = setInterval(async () => {
        const res = await fetch('/api/scraper/status');
        const data = await res.json();
        if (!data.inProgress) {
          clearInterval(poll);
          setScraping(false);
          fetchListings();
          fetchStatus();
          addToast(`Scrape complete! ${data.lastResult?.totalStored || 0} new listings found.`, 'success');
        }
      }, 3000);
    } catch (err) {
      setScraping(false);
      addToast('Scrape failed: ' + err.message, 'error');
    }
  }

  const filteredListings = filter === 'all' 
    ? listings 
    : filter === 'new' 
      ? listings.filter(l => l.is_new) 
      : listings.filter(l => l.source === filter);

  const newCount = listings.filter(l => l.is_new).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Job Scraper</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">
            {listings.length} listings found · Last scrape: {status?.lastScrape === 'Never' ? 'Never' : new Date(status?.lastScrape).toLocaleString()}
          </p>
        </div>
        <button className="btn btn-primary" onClick={startScrape} disabled={scraping}>
          {scraping ? (
            <><span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" /> Scraping...</>
          ) : (
            <>🔍 Scrape Now</>
          )}
        </button>
      </div>

      {/* Progress / Status */}
      {scraping && (
        <div className="glass-accent rounded-xl p-4">
          <div className="flex items-center gap-3">
            <span className="animate-spin inline-block w-5 h-5 border-2 border-[var(--color-accent)] border-t-transparent rounded-full" />
            <span className="text-sm">Scraping Internshala, Unstop, and company career pages...</span>
          </div>
          <div className="mt-3 h-2 bg-[var(--color-bg-input)] rounded-full overflow-hidden">
            <div className="h-full bg-[var(--color-accent)] rounded-full animate-pulse" style={{ width: '60%' }} />
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        {[
          { value: 'all', label: `All (${listings.length})` },
          { value: 'new', label: `New (${newCount})` },
          { value: 'internshala', label: 'Internshala' },
          { value: 'unstop', label: 'Unstop' },
          { value: 'career_page', label: 'Career Pages' },
        ].map(f => (
          <button key={f.value}
                  className={`btn btn-sm ${filter === f.value ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>

      {/* Listings */}
      {filteredListings.length === 0 ? (
        <div className="text-center py-16 text-[var(--color-text-muted)]">
          <p className="text-5xl mb-4">🔍</p>
          <p className="text-lg">No listings found yet.</p>
          <p className="text-sm mt-2">Click "Scrape Now" to search for internships.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredListings.map((listing, i) => (
            <div key={listing.id} className="glass rounded-xl p-5 hover:border-[var(--color-accent)] transition-all duration-200"
                 style={{ animationDelay: `${i * 30}ms` }}>
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    {listing.is_new && <span className="text-[8px] bg-[var(--color-accent)] text-white px-1.5 py-0.5 rounded-full font-bold">NEW</span>}
                    <h3 className="font-semibold text-[var(--color-text-primary)] line-clamp-1">{listing.role_title}</h3>
                  </div>
                  <p className="text-sm text-[var(--color-text-secondary)] mt-1">{listing.company_name || 'Unknown Company'}</p>
                </div>
                <span className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)] bg-[var(--color-bg-input)] px-2 py-1 rounded-md">
                  {listing.source}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-[var(--color-text-muted)] mt-3">
                <span>📍 {listing.location || 'India'}</span>
                {listing.deadline && <span>⏰ {listing.deadline}</span>}
                <span>📅 {new Date(listing.scraped_at).toLocaleDateString()}</span>
              </div>
              {listing.apply_link && (
                <a href={listing.apply_link} target="_blank" rel="noopener"
                   className="btn btn-primary btn-sm mt-3 w-full">
                  Apply Now →
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
