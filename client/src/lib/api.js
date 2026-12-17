const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('sv_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('sv_token', token);
  else localStorage.removeItem('sv_token');
}

export async function api(path, { method = 'GET', body, vaultToken } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (vaultToken) headers['x-vault-token'] = vaultToken;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
