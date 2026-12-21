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
import { notifyOrg } from '../notify.js';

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
    SELECT o.id, o.name, o.slug, o.created_at, o.allowed_email_domain, o.allowed_roles, o.require_approval, o.max_members, o.default_role, o.role_mappings, m.role,
      (SELECT COUNT(*) FROM vault_items v WHERE v.org_id = o.id) as item_count,
      (SELECT COUNT(*) FROM memberships mm WHERE mm.org_id = o.id) as member_count,
      (SELECT COUNT(*) FROM join_requests jr WHERE jr.org_id = o.id AND jr.status = 'pending') as pending_join_count
    FROM organizations o
    JOIN memberships m ON m.org_id = o.id
    WHERE m.user_id = ?
    ORDER BY o.created_at DESC
  `).all(req.user.id);
  res.json({ organizations: orgs });
});

function normalizeDomain(d) {
  return String(d || '').trim().toLowerCase().replace(/^@/, '');
}
function emailDomain(email) {
  const m = String(email || '').toLowerCase().trim().match(/@([a-z0-9.-]+)$/);
  return m ? m[1] : '';
}
const ROLE_SET = new Set(['admin','member','viewer']);

router.post('/', async (req, res) => {
  const { name, sharedPassword, allowedEmailDomain, allowedRoles } = req.body || {};
  if (!name || !sharedPassword) return res.status(400).json({ error: 'Name and shared password are required' });
  if (sharedPassword.length < 8) return res.status(400).json({ error: 'Shared password must be at least 8 characters' });

  const creator = db.prepare('SELECT email, account_type FROM users WHERE id = ?').get(req.user.id);
  const domain = normalizeDomain(allowedEmailDomain);
  if (!domain) return res.status(400).json({ error: 'Work email domain is required (e.g. company.com)' });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || domain.includes('..')) {
    return res.status(400).json({ error: 'Enter a valid work email domain (e.g. company.com)' });
  }
  if (creator?.account_type === 'organization') {
    const userDomain = emailDomain(creator.email);
    if (userDomain !== domain) return res.status(400).json({ error: `Your work email must match the organization domain (@${domain})` });
  }
  let roles = Array.isArray(allowedRoles) ? allowedRoles.filter((r) => ROLE_SET.has(r)) : ['admin','member','viewer'];
  if (roles.length === 0) roles = ['admin','member','viewer'];

  const id = uuid();
  const slug = uniqueSlug(slugify(name));
  const sharedPasswordHash = await bcrypt.hash(sharedPassword, 12);

  const vaultKey = crypto.randomBytes(32).toString('base64');
  const vaultKeyWrappedByPassword = encryptSecret(vaultKey, sharedPassword);
  const vaultKeyWrappedByServer = encryptSecret(vaultKey, serverSecret());

  const requireApproval = req.body?.requireApproval === false ? 0 : 1;

  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO organizations 
      (id, name, slug, shared_password_hash, vault_key_wrapped_by_password, vault_key_wrapped_by_server, created_by, allowed_email_domain, allowed_roles, require_approval)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, name.trim(), slug, sharedPasswordHash, vaultKeyWrappedByPassword, vaultKeyWrappedByServer, req.user.id, domain || null, JSON.stringify(roles), requireApproval);
    db.prepare('INSERT INTO memberships (id, user_id, org_id, role) VALUES (?, ?, ?, ?)')
      .run(uuid(), req.user.id, id, 'owner');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  const org = db.prepare('SELECT id, name, slug, created_at, allowed_email_domain, allowed_roles, require_approval FROM organizations WHERE id = ?').get(id);
  res.status(201).json({ organization: { ...org, role: 'owner', item_count: 0, member_count: 1 } });
});

function resolveRoleForUser(org, userId) {
  let allowed = [];
  try { allowed = JSON.parse(org.allowed_roles || '[]'); } catch { allowed = []; }
  if (!Array.isArray(allowed) || allowed.length === 0) allowed = ['admin','member','viewer'];

  let mappings = [];
  try { mappings = JSON.parse(org.role_mappings || '[]'); } catch { mappings = []; }
  const accounts = db.prepare('SELECT provider, provider_roles, provider_groups FROM oauth_accounts WHERE user_id = ?').all(userId);
  const tokens = new Set();
  for (const a of accounts) {
    try { (JSON.parse(a.provider_roles || '[]') || []).forEach((v) => tokens.add(String(v).toLowerCase())); } catch {}
    try { (JSON.parse(a.provider_groups || '[]') || []).forEach((v) => tokens.add(String(v).toLowerCase())); } catch {}
  }

  for (const m of mappings) {
    const from = String(m?.from || m?.group || m?.claim || '').toLowerCase().trim();
    const to = String(m?.to || m?.role || '').toLowerCase().trim();
    if (!from || !to) continue;
    if (tokens.has(from) && allowed.includes(to)) return to;
  }

  const fallback = String(org.default_role || 'member').toLowerCase();
  return allowed.includes(fallback) ? fallback : (allowed.includes('member') ? 'member' : allowed[0]);
}

router.post('/:orgId/join', async (req, res) => {
  const { orgId } = req.params;
  const { sharedPassword } = req.body || {};
  const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId);
  if (!org) return res.status(404).json({ error: 'Organization not found' });
  const existing = db.prepare('SELECT id FROM memberships WHERE user_id = ? AND org_id = ?').get(req.user.id, orgId);
  if (existing) return res.status(200).json({ ok: true, alreadyMember: true });

  if (org.allowed_email_domain) {
    const user = db.prepare('SELECT email FROM users WHERE id = ?').get(req.user.id);
    const domain = normalizeDomain(org.allowed_email_domain);
    if (emailDomain(user.email) !== domain) {
      return res.status(403).json({ error: `Only members with a @${domain} email can join this organization` });
    }
  }

  const ok = await bcrypt.compare(sharedPassword || '', org.shared_password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid shared password' });

  const requestedRole = resolveRoleForUser(org, req.user.id);

  if (org.max_members) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM memberships WHERE org_id = ?').get(orgId).c;
    if (count >= org.max_members) return res.status(409).json({ error: `This organization has reached its member limit (${org.max_members})` });
  }

  if (org.require_approval) {
    const existingReq = db.prepare('SELECT id, status FROM join_requests WHERE org_id = ? AND user_id = ?').get(orgId, req.user.id);
    if (existingReq?.status === 'pending') return res.json({ ok: true, pending: true, role: requestedRole });
    if (existingReq) {
      db.prepare("UPDATE join_requests SET status = 'pending', requested_role = ?, detected_role = ?, created_at = datetime('now'), resolved_at = NULL, resolved_by = NULL WHERE id = ?")
        .run(requestedRole, requestedRole, existingReq.id);
    } else {
      db.prepare('INSERT INTO join_requests (id, org_id, user_id, requested_role, detected_role, status) VALUES (?, ?, ?, ?, ?, ?)')
        .run(uuid(), orgId, req.user.id, requestedRole, requestedRole, 'pending');
    }
    const actor = db.prepare('SELECT name, email FROM users WHERE id = ?').get(req.user.id);
    notifyOrg({ orgId, actorId: req.user.id, type: 'join_request', title: 'Join request pending', body: `${actor?.name || 'A user'} (${actor?.email || ''}) requested to join as ${requestedRole}.` });
    return res.status(202).json({ ok: true, pending: true, role: requestedRole, message: 'Join request sent for owner approval' });
  }

  db.prepare('INSERT INTO memberships (id, user_id, org_id, role) VALUES (?, ?, ?, ?)')
    .run(uuid(), req.user.id, orgId, requestedRole);
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  notifyOrg({ orgId, actorId: req.user.id, type: 'member_joined', title: 'New member joined', body: `${actor?.name || 'A user'} joined as ${requestedRole}.` });
  res.json({ ok: true, role: requestedRole });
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

router.get('/:orgId/join-requests', requireOrgMember, requireOrgAdmin, (req, res) => {
  const requests = db.prepare(`
    SELECT jr.id, jr.user_id, jr.requested_role, jr.detected_role, jr.status, jr.created_at,
           u.name, u.email
    FROM join_requests jr
    JOIN users u ON u.id = jr.user_id
    WHERE jr.org_id = ? AND jr.status = 'pending'
    ORDER BY jr.created_at DESC
  `).all(req.params.orgId);
  res.json({ requests });
});

router.post('/:orgId/join-requests/:requestId/approve', requireOrgMember, requireOrgAdmin, (req, res) => {
  const jr = db.prepare("SELECT * FROM join_requests WHERE id = ? AND org_id = ? AND status = 'pending'").get(req.params.requestId, req.params.orgId);
  if (!jr) return res.status(404).json({ error: 'Join request not found' });
  const org = db.prepare('SELECT allowed_roles, max_members FROM organizations WHERE id = ?').get(req.params.orgId);
  if (org?.max_members) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM memberships WHERE org_id = ?').get(req.params.orgId).c;
    if (count >= org.max_members) return res.status(409).json({ error: `Member limit reached (${org.max_members}). Update organization settings to allow more members.` });
  }
  let allowed = [];
  try { allowed = JSON.parse(org?.allowed_roles || '[]'); } catch { allowed = []; }
  if (!allowed.length) allowed = ['admin','member','viewer'];
  const requested = String(req.body?.role || jr.requested_role || 'member');
  const role = ['admin','member','viewer'].includes(requested) && allowed.includes(requested) ? requested : 'member';

  db.exec('BEGIN');
  try {
    const existing = db.prepare('SELECT id FROM memberships WHERE user_id = ? AND org_id = ?').get(jr.user_id, req.params.orgId);
    if (!existing) {
      db.prepare('INSERT INTO memberships (id, user_id, org_id, role) VALUES (?, ?, ?, ?)')
        .run(uuid(), jr.user_id, req.params.orgId, role);
    } else {
      db.prepare('UPDATE memberships SET role = ? WHERE user_id = ? AND org_id = ?').run(role, jr.user_id, req.params.orgId);
    }
    db.prepare("UPDATE join_requests SET status = 'approved', resolved_at = datetime('now'), resolved_by = ? WHERE id = ?")
      .run(req.user.id, jr.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  const target = db.prepare('SELECT name FROM users WHERE id = ?').get(jr.user_id);
  notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'join_approved', title: 'Join request approved', body: `${actor?.name || 'An admin'} approved ${target?.name || 'a user'} as ${role}.` });
  res.json({ ok: true });
});

router.post('/:orgId/join-requests/:requestId/deny', requireOrgMember, requireOrgAdmin, (req, res) => {
  const jr = db.prepare("SELECT * FROM join_requests WHERE id = ? AND org_id = ? AND status = 'pending'").get(req.params.requestId, req.params.orgId);
  if (!jr) return res.status(404).json({ error: 'Join request not found' });
  db.prepare("UPDATE join_requests SET status = 'denied', resolved_at = datetime('now'), resolved_by = ? WHERE id = ?")
    .run(req.user.id, jr.id);
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  const target = db.prepare('SELECT name FROM users WHERE id = ?').get(jr.user_id);
  notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'join_denied', title: 'Join request denied', body: `${actor?.name || 'An admin'} denied ${target?.name || 'a user'}'s request.` });
  res.json({ ok: true });
});

router.delete('/:orgId/members/me', requireOrgMember, (req, res) => {
  const orgId = req.params.orgId;
  if (req.membership.role === 'owner') {
    const ownerCount = db.prepare("SELECT COUNT(*) AS c FROM memberships WHERE org_id = ? AND role = 'owner'").get(orgId).c;
    if (ownerCount <= 1) return res.status(400).json({ error: 'Owner cannot leave while they are the only owner' });
  }
  db.prepare('DELETE FROM memberships WHERE org_id = ? AND user_id = ?').run(orgId, req.user.id);
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  notifyOrg({ orgId, actorId: req.user.id, type: 'member_left', title: 'Member left', body: `${actor?.name || 'A member'} left the organization.` });
  res.json({ ok: true });
});

router.patch('/:orgId/settings', requireOrgMember, requireOrgAdmin, (req, res) => {
  const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organization not found' });

  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : org.name;
  const domain = req.body?.allowedEmailDomain !== undefined ? normalizeDomain(req.body.allowedEmailDomain) : (org.allowed_email_domain || '');
  if (!domain) return res.status(400).json({ error: 'Work email domain is required' });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || domain.includes('..')) {
    return res.status(400).json({ error: 'Enter a valid work email domain (e.g. company.com)' });
  }

  let roles = org.allowed_roles;
  if (req.body?.allowedRoles !== undefined) {
    const next = Array.isArray(req.body.allowedRoles) ? req.body.allowedRoles.filter((r) => ROLE_SET.has(r)) : [];
    if (next.length === 0) return res.status(400).json({ error: 'Select at least one role' });
    roles = JSON.stringify(next);
  }

  let maxMembers = org.max_members;
  if (req.body?.maxMembers !== undefined) {
    if (req.body.maxMembers === null || req.body.maxMembers === '' ) maxMembers = null;
    else {
      const n = Number(req.body.maxMembers);
      if (!Number.isInteger(n) || n < 1 || n > 10000) return res.status(400).json({ error: 'Max members must be a number between 1 and 10000' });
      const count = db.prepare('SELECT COUNT(*) AS c FROM memberships WHERE org_id = ?').get(req.params.orgId).c;
      if (n < count) return res.status(400).json({ error: `Max members cannot be less than current member count (${count})` });
      maxMembers = n;
    }
  }

  const requireApproval = req.body?.requireApproval !== undefined ? (req.body.requireApproval ? 1 : 0) : org.require_approval;
  db.prepare('UPDATE organizations SET name = ?, allowed_email_domain = ?, allowed_roles = ?, require_approval = ?, max_members = ? WHERE id = ?')
    .run(name, domain, roles, requireApproval, maxMembers, req.params.orgId);

  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'org_settings_updated', title: 'Organization settings updated', body: `${actor?.name || 'An admin'} updated organization settings.` });

  const updated = db.prepare('SELECT id, name, slug, allowed_email_domain, allowed_roles, require_approval, max_members, default_role, role_mappings FROM organizations WHERE id = ?').get(req.params.orgId);
  res.json({ organization: updated });
});

router.delete('/:orgId/members/:userId', requireOrgMember, requireOrgAdmin, (req, res) => {
  const orgId = req.params.orgId;
  const targetId = req.params.userId;
  if (targetId === req.user.id) return res.status(400).json({ error: 'Use leave organization to remove yourself' });
  const target = db.prepare('SELECT role FROM memberships WHERE org_id = ? AND user_id = ?').get(orgId, targetId);
  if (!target) return res.status(404).json({ error: 'Member not found' });
  if (target.role === 'owner') return res.status(403).json({ error: 'Owner cannot be removed' });
  if (req.membership.role === 'admin' && target.role === 'admin') return res.status(403).json({ error: 'Admins cannot remove other admins' });
  db.prepare('DELETE FROM memberships WHERE org_id = ? AND user_id = ?').run(orgId, targetId);
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  const removed = db.prepare('SELECT name FROM users WHERE id = ?').get(targetId);
  notifyOrg({ orgId, actorId: req.user.id, type: 'member_removed', title: 'Member removed', body: `${actor?.name || 'An admin'} removed ${removed?.name || 'a member'} from the organization.` });
  res.json({ ok: true });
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
  const org = db.prepare('SELECT id, name, allowed_email_domain, allowed_roles FROM organizations WHERE id = ?').get(req.params.orgId);
  if (!org) return res.status(404).json({ error: 'Organization not found' });

  const emailRaw = req.body?.email;
  const email = emailRaw ? String(emailRaw).trim().toLowerCase() : null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address, or leave it blank for a general link' });
  }
  if (email && org.allowed_email_domain) {
    const domain = normalizeDomain(org.allowed_email_domain);
    const ed = emailDomain(email);
    if (ed !== domain) {
      return res.status(400).json({ error: `Invites for this org must use a @${domain} email` });
    }
  }

  let roles = [];
  try { roles = JSON.parse(org.allowed_roles || '[]'); } catch { roles = []; }
  const requestedRole = String(req.body?.role || 'member');
  const role = ['admin','member','viewer'].includes(requestedRole) && (roles.length === 0 || roles.includes(requestedRole)) ? requestedRole : 'member';

  const token = crypto.randomBytes(24).toString('base64url');
  const id = uuid();
  const days = 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO invitations (id, org_id, email, token, role, created_by, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, org.id, email, token, role, req.user.id, expiresAt);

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
