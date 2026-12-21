import { useEffect, useState } from 'react';
import { getStoredTheme, toggleTheme } from '../lib/theme.js';
import { api } from '../lib/api.js';

const PERSONAL_DOMAINS = new Set(['gmail.com','googlemail.com','yahoo.com','outlook.com','hotmail.com','live.com','icloud.com','me.com','aol.com','proton.me','protonmail.com','gmx.com','yandex.com','mail.com']);

function isWorkEmail(email) {
  const m = String(email || '').toLowerCase().trim().match(/@([a-z0-9.-]+)$/);
  if (!m) return false;
  return !PERSONAL_DOMAINS.has(m[1]);
}

export default function AuthScreen({ onAuthed, invite, inviteError, authError, intent, onBack }) {
  const [accountType, setAccountType] = useState(intent?.accountType || 'personal');
  const [mode, setMode] = useState(invite ? 'register' : (intent?.mode || 'login'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invite?.email || '');
  const [password, setPassword] = useState('');
  const [jobRole, setJobRole] = useState('member');
  const [totpCode, setTotpCode] = useState('');
  const [needsTotp, setNeedsTotp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState([]);
  const [theme, setTheme] = useState(() => getStoredTheme());

  useEffect(() => {
    api('/auth/oauth/providers').then((d) => setProviders(d.providers || [])).catch(() => {});
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (mode === 'register' && accountType === 'organization' && !isWorkEmail(email)) {
      setError('Please use your work email (personal email domains are not allowed for organization accounts).');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'register') {
        const data = await api('/auth/register', {
          method: 'POST',
          body: { name, email, password, accountType, jobRole: accountType === 'organization' ? jobRole : undefined },
        });
        onAuthed(data);
      } else {
        const data = await api('/auth/login', { method: 'POST', body: { email, password, totpCode: totpCode || undefined } });
        if (data.requiresTotp) {
          setNeedsTotp(true);
          setBusy(false);
          return;
        }
        onAuthed(data);
      }
    } catch (err) {
      setError(err.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next) {
    setMode(next);
    setError('');
    setNeedsTotp(false);
    setTotpCode('');
  }

  const isOrg = accountType === 'organization';

  return (
    <div className="auth-layout">
      <div className="auth-aside">
        <div className="auth-aside-inner">
          <div className="brand-mark">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 2 4 6v5c0 5.25 3.4 8.9 8 10 4.6-1.1 8-4.75 8-10V6l-8-4Z"/>
              <path d="M9 12l2 2 4-5" />
            </svg>
            <span className="brand-name">Sentinel</span>
          </div>

          <div className="auth-aside-body">
            <p className="eyebrow">{isOrg ? 'For teams' : 'For individuals'}</p>
            <h1 className="auth-hero">
              {isOrg ? (<>Your team's secrets,<br /><span className="hero-italic">kept with care.</span></>)
                     : (<>Your passwords,<br /><span className="hero-italic">yours alone.</span></>)}
            </h1>
            <p className="auth-hero-sub">
              {isOrg
                ? 'Create an organization vault, invite teammates by work email, and control access with roles. Nothing leaves the vault without permission.'
                : 'A calm, private space for the passwords you rely on. Encrypted at rest and ready when you need them.'}
            </p>
          </div>

          <div className="auth-aside-features">
            <div className="feature">
              <div className="feature-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              </div>
              <div>
                <p className="feature-title">{isOrg ? 'Work-email access' : 'Built for you'}</p>
                <p className="feature-desc">{isOrg ? 'Only verified work emails can join your organization. Personal addresses stay out.' : 'Keep your personal logins organized and within reach.'}</p>
              </div>
            </div>
            <div className="feature">
              <div className="feature-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>
              </div>
              <div>
                <p className="feature-title">{isOrg ? 'Roles you control' : 'Your way in'}</p>
                <p className="feature-desc">{isOrg ? 'Choose which roles can be invited — admin, member, or viewer — per organization.' : 'Unlock with a shared password or a time-based authenticator code.'}</p>
              </div>
            </div>
            <div className="feature">
              <div className="feature-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              </div>
              <div>
                <p className="feature-title">Encrypted at rest</p>
                <p className="feature-desc">Every secret is sealed before it ever touches the database.</p>
              </div>
            </div>
          </div>

          <div className="auth-aside-foot">
            <span className="foot-rule"></span>
            <p>Sentinel Vault &mdash; private by design</p>
          </div>
        </div>
        <div className="auth-aside-art" aria-hidden="true">
          <svg viewBox="0 0 600 600" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
                <path d="M 60 0 L 0 0 0 60" fill="none" stroke="rgba(182,139,75,0.18)" strokeWidth="0.8"/>
              </pattern>
            </defs>
            <rect x="0" y="0" width="100%" height="100%" fill="url(#grid)" />
            <circle cx="420" cy="280" r="260" fill="none" stroke="rgba(182,139,75,0.18)" strokeWidth="1" strokeDasharray="2 18"/>
            <circle cx="420" cy="280" r="190" fill="none" stroke="rgba(182,139,75,0.14)" strokeWidth="1" strokeDasharray="38 12"/>
            <circle cx="420" cy="280" r="120" fill="none" stroke="rgba(182,139,75,0.14)" strokeWidth="1"/>
            <path d="M420 160 v18 M420 382 v18 M300 280 h18 M522 280 h18" stroke="rgba(182,139,75,0.45)" strokeWidth="1"/>
            <circle cx="420" cy="280" r="50" fill="rgba(182,139,75,0.05)" stroke="rgba(182,139,75,0.28)" strokeWidth="1"/>
            <circle cx="420" cy="280" r="5" fill="#b68b4b"/>
            <path d="M120 480 C 200 440, 260 500, 340 460 S 480 500, 560 440" fill="none" stroke="rgba(63,90,74,0.2)" strokeWidth="1"/>
          </svg>
        </div>
      </div>

      <div className="auth-main">
        <div className="auth-topbar">
          <button className="btn btn-ghost theme-toggle" onClick={() => setTheme(toggleTheme())} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.55 1.55M17.55 17.55l1.55 1.55M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.55-1.55M17.55 6.45l1.55-1.55"/>
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 1 0 9.8 9.8Z"/>
              </svg>
            )}
          </button>
        </div>
        <div className="auth-card">
          {onBack && (
            <button className="back-link" onClick={onBack} style={{marginBottom: 10}}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m15 18-6-6 6-6"/></svg>
              Back
            </button>
          )}

          {invite && invite.status === 'pending' && (
            <div className="invite-banner">
              <div className="invite-banner-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7Z"/></svg>
              </div>
              <div>
                <p className="invite-banner-title">You&rsquo;re invited to {invite.orgName}</p>
                <p className="invite-banner-desc">
                  {mode === 'register'
                    ? 'Create your account to accept the invitation — you will be added automatically.'
                    : 'Sign in to accept the invitation and join this organization.'}
                </p>
              </div>
            </div>
          )}
          {authError && (
            <div className="invite-banner invite-banner-error">
              <div className="invite-banner-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
              </div>
              <div>
                <p className="invite-banner-title">Sign-in failed</p>
                <p className="invite-banner-desc">{authError}</p>
              </div>
            </div>
          )}
          {inviteError && (
            <div className="invite-banner invite-banner-error">
              <div className="invite-banner-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
              </div>
              <div>
                <p className="invite-banner-title">Invitation unavailable</p>
                <p className="invite-banner-desc">{inviteError} You can still sign in or create an account.</p>
              </div>
            </div>
          )}

          <div className="auth-card-header">
            <p className="eyebrow">{mode === 'login' ? 'Welcome back' : 'Get started'}</p>
            <h2>{mode === 'login' ? 'Sign in to your vault' : (isOrg ? 'Create an organization account' : 'Create your account')}</h2>
            <p className="muted small">
              {mode === 'login'
                ? 'Enter your credentials to access your vaults.'
                : (isOrg
                    ? 'Use your work email so we can connect you to the right organization and role.'
                    : 'A personal account lets you keep your own passwords safe and join organizations when invited.')}
            </p>
          </div>

          {mode === 'register' && (
            <div className="account-type-toggle">
              <button type="button" className={`type-pill ${!isOrg ? 'active' : ''}`} onClick={() => setAccountType('personal')}>
                <span className="type-pill-title">Personal</span>
                <span className="type-pill-desc">Any email</span>
              </button>
              <button type="button" className={`type-pill ${isOrg ? 'active' : ''}`} onClick={() => setAccountType('organization')}>
                <span className="type-pill-title">Organization</span>
                <span className="type-pill-desc">Work email</span>
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            {error && !needsTotp && <div className="form-error">{error}</div>}

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="name">Full name</label>
                <input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Morgan" required autoComplete="name" />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">{isOrg && mode === 'register' ? 'Work email address' : 'Email address'}</label>
              <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={isOrg && mode === 'register' ? 'you@company.com' : 'you@example.com'} required autoComplete="email" />
              {mode === 'register' && isOrg && <p className="form-hint">Use your company email. Personal addresses (gmail, outlook, etc.) aren&rsquo;t accepted for organization accounts.</p>}
            </div>

            {mode === 'register' && isOrg && (
              <div className="field">
                <label htmlFor="jobRole">Your role</label>
                <select id="jobRole" value={jobRole} onChange={(e) => setJobRole(e.target.value)}>
                  <option value="admin">Admin — manage members &amp; vaults</option>
                  <option value="member">Member — add &amp; use passwords</option>
                  <option value="viewer">Viewer — view passwords only</option>
                </select>
                <p className="form-hint">This tells your organization what access to give you. Owners confirm roles when inviting.</p>
              </div>
            )}

            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={busy || (mode === 'login' && needsTotp)}>
              {busy ? 'Please wait...' : (mode === 'login' ? 'Sign in' : 'Create account')}
            </button>
          </form>

          <div className="oauth-section">
            <div className="divider">or continue with</div>
            <div className="oauth-buttons">
              {['google', 'github', 'microsoft'].map((provider) => {
                const enabled = providers.includes(provider);
                return (
                  <a
                    key={provider}
                    className={`oauth-btn ${enabled ? '' : 'oauth-btn-disabled'}`}
                    href={enabled ? `/api/auth/oauth/${provider}${mode === 'register' && isOrg ? `?accountType=organization&jobRole=${encodeURIComponent(jobRole)}` : ''}` : undefined}
                    aria-disabled={!enabled}
                    title={enabled ? `Continue with ${provider}` : `${provider} is not configured on this server yet`}
                    onClick={(e) => { if (!enabled) e.preventDefault(); }}
                  >
                    <OAuthIcon provider={provider} />
                    <span>{provider === 'github' ? 'GitHub' : provider.charAt(0).toUpperCase() + provider.slice(1)}</span>
                  </a>
                );
              })}
            </div>
            <p className="form-hint oauth-hint">
              {providers.length === 0
                ? 'OAuth is not configured yet. Add provider credentials in server/.env to enable these buttons.'
                : (isOrg && mode === 'register'
                    ? 'For organization accounts, sign in with your work Google or Microsoft account so your identity matches your company.'
                    : 'We match your verified provider email to an existing account, or create one for you.')}
            </p>
          </div>

          <div className="auth-switch">
            {mode === 'login' ? (
              <p>New here? <button type="button" className="link-btn" onClick={() => switchMode('register')}>Create an account</button></p>
            ) : (
              <p>Already have an account? <button type="button" className="link-btn" onClick={() => switchMode('login')}>Sign in</button></p>
            )}
          </div>
        </div>
        <p className="auth-footnote">By continuing, you agree to keep your shared passwords safe.</p>
      </div>

      {mode === 'login' && needsTotp && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) { setNeedsTotp(false); setTotpCode(''); setError(''); } }}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">Two-step verification</p>
                <h2>Enter authenticator code</h2>
                <p className="muted small" style={{ marginTop: 6, lineHeight: 1.7 }}>Enter the 6-digit code from your authenticator app to finish signing in.</p>
              </div>
              <button type="button" className="btn-icon" onClick={() => { if (!busy) { setNeedsTotp(false); setTotpCode(''); setError(''); } }} aria-label="Close">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="form-error">{error}</div>}
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="totp">Authenticator code</label>
                  <input id="totp" type="text" inputMode="numeric" value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="6-digit code" autoComplete="one-time-code" autoFocus />
                </div>
              </div>
              <div className="modal-actions" style={{ marginBottom: 15 }}>
                <button type="button" className="btn btn-ghost" onClick={() => { if (!busy) { setNeedsTotp(false); setTotpCode(''); setError(''); } }}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy || totpCode.trim().length < 6}>
                  {busy ? 'Verifying...' : 'Verify & sign in'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function OAuthIcon({ provider }) {
  if (provider === 'google') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.5c-.2 1.3-1 2.4-2.1 3.1v2.6h3.4c2-1.8 3.1-4.5 3.1-7.6Z"/>
        <path fill="#34A853" d="M12 22c2.8 0 5.2-.9 6.9-2.5l-3.4-2.6c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.7v2.7A10 10 0 0 0 12 22Z"/>
        <path fill="#FBBC05" d="M6.2 13.6A6 6 0 0 1 5.9 12c0-.6.1-1.1.3-1.6V7.7H2.7A10 10 0 0 0 1.6 12c0 1.6.4 3.1 1.1 4.3l3.5-2.7Z"/>
        <path fill="#EA4335" d="M12 5.9c1.5 0 2.9.5 4 1.6l3-3A10 10 0 0 0 2.7 7.7l3.5 2.7c.8-2.5 3.1-4.5 5.8-4.5Z"/>
      </svg>
    );
  }
  if (provider === 'github') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.61-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.04 1.53 1.04.9 1.53 2.36 1.09 2.94.83.09-.65.35-1.09.64-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02A9.56 9.56 0 0 1 12 6.8c.85 0 1.7.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.86v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/>
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#F25022" d="M2 2h9.5v9.5H2z"/>
      <path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z"/>
      <path fill="#00A4EF" d="M2 12.5h9.5V22H2z"/>
      <path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z"/>
    </svg>
  );
}
