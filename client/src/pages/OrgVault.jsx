import { useEffect, useState, useMemo } from 'react';
import { api } from '../lib/api.js';

export default function OrgVault({ org, user, onNotice, onOrgRefresh }) {
  const [vaultToken, setVaultToken] = useState(null);
  const [unlockMethod, setUnlockMethod] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [revealIds, setRevealIds] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [showMembers, setShowMembers] = useState(false);

  // unlock form
  const [unlockPass, setUnlockPass] = useState('');
  const [unlockTotp, setUnlockTotp] = useState('');
  const [unlockMode, setUnlockMode] = useState('password'); // password | totp
  const [unlockError, setUnlockError] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(i =>
      [i.title, i.username, i.url, i.notes].some(v => (v || '').toLowerCase().includes(q))
    );
  }, [items, query]);

  async function loadItems(token) {
    setLoading(true);
    try {
      const data = await api(`/vault/${org.id}/items`, { vaultToken: token });
      setItems(data.items);
    } catch (err) {
      if (err.status === 401) {
        setVaultToken(null);
        setUnlockError('Your vault session expired. Please unlock again.');
      } else {
        onNotice(err.message, 'error');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlock(e) {
    e.preventDefault();
    setUnlockError('');
    setUnlockBusy(true);
    try {
      const body = unlockMode === 'password'
        ? { sharedPassword: unlockPass }
        : { totpCode: unlockTotp };
      const data = await api(`/orgs/${org.id}/unlock`, { method: 'POST', body });
      setVaultToken(data.vaultToken);
      setUnlockMethod(data.method);
      setUnlockPass('');
      setUnlockTotp('');
      await loadItems(data.vaultToken);
    } catch (err) {
      setUnlockError(err.message);
    } finally {
      setUnlockBusy(false);
    }
  }

  function lockVault() {
    setVaultToken(null);
    setItems([]);
    setRevealIds({});
    setUnlockMethod(null);
  }

  async function handleSave(payload, existingId) {
    if (existingId) {
      const data = await api(`/vault/${org.id}/items/${existingId}`, { method: 'PUT', body: payload, vaultToken });
      setItems((prev) => prev.map(i => i.id === existingId ? data.item : i));
      onNotice('Password updated.');
    } else {
      const data = await api(`/vault/${org.id}/items`, { method: 'POST', body: payload, vaultToken });
      setItems((prev) => [data.item, ...prev]);
      onNotice('Password saved to the vault.');
      onOrgRefresh();
    }
  }

  async function handleDelete(item) {
    try {
      await api(`/vault/${org.id}/items/${item.id}`, { method: 'DELETE', vaultToken });
      setItems((prev) => prev.filter(i => i.id !== item.id));
      setConfirmDelete(null);
      onNotice('Password removed.');
      onOrgRefresh();
    } catch (err) {
      onNotice(err.message, 'error');
    }
  }

  function copy(text, label) {
    navigator.clipboard.writeText(text || '').then(() => onNotice(`${label} copied.`)).catch(() => onNotice('Could not copy.', 'error'));
  }

  function toggleReveal(id) {
    setRevealIds((p) => ({ ...p, [id]: !p[id] }));
  }

  return (
    <div className="vault-page">
      <header className="page-header">
        <div className="page-header-left">
          <p className="eyebrow">Organization vault</p>
          <div className="page-title-row">
            <h1>{org.name}</h1>
            <span className={`badge ${vaultToken ? 'badge-moss' : 'badge-brass'}`}>
              {vaultToken ? 'Unlocked' : 'Locked'}
            </span>
          </div>
          <p className="muted small page-sub">
            <span className="mono">{org.id}</span>
            <button className="inline-copy" onClick={() => copy(org.id, 'Organization ID')} title="Copy organization ID">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              copy ID
            </button>
            <span className="meta-dot" />
            <span>{org.member_count} {org.member_count === 1 ? 'member' : 'members'}</span>
            <span className="meta-dot" />
            <span>Your role: {org.role}</span>
          </p>
        </div>
        <div className="page-header-right">
          <button className="btn btn-outline" onClick={() => setShowMembers(true)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            Members
          </button>
          {vaultToken ? (
            <>
              <button className="btn btn-outline" onClick={lockVault}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                Lock vault
              </button>
              <button className="btn btn-outline" onClick={() => setShowImport(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
                Import
              </button>
              <button className="btn btn-primary" onClick={() => { setEditItem(null); setShowAdd(true); }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 5v14M5 12h14"/></svg>
                Add password
              </button>
            </>
          ) : null}
        </div>
      </header>

      {!vaultToken ? (
        <div className="unlock-layout">
          <div className="unlock-card">
            <div className="unlock-card-head">
              <div className="unlock-icon">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
                  <rect x="3" y="11" width="18" height="11" rx="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </div>
              <div>
                <h2>Unlock this vault</h2>
                <p className="muted small">Confirm your access to view and manage passwords for <strong>{org.name}</strong>.</p>
              </div>
            </div>

            <div className="unlock-tabs">
              <button className={`unlock-tab ${unlockMode === 'password' ? 'active' : ''}`} onClick={() => setUnlockMode('password')}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
                Shared password
              </button>
              <button className={`unlock-tab ${unlockMode === 'totp' ? 'active' : ''}`} onClick={() => setUnlockMode('totp')}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>
                Authenticator
              </button>
            </div>

            <form onSubmit={handleUnlock} className="unlock-form">
              {unlockError && <div className="form-error">{unlockError}</div>}
              {unlockMode === 'password' ? (
                <div className="field">
                  <label htmlFor="unlock-pass">Shared vault password</label>
                  <input id="unlock-pass" type="password" value={unlockPass} onChange={(e) => setUnlockPass(e.target.value)} placeholder="Enter the shared password" required />
                  <p className="form-hint">This is the password that was set when the organization was created.</p>
                </div>
              ) : (
                <div className="field">
                  <label htmlFor="unlock-totp">Authenticator code</label>
                  <input id="unlock-totp" type="text" inputMode="numeric" value={unlockTotp} onChange={(e) => setUnlockTotp(e.target.value)} placeholder="6-digit code" required />
                  <p className="form-hint">Use the code from your authenticator app. You must have 2FA enabled in your account settings.</p>
                </div>
              )}
              <button type="submit" className="btn btn-primary" disabled={unlockBusy} style={{width:'100%', justifyContent:'center'}}>
                {unlockBusy ? 'Unlocking...' : 'Unlock vault'}
              </button>
            </form>
          </div>
          <div className="unlock-aside">
            <p className="eyebrow">Why unlock?</p>
            <h3>Privacy by default.</h3>
            <p className="muted small" style={{marginTop: 10, lineHeight: 1.75}}>
              Vault contents stay hidden until you explicitly unlock them. Your session lasts 15 minutes, 
              then the vault locks itself again.
            </p>
            <ul className="unlock-points">
              <li><span className="point-mark"></span><span>Passwords are encrypted with an organization key.</span></li>
              <li><span className="point-mark"></span><span>Two ways in: shared password or your authenticator.</span></li>
              <li><span className="point-mark"></span><span>Nothing is revealed until you ask for it.</span></li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="vault-content">
          <div className="vault-toolbar">
            <div className="search-wrap">
              <svg className="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              <input className="search-input" placeholder="Search by name, username, or URL..." value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="vault-toolbar-meta">
              <span className="muted small">{filtered.length} {filtered.length === 1 ? 'item' : 'items'}</span>
              {unlockMethod && <span className="badge">Unlocked via {unlockMethod === 'totp' ? 'authenticator' : 'shared password'}</span>}
            </div>
          </div>

          {loading ? (
            <div className="vault-loading">Loading vault...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              <svg className="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                <path d="M12 2 4 6v5c0 5.25 3.4 8.9 8 10 4.6-1.1 8-4.75 8-10V6l-8-4Z"/>
                <path d="M12 8v4l2 2"/>
              </svg>
              <h3>{query ? 'Nothing matches' : 'No secrets yet'}</h3>
              <p>{query ? 'Try a different search term.' : 'Add your first password to this vault. It will be encrypted before it is stored.'}</p>
              {!query && <button className="btn btn-primary" onClick={() => { setEditItem(null); setShowAdd(true); }}>Add a password</button>}
            </div>
          ) : (
            <div className="vault-list">
              <div className="vault-list-head">
                <span className="col-name">Name</span>
                <span className="col-user">Username</span>
                <span className="col-pass">Password</span>
                <span className="col-actions">Actions</span>
              </div>
              {filtered.map((item) => (
                <div className="vault-row" key={item.id}>
                  <div className="col-name">
                    <div className="item-title">
                      <span className="item-favicon">{(item.title || '?').charAt(0).toUpperCase()}</span>
                      <div className="item-title-text">
                        <span className="item-name">{item.title}</span>
                        {item.url && <span className="item-url">{item.url}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="col-user">
                    <span className="cell-value">{item.username || <span className="cell-empty">&mdash;</span>}</span>
                    {item.username && (
                      <button className="btn-icon cell-copy" onClick={() => copy(item.username, 'Username')} title="Copy username">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                      </button>
                    )}
                  </div>
                  <div className="col-pass">
                    <div className="password-pill">
                      <span className="password-pill-text">
                        {revealIds[item.id] ? item.password : '••••••••••••'}
                      </span>
                    </div>
                    <button className="btn-icon cell-copy" onClick={() => toggleReveal(item.id)} title={revealIds[item.id] ? 'Hide' : 'Reveal'}>
                      {revealIds[item.id] ? (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                      ) : (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      )}
                    </button>
                    <button className="btn-icon cell-copy" onClick={() => copy(item.password, 'Password')} title="Copy password">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    </button>
                  </div>
                  <div className="col-actions">
                    <button className="btn-icon" onClick={() => { setEditItem(item); setShowAdd(true); }} title="Edit">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    </button>
                    <button className="btn-icon danger-icon" onClick={() => setConfirmDelete(item)} title="Delete">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showAdd && (
        <ItemModal
          item={editItem}
          onClose={() => { setShowAdd(false); setEditItem(null); }}
          onSave={async (payload) => {
            await handleSave(payload, editItem?.id);
            setShowAdd(false);
            setEditItem(null);
          }}
        />
      )}

      {showMembers && (
        <MembersModal org={org} user={user} onClose={() => setShowMembers(false)} onNotice={onNotice} />
      )}

      {showImport && (
        <ImportModal
          org={org}
          vaultToken={vaultToken}
          onClose={() => setShowImport(false)}
          onImported={async (count) => {
            setShowImport(false);
            await loadItems(vaultToken);
            onOrgRefresh();
            onNotice(`Imported ${count} ${count === 1 ? 'password' : 'passwords'}.`);
          }}
        />
      )}

      {confirmDelete && (
        <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && setConfirmDelete(null)}>
          <div className="modal" style={{maxWidth: 440}}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">Remove password</p>
                <h2>Are you sure?</h2>
              </div>
            </div>
            <div className="modal-body">
              <p className="muted" style={{lineHeight: 1.7}}>
                <strong style={{color:'var(--ink)'}}>{confirmDelete.title}</strong> will be permanently removed from this vault. This cannot be undone.
              </p>
              <div className="modal-footer">
                <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
                <button className="btn btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete password</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function generatePassword() {
  const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*+-_=';
  const arr = new Uint32Array(20);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(n => chars[n % chars.length]).join('');
}

function ItemModal({ item, onClose, onSave }) {
  const [title, setTitle] = useState(item?.title || '');
  const [username, setUsername] = useState(item?.username || '');
  const [password, setPassword] = useState(item?.password || generatePassword());
  const [url, setUrl] = useState(item?.url || '');
  const [notes, setNotes] = useState(item?.notes || '');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deviceMsg, setDeviceMsg] = useState('');

  function generate() {
    setPassword(generatePassword());
    setShowPass(true);
  }

  async function fillFromDevice() {
    setDeviceMsg('');
    setError('');
    if (!window.PasswordCredential && !navigator.credentials?.get) {
      setDeviceMsg('Your browser cannot share saved passwords directly. Use Import, or type/paste the password.');
      return;
    }
    try {
      const cred = await navigator.credentials.get({
        password: true,
        mediation: 'optional',
      });
      if (cred && cred.type === 'password') {
        if (cred.id) setUsername(cred.id);
        if (cred.password) { setPassword(cred.password); setShowPass(true); }
        if (cred.name && !title) setTitle(cred.name);
        setDeviceMsg('Filled from a saved password on this device. Review and save.');
      } else {
        setDeviceMsg('No saved password was selected. You can also use browser autofill in the fields, or Import from a CSV/JSON export.');
      }
    } catch (err) {
      setDeviceMsg('Could not access device passwords. You can still use browser autofill or the Import option.');
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await onSave({ title, username, password, url, notes });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <div>
            <p className="eyebrow">{item ? 'Edit secret' : 'New secret'}</p>
            <h2>{item ? 'Update password' : 'Add a password'}</h2>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <form className="modal-body" onSubmit={submit}>
          {error && <div className="form-error">{error}</div>}
          <div className="field">
            <label htmlFor="i-title">Name</label>
            <input id="i-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. GitHub, AWS root, Figma" required />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="i-user">Username / email</label>
              <input id="i-user" name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="name@company.com" />
            </div>
            <div className="field">
              <label htmlFor="i-url">Website URL</label>
              <input id="i-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
            </div>
          </div>
          <div className="field">
            <div className="label-row">
              <label htmlFor="i-pass">Password</label>
              <div className="label-row-actions">
                <button type="button" className="link-btn small" onClick={fillFromDevice}>Use saved password</button>
                <button type="button" className="link-btn small" onClick={generate}>Regenerate</button>
              </div>
            </div>
            <div className="input-with-action">
              <input id="i-pass" name="password" autoComplete="current-password" type={showPass ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter an existing password" required className="mono" />
              <button type="button" className="input-action" onClick={() => setShowPass(v => !v)} aria-label="Toggle visibility">
                {showPass ? 'Hide' : 'Show'}
              </button>
            </div>
            <p className="form-hint">Generated securely by default. Replace it, click &ldquo;Use saved password&rdquo; to pick one saved on this device, or let your browser autofill the fields.</p>
            {deviceMsg && <p className="form-hint device-hint">{deviceMsg}</p>}
          </div>
          <div className="field">
            <label htmlFor="i-notes">Notes <span style={{fontWeight:400, textTransform:'none', letterSpacing:0}}>(optional)</span></label>
            <textarea id="i-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any extra context for your team..." />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : (item ? 'Save changes' : 'Save password')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cur += ch; }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (ch === '\r') { /* ignore */ }
      else { cur += ch; }
    }
  }
  if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }
  if (rows.length === 0) return [];
  const headers = rows[0].map(h => h.trim().toLowerCase());
  return rows.slice(1).filter(r => r.some(c => c.trim())).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (r[idx] || '').trim(); });
    return obj;
  });
}

function normalizeImported(raw, format) {
  if (!Array.isArray(raw)) {
    // Chrome/Bitwarden JSON sometimes { items: [...] } or { encrypted: ... }
    if (raw && Array.isArray(raw.items)) raw = raw.items;
    else if (raw && Array.isArray(raw.passwords)) raw = raw.passwords;
    else if (raw && Array.isArray(raw.logins)) raw = raw.logins;
    else return [];
  }
  return raw.map((r) => {
    // Bitwarden JSON
    if (r.login && typeof r.login === 'object') {
      const uri = Array.isArray(r.login.uris) && r.login.uris[0] ? (r.login.uris[0].uri || '') : '';
      return {
        title: r.name || '',
        username: r.login.username || '',
        password: r.login.password || '',
        url: uri,
        notes: r.notes || '',
      };
    }
    // Common CSV/JSON shapes (Chrome, Firefox, 1Password, LastPass, generic)
    return {
      title: r.title || r.name || r['login_name'] || r.hostname || r.url || r.uri || '',
      username: r.username || r.user || r.login || r.email || r.login_username || '',
      password: r.password || r.login_password || '',
      url: r.url || r.uri || r.website || r.login_uri || r.hostname || '',
      notes: r.notes || r.note || r.extra || r.comment || '',
    };
  }).filter(i => i.title && i.password);
}

function ImportModal({ org, vaultToken, onClose, onImported }) {
  const [format, setFormat] = useState('csv'); // csv | json
  const [fileName, setFileName] = useState('');
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [parseInfo, setParseInfo] = useState('');

  const selectedItems = useMemo(() => items.filter((_, i) => selected[i]), [items, selected]);
  const allSelected = items.length > 0 && selectedItems.length === items.length;

  function setAll(next) {
    const map = {};
    if (next) items.forEach((_, i) => { map[i] = true; });
    setSelected(map);
  }

  function toggleOne(i) {
    setSelected((prev) => ({ ...prev, [i]: !prev[i] }));
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);
    try {
      const text = await file.text();
      let parsed;
      if (format === 'json' || file.name.toLowerCase().endsWith('.json')) {
        parsed = normalizeImported(JSON.parse(text), 'json');
      } else {
        parsed = normalizeImported(parseCsv(text), 'csv');
      }
      const nextSelected = {};
      parsed.forEach((_, i) => { nextSelected[i] = true; });
      setItems(parsed);
      setSelected(nextSelected);
      setParseInfo(parsed.length
        ? `Found ${parsed.length} password${parsed.length === 1 ? '' : 's'}. Select the ones you want to save.`
        : 'No valid items found. Make sure the file includes a name/title and password column.');
    } catch (err) {
      setError('Could not read this file. Check the format and try again.');
      setItems([]);
      setSelected({});
      setParseInfo('');
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!selectedItems.length) { setError('Select at least one password to import.'); return; }
    setBusy(true); setError('');
    try {
      const data = await api(`/vault/${org.id}/import`, { method: 'POST', body: { items: selectedItems }, vaultToken });
      onImported(data.imported);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide">
        <div className="modal-header">
          <div>
            <p className="eyebrow">Import passwords</p>
            <h2>Bring passwords in</h2>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <form className="modal-body" onSubmit={submit}>
          <p className="muted small" style={{marginBottom: 16, lineHeight: 1.75}}>
            Import from Google Password Manager, Chrome, iCloud/Apple Passwords, 1Password, Bitwarden, LastPass, or any app that can export CSV/JSON.
          </p>

          <details className="import-help">
            <summary>How to export your passwords</summary>
            <div className="import-help-body">
              <p><strong>Google Password Manager:</strong> <span className="muted">passwords.google.com &rarr; Settings &rarr; Export passwords &rarr; download the .csv file.</span></p>
              <p><strong>Chrome:</strong> <span className="muted">Settings &rarr; Password Manager &rarr; Settings &rarr; Export passwords.</span></p>
              <p><strong>1Password / Bitwarden / LastPass:</strong> <span className="muted">Export as CSV or JSON from the app&rsquo;s vault/settings, then pick that file here.</span></p>
              <p className="muted small" style={{marginTop: 8}}>Browsers don&rsquo;t allow websites to read your saved passwords directly for security reasons, so an export file is the safe way to bring them in.</p>
            </div>
          </details>

          {error && <div className="form-error">{error}</div>}

          <div className="field" style={{marginTop: 18}}>
            <label>File format</label>
            <div className="import-format">
              <label className={`import-format-option ${format === 'csv' ? 'active' : ''}`}>
                <input type="radio" name="fmt" value="csv" checked={format === 'csv'} onChange={() => { setFormat('csv'); setItems([]); setSelected({}); setParseInfo(''); }} />
                <span className="import-format-name">CSV</span>
                <span className="import-format-desc">Google Password Manager, Chrome, Safari, LastPass</span>
              </label>
              <label className={`import-format-option ${format === 'json' ? 'active' : ''}`}>
                <input type="radio" name="fmt" value="json" checked={format === 'json'} onChange={() => { setFormat('json'); setItems([]); setSelected({}); setParseInfo(''); }} />
                <span className="import-format-name">JSON</span>
                <span className="import-format-desc">Bitwarden, 1Password, or generic JSON</span>
              </label>
            </div>
          </div>

          <div className="field">
            <label htmlFor="import-file">Choose export file</label>
            <input id="import-file" type="file" accept={format === 'json' ? '.json,application/json' : '.csv,text/csv,.json'} onChange={handleFile} className="file-input" />
            {fileName && <p className="form-hint">Selected: {fileName}</p>}
          </div>

          {parseInfo && <div className={`notice ${items.length ? 'notice-success' : 'notice-info'}`} style={{marginTop: 4}}>{parseInfo}</div>}

          {items.length > 0 && (
            <div className="import-picker">
              <div className="import-picker-head">
                <label className="import-check">
                  <input type="checkbox" checked={allSelected} onChange={(e) => setAll(e.target.checked)} />
                  <span>{allSelected ? 'Deselect all' : 'Select all'}</span>
                </label>
                <span className="muted small">{selectedItems.length} of {items.length} selected</span>
              </div>
              <div className="import-list">
                {items.map((item, i) => (
                  <label className={`import-row ${selected[i] ? 'selected' : ''}`} key={i}>
                    <input type="checkbox" checked={!!selected[i]} onChange={() => toggleOne(i)} />
                    <span className="import-row-main">
                      <span className="import-row-title">{item.title || '(untitled)'}</span>
                      <span className="import-row-meta">
                        {[item.username, item.url].filter(Boolean).join(' · ') || 'No username or URL'}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || selectedItems.length === 0}>
              {busy ? 'Importing...' : `Import ${selectedItems.length ? selectedItems.length : ''} selected`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MembersModal({ org, user, onClose, onNotice }) {
  const [members, setMembers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [newInvite, setNewInvite] = useState(null);
  const canManage = ['owner', 'admin'].includes(org.role);

  async function load() {
    try {
      const [m, i] = await Promise.all([
        api(`/orgs/${org.id}/members`),
        api(`/orgs/${org.id}/invites`).catch(() => ({ invites: [] })),
      ]);
      setMembers(m.members);
      setInvites(i.invites);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [org.id]);

  async function createInvite(e) {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const data = await api(`/orgs/${org.id}/invites`, {
        method: 'POST',
        body: { email: email.trim() || undefined },
      });
      setNewInvite(data.invite);
      setEmail('');
      setInvites((prev) => [data.invite, ...prev]);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function revoke(inviteId) {
    try {
      await api(`/orgs/${org.id}/invites/${inviteId}`, { method: 'DELETE' });
      setInvites((prev) => prev.filter((i) => i.id !== inviteId));
      if (newInvite?.id === inviteId) setNewInvite(null);
      onNotice('Invite revoked.');
    } catch (err) {
      onNotice(err.message, 'error');
    }
  }

  function copy(text, label) {
    navigator.clipboard.writeText(text || '')
      .then(() => onNotice(`${label} copied.`))
      .catch(() => onNotice('Could not copy.', 'error'));
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div>
            <p className="eyebrow">Members &amp; access</p>
            <h2>People in {org.name}</h2>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
        <div className="modal-body">
          {error && <div className="form-error">{error}</div>}

          {canManage && (
            <section className="invite-section">
              <h3 className="section-title">Invite someone</h3>
              <p className="muted small" style={{ marginBottom: 14, lineHeight: 1.7 }}>
                Create a link to invite a teammate. They&rsquo;ll still need the organization&rsquo;s shared password to unlock the vault.
              </p>
              <form className="invite-form" onSubmit={createInvite}>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email (optional — blank for a general link)"
                />
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Create invite link'}
                </button>
              </form>

              {newInvite && (
                <div className="invite-result">
                  <p className="invite-result-title">Invite link ready {newInvite.email ? `for ${newInvite.email}` : ''}</p>
                  <div className="invite-link-row">
                    <code className="invite-link">{newInvite.url}</code>
                    <button className="btn btn-outline btn-sm" onClick={() => copy(newInvite.url, 'Invite link')}>Copy</button>
                  </div>
                  <p className="form-hint">Share this link. It expires in 7 days and works once.</p>
                </div>
              )}
            </section>
          )}

          {canManage && invites.length > 0 && (
            <section className="invite-section">
              <h3 className="section-title">Pending invites</h3>
              <div className="invite-list">
                {invites.map((inv) => (
                  <div className="invite-row" key={inv.id}>
                    <div className="invite-row-main">
                      <span className="invite-row-label">{inv.email || 'General link'}</span>
                      <span className="invite-row-meta">Expires {new Date(inv.expiresAt).toLocaleDateString()}</span>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => copy(inv.url, 'Invite link')}>Copy</button>
                    <button className="btn btn-danger btn-sm" onClick={() => revoke(inv.id)}>Revoke</button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="invite-section">
            <h3 className="section-title">Members <span className="section-count">{members.length}</span></h3>
            {loading ? (
              <p className="muted small">Loading members...</p>
            ) : (
              <div className="member-list">
                {members.map((m) => (
                  <div className="member-row" key={m.id}>
                    <span className="member-avatar">{m.name.charAt(0).toUpperCase()}</span>
                    <div className="member-row-body">
                      <span className="member-name">
                        {m.name}
                        {m.id === user.id && <span className="member-you"> (you)</span>}
                      </span>
                      <span className="member-email">{m.email}</span>
                    </div>
                    <span className={`badge ${m.role === 'owner' ? 'badge-brass' : m.role === 'admin' ? 'badge-moss' : ''}`}>{m.role}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
