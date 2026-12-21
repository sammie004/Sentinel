import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuid } from 'uuid';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import crypto from 'crypto';
import db from '../db.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import passport, { isConfigured, configuredProviders } from '../oauth.js';

const router = Router();

function safeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    totpEnabled: !!user.totp_enabled,
    accountType: user.account_type || 'personal',
    jobRole: user.job_role || null,
  };
}

function isWorkEmail(email) {
  const lower = String(email || '').toLowerCase().trim();
  const m = lower.match(/@([a-z0-9.-]+)$/);
  if (!m) return false;
  const domain = m[1];
  const personal = new Set(['gmail.com','googlemail.com','yahoo.com','outlook.com','hotmail.com','live.com','icloud.com','me.com','aol.com','proton.me','protonmail.com','gmx.com','yandex.com','mail.com']);
  return !personal.has(domain);
}

router.post('/register', async (req, res) => {
  const { name, email, password, accountType, jobRole } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, and password are required' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

  const normalizedEmail = String(email).toLowerCase().trim();
  const type = accountType === 'organization' ? 'organization' : 'personal';
  if (type === 'organization') {
    if (!isWorkEmail(normalizedEmail)) return res.status(400).json({ error: 'Use your work email for an organization account (personal email domains are not allowed)' });
    const allowedRoles = ['owner','admin','member','viewer'];
    if (jobRole && !allowedRoles.includes(jobRole)) return res.status(400).json({ error: 'Invalid role' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) return res.status(409).json({ error: 'Email already in use' });
  const id = uuid();
  const passwordHash = await bcrypt.hash(password, 12);
  db.prepare('INSERT INTO users (id, name, email, password_hash, account_type, job_role) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, name.trim(), normalizedEmail, passwordHash, type, type === 'organization' ? (jobRole || 'member') : null);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const token = signToken(id);
  res.status(201).json({ token, user: safeUser(user) });
});

router.post('/login', async (req, res) => {
  const { email, password, totpCode } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  if (user.totp_enabled) {
    if (!totpCode) return res.status(200).json({ requiresTotp: true, userId: user.id });
    const valid = authenticator.verify({ token: String(totpCode), secret: user.totp_secret });
    if (!valid) return res.status(401).json({ error: 'Invalid authenticator code' });
  }
  const token = signToken(user.id);
  res.json({ token, user: safeUser(user) });
});

router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: safeUser(user) });
});

router.post('/totp/setup', requireAuth, async (req, res) => {
  const secret = authenticator.generateSecret();
  const otpauth = authenticator.keyuri(req.user.email, 'Sentinel Vault', secret);
  const qrDataUrl = await QRCode.toDataURL(otpauth);
  db.prepare('UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?').run(secret, req.user.id);
  res.json({ secret, otpauth, qrDataUrl });
});

router.post('/totp/enable', requireAuth, (req, res) => {
  const { code } = req.body || {};
  const user = db.prepare('SELECT totp_secret FROM users WHERE id = ?').get(req.user.id);
  if (!user?.totp_secret) return res.status(400).json({ error: 'No TOTP setup in progress' });
  const valid = authenticator.verify({ token: String(code || ''), secret: user.totp_secret });
  if (!valid) return res.status(400).json({ error: 'Invalid code' });
  db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(req.user.id);
  res.json({ ok: true });
});

router.post('/totp/disable', requireAuth, async (req, res) => {
  const { password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const ok = await bcrypt.compare(password || '', user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid password' });
  db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?').run(req.user.id);
  res.json({ ok: true });
});

router.get('/oauth/providers', (_req, res) => {
  res.json({ providers: configuredProviders() });
});

router.get('/oauth/links', requireAuth, (req, res) => {
  const links = db.prepare(`
    SELECT provider, email, created_at FROM oauth_accounts
    WHERE user_id = ? ORDER BY created_at ASC
  `).all(req.user.id);
  res.json({ links });
});

router.delete('/oauth/links/:provider', requireAuth, (req, res) => {
  const provider = req.params.provider.toLowerCase();
  if (!isConfigured(provider)) return res.status(404).json({ error: 'Unknown provider' });
  db.prepare('DELETE FROM oauth_accounts WHERE user_id = ? AND provider = ?').run(req.user.id, provider);
  res.json({ ok: true });
});

function readCookie(header, name) {
  if (!header) return null;
  const found = header.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

router.get('/oauth/:provider', (req, res, next) => {
  const provider = req.params.provider.toLowerCase();
  if (!isConfigured(provider)) {
    return res.status(501).json({ error: `${provider} OAuth is not configured on this server` });
  }
  const state = crypto.randomBytes(16).toString('hex');
  const cookies = [`sv_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`];
  if (req.query.accountType === 'organization') {
    const role = ['admin','member','viewer'].includes(req.query.jobRole) ? req.query.jobRole : 'member';
    cookies.push('sv_oauth_intent=organization; Path=/; HttpOnly; SameSite=Lax; Max-Age=600');
    cookies.push(`sv_oauth_role=${role}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`);
  } else {
    cookies.push('sv_oauth_intent=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    cookies.push('sv_oauth_role=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  }
  res.setHeader('Set-Cookie', cookies);
  passport.authenticate(provider, { session: false, state })(req, res, next);
});

router.get('/oauth/:provider/callback', (req, res, next) => {
  const provider = req.params.provider.toLowerCase();
  if (!isConfigured(provider)) {
    return res.status(501).json({ error: `${provider} OAuth is not configured on this server` });
  }
  const state = readCookie(req.headers.cookie, 'sv_oauth_state');
  res.setHeader('Set-Cookie', [
    'sv_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    'sv_oauth_intent=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    'sv_oauth_role=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
  ]);
  const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, '');

  if (!state) {
    return res.redirect(`${clientOrigin}/?auth_error=${encodeURIComponent('OAuth session expired. Please try again.')}`);
  }

  passport.authenticate(provider, { session: false, state }, (err, userId, info) => {
    const message = err?.message || info?.message || 'Sign-in was cancelled or failed';
    if (err || !userId) {
      return res.redirect(`${clientOrigin}/?auth_error=${encodeURIComponent(message)}`);
    }
    const token = signToken(userId);
    return res.redirect(`${clientOrigin}/?oauth_token=${encodeURIComponent(token)}`);
  })(req, res, next);
});

export default router;
