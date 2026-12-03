import { useState, useEffect } from 'react';
import { useToast } from '../App';

export default function Settings() {
  const [settings, setSettings] = useState({});
  const [apolloKey, setApolloKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [gmailClientId, setGmailClientId] = useState('');
  const [gmailClientSecret, setGmailClientSecret] = useState('');
  const [dailyLimit, setDailyLimit] = useState(15);
  const [saving, setSaving] = useState(false);
  const [gmailStatus, setGmailStatus] = useState(false);
  const addToast = useToast();

  useEffect(() => { fetchSettings(); checkGmailStatus(); }, []);

  async function fetchSettings() {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      setSettings(data);
      setDailyLimit(parseInt(data.daily_email_limit || '15'));
    } catch (err) {
      console.error(err);
    }
  }

  async function checkGmailStatus() {
    try {
      const res = await fetch('/auth/gmail/status');
      const data = await res.json();
      setGmailStatus(data.connected);
    } catch (err) { console.error(err); }
  }

  async function saveSettings() {
    setSaving(true);
    try {
      const body = { daily_email_limit: dailyLimit };
      if (apolloKey) body.apollo_api_key = apolloKey;
      if (anthropicKey) body.anthropic_api_key = anthropicKey;
      if (gmailClientId) body.gmail_client_id = gmailClientId;
      if (gmailClientSecret) body.gmail_client_secret = gmailClientSecret;

      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (res.ok) {
        addToast('Settings saved successfully!', 'success');
        setApolloKey('');
        setAnthropicKey('');
        setGmailClientId('');
        setGmailClientSecret('');
        fetchSettings();
      }
    } catch (err) {
      addToast('Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  }

  function connectGmail() {
    window.open('/auth/gmail', '_blank', 'width=600,height=700');
    // Poll for status change
    const poll = setInterval(async () => {
      const res = await fetch('/auth/gmail/status');
      const data = await res.json();
      if (data.connected) {
        clearInterval(poll);
        setGmailStatus(true);
        addToast('Gmail connected successfully!', 'success');
      }
    }, 2000);
    // Stop polling after 2 minutes
    setTimeout(() => clearInterval(poll), 120000);
  }

  return (
    <div className="space-y-8 animate-fade-in max-w-4xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-[var(--color-text-secondary)] mt-1">Configure API keys and preferences</p>
      </div>

      {/* User Profile (Read-only) */}
      <div className="glass rounded-xl p-6">
        <h2 className="font-semibold text-lg mb-4">👤 User Profile</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Name</label>
            <input value="Your Name (configure in server/config/userProfile.js)" readOnly className="opacity-70" />
          </div>
          <div>
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Email</label>
            <input value="you@example.com" readOnly className="opacity-70" />
          </div>
          <div>
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Phone</label>
            <input value="+91-0000000000" readOnly className="opacity-70" />
          </div>
          <div>
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">University</label>
            <input value="Your University" readOnly className="opacity-70" />
          </div>
        </div>
      </div>

      {/* API Keys */}
      <div className="glass rounded-xl p-6">
        <h2 className="font-semibold text-lg mb-4">🔑 API Keys</h2>
        <div className="space-y-4">
          <div>
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">
              Apollo.io API Key 
              {settings.has_apollo_key && <span className="text-[var(--color-success)] ml-2">✓ Configured</span>}
            </label>
            <input 
              type="password" 
              placeholder={settings.has_apollo_key ? '••••••••' : 'Enter your Apollo API key'}
              value={apolloKey} 
              onChange={e => setApolloKey(e.target.value)} 
            />
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Get your key from <a href="https://app.apollo.io/#/settings/api" target="_blank" rel="noopener" className="text-[var(--color-accent)] hover:underline">apollo.io/settings/api</a>
            </p>
          </div>

          <div>
            <label className="text-sm text-[var(--color-text-muted)] mb-1 block">
              Anthropic Claude API Key
              {settings.has_anthropic_key && <span className="text-[var(--color-success)] ml-2">✓ Configured</span>}
            </label>
            <input 
              type="password" 
              placeholder={settings.has_anthropic_key ? '••••••••' : 'Enter your Anthropic API key'}
              value={anthropicKey} 
              onChange={e => setAnthropicKey(e.target.value)} 
            />
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              Get your key from <a href="https://console.anthropic.com/keys" target="_blank" rel="noopener" className="text-[var(--color-accent)] hover:underline">console.anthropic.com</a>
            </p>
          </div>
        </div>
      </div>

      {/* Gmail Integration */}
      <div className="glass rounded-xl p-6">
        <h2 className="font-semibold text-lg mb-4">📧 Gmail Integration</h2>
        
        <div className="flex items-center gap-4 mb-4">
          <div className={`w-3 h-3 rounded-full ${gmailStatus ? 'bg-[var(--color-success)]' : 'bg-[var(--color-danger)]'}`} />
          <span className="text-sm">{gmailStatus ? 'Gmail Connected' : 'Gmail Not Connected'}</span>
        </div>

        {!gmailStatus && (
          <div className="space-y-4 mb-4">
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Google OAuth Client ID</label>
              <input 
                type="password" 
                placeholder="Enter Client ID"
                value={gmailClientId} 
                onChange={e => setGmailClientId(e.target.value)} 
              />
            </div>
            <div>
              <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Google OAuth Client Secret</label>
              <input 
                type="password" 
                placeholder="Enter Client Secret"
                value={gmailClientSecret} 
                onChange={e => setGmailClientSecret(e.target.value)} 
              />
            </div>
            <p className="text-xs text-[var(--color-text-muted)]">
              Create OAuth credentials at <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener" className="text-[var(--color-accent)] hover:underline">Google Cloud Console</a>. 
              Redirect URI: <code className="text-[var(--color-accent)]">http://localhost:3001/auth/gmail/callback</code>
            </p>
          </div>
        )}

        <button className="btn btn-primary" onClick={gmailStatus ? checkGmailStatus : connectGmail}>
          {gmailStatus ? '✅ Connected — Refresh Status' : '🔗 Connect Gmail'}
        </button>
      </div>

      {/* Preferences */}
      <div className="glass rounded-xl p-6">
        <h2 className="font-semibold text-lg mb-4">⚙️ Preferences</h2>
        <div>
          <label className="text-sm text-[var(--color-text-muted)] mb-1 block">Daily Email Limit (1-20)</label>
          <div className="flex items-center gap-4">
            <input 
              type="range" 
              min="1" max="20" 
              value={dailyLimit} 
              onChange={e => setDailyLimit(parseInt(e.target.value))}
              className="flex-1 accent-[var(--color-accent)]"
            />
            <span className="text-lg font-bold text-[var(--color-accent)] w-8 text-center">{dailyLimit}</span>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] mt-1">Recommended: 15/day max to avoid spam flags</p>
        </div>
      </div>

      {/* Resume Files */}
      <div className="glass rounded-xl p-6">
        <h2 className="font-semibold text-lg mb-4">📄 Resume Files</h2>
        <div className="space-y-3">
          {[
            { label: 'Resume 1 — Robotics & Embedded', file: 'Resume1_Robotics_Embedded.pdf', for: 'Robotics, Drone companies' },
            { label: 'Resume 2 — AI / Software', file: 'Resume2_AI_Software.pdf', for: 'AI/Software companies' },
            { label: 'Resume 4 — Defence', file: 'Resume4_Defence.pdf', for: 'Defence, Aerospace companies' },
          ].map((resume, i) => (
            <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-bg-card)]">
              <div>
                <div className="font-medium text-sm">{resume.label}</div>
                <div className="text-xs text-[var(--color-text-muted)]">Best for: {resume.for}</div>
              </div>
              <a href={`/resumes/${resume.file}`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm">
                📥 Preview
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Save Button */}
      <button className="btn btn-primary w-full" onClick={saveSettings} disabled={saving}>
        {saving ? '⏳ Saving...' : '💾 Save All Settings'}
      </button>
    </div>
  );
}
