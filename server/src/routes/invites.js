import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notifyOrg } from '../notify.js';

const router = Router();

function findInvite(token) {
  return db.prepare(`
    SELECT i.*, o.name AS org_name
    FROM invitations i
    JOIN organizations o ON o.id = i.org_id
    WHERE i.token = ?
  `).get(token);
}

function inviteStatus(inv) {
  if (!inv) return 'not_found';
  if (inv.revoked) return 'revoked';
  if (inv.accepted_by) return 'accepted';
  if (new Date(inv.expires_at).getTime() < Date.now()) return 'expired';
  return 'pending';
}

// Public: preview an invite (used before signing in)
router.get('/:token', (req, res) => {
  const inv = findInvite(req.params.token);
  if (!inv) return res.status(404).json({ error: 'Invite not found' });
  const status = inviteStatus(inv);
  res.json({
    invite: {
      orgId: inv.org_id,
      orgName: inv.org_name,
      email: inv.email,
      role: inv.role,
      status,
      expiresAt: inv.expires_at,
    },
  });
});

// Authenticated: accept an invite
router.post('/:token/accept', requireAuth, (req, res) => {
  const inv = findInvite(req.params.token);
  if (!inv) return res.status(404).json({ error: 'Invite not found' });

  const status = inviteStatus(inv);
  if (status === 'revoked') return res.status(410).json({ error: 'This invite was revoked' });
  if (status === 'accepted') return res.status(409).json({ error: 'This invite has already been used' });
  if (status === 'expired') return res.status(410).json({ error: 'This invite has expired' });

  if (inv.email && inv.email.toLowerCase() !== req.user.email.toLowerCase()) {
    return res.status(403).json({ error: `This invite was sent to ${inv.email}` });
  }

  const org = db.prepare('SELECT allowed_email_domain, allowed_roles FROM organizations WHERE id = ?').get(inv.org_id);
  if (org?.allowed_email_domain) {
    const domain = org.allowed_email_domain.toLowerCase().replace(/^@/, '');
    const userDomain = (req.user.email.split('@')[1] || '').toLowerCase();
    if (userDomain !== domain) {
      return res.status(403).json({ error: `Only members with a @${domain} email can join this organization` });
    }
  }

  const allowed = (() => { try { return JSON.parse(org?.allowed_roles || '[]'); } catch { return []; } })();
  const role = ['admin','member','viewer'].includes(inv.role) && (allowed.length === 0 || allowed.includes(inv.role) || inv.role === 'member') ? inv.role : 'member';

  const existing = db.prepare('SELECT id FROM memberships WHERE user_id = ? AND org_id = ?')
    .get(req.user.id, inv.org_id);

  if (!existing) {
    const orgFull = db.prepare('SELECT max_members FROM organizations WHERE id = ?').get(inv.org_id);
    if (orgFull?.max_members) {
      const count = db.prepare('SELECT COUNT(*) AS c FROM memberships WHERE org_id = ?').get(inv.org_id).c;
      if (count >= orgFull.max_members) return res.status(409).json({ error: `This organization has reached its member limit (${orgFull.max_members})` });
    }
    db.prepare('INSERT INTO memberships (id, user_id, org_id, role) VALUES (?, ?, ?, ?)')
      .run(uuid(), req.user.id, inv.org_id, role);
  }

  db.prepare("UPDATE invitations SET accepted_by = ?, accepted_at = datetime('now') WHERE id = ?")
    .run(req.user.id, inv.id);

  notifyOrg({ orgId: inv.org_id, actorId: req.user.id, type: 'member_joined', title: 'New member joined', body: `${req.user.name || req.user.email} joined via invite as ${role}.` });

  res.json({
    ok: true,
    alreadyMember: !!existing,
    organization: { id: inv.org_id, name: inv.org_name },
  });
});

export default router;
