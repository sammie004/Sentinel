import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuid } from 'uuid';
import { authenticator } from 'otplib';
import crypto from 'crypto';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrgMember } from '../middleware/orgAccess.js';
import { encryptSecret, decryptSecret } from '../crypto.js';
import { signVaultToken } from '../token.js';

const router = Router();

function slugify(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || `org-${Date.now()}`;
}

function uniqueSlug(base) {
  let slug = base;
  let n = 1;
  while (db.prepare('SELECT 1 FROM organizations WHERE slug = ?').get(slug)) {
    slug = `${base}-${n++}`;
  }
  return slug;
}

function serverSecret() {
  return crypto.createHash('sha256').update(`vault-master:${process.env.JWT_SECRET}`).digest('hex');
}

router.use(requireAuth);

router.get('/', (req, res) => {
  const orgs = db.prepare(`
    SELECT o.id, o.name, o.slug, o.created_at, m.role,
      (SELECT COUNT(*) FROM vault_items v WHERE v.org_id = o.id) as item_count,
      (SELECT COUNT(*) FROM memberships mm WHERE mm.org_id = o.id) as member_count
    FROM organizations o
    JOIN memberships m ON m.org_id = o.id
    WHERE m.user_id = ?
    ORDER BY o.created_at DESC
  `).all(req.user.id);
  res.json({ organizations: orgs });
});

router.post('/', async (req, res) => {
  const { name, sharedPassword } = req.body || {};
  if (!name || !sharedPassword) return res.status(400).json({ error: 'Name and shared password are required' });
  if (sharedPassword.length < 8) return res.status(400).json({ error: 'Shared password must be at least 8 characters' });

  const id = uuid();
  const slug = uniqueSlug(slugify(name));
  const sharedPasswordHash = await bcrypt.hash(sharedPassword, 12);

  const vaultKey = crypto.randomBytes(32).toString('base64');
  const vaultKeyWrappedByPassword = encryptSecret(vaultKey, sharedPassword);
  const vaultKeyWrappedByServer = encryptSecret(vaultKey, serverSecret());

  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO organizations 
      (id, name, slug, shared_password_hash, vault_key_wrapped_by_password, vault_key_wrapped_by_server, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(id, name.trim(), slug, sharedPasswordHash, vaultKeyWrappedByPassword, vaultKeyWrappedByServer, req.user.id);
    db.prepare('INSERT INTO memberships (id, user_id, org_id, role) VALUES (?, ?, ?, ?)')
      .run(uuid(), req.user.id, id, 'owner');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  const org = db.prepare('SELECT id, name, slug, created_at FROM organizations WHERE id = ?').get(id);
  res.status(201).json({ organization: { ...org, role: 'owner', item_count: 0, member_count: 1 } });
});

router.post('/:orgId/join', async (req, res) => {
  const { orgId } = req.params;
  const { sharedPassword } = req.body || {};
  const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId);
  if (!org) return res.status(404).json({ error: 'Organization not found' });
  const existing = db.prepare('SELECT id FROM memberships WHERE user_id = ? AND org_id = ?').get(req.user.id, orgId);
  if (existing) return res.status(200).json({ ok: true, alreadyMember: true });
  const ok = await bcrypt.compare(sharedPassword || '', org.shared_password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid shared password' });
  db.prepare('INSERT INTO memberships (id, user_id, org_id, role) VALUES (?, ?, ?, ?)')
    .run(uuid(), req.user.id, orgId, 'member');
  res.json({ ok: true });
});

router.post('/:orgId/unlock', requireOrgMember, async (req, res) => {
  const { sharedPassword, totpCode } = req.body || {};
  const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(req.params.orgId);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  let method = null;
  let vaultKey = null;

  if (sharedPassword) {
    const ok = await bcrypt.compare(sharedPassword, org.shared_password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid shared password' });
    try {
      vaultKey = decryptSecret(org.vault_key_wrapped_by_password, sharedPassword);
    } catch {
      return res.status(500).json({ error: 'Could not unlock vault key' });
    }
    method = 'shared_password';
  } else if (totpCode) {
    if (!user.totp_enabled || !user.totp_secret) {
      return res.status(400).json({ error: 'Authenticator is not enabled for your account' });
    }
    const valid = authenticator.verify({ token: String(totpCode), secret: user.totp_secret });
    if (!valid) return res.status(401).json({ error: 'Invalid authenticator code' });
    try {
      vaultKey = decryptSecret(org.vault_key_wrapped_by_server, serverSecret());
    } catch {
      return res.status(500).json({ error: 'Could not unlock vault key' });
    }
    method = 'totp';
  } else {
    return res.status(400).json({ error: 'Provide sharedPassword or totpCode' });
  }

  const vaultToken = signVaultToken({
    uid: req.user.id,
    orgId: org.id,
    method,
    vk: vaultKey,
    exp: Date.now() + 15 * 60 * 1000
  });

  res.json({ vaultToken, method, expiresIn: 900 });
});

router.get('/:orgId/members', requireOrgMember, (req, res) => {
  const members = db.prepare(`
    SELECT u.id, u.name, u.email, m.role, m.created_at
    FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.org_id = ?
    ORDER BY m.created_at ASC
  `).all(req.params.orgId);
  res.json({ members });
});

function requireOrgAdmin(req, res, next) {
  if (!req.membership || !['owner', 'admin'].includes(req.membership.role)) {
    return res.status(403).json({ error: 'Only organization owners and admins can manage invitations' });
  }
  next();
}

function inviteUrl(token) {
  const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  return `${origin.replace(/\/$/, '')}/?invite=${token}`;
}

router.get('/:orgId/invites', requireOrgMember, (req, res) => {
  const rows = db.prepare(`
    SELECT i.*, u.name AS created_by_name
    FROM invitations i
    LEFT JOIN users u ON u.id = i.created_by
    WHERE i.org_id = ? AND i.accepted_by IS NULL AND i.revoked = 0 AND datetime(i.expires_at) > datetime('now')
    ORDER BY i.created_at DESC
  `).all(req.params.orgId);
  const invites = rows.map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    token: i.token,
    url: inviteUrl(i.token),
    createdAt: i.created_at,
    expiresAt: i.expires_at,
    createdByName: i.created_by_name,
  }));
  res.json({ invites });
});

router.post('/:orgId/invites', requireOrgMember, requireOrgAdmin, (req, res) => {
  const org = db.prepare('SELECT id, name FROM organizations WHERE id = ?').get(req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organization not found' });

  const emailRaw = req.body?.email;
  const email = emailRaw ? String(emailRaw).trim().toLowerCase() : null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address, or leave it blank for a general link' });
  }

  const token = crypto.randomBytes(24).toString('base64url');
  const id = uuid();
  const days = 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO invitations (id, org_id, email, token, role, created_by, expires_at)
    VALUES (?, ?, ?, ?, 'member', ?, ?)
  `).run(id, org.id, email, token, req.user.id, expiresAt);

  const invite = db.prepare('SELECT * FROM invitations WHERE id = ?').get(id);
  res.status(201).json({
    invite: {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      token: invite.token,
      url: inviteUrl(invite.token),
      createdAt: invite.created_at,
      expiresAt: invite.expires_at,
    },
  });
});

router.delete('/:orgId/invites/:inviteId', requireOrgMember, requireOrgAdmin, (req, res) => {
  const existing = db.prepare('SELECT id FROM invitations WHERE id = ? AND org_id = ?')
    .get(req.params.inviteId, req.params.orgId);
  if (!existing) return res.status(404).json({ error: 'Invite not found' });
  db.prepare('DELETE FROM invitations WHERE id = ? AND org_id = ?').run(req.params.inviteId, req.params.orgId);
  res.json({ ok: true });
});

export default router;
