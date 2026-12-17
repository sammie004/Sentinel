const DEFAULTS = {
  apiBase: 'http://localhost:4000',
  token: '',
  vaultToken: '',
  orgId: '',
  orgName: '',
  captureEnabled: true
};

async function getSettings() {
  const stored = await chrome.storage.local.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

async function setSettings(patch) {
  await chrome.storage.local.set(patch);
  return getSettings();
}

async function api(path, { method = 'GET', body, token, vaultToken } = {}) {
  const settings = await getSettings();
  const headers = { 'Content-Type': 'application/json' };
  const auth = token ?? settings.token;
  const vt = vaultToken ?? settings.vaultToken;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (vt) headers['x-vault-token'] = vt;

  const res = await fetch(`${settings.apiBase.replace(/\/$/, '')}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      switch (msg.type) {
        case 'GET_STATE': {
          const s = await getSettings();
          sendResponse({
            ok: true,
            state: {
              apiBase: s.apiBase,
              hasToken: !!s.token,
              hasVaultToken: !!s.vaultToken,
              orgId: s.orgId,
              orgName: s.orgName,
              captureEnabled: s.captureEnabled,
            }
          });
          break;
        }
        case 'SET_SETTINGS': {
          const s = await setSettings(msg.patch || {});
          sendResponse({ ok: true, state: { hasToken: !!s.token, hasVaultToken: !!s.vaultToken, orgId: s.orgId, orgName: s.orgName, captureEnabled: s.captureEnabled, apiBase: s.apiBase } });
          break;
        }
        case 'LOGIN': {
          const { email, password, totpCode, apiBase } = msg.payload || {};
          if (apiBase) await setSettings({ apiBase });
          const s = await getSettings();
          const res = await fetch(`${s.apiBase.replace(/\/$/, '')}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, totpCode: totpCode || undefined }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Login failed');
          if (data.requiresTotp) {
            sendResponse({ ok: true, requiresTotp: true });
            break;
          }
          await setSettings({ token: data.token, vaultToken: '', orgId: '', orgName: '' });
          sendResponse({ ok: true, user: data.user });
          break;
        }
        case 'LOGOUT': {
          await setSettings({ token: '', vaultToken: '', orgId: '', orgName: '' });
          sendResponse({ ok: true });
          break;
        }
        case 'LIST_ORGS': {
          const data = await api('/orgs');
          sendResponse({ ok: true, organizations: data.organizations || [] });
          break;
        }
        case 'UNLOCK_ORG': {
          const { orgId, orgName, sharedPassword, totpCode } = msg.payload || {};
          const body = sharedPassword ? { sharedPassword } : { totpCode };
          const data = await api(`/orgs/${orgId}/unlock`, { method: 'POST', body });
          await setSettings({ orgId, orgName: orgName || '', vaultToken: data.vaultToken });
          sendResponse({ ok: true });
          break;
        }
        case 'SAVE_PASSWORD': {
          const s = await getSettings();
          if (!s.token) throw new Error('Sign in to Sentinel in the extension first.');
          if (!s.orgId || !s.vaultToken) throw new Error('Select and unlock an organization in the extension first.');
          const { title, username, password, url, notes } = msg.payload || {};
          if (!title || !password) throw new Error('Missing title or password');
          try {
            const data = await api(`/vault/${s.orgId}/items`, {
              method: 'POST',
              body: { title, username, password, url, notes },
            });
            sendResponse({ ok: true, item: data.item });
          } catch (err) {
            if (err.status === 401) {
              await setSettings({ vaultToken: '' });
              throw new Error('Vault session expired. Unlock the org in the extension and try again.');
            }
            throw err;
          }
          break;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown message' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err.message || 'Something went wrong' });
    }
  })();
  return true;
});
