import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function SettingsPanel({ user, onUserUpdate, onClose, onNotice }) {
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpCode, setTotpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [disablePass, setDisablePass] = useState('');
  const [links, setLinks] = useState([]);

  useEffect(() => {
    api('/auth/oauth/links').then((d) => setLinks(d.links || [])).catch(() => {});
  }, []);

  async function unlink(provider) {
    try {
      await api(`/auth/oauth/links/${provider}`, { method: 'DELETE' });
      setLinks((prev) => prev.filter((l) => l.provider !== provider));
      onNotice(`${provider.charAt(0).toUpperCase() + provider.slice(1)} disconnected.`);
    } catch (err) {
      onNotice(err.message, 'error');
    }
  }

  async function startSetup() {
    setError(''); setBusy(true);
    try {
      const data = await api('/auth/totp/setup', { method: 'POST' });
      setTotpSetup(data);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function enableTotp(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      await api('/auth/totp/enable', { method: 'POST', body: { code: totpCode } });
      onUserUpdate({ ...user, totpEnabled: true });
      setTotpSetup(null);
      setTotpCode('');
      onNotice('Authenticator enabled. You can now unlock vaults with a code.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function disableTotp(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      await api('/auth/totp/disable', { method: 'POST', body: { password: disablePass } });
      onUserUpdate({ ...user, totpEnabled: false });
      setDisablePass('');
      onNotice('Authenticator disabled.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="settings-page">
      <header className="page-header">
        <div className="page-header-left">
          <button className="back-link" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m15 18-6-6 6-6"/></svg>
            Back to vault
          </button>
          <p className="eyebrow" style={{marginTop: 18}}>Account settings</p>
          <h1>Your account</h1>
          <p className="muted small page-sub">Manage your personal security preferences.</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-card-head">
            <div>
              <h3>Profile</h3>
              <p className="muted small">Your personal account details.</p>
            </div>
          </div>
          <div className="settings-card-body">
            <div className="profile-row">
              <span className="profile-avatar">{user.name.charAt(0).toUpperCase()}</span>
              <div>
                <p className="profile-name">{user.name}</p>
                <p className="muted small">{user.email}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div>
              <h3>Authenticator app</h3>
              <p className="muted small">Use a time-based code as a second factor and to unlock vaults without the shared password.</p>
            </div>
            <span className={`badge ${user.totpEnabled ? 'badge-moss' : ''}`}>{user.totpEnabled ? 'Enabled' : 'Not enabled'}</span>
          </div>
          <div className="settings-card-body">
            {error && <div className="form-error">{error}</div>}

            {!user.totpEnabled && !totpSetup && (
              <div className="totp-prompt">
                <p className="muted small" style={{marginBottom: 16, lineHeight: 1.7}}>
                  When enabled, you can sign in with an authenticator code and unlock organization vaults 
                  using your code instead of the shared password.
                </p>
                <button className="btn btn-primary" onClick={startSetup} disabled={busy}>
                  {busy ? 'Setting up...' : 'Set up authenticator'}
                </button>
              </div>
            )}

            {!user.totpEnabled && totpSetup && (
              <div className="totp-setup">
                <div className="totp-setup-grid">
                  <div className="totp-qr">
                    <img src={totpSetup.qrDataUrl} alt="QR code for authenticator app" />
                  </div>
                  <div className="totp-setup-instructions">
                    <p className="step-label">Step 1</p>
                    <p className="small" style={{marginBottom: 14}}>Scan this QR code with your authenticator app (Google Authenticator, Authy, 1Password, etc.).</p>
                    <p className="step-label">Or enter manually</p>
                    <code className="secret-code">{totpSetup.secret}</code>
                  </div>
                </div>
                <form onSubmit={enableTotp} className="totp-verify">
                  <p className="step-label">Step 2</p>
                  <p className="small muted" style={{marginBottom: 10}}>Enter the 6-digit code from your app to confirm setup.</p>
                  <div className="totp-verify-row">
                    <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="000000" inputMode="numeric" style={{maxWidth: 180}} />
                    <button type="submit" className="btn btn-primary" disabled={busy || totpCode.length < 6}>{busy ? 'Verifying...' : 'Enable authenticator'}</button>
                    <button type="button" className="btn btn-ghost" onClick={() => { setTotpSetup(null); setTotpCode(''); }}>Cancel</button>
                  </div>
                </form>
              </div>
            )}

            {user.totpEnabled && (
              <form onSubmit={disableTotp} className="totp-disable">
                <p className="muted small" style={{marginBottom: 16, lineHeight: 1.7}}>
                  Authenticator is active on your account. To disable it, confirm your account password.
                </p>
                <div className="totp-verify-row">
                  <input type="password" value={disablePass} onChange={(e) => setDisablePass(e.target.value)} placeholder="Your account password" style={{maxWidth: 280}} />
                  <button type="submit" className="btn btn-danger" disabled={busy || !disablePass}>{busy ? 'Disabling...' : 'Disable authenticator'}</button>
                </div>
              </form>
            )}
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div>
              <h3>Connected accounts</h3>
              <p className="muted small">Sign in with a linked provider, or connect one to your password account.</p>
            </div>
          </div>
          <div className="settings-card-body">
            {links.length === 0 ? (
              <p className="muted small">No provider accounts are connected. Use the buttons on the sign-in screen to connect one.</p>
            ) : (
              <div className="link-list">
                {links.map((l) => (
                  <div className="link-row" key={l.provider}>
                    <div>
                      <p className="link-name">{l.provider.charAt(0).toUpperCase() + l.provider.slice(1)}</p>
                      <p className="muted small">{l.email}</p>
                    </div>
                    <button className="btn btn-danger btn-sm" onClick={() => unlink(l.provider)}>Disconnect</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div>
              <h3>About this vault</h3>
              <p className="muted small">How Sentinel keeps your secrets safe.</p>
            </div>
          </div>
          <div className="settings-card-body">
            <ul className="about-list">
              <li><span className="about-label">Encryption</span><span className="about-value">AES-256-GCM per secret, with a per-organization key</span></li>
              <li><span className="about-label">Unlock methods</span><span className="about-value">Organization shared password or your authenticator (TOTP)</span></li>
              <li><span className="about-label">Vault sessions</span><span className="about-value">Unlock sessions expire after 15 minutes</span></li>
              <li><span className="about-label">Storage</span><span className="about-value">Local SQLite database on your server</span></li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
