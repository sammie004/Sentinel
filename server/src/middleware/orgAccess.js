import db from '../db.js';

export function requireOrgMember(req, res, next) {
  const orgId = req.params.orgId || req.body.orgId;
  if (!orgId) return res.status(400).json({ error: 'Organization id required' });
  const membership = db.prepare(
    'SELECT m.role, o.id, o.name, o.slug FROM memberships m JOIN organizations o ON o.id = m.org_id WHERE m.user_id = ? AND m.org_id = ?'
  ).get(req.user.id, orgId);
  if (!membership) return res.status(403).json({ error: 'Not a member of this organization' });
  req.membership = membership;
  next();
}
