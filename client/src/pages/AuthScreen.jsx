import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function AuthScreen({ onAuthed, invite, inviteError, authError }) {
  const [mode, setMode] = useState(invite ? 'register' : 'login'); // login | register
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invite?.email || '');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needsTotp, setNeedsTotp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState([]);

  useEffect(() => {
    api('/auth/oauth/providers').then((d) => setProviders(d.providers || [])).catch(() => {});
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        const data = await api('/auth/register', { method: 'POST', body: { name, email, password } });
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
            <p className="eyebrow">The quiet way to share access</p>
            <h1 className="auth-hero">
              Your team's secrets,<br /><span className="hero-italic">kept with care.</span>
            </h1>
            <p className="auth-hero-sub">
              A calm, considered vault for the passwords your organization depends on. 
              Share access with a trusted phrase or your authenticator&mdash;nothing more.
            </p>
          </div>

          <div className="auth-aside-features">
            <div className="feature">
              <div className="feature-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              </div>
              <div>
                <p className="feature-title">Built for teams</p>
                <p className="feature-desc">Create organizations and bring the right people in with a shared key.</p>
              </div>
            </div>
            <div className="feature">
              <div className="feature-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>
              </div>
              <div>
                <p className="feature-title">Your way in</p>
                <p className="feature-desc">Unlock with a shared password or a time-based authenticator code.</p>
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
            <g className="scope-drift">
              <g className="ring ring-outer">
                <circle cx="420" cy="280" r="260" fill="none" stroke="rgba(182,139,75,0.18)" strokeWidth="1" strokeDasharray="2 18"/>
              </g>
              <g className="ring ring-mid">
                <circle cx="420" cy="280" r="190" fill="none" stroke="rgba(182,139,75,0.14)" strokeWidth="1" strokeDasharray="38 12"/>
              </g>
              <g className="ring ring-inner">
                <circle cx="420" cy="280" r="120" fill="none" stroke="rgba(182,139,75,0.14)" strokeWidth="1"/>
                <path d="M420 160 v18 M420 382 v18 M300 280 h18 M522 280 h18" stroke="rgba(182,139,75,0.45)" strokeWidth="1"/>
              </g>
              <g className="crosshair">
                <path d="M420 24 L420 536 M164 280 L676 280" stroke="rgba(182,139,75,0.12)" strokeWidth="0.8"/>
              </g>
              <g className="orbit orbit-a"><circle cx="610" cy="280" r="3.5" fill="rgba(182,139,75,0.65)"/></g>
              <g className="orbit orbit-b"><circle cx="420" cy="90" r="3" fill="rgba(63,90,74,0.55)"/></g>
              <g className="orbit orbit-c"><circle cx="285" cy="415" r="3" fill="rgba(182,139,75,0.5)"/></g>
              <circle className="scope-pulse" cx="420" cy="280" r="50" fill="rgba(182,139,75,0.05)" stroke="rgba(182,139,75,0.28)" strokeWidth="1"/>
              <circle className="scope-core" cx="420" cy="280" r="5" fill="#b68b4b"/>
              <circle className="scope-core-ring" cx="420" cy="280" r="11" fill="none" stroke="rgba(182,139,75,0.35)" strokeWidth="0.8"/>
            </g>
            <path className="art-wave" d="M120 480 C 200 440, 260 500, 340 460 S 480 500, 560 440" fill="none" stroke="rgba(63,90,74,0.2)" strokeWidth="1"/>
          </svg>
        </div>
      </div>

      <div className="auth-main">
        <div className="auth-card">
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
            <h2>{mode === 'login' ? 'Sign in to your vault' : 'Create your account'}</h2>
            <p className="muted small">
              {mode === 'login'
                ? 'Enter your credentials to access your organizations.'
                : 'A personal account lets you join and create organization vaults.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {error && <div className="form-error">{error}</div>}

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="name">Full name</label>
                <input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Morgan" required autoComplete="name" />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email address</label>
              <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="email" />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            </div>

            {mode === 'login' && needsTotp && (
              <div className="field totp-field">
                <label htmlFor="totp">Authenticator code</label>
                <input id="totp" type="text" inputMode="numeric" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="6-digit code" autoComplete="one-time-code" autoFocus />
                <p className="form-hint">Enter the code from your authenticator app to finish signing in.</p>
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
              {busy ? 'Please wait...' : (mode === 'login' ? (needsTotp ? 'Verify & sign in' : 'Sign in') : 'Create account')}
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
                    href={enabled ? `/api/auth/oauth/${provider}` : undefined}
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
                : 'We match your verified provider email to an existing account, or create one for you.'}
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
    </div>
  );
}

function OAuthIcon({ provider }) {
  if (provider === 'google') {
    return (
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#4285F4" d="M43.6 20.5H42V20H24v8h11.3c-1.6 4.3-5.8 7.3-10.7 7.3a11.5 11.5 0 0 1 0-23c2.9 0 5.5 1.1 7.5 2.9l5.5-5.5A19.9 19.9 0 0 0 24 4a20 20 0 1 0 0 40c11 0 20-9 20-20 0-1.2-.1-2.3-.4-3.5Z"/>
        <path fill="#34A853" d="M6.3 14.7 12.5 19a12 12 0 0 1 0-6.6L6.3 14.7Z"/>
        <path fill="#FBBC05" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.1A12 12 0 0 1 12.5 19l-6.2-4.3A20 20 0 0 0 24 44Z"/>
        <path fill="#EA4335" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.7l6.2 5.1C41.8 35 44 30 44 24c0-1.2-.1-2.3-.4-3.5Z"/>
      </svg>
    );
  }
  if (provider === 'github') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.2.8-.6v-2.2c-3.3.7-4-1.6-4-1.6-.5-1.4-1.3-1.7-1.3-1.7-1.1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6A11.5 11.5 0 0 0 12 .5Z"/>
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
