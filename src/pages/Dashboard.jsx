import { useState, useEffect } from 'react';
import { useToast } from '../App';

const CATEGORY_COLORS = {
  robotics: { bg: 'rgba(59,130,246,0.12)', color: '#3B82F6', label: 'Robotics' },
  drone: { bg: 'rgba(34,197,94,0.12)', color: '#22C55E', label: 'Drone' },
  defence: { bg: 'rgba(239,68,68,0.12)', color: '#EF4444', label: 'Defence' },
  aerospace: { bg: 'rgba(168,85,247,0.12)', color: '#A855F7', label: 'Aerospace' },
  ai_software: { bg: 'rgba(249,115,22,0.12)', color: '#F97316', label: 'AI/Software' },
};

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [recentApps, setRecentApps] = useState([]);
  const [loading, setLoading] = useState(true);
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
    } catch (err) {
      addToast('Failed to load dashboard data', 'error');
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
    { label: 'Total Companies', value: stats?.totalCompanies || 0, icon: '🏢' },
    { label: 'Contacts Found', value: stats?.contactsFound || 0, icon: '👤' },
    { label: 'Emails Sent', value: stats?.emailsSent || 0, icon: '📧' },
    { label: 'Replies', value: stats?.replies || 0, icon: '💬' },
    { label: 'Interviews', value: stats?.interviews || 0, icon: '🎯' },
    { label: 'Emails Today', value: `${stats?.emailsToday || 0}/${stats?.dailyEmailLimit || 15}`, icon: '📊' },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-[var(--color-text-secondary)] mt-1">Your internship outreach command center</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {statCards.map((card, i) => (
          <div key={i} className="glass rounded-xl p-4 hover:border-[var(--color-accent)] transition-all duration-300 group cursor-default"
               style={{ animationDelay: `${i * 50}ms` }}>
            <div className="text-2xl mb-2">{card.icon}</div>
            <div className="text-2xl font-bold text-[var(--color-text-primary)] group-hover:text-[var(--color-accent)] transition-colors">
              {card.value}
            </div>
            <div className="text-xs text-[var(--color-text-muted)] mt-1 uppercase tracking-wider">{card.label}</div>
          </div>
        ))}
      </div>

      {/* Secondary Info Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass rounded-xl p-4">
          <div className="text-sm text-[var(--color-text-muted)] mb-1">Apollo Credits Used</div>
          <div className="text-lg font-semibold">{stats?.apolloCreditsUsed || 0}</div>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="text-sm text-[var(--color-text-muted)] mb-1">Last Scrape</div>
          <div className="text-lg font-semibold">{stats?.lastScrape === 'Never' ? 'Never' : new Date(stats?.lastScrape).toLocaleDateString()}</div>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="text-sm text-[var(--color-text-muted)] mb-1">New Listings</div>
          <div className="text-lg font-semibold flex items-center gap-2">
            {stats?.newListings || 0}
            {stats?.newListings > 0 && (
              <span className="text-xs bg-[var(--color-accent)] text-white px-2 py-0.5 rounded-full animate-pulse-glow">NEW</span>
            )}
          </div>
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="glass rounded-xl p-6">
        <h2 className="text-lg font-semibold mb-4">Companies by Category</h2>
        <div className="flex flex-wrap gap-3">
          {stats?.categories?.map((cat, i) => {
            const style = CATEGORY_COLORS[cat.category] || CATEGORY_COLORS.robotics;
            return (
              <div key={i} className="flex items-center gap-2 px-4 py-2 rounded-lg"
                   style={{ background: style.bg, border: `1px solid ${style.color}30` }}>
                <div className="w-2.5 h-2.5 rounded-full" style={{ background: style.color }} />
                <span className="text-sm font-medium" style={{ color: style.color }}>{style.label}</span>
                <span className="text-sm font-bold text-[var(--color-text-primary)]">{cat.count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="glass rounded-xl p-6">
        <h2 className="text-lg font-semibold mb-4">Recent Activity</h2>
        {recentApps.length === 0 ? (
          <div className="text-center py-8 text-[var(--color-text-muted)]">
            <p className="text-4xl mb-3">📨</p>
            <p>No applications yet. Start by going to <span className="text-[var(--color-accent)]">Companies</span> and generating emails!</p>
          </div>
        ) : (
          <div className="space-y-3">
            {recentApps.map((app, i) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-card-hover)] transition-colors">
                <div className="flex items-center gap-3">
                  <span className={`badge badge-${app.company_category}`}>{app.company_category}</span>
                  <span className="font-medium">{app.company_name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`text-xs px-2 py-1 rounded-full ${getStatusStyle(app.status)}`}>{app.status.replace('_', ' ')}</span>
                  {app.sent_at && <span className="text-xs text-[var(--color-text-muted)]">{new Date(app.sent_at).toLocaleDateString()}</span>}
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
