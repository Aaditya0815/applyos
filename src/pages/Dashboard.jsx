import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../App';

const CATEGORY_COLORS = {
  robotics: { bg: 'rgba(59,130,246,0.12)', color: '#3B82F6', label: 'Robotics' },
  drone: { bg: 'rgba(34,197,94,0.12)', color: '#22C55E', label: 'Drone / UAV' },
  defence: { bg: 'rgba(239,68,68,0.12)', color: '#EF4444', label: 'Defence' },
  aerospace: { bg: 'rgba(168,85,247,0.12)', color: '#A855F7', label: 'Aerospace' },
  ai_software: { bg: 'rgba(249,115,22,0.12)', color: '#F97316', label: 'AI / Software' },
  research_lab: { bg: 'rgba(6,182,212,0.12)', color: '#06B6D4', label: 'Research Labs' },
};

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [recentApps, setRecentApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const addToast = useToast();

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      const [statsRes, appsRes] = await Promise.all([
        fetch('/api/companies/stats'),
        fetch('/api/applications')
      ]);
      setStats(await statsRes.json());
      setRecentApps((await appsRes.json()).slice(0, 8));
    } catch {
      addToast('Failed to load dashboard data — is the backend running?', 'error');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-48 skeleton" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {[...Array(6)].map((_, i) => <div key={i} className="h-24 skeleton" />)}
        </div>
      </div>
    );
  }

  const statCards = [
    { label: 'Target Companies', value: stats?.totalCompanies || 0, sub: `${stats?.atsConnected || 0} live ATS feeds`, onClick: () => navigate('/companies') },
    { label: 'Contacts Mined', value: stats?.totalContacts || 0, sub: `${stats?.contactsFound || 0} companies covered`, onClick: () => navigate('/companies') },
    { label: 'Live Job Listings', value: stats?.totalListings || 0, sub: `${stats?.newListings || 0} unread`, onClick: () => navigate('/scraper') },
    { label: 'Emails Sent', value: stats?.emailsSent || 0, sub: `${stats?.drafted || 0} drafted`, onClick: () => navigate('/tracker') },
    { label: 'Replies / Interviews', value: `${stats?.replies || 0} / ${stats?.interviews || 0}`, sub: `${stats?.offers || 0} offers`, onClick: () => navigate('/tracker') },
    { label: 'Daily Quota', value: `${stats?.emailsToday || 0}/${stats?.dailyEmailLimit || 15}`, sub: 'Safe outreach pace', onClick: () => navigate('/compose') },
  ];

  const funnelSteps = [
    { label: 'Targets', value: stats?.totalCompanies || 0, color: '#6C63FF' },
    { label: 'With Contacts', value: stats?.contactsFound || 0, color: '#3B82F6' },
    { label: 'Drafted', value: stats?.drafted || 0, color: '#F59E0B' },
    { label: 'Sent', value: stats?.emailsSent || 0, color: '#06B6D4' },
    { label: 'Replied', value: stats?.replies || 0, color: '#22C55E' },
    { label: 'Interview', value: stats?.interviews || 0, color: '#A855F7' },
    { label: 'Offer', value: stats?.offers || 0, color: '#10B981' },
  ];
  const maxFunnel = Math.max(1, ...funnelSteps.map(s => s.value));

  const aiLabel = stats?.activeAI?.provider === 'smart_local'
    ? 'Smart Local Engine (Zero API Key)'
    : `${stats?.activeAI?.provider} (${stats?.activeAI?.model})`;

  const deliveryLabel = stats?.delivery?.activeMethod === 'smtp'
    ? `SMTP Ready (${stats.delivery.smtpUser})`
    : stats?.delivery?.activeMethod === 'gmail_oauth'
      ? 'Gmail OAuth Connected'
      : 'Gmail Web / Mailto Mode';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">Internship discovery, contact intelligence, and cold outreach command center</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/scraper')}>Fetch Live Jobs</button>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/companies')}>Mine Contacts</button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/compose')}>+ Compose Email</button>
        </div>
      </div>

      {/* Active Engine Status Strip */}
      <div className="glass-accent rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--color-success)]" />
            <span className="text-[var(--color-text-muted)]">Writer:</span>
            <span className="font-medium">{aiLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${stats?.delivery?.connected ? 'bg-[var(--color-success)]' : 'bg-[var(--color-warning)]'}`} />
            <span className="text-[var(--color-text-muted)]">Delivery:</span>
            <span className="font-medium">{deliveryLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--color-text-muted)]">Last Job Sync:</span>
            <span className="font-medium">
              {stats?.lastScrape && stats.lastScrape !== 'Never' ? new Date(stats.lastScrape).toLocaleString() : 'Not run yet'}
            </span>
          </div>
        </div>
        <button className="btn btn-ghost btn-sm text-[var(--color-accent)]" onClick={() => navigate('/settings')}>
          Configure →
        </button>
      </div>

      {/* Follow-Ups Due Banner */}
      {stats?.followUpsDue?.length > 0 && (
        <div className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
             style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)' }}>
          <div>
            <div className="font-semibold text-sm text-[var(--color-warning)]">
              {stats.followUpsDue.length} application{stats.followUpsDue.length > 1 ? 's' : ''} ready for a 7-day follow-up
            </div>
            <div className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              {stats.followUpsDue.slice(0, 4).map(f => f.company_name).join(', ')}
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/tracker')}>
            Send Follow-Ups →
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {statCards.map((card, i) => (
          <div
            key={i}
            onClick={card.onClick}
            className="glass rounded-xl p-4 hover:border-[var(--color-accent)] transition-all duration-200 cursor-pointer group"
          >
            <div className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider">{card.label}</div>
            <div className="text-2xl font-bold text-[var(--color-text-primary)] group-hover:text-[var(--color-accent)] transition-colors mt-2">
              {card.value}
            </div>
            <div className="text-xs text-[var(--color-text-secondary)] mt-1">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Pipeline Funnel + Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-4">Outreach Pipeline Funnel</h2>
          <div className="space-y-3">
            {funnelSteps.map((step) => (
              <div key={step.label} className="flex items-center gap-3">
                <div className="w-24 text-xs text-[var(--color-text-secondary)]">{step.label}</div>
                <div className="flex-1 h-2.5 rounded-full bg-[var(--color-bg-input)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(step.value > 0 ? 4 : 0, Math.round((step.value / maxFunnel) * 100))}%`,
                      background: step.color
                    }}
                  />
                </div>
                <div className="w-10 text-right text-xs font-semibold">{step.value}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="glass rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">Companies by Sector</h2>
            <span className="text-xs text-[var(--color-text-muted)]">Click to filter</span>
          </div>
          <div className="flex flex-wrap gap-3">
            {stats?.categories?.map((cat, i) => {
              const style = CATEGORY_COLORS[cat.category] || CATEGORY_COLORS.robotics;
              return (
                <button
                  key={i}
                  onClick={() => navigate(`/companies?category=${cat.category}`)}
                  className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg transition-transform hover:-translate-y-0.5 cursor-pointer"
                  style={{ background: style.bg, border: `1px solid ${style.color}40` }}
                >
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: style.color }} />
                  <span className="text-sm font-medium" style={{ color: style.color }}>{style.label}</span>
                  <span className="text-sm font-bold text-[var(--color-text-primary)]">{cat.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="glass rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Recent Applications</h2>
          {recentApps.length > 0 && (
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tracker')}>View All →</button>
          )}
        </div>
        {recentApps.length === 0 ? (
          <div className="text-center py-8 text-[var(--color-text-muted)]">
            <p className="text-base font-medium text-[var(--color-text-secondary)]">No applications tracked yet</p>
            <p className="text-sm mt-1">
              Start by fetching live openings in <button onClick={() => navigate('/scraper')} className="text-[var(--color-accent)] hover:underline">Job Feed</button> or drafting your first outreach in <button onClick={() => navigate('/compose')} className="text-[var(--color-accent)] hover:underline">Compose</button>.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentApps.map((app) => (
              <div
                key={app.id}
                onClick={() => navigate('/tracker')}
                className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-card-hover)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`badge badge-${app.company_category}`}>{app.company_category}</span>
                  <div className="truncate">
                    <span className="font-medium">{app.company_name}</span>
                    {app.email_subject && (
                      <span className="text-xs text-[var(--color-text-muted)] ml-2">— {app.email_subject}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-xs px-2.5 py-0.5 rounded-full ${getStatusStyle(app.status)}`}>
                    {app.status.replace('_', ' ')}
                  </span>
                  {app.sent_at && (
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {new Date(app.sent_at).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function getStatusStyle(status) {
  const styles = {
    not_started: 'bg-[var(--color-bg-input)] text-[var(--color-text-muted)]',
    email_drafted: 'bg-yellow-500/15 text-yellow-400',
    sent: 'bg-blue-500/15 text-blue-400',
    replied: 'bg-green-500/15 text-green-400',
    interview: 'bg-purple-500/15 text-purple-400',
    rejected: 'bg-red-500/15 text-red-400',
    offer: 'bg-emerald-500/15 text-emerald-400',
  };
  return styles[status] || styles.not_started;
}
