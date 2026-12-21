import { v4 as uuid } from 'uuid';
import db from './db.js';

export function notifyOrg({ orgId, actorId, type, title, body }) {
  db.prepare(`
    INSERT INTO notifications (id, org_id, actor_id, type, title, body)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(uuid(), orgId, actorId || null, type, title, body || null);
}
