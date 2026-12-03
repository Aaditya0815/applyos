import { useState, useEffect } from 'react';
import { useToast } from '../App';

const AI_PROVIDERS = [
  { value: 'auto', label: 'Auto (Uses any configured key, falls back to Smart Local)' },
  { value: 'smart_local', label: 'Built-in Smart Local Engine (100% Free, Zero API Keys)' },
  { value: 'gemini', label: 'Google Gemini (Free tier via aistudio.google.com)' },
  { value: 'groq', label: 'Groq (Free tier — Llama 3.3 70B)' },
  { value: 'anthropic', label: 'Anthropic Claude' },
  { value: 'openai', label: 'OpenAI / OpenRouter' },
  { value: 'ollama', label: 'Local Ollama (100% Private & Free)' },
];

export default function Settings() {
  const [settings, setSettings] = useState({});
  const [profile, setProfile] = useState(null);
  const [resumes, setResumes] = useState([]);
  const [aiProvider, setAiProvider] = useState('auto');
  const [aiModel, setAiModel] = useState('');
  const [dailyLimit, setDailyLimit] = useState(15);

  const [keys, setKeys] = useState({
    gemini_api_key: '', groq_api_key: '', anthropic_api_key: '',
    openai_api_key: '', openai_base_url: '', ollama_base_url: '',
    apollo_api_key: '', hunter_api_key: '',
    smtp_host: 'smtp.gmail.com', smtp_port: '465', smtp_user: '', smtp_pass: '',
    gmail_client_id: '', gmail_client_secret: ''
  });

  const [saving, setSaving] = useState(false);
  const [testingAI, setTestingAI] = useState(false);
  const [testingSMTP, setTestingSMTP] = useState(false);
  const [uploading, setUploading] = useState(false);
  const addToast = useToast();

  useEffect(() => { fetchSettings(); }, []);

  async function fetchSettings() {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      setSettings(data);
      setProfile(data.profile || null);
      setResumes(data.resumes || []);
      setAiProvider(data.ai_provider || 'auto');
      setAiModel(data.ai_model || '');
      setDailyLimit(parseInt(data.daily_email_limit || '15', 10));
      setKeys(prev => ({
        ...prev,
        smtp_host: data.delivery?.smtpHost || 'smtp.gmail.com',
        smtp_port: String(data.delivery?.smtpPort || 465),
        smtp_user: data.delivery?.smtpUser || '',
        openai_base_url: data.openai_base_url || '',
        ollama_base_url: data.ollama_base_url || ''
      }));
    } catch {
      addToast('Failed to load settings', 'error');
    }
  }

  async function saveProfile() {
    if (!profile) return;
    setSaving(true);
    try {
      const res = await fetch('/api/settings/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile)
      });
      if (res.ok) {
        addToast('Candidate profile saved!', 'success');
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveAllSettings() {
    setSaving(true);
    try {
      const payload = {
        daily_email_limit: dailyLimit,
        ai_provider: aiProvider,
        ai_model: aiModel,
        ...Object.fromEntries(Object.entries(keys).filter(([, v]) => v !== ''))
      };
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        addToast('Settings saved!', 'success');
        setKeys(prev => ({
          ...prev,
          gemini_api_key: '', groq_api_key: '', anthropic_api_key: '',
          openai_api_key: '', apollo_api_key: '', hunter_api_key: '',
          smtp_pass: '', gmail_client_id: '', gmail_client_secret: ''
        }));
        fetchSettings();
      }
    } catch {
      addToast('Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function testAI() {
    setTestingAI(true);
    try {
      const res = await fetch('/api/settings/test-ai', { method: 'POST' });
      const data = await res.json();
      if (data.ok) addToast(data.message, 'success');
      else addToast(data.error || 'AI test failed', 'error');
    } finally {
      setTestingAI(false);
    }
  }

  async function testSMTP() {
    setTestingSMTP(true);
    try {
      const res = await fetch('/api/settings/test-smtp', { method: 'POST' });
      const data = await res.json();
      if (data.ok) addToast(data.message, 'success');
      else addToast(data.error || 'SMTP verification failed', 'error');
    } finally {
      setTestingSMTP(false);
    }
  }

  async function uploadResume(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('resume', file);
      const res = await fetch('/api/settings/resumes', { method: 'POST', body: form });
      const data = await res.json();
      if (res.ok) {
        setResumes(data.resumes || []);
        addToast(`Uploaded ${data.filename}`, 'success');
      } else {
        addToast(data.error || 'Upload failed', 'error');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function deleteResume(filename) {
    if (!window.confirm(`Delete ${filename}?`)) return;
    const res = await fetch(`/api/settings/resumes/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      setResumes(data.resumes || []);
      addToast(`Deleted ${filename}`, 'info');
    }
  }

  function connectGmailOAuth() {
    window.open('/auth/gmail', '_blank', 'width=600,height=700');
  }

  return (
    <div className="space-y-6 animate-fade-in max-w-4xl mx-auto pb-12">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings & Integrations</h1>
        <p className="text-[var(--color-text-secondary)] mt-1">
          Works immediately with zero keys — optionally add free Gemini/Groq or a Gmail App Password for full automation
        </p>
      </div>

      {/* 1. Editable Candidate Profile */}
      {profile && (
        <div className="glass rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-lg">Candidate Profile</h2>
              <p className="text-xs text-[var(--color-text-muted)]">Used by the email writer, job relevance scorer, and email signature</p>
            </div>
            <button className="btn btn-primary btn-sm" onClick={saveProfile} disabled={saving}>Save Profile</button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Full Name</label>
              <input value={profile.name || ''} onChange={e => setProfile({ ...profile, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Email</label>
              <input value={profile.email || ''} onChange={e => setProfile({ ...profile, email: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">University</label>
              <input value={profile.university || ''} onChange={e => setProfile({ ...profile, university: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Degree & Year</label>
              <input value={profile.degree || ''} onChange={e => setProfile({ ...profile, degree: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">CGPA</label>
              <input value={profile.cgpa || ''} onChange={e => setProfile({ ...profile, cgpa: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">GitHub URL</label>
              <input value={profile.github || ''} onChange={e => setProfile({ ...profile, github: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Verified Key Projects & Experience (one per line)</label>
              <textarea
                rows={5}
                className="font-mono text-xs"
                value={(profile.keyExperience || []).join('\n')}
                onChange={e => setProfile({ ...profile, keyExperience: e.target.value.split('\n').filter(Boolean) })}
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. AI Email Engine */}
      <div className="glass rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-lg">AI Email Engine</h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              Currently active: <strong className="text-[var(--color-accent)]">{settings.active_ai?.provider} ({settings.active_ai?.model})</strong>
            </p>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={testAI} disabled={testingAI}>
            {testingAI ? 'Testing...' : 'Test AI Connection'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Provider Mode</label>
            <select value={aiProvider} onChange={e => setAiProvider(e.target.value)}>
              {AI_PROVIDERS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Model Override (optional)</label>
            <input placeholder="e.g. gemini-3.5-flash-lite, llama-3.3-70b-versatile" value={aiModel} onChange={e => setAiModel(e.target.value)} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">
              Google Gemini API Key (Free Tier) {settings.has_gemini_key && <span className="text-[var(--color-success)]">✓</span>}
            </label>
            <input type="password" placeholder={settings.has_gemini_key ? '•••••••• (configured)' : 'Enter Gemini API key'} value={keys.gemini_api_key} onChange={e => setKeys({ ...keys, gemini_api_key: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">
              Groq API Key (Free Tier) {settings.has_groq_key && <span className="text-[var(--color-success)]">✓</span>}
            </label>
            <input type="password" placeholder={settings.has_groq_key ? '•••••••• (configured)' : 'Enter Groq API key'} value={keys.groq_api_key} onChange={e => setKeys({ ...keys, groq_api_key: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">
              Anthropic Claude API Key {settings.has_anthropic_key && <span className="text-[var(--color-success)]">✓</span>}
            </label>
            <input type="password" placeholder={settings.has_anthropic_key ? '•••••••• (configured)' : 'Enter Anthropic API key'} value={keys.anthropic_api_key} onChange={e => setKeys({ ...keys, anthropic_api_key: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">
              OpenAI / OpenRouter API Key {settings.has_openai_key && <span className="text-[var(--color-success)]">✓</span>}
            </label>
            <input type="password" placeholder={settings.has_openai_key ? '•••••••• (configured)' : 'sk-...'} value={keys.openai_api_key} onChange={e => setKeys({ ...keys, openai_api_key: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Ollama Base URL (Local Free LLM)</label>
            <input placeholder="http://localhost:11434/v1" value={keys.ollama_base_url} onChange={e => setKeys({ ...keys, ollama_base_url: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">OpenAI-Compatible Base URL (OpenRouter)</label>
            <input placeholder="https://openrouter.ai/api/v1" value={keys.openai_base_url} onChange={e => setKeys({ ...keys, openai_base_url: e.target.value })} />
          </div>
        </div>
      </div>

      {/* 3. Email Delivery (SMTP / Gmail App Password + OAuth2) */}
      <div className="glass rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-lg">Email Delivery (Direct Send with PDF Attachments)</h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              Status: <strong className={settings.delivery?.connected ? 'text-[var(--color-success)]' : 'text-[var(--color-warning)]'}>
                {settings.delivery?.smtpConfigured ? `SMTP Connected (${settings.delivery.smtpUser})` : settings.delivery?.oauthConfigured ? 'Gmail OAuth Connected' : 'Manual Gmail Web Mode'}
              </strong>
            </p>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={testSMTP} disabled={testingSMTP}>
            {testingSMTP ? 'Verifying...' : 'Verify SMTP'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">SMTP Host (Gmail: smtp.gmail.com)</label>
            <input value={keys.smtp_host} onChange={e => setKeys({ ...keys, smtp_host: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">SMTP Port (465 SSL or 587 TLS)</label>
            <input value={keys.smtp_port} onChange={e => setKeys({ ...keys, smtp_port: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Gmail / SMTP Email Address</label>
            <input placeholder="you@gmail.com" value={keys.smtp_user} onChange={e => setKeys({ ...keys, smtp_user: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">
              Google App Password (16 chars) {settings.delivery?.smtpConfigured && <span className="text-[var(--color-success)]">✓</span>}
            </label>
            <input type="password" placeholder="xxxx xxxx xxxx xxxx" value={keys.smtp_pass} onChange={e => setKeys({ ...keys, smtp_pass: e.target.value })} />
          </div>
        </div>
        <p className="text-xs text-[var(--color-text-muted)]">
          For Gmail: Enable 2FA → create a 16-char App Password at <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="text-[var(--color-accent)] hover:underline">myaccount.google.com/apppasswords</a> → paste above → Save → Verify SMTP.
        </p>

        {/* Daily Limit */}
        <div className="pt-3 border-t border-[var(--color-border)]">
          <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Daily Sending Cap (Spam Protection): <strong>{dailyLimit}/day</strong></label>
          <input type="range" min="1" max="30" value={dailyLimit} onChange={e => setDailyLimit(parseInt(e.target.value, 10))} className="accent-[var(--color-accent)]" />
        </div>

        {/* Optional Gmail OAuth2 */}
        <details className="pt-2 border-t border-[var(--color-border)]">
          <summary className="text-xs text-[var(--color-text-secondary)] cursor-pointer hover:text-[var(--color-text-primary)]">
            Advanced: Use Google Cloud OAuth2 instead of App Password
          </summary>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            <input type="password" placeholder="Google OAuth Client ID" value={keys.gmail_client_id} onChange={e => setKeys({ ...keys, gmail_client_id: e.target.value })} />
            <input type="password" placeholder="Google OAuth Client Secret" value={keys.gmail_client_secret} onChange={e => setKeys({ ...keys, gmail_client_secret: e.target.value })} />
          </div>
          <button className="btn btn-secondary btn-sm mt-3" onClick={connectGmailOAuth}>Connect Gmail OAuth</button>
        </details>
      </div>

      {/* 4. Optional Contact Enrichment Keys */}
      <div className="glass rounded-xl p-6 space-y-3">
        <h2 className="font-semibold text-lg">Contact Enrichment Keys (Optional)</h2>
        <p className="text-xs text-[var(--color-text-muted)]">Fast Website Crawl + DNS MX verification runs automatically with zero keys. Add Apollo or Hunter (25 free/mo) to discover named hiring managers.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Apollo.io API Key {settings.has_apollo_key && <span className="text-[var(--color-success)]">✓</span>}</label>
            <input type="password" placeholder={settings.has_apollo_key ? '••••••••' : 'Optional Apollo API key'} value={keys.apollo_api_key} onChange={e => setKeys({ ...keys, apollo_api_key: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[var(--color-text-muted)] mb-1 block">Hunter.io API Key {settings.has_hunter_key && <span className="text-[var(--color-success)]">✓</span>}</label>
            <input type="password" placeholder={settings.has_hunter_key ? '••••••••' : 'Optional Hunter API key'} value={keys.hunter_api_key} onChange={e => setKeys({ ...keys, hunter_api_key: e.target.value })} />
          </div>
        </div>
      </div>

      {/* 5. Resume PDF Manager */}
      <div className="glass rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-lg">Resume PDF Library</h2>
            <p className="text-xs text-[var(--color-text-muted)]">Uploaded PDFs are available in Compose and attached automatically when sending via SMTP/OAuth</p>
          </div>
          <label className="btn btn-secondary btn-sm cursor-pointer">
            {uploading ? 'Uploading...' : '+ Upload PDF Resume'}
            <input type="file" accept=".pdf,application/pdf" className="hidden" onChange={uploadResume} disabled={uploading} />
          </label>
        </div>
        {resumes.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)]">No PDF resumes uploaded yet.</p>
        ) : (
          <div className="space-y-2">
            {resumes.map((r) => (
              <div key={r.filename} className="flex items-center justify-between p-3 rounded-lg bg-[var(--color-bg-card)]">
                <div>
                  <div className="font-medium text-sm">{r.filename}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">{r.sizeKb} KB</div>
                </div>
                <div className="flex gap-2">
                  <a href={r.url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Preview ↗</a>
                  <button className="btn btn-danger btn-sm" onClick={() => deleteResume(r.filename)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <button className="btn btn-primary w-full" onClick={saveAllSettings} disabled={saving}>
        {saving ? 'Saving...' : 'Save Integration & Engine Settings'}
      </button>
    </div>
  );
}
