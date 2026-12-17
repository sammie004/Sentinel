(() => {
  if (window.__sentinelVaultInstalled) return;
  window.__sentinelVaultInstalled = true;

  let lastCaptured = { password: '', username: '' };
  let promptEl = null;
  let pending = null;

  function getSettings() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) return resolve({ captureEnabled: false });
        resolve(res.state || {});
      });
    });
  }

  function savePassword(payload) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'SAVE_PASSWORD', payload }, (res) => {
        if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
        resolve(res || { ok: false, error: 'No response' });
      });
    });
  }

  function findUsernameInput(passwordInput) {
    const form = passwordInput.form || passwordInput.closest('form');
    const scope = form || document;
    const candidates = Array.from(scope.querySelectorAll('input')).filter((el) => {
      if (el === passwordInput) return false;
      if (el.disabled || el.type === 'hidden') return false;
      const type = (el.type || '').toLowerCase();
      const name = `${el.name} ${el.id} ${el.placeholder} ${el.autocomplete}`.toLowerCase();
      if (type === 'email') return true;
      if (type === 'text' || type === 'tel') {
        return /user|email|login|identifier|account/.test(name);
      }
      return false;
    });

    let best = null;
    for (const c of candidates) {
      const pos = passwordInput.compareDocumentPosition(c);
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) best = c;
    }
    return best || candidates[0] || null;
  }

  function getCredentials(passwordInput) {
    const usernameInput = findUsernameInput(passwordInput);
    const username = usernameInput?.value?.trim() || '';
    const password = passwordInput.value || '';
    const title = document.title?.trim() || location.hostname;
    const url = location.origin;
    return { title, username, password, url, notes: `Saved from ${location.href}` };
  }

  function removePrompt() {
    if (promptEl) { promptEl.remove(); promptEl = null; }
    pending = null;
  }

  function showPrompt(creds) {
    removePrompt();
    pending = creds;

    const host = document.createElement('div');
    host.id = 'sentinel-save-host';
    host.style.all = 'initial';
    host.style.position = 'fixed';
    host.style.top = '16px';
    host.style.right = '16px';
    host.style.zIndex = '2147483647';
    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        .card {
          width: 320px;
          background: #fbf9f6;
          color: #1a1f1c;
          border: 1px solid #d9d2c8;
          border-radius: 10px;
          box-shadow: 0 18px 50px rgba(26,31,28,0.18);
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          padding: 16px;
          box-sizing: border-box;
        }
        .eyebrow {
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #8f6732;
          margin: 0 0 6px;
        }
        .title {
          font-size: 18px;
          line-height: 1.2;
          margin: 0 0 6px;
          font-weight: 600;
          color: #1a1f1c;
        }
        .sub {
          margin: 0 0 12px;
          font-size: 12px;
          line-height: 1.6;
          color: #5a635d;
          word-break: break-word;
        }
        .meta {
          background: #f3eee7;
          border: 1px solid #e5ddd0;
          border-radius: 6px;
          padding: 10px 12px;
          margin-bottom: 14px;
          font-size: 12px;
          color: #3f4542;
        }
        .meta-row { display: flex; gap: 8px; }
        .meta-row + .meta-row { margin-top: 6px; }
        .label { color: #7a8580; min-width: 58px; flex-shrink: 0; }
        .value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .actions { display: flex; gap: 8px; }
        button {
          font: inherit;
          font-size: 12px;
          font-weight: 600;
          padding: 9px 12px;
          border-radius: 5px;
          cursor: pointer;
          border: 1px solid transparent;
        }
        .primary { background: #1a1f1c; color: #f6f3ee; flex: 1; }
        .primary:hover { background: #2c3330; }
        .ghost { background: transparent; color: #5a635d; border-color: #d3c9ba; }
        .ghost:hover { background: #f3eee7; color: #1a1f1c; }
        .status { margin-top: 10px; font-size: 12px; line-height: 1.5; color: #5a635d; min-height: 18px; }
        .status.error { color: #8a3d35; }
        .status.ok { color: #3f5a4a; }
      </style>
      <div class="card" role="dialog" aria-label="Save to Sentinel">
        <p class="eyebrow">Sentinel Vault</p>
        <h3 class="title">Save password?</h3>
        <p class="sub">Save this login for <strong>${escapeHtml(location.hostname)}</strong> to your unlocked Sentinel vault.</p>
        <div class="meta">
          <div class="meta-row"><span class="label">Username</span><span class="value">${escapeHtml(creds.username || '(none)')}</span></div>
          <div class="meta-row"><span class="label">Password</span><span class="value">${'•'.repeat(Math.min(creds.password.length, 14)) || '(empty)'}</span></div>
        </div>
        <div class="actions">
          <button class="primary" id="save">Save to Sentinel</button>
          <button class="ghost" id="dismiss">Not now</button>
        </div>
        <div class="status" id="status"></div>
      </div>
    `;

    const status = shadow.getElementById('status');
    shadow.getElementById('dismiss').addEventListener('click', removePrompt);
    shadow.getElementById('save').addEventListener('click', async () => {
      const btn = shadow.getElementById('save');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      status.className = 'status';
      status.textContent = '';
      const res = await savePassword(pending);
      if (res.ok) {
        status.className = 'status ok';
        status.textContent = 'Saved to Sentinel.';
        setTimeout(removePrompt, 900);
      } else {
        btn.disabled = false;
        btn.textContent = 'Save to Sentinel';
        status.className = 'status error';
        status.textContent = res.error || 'Could not save.';
      }
    });

    document.documentElement.appendChild(host);
    promptEl = host;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function handleSubmit(sourceInput) {
    const form = sourceInput?.form || sourceInput?.closest?.('form');
    const scope = form || document;
    const passwordInput = (sourceInput && sourceInput.type === 'password')
      ? sourceInput
      : scope.querySelector('input[type="password"]');
    if (!passwordInput) return;
    const password = passwordInput.value || '';
    if (password.length < 1) return;

    const creds = getCredentials(passwordInput);
    if (creds.password === lastCaptured.password && creds.username === lastCaptured.username) return;

    const state = await getSettings();
    if (!state.captureEnabled) return;

    lastCaptured = { password: creds.password, username: creds.username };
    showPrompt(creds);
  }

  document.addEventListener('submit', (e) => {
    const target = e.target;
    const pw = target?.querySelector?.('input[type="password"]');
    if (pw) handleSubmit(pw);
  }, true);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('button, input[type="submit"], input[type="button"]');
    if (!btn) return;
    const form = btn.form || btn.closest('form');
    const pw = form?.querySelector?.('input[type="password"]') || document.querySelector('input[type="password"]');
    if (!pw || !pw.value) return;

    setTimeout(() => handleSubmit(pw), 150);
  }, true);
})();
