const $ = (id) => document.getElementById(id);

const messageEl = $('message');
const captureEnabled = $('captureEnabled');
const apiBase = $('apiBase');
const connStatus = $('connStatus');
const loginPanel = $('loginPanel');
const vaultPanel = $('vaultPanel');
const totpField = $('totpField');
const orgSelect = $('orgSelect');
const sharedPassField = $('sharedPassField');
const unlockTotpField = $('unlockTotpField');
const vaultHint = $('vaultHint');

function showMessage(text, type = 'info') {
  messageEl.textContent = text;
  messageEl.className = `message show ${type}`;
}
function clearMessage() {
  messageEl.textContent = '';
  messageEl.className = 'message';
}

function send(type, payload = {}) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, payload }, (res) => {
      if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
      resolve(res || { ok: false, error: 'No response' });
    });
  });
}

function getUnlockMode() {
  return document.querySelector('input[name="unlockMode"]:checked')?.value || 'password';
}

function syncUnlockMode() {
  const mode = getUnlockMode();
  sharedPassField.style.display = mode === 'password' ? 'block' : 'none';
  unlockTotpField.style.display = mode === 'totp' ? 'block' : 'none';
}

async function refreshState() {
  const res = await send('GET_STATE');
  if (!res.ok) { showMessage(res.error, 'error'); return; }
  const s = res.state;
  apiBase.value = s.apiBase || 'http://localhost:4000';
  captureEnabled.checked = !!s.captureEnabled;

  if (s.hasToken) {
    loginPanel.style.display = 'none';
    vaultPanel.style.display = 'block';
    connStatus.textContent = s.hasVaultToken ? 'Ready to save' : 'Signed in';
    connStatus.className = `pill ${s.hasVaultToken ? 'ok' : 'warn'}`;
    vaultHint.textContent = s.hasVaultToken
      ? `Unlocked${s.orgName ? `: ${s.orgName}` : ''}. When you sign in on a site, choose “Save to Sentinel”.`
      : 'Select an organization and unlock it to start saving passwords from websites.';
    await loadOrgs(s.orgId);
  } else {
    loginPanel.style.display = 'block';
    vaultPanel.style.display = 'none';
    connStatus.textContent = 'Not signed in';
    connStatus.className = 'pill';
  }
}

async function loadOrgs(selectedId) {
  const res = await send('LIST_ORGS');
  if (!res.ok) {
    if (res.error?.toLowerCase().includes('missing token')) return;
    showMessage(res.error, 'error');
    return;
  }
  const orgs = res.organizations || [];
  orgSelect.innerHTML = '<option value="">Select an organization...</option>';
  for (const org of orgs) {
    const opt = document.createElement('option');
    opt.value = org.id;
    opt.textContent = `${org.name} (${org.role})`;
    opt.dataset.name = org.name;
    if (org.id === selectedId) opt.selected = true;
    orgSelect.appendChild(opt);
  }
  if (!orgs.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No organizations found';
    orgSelect.appendChild(opt);
  }
}

$('saveSettings').addEventListener('click', async () => {
  clearMessage();
  const res = await send('SET_SETTINGS', { apiBase: apiBase.value.trim().replace(/\/$/, '') || 'http://localhost:4000' });
  if (res.ok) showMessage('Server URL saved.', 'ok');
  else showMessage(res.error, 'error');
});

captureEnabled.addEventListener('change', async () => {
  await send('SET_SETTINGS', { captureEnabled: captureEnabled.checked });
  showMessage(captureEnabled.checked ? 'Password capture enabled.' : 'Password capture paused.', 'ok');
});

$('loginBtn').addEventListener('click', async () => {
  clearMessage();
  const email = $('email').value.trim();
  const password = $('password').value;
  const totpCode = $('totp').value.trim();
  if (!email || !password) { showMessage('Email and password are required.', 'error'); return; }
  $('loginBtn').disabled = true;
  $('loginBtn').textContent = 'Signing in...';
  const res = await send('LOGIN', { email, password, totpCode, apiBase: apiBase.value.trim() });
  $('loginBtn').disabled = false;
  $('loginBtn').textContent = 'Sign in';
  if (!res.ok) { showMessage(res.error, 'error'); return; }
  if (res.requiresTotp) {
    totpField.style.display = 'block';
    showMessage('Enter your authenticator code, then sign in again.', 'info');
    return;
  }
  $('password').value = '';
  $('totp').value = '';
  totpField.style.display = 'none';
  showMessage(`Signed in as ${res.user?.email || 'user'}.`, 'ok');
  await refreshState();
});

$('logoutBtn').addEventListener('click', async () => {
  await send('LOGOUT');
  clearMessage();
  await refreshState();
});

$('refreshOrgs').addEventListener('click', async () => {
  clearMessage();
  await loadOrgs(orgSelect.value);
});

document.querySelectorAll('input[name="unlockMode"]').forEach((el) => el.addEventListener('change', syncUnlockMode));

$('unlockBtn').addEventListener('click', async () => {
  clearMessage();
  const orgId = orgSelect.value;
  const orgName = orgSelect.options[orgSelect.selectedIndex]?.dataset?.name || orgSelect.options[orgSelect.selectedIndex]?.textContent || '';
  if (!orgId) { showMessage('Select an organization first.', 'error'); return; }
  const mode = getUnlockMode();
  const payload = { orgId, orgName };
  if (mode === 'password') {
    payload.sharedPassword = $('sharedPassword').value;
    if (!payload.sharedPassword) { showMessage('Enter the shared vault password.', 'error'); return; }
  } else {
    payload.totpCode = $('unlockTotp').value.trim();
    if (!payload.totpCode) { showMessage('Enter your authenticator code.', 'error'); return; }
  }
  $('unlockBtn').disabled = true;
  $('unlockBtn').textContent = 'Unlocking...';
  const res = await send('UNLOCK_ORG', payload);
  $('unlockBtn').disabled = false;
  $('unlockBtn').textContent = 'Unlock vault';
  if (!res.ok) { showMessage(res.error, 'error'); return; }
  $('sharedPassword').value = '';
  $('unlockTotp').value = '';
  showMessage('Vault unlocked. You can now save passwords from websites.', 'ok');
  await refreshState();
});

syncUnlockMode();
refreshState();
