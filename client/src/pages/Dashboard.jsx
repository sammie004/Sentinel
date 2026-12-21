import { useEffect, useState, useCallback, useRef } from 'react';
import { getStoredTheme, toggleTheme } from '../lib/theme.js';
import { api } from '../lib/api.js';
import { EXTENSION_URL } from '../lib/config.js';
import OrgVault from './OrgVault.jsx';
import SettingsPanel from './SettingsPanel.jsx';

export default function Dashboard({ user, onLogout, onUserUpdate, acceptedOrg, inviteError }) {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeOrgId, setActiveOrgId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [notice, setNotice] = useState(null);
  const [showExtHelp, setShowExtHelp] = useState(false);
  const [extDismissed, setExtDismissed] = useState(() => localStorage.getItem('sv_ext_prompt_dismissed') === '1');
  const [theme, setTheme] = useState(() => getStoredTheme());

  const loadOrgs = useCallback(async () => {
    try {
      const data = await api('/orgs');
      setOrgs(data.organizations);
      setActiveOrgId((prev) => {
        if (prev && data.organizations.some(o => o.id === prev)) return prev;
        return data.organizations[0]?.id || null;
      });
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadOrgs(); }, [loadOrgs]);

  const handledAccept = useRef(false);
  useEffect(() => {
    if (acceptedOrg && !handledAccept.current) {
      handledAccept.current = true;
      setActiveOrgId(acceptedOrg.id);
      setShowSettings(false);
      loadOrgs();
      setNotice({ type: 'success', text: `You joined ${acceptedOrg.name}.` });
      setTimeout(() => setNotice(null), 3600);
    }
  }, [acceptedOrg, loadOrgs]);

  const handledInviteError = useRef(false);
  useEffect(() => {
    if (inviteError && !handledInviteError.current) {
      handledInviteError.current = true;
      setNotice({ type: 'error', text: inviteError });
      setTimeout(() => setNotice(null), 4200);
    }
  }, [inviteError]);

  const activeOrg = orgs.find(o => o.id === activeOrgId) || null;

  function flash(text, type = 'success') {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3200);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand-mark brand-mark-sm">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M12 2 4 6v5c0 5.25 3.4 8.9 8 10 4.6-1.1 8-4.75 8-10V6l-8-4Z"/>
              <path d="M9 12l2 2 4-5" />
            </svg>
            <span className="brand-name">Sentinel</span>
          </div>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-section-head">
            <span className="sidebar-label">Organizations</span>
            <div className="sidebar-actions">
              <button className="btn-icon" title="Join organization" onClick={() => setShowJoin(true)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/></svg>
              </button>
              <button className="btn-icon" title="Create organization" onClick={() => setShowCreate(true)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 5v14M5 12h14"/></svg>
              </button>
            </div>
          </div>

          <nav className="org-list">
            {loading && <p className="sidebar-muted">Loading...</p>}
            {!loading && orgs.length === 0 && (
              <div className="sidebar-empty">
                <p>No organizations yet.</p>
                <p className="small">Create one or join with a shared password.</p>
              </div>
            )}
            {orgs.map((org) => (
              <button
                key={org.id}
                className={`org-item ${activeOrgId === org.id ? 'active' : ''}`}
                onClick={() => { setActiveOrgId(org.id); setShowSettings(false); }}
              >
                <span className="org-avatar">{org.name.charAt(0).toUpperCase()}</span>
                <span className="org-item-body">
                  <span className="org-item-name">{org.name}</span>
                  <span className="org-item-meta">{org.item_count} {org.item_count === 1 ? 'secret' : 'secrets'}</span>
                </span>
                {org.role === 'owner' && <span className="org-owner-dot" title="Owner"></span>}
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer">
          <button className="btn-ghost sidebar-logout theme-toggle-sidebar" onClick={() => setTheme(toggleTheme())} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.55 1.55M17.55 17.55l1.55 1.55M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.55-1.55M17.55 6.45l1.55-1.55"/>
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 1 0 9.8 9.8Z"/>
              </svg>
            )}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button className={`user-row ${showSettings ? 'active' : ''}`} onClick={() => setShowSettings(true)}>
            <span className="user-avatar">{user.name.charAt(0).toUpperCase()}</span>
            <span className="user-row-body">
              <span className="user-name">{user.name}</span>
              <span className="user-email">{user.email}</span>
            </span>
            <svg className="user-row-caret" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.55V21a2 2 0 0 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.53 15a1.7 1.7 0 0 0-1.55-1.04H2.9a2 2 0 0 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.49a1.7 1.7 0 0 0 1-.34V4.1a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.51 10c.27.64.87 1.05 1.55 1.04h.09a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.66 1Z"/></svg>
          </button>
          <button className="btn-ghost sidebar-logout" onClick={onLogout}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main">
        {notice && <div className={`notice notice-${notice.type} main-notice`}>{notice.text}</div>}

        {!extDismissed && !showSettings && (
          <div className="ext-banner">
            <div className="ext-banner-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 2v6"/><path d="m16 6-4 4-4-4"/><rect x="3" y="10" width="18" height="11" rx="2"/><path d="M8 14h.01M12 14h.01M16 14h.01"/></svg>
            </div>
            <div className="ext-banner-body">
              <p className="ext-banner-title">Save passwords as you browse</p>
              <p className="ext-banner-desc">Install the Sentinel extension and you&rsquo;ll get a &ldquo;Save to Sentinel&rdquo; prompt when you sign in on other sites.</p>
            </div>
            <div className="ext-banner-actions">
              {EXTENSION_URL ? (
                <a className="btn btn-primary btn-sm" href={EXTENSION_URL} target="_blank" rel="noreferrer">Install extension</a>
              ) : (
                <button className="btn btn-primary btn-sm" onClick={() => setShowExtHelp(true)}>Get extension</button>
              )}
              <button className="btn btn-ghost btn-sm" onClick={() => { localStorage.setItem('sv_ext_prompt_dismissed','1'); setExtDismissed(true); }}>Dismiss</button>
            </div>
          </div>
        )}

        {showSettings ? (
          <SettingsPanel user={user} onUserUpdate={onUserUpdate} onClose={() => setShowSettings(false)} onNotice={flash} />
        ) : activeOrg ? (
          <OrgVault
            key={activeOrg.id}
            org={activeOrg}
            user={user}
            onNotice={flash}
            onOrgRefresh={loadOrgs}
          />
        ) : (
          <div className="welcome">
            <div className="welcome-inner">
              <p className="eyebrow">Your vault awaits</p>
              <h1>Create a space for your secrets.</h1>
              <p className="welcome-lead">
                Organizations keep passwords shared, organized, and safe. Create one for your team, 
                or join an existing one with its shared password.
              </p>
              <div className="welcome-actions">
                <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 5v14M5 12h14"/></svg>
                  Create an organization
                </button>
                <button className="btn btn-outline" onClick={() => setShowJoin(true)}>Join with a password</button>
              </div>
              <div className="welcome-steps">
                <div className="welcome-step">
                  <span className="step-num">01</span>
                  <p className="step-title">Create an organization</p>
                  <p className="step-desc">Give it a name and a shared password that trusted members will use.</p>
                </div>
                <div className="welcome-step">
                  <span className="step-num">02</span>
                  <p className="step-title">Unlock the vault</p>
                  <p className="step-desc">Use the shared password or your authenticator to open it.</p>
                </div>
                <div className="welcome-step">
                  <span className="step-num">03</span>
                  <p className="step-title">Store & share secrets</p>
                  <p className="step-desc">Add, edit, and copy passwords whenever your team needs them.</p>
                </div>
              </div>
            </div>
            <div className="welcome-art" aria-hidden="true">
              <svg viewBox="0 0 480 480" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern id="wg" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(182,139,75,0.14)" strokeWidth="0.8"/>
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#wg)"/>
                <circle cx="260" cy="220" r="160" fill="none" stroke="rgba(182,139,75,0.18)" strokeWidth="1"/>
                <circle cx="260" cy="220" r="100" fill="none" stroke="rgba(63,90,74,0.15)" strokeWidth="1"/>
                <circle cx="260" cy="220" r="40" fill="rgba(182,139,75,0.07)" stroke="rgba(182,139,75,0.3)" strokeWidth="1"/>
                <path d="M260 60 L260 380 M100 220 L420 220" stroke="rgba(182,139,75,0.1)" strokeWidth="0.8"/>
                <path d="M260 180 L260 205 M260 235 L260 260 M240 220 L220 220 M300 220 L280 220" stroke="#b68b4b" strokeWidth="1" strokeLinecap="round"/>
                <circle cx="260" cy="220" r="5" fill="#b68b4b"/>
                <circle cx="370" cy="130" r="3" fill="rgba(63,90,74,0.4)"/>
                <circle cx="150" cy="330" r="3" fill="rgba(182,139,75,0.5)"/>
                <path d="M60 400 C 140 360, 200 420, 280 380 S 400 420, 460 370" fill="none" stroke="rgba(63,90,74,0.2)" strokeWidth="1"/>
              </svg>
            </div>
          </div>
        )}
      </main>

      {showCreate && (
        <CreateOrgModal
          onClose={() => setShowCreate(false)}
          onCreated={(org) => {
            setShowCreate(false);
            loadOrgs().then(() => setActiveOrgId(org.id));
            flash(`"${org.name}" is ready.`);
          }}
        />
      )}
      {showJoin && (
        <JoinOrgModal
          onClose={() => setShowJoin(false)}
          onJoined={(res) => {
            setShowJoin(false);
            loadOrgs();
            flash(res?.pending ? 'Request sent. An owner must approve your access.' : 'You have joined the organization.');
          }}
        />
      )}

      {showExtHelp && (
        <ExtensionHelpModal
          onClose={() => setShowExtHelp(false)}
          onNotice={flash}
        />
      )}
    </div>
  );
}

function CreateOrgModal({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [sharedPassword, setSharedPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [allowedEmailDomain, setAllowedEmailDomain] = useState('');
  const [allowedRoles, setAllowedRoles] = useState({ admin: true, member: true, viewer: true });
  const [requireApproval, setRequireApproval] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function toggleRole(role) {
    setAllowedRoles((p) => ({ ...p, [role]: !p[role] }));
  }

  async function submit(e) {
    e.preventDefault();
    if (sharedPassword !== confirm) { setError('Passwords do not match.'); return; }
    const roles = Object.keys(allowedRoles).filter((r) => allowedRoles[r]);
    if (roles.length === 0) { setError('Select at least one role.'); return; }
    setBusy(true); setError('');
    try {
      const data = await api('/orgs', { method: 'POST', body: { name, sharedPassword, allowedEmailDomain, allowedRoles: roles, requireApproval } });
      onCreated(data.organization);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide">
        <div className="modal-header">
          <div>
            <p className="eyebrow">New organization</p>
            <h2>Create a vault space</h2>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <form className="modal-body" onSubmit={submit}>
          <p className="muted small" style={{marginBottom: 20}}>Set up a shared vault for your team. Only people with a matching work email can join.</p>
          {error && <div className="form-error">{error}</div>}
          <div className="field">
            <label htmlFor="org-name">Organization name</label>
            <input id="org-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Studio" required />
          </div>
          <div className="field">
            <label htmlFor="org-domain">Work email domain</label>
            <input id="org-domain" value={allowedEmailDomain} onChange={(e) => setAllowedEmailDomain(e.target.value)} placeholder="company.com" required />
            <p className="form-hint">Only users with a verified email at this domain can join this vault.</p>
          </div>
          <div className="field">
            <label>Roles allowed in this organization</label>
            <div className="role-checks">
              {[
                { key: 'admin', label: 'Admin', desc: 'Manage members and settings' },
                { key: 'member', label: 'Member', desc: 'Add, edit, and use passwords' },
                { key: 'viewer', label: 'Viewer', desc: 'View passwords only' },
              ].map((r) => (
                <label key={r.key} className={`role-check ${allowedRoles[r.key] ? 'checked' : ''}`}>
                  <input type="checkbox" checked={!!allowedRoles[r.key]} onChange={() => toggleRole(r.key)} />
                  <span className="role-check-body">
                    <span className="role-check-title">{r.label}</span>
                    <span className="role-check-desc">{r.desc}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="form-hint">Pick the roles people in this org can be assigned. You can use this when inviting teammates.</p>
          </div>
          <div className="field">
            <label className="role-check checked" style={{marginBottom: 0}}>
              <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
              <span className="role-check-body">
                <span className="role-check-title">Require owner approval to join</span>
                <span className="role-check-desc">People with the shared password request access; an owner/admin approves and confirms their role.</span>
              </span>
            </label>
          </div>
          <div className="field">
            <label htmlFor="org-pass">Shared vault password</label>
            <input id="org-pass" type="password" value={sharedPassword} onChange={(e) => setSharedPassword(e.target.value)} placeholder="At least 8 characters" required />
          </div>
          <div className="field">
            <label htmlFor="org-pass2">Confirm shared password</label>
            <input id="org-pass2" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat the password" required />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create organization'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function JoinOrgModal({ onClose, onJoined }) {
  const [orgId, setOrgId] = useState('');
  const [sharedPassword, setSharedPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await api(`/orgs/${orgId.trim()}/join`, { method: 'POST', body: { sharedPassword } });
      if (data?.pending) {
        onJoined({ pending: true });
      } else {
        onJoined({ pending: false });
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <div>
            <p className="eyebrow">Join organization</p>
            <h2>Enter a shared space</h2>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <form className="modal-body" onSubmit={submit}>
          <p className="muted small" style={{marginBottom: 20}}>Ask your organization owner for the organization ID and the shared vault password. If approval is required, the owner will confirm your role before you get access.</p>
          {error && <div className="form-error">{error}</div>}
          <div className="field">
            <label htmlFor="join-id">Organization ID</label>
            <input id="join-id" value={orgId} onChange={(e) => setOrgId(e.target.value)} placeholder="Paste the organization ID" required />
          </div>
          <div className="field">
            <label htmlFor="join-pass">Shared vault password</label>
            <input id="join-pass" type="password" value={sharedPassword} onChange={(e) => setSharedPassword(e.target.value)} placeholder="The shared password" required />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Joining...' : 'Join organization'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ExtensionHelpModal({ onClose, onNotice }) {
  const extPath = 'extension/ (in the Sentinel Vault project folder)';
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      onNotice('Copied.');
    } catch {
      onNotice('Could not copy.', 'error');
    }
  }
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 640 }}>
        <div className="modal-header">
          <div>
            <p className="eyebrow">Browser extension</p>
            <h2>Get “Save to Sentinel”</h2>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div className="modal-body">
          <p className="muted small" style={{ lineHeight: 1.8, marginBottom: 18 }}>
            Browsers require you to install extensions yourself (for security, a website can&rsquo;t do it automatically).
            It takes about a minute:
          </p>

          <ol className="ext-steps">
            <li>
              <span className="ext-step-num">1</span>
              <div>
                <p className="ext-step-title">Open your extensions page</p>
                <p className="ext-step-desc">In Chrome/Edge/Brave, paste this in the address bar:</p>
                <div className="ext-copy-row">
                  <code className="ext-code">chrome://extensions</code>
                  <button className="btn btn-outline btn-sm" type="button" onClick={() => copy('chrome://extensions')}>Copy</button>
                </div>
              </div>
            </li>
            <li>
              <span className="ext-step-num">2</span>
              <div>
                <p className="ext-step-title">Turn on Developer mode</p>
                <p className="ext-step-desc">Use the toggle in the top-right corner of the extensions page.</p>
              </div>
            </li>
            <li>
              <span className="ext-step-num">3</span>
              <div>
                <p className="ext-step-title">Load the Sentinel extension</p>
                <p className="ext-step-desc">Click <strong>Load unpacked</strong> and select the <code className="ext-inline-code">extension</code> folder from this project.</p>
                <div className="ext-copy-row">
                  <code className="ext-code">{extPath}</code>
                </div>
              </div>
            </li>
            <li>
              <span className="ext-step-num">4</span>
              <div>
                <p className="ext-step-title">Connect it</p>
                <p className="ext-step-desc">Click the Sentinel icon in your browser toolbar, sign in, pick an organization, and unlock it. After that, you&rsquo;ll see <strong>Save to Sentinel</strong> when you log into other sites.</p>
              </div>
            </li>
          </ol>

          {EXTENSION_URL ? (
            <p className="form-hint" style={{ marginTop: 18 }}>
              Or install directly: <a href={EXTENSION_URL} target="_blank" rel="noreferrer" style={{color:'var(--brass-dark)', fontWeight:600}}>open extension store page</a>.
            </p>
          ) : (
            <p className="form-hint" style={{ marginTop: 18 }}>
              Publish this extension to the Chrome Web Store, then set <code className="ext-inline-code">VITE_EXTENSION_URL</code> in the client env to make the banner link go straight to install.
            </p>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-primary" onClick={onClose}>Got it</button>
          </div>
        </div>
      </div>
    </div>
  );
}
