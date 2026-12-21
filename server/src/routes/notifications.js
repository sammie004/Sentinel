import { Router } from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrgMember } from '../middleware/orgAccess.js';

const router = Router();
router.use(requireAuth);

router.get('/:orgId/notifications', requireOrgMember, (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  const rows = db.prepare(`
    SELECT n.id, n.type, n.title, n.body, n.created_at, n.actor_id,
           u.name AS actor_name,
           CASE WHEN nr.user_id IS NULL THEN 0 ELSE 1 END AS is_read
    FROM notifications n
    LEFT JOIN users u ON u.id = n.actor_id
    LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
    WHERE n.org_id = ?
    ORDER BY n.created_at DESC
    LIMIT ?
  `).all(req.user.id, req.params.orgId, limit);

  const unreadCount = db.prepare(`
    SELECT COUNT(*) AS c
    FROM notifications n
    LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
    WHERE n.org_id = ? AND nr.user_id IS NULL
  `).get(req.user.id, req.params.orgId).c;

  res.json({ notifications: rows, unreadCount });
});

router.post('/:orgId/notifications/read', requireOrgMember, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : null;
  if (ids && ids.length > 0) {
    const stmt = db.prepare('INSERT OR IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)');
    const tx = db.transaction((list) => { for (const id of list) stmt.run(id, req.user.id); });
    tx(ids);
  } else {
    db.prepare(`
      INSERT OR IGNORE INTO notification_reads (notification_id, user_id)
      SELECT n.id, ? FROM notifications n
      LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = ?
      WHERE n.org_id = ? AND nr.user_id IS NULL
    `).run(req.user.id, req.user.id, req.params.orgId);
  }
  res.json({ ok: true });
});

export default router;
