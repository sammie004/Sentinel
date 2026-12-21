import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireOrgMember } from '../middleware/orgAccess.js';
import { encryptSecret, decryptSecret } from '../crypto.js';
import { verifyVaultToken } from '../token.js';
import { notifyOrg } from '../notify.js';

const router = Router();

function requireVault(req, res, next) {
  const token = req.headers['x-vault-token'];
  const payload = verifyVaultToken(token);
  if (!payload) return res.status(401).json({ error: 'Vault locked or session expired. Unlock again.' });
  if (payload.uid !== req.user.id || payload.orgId !== req.params.orgId) {
    return res.status(403).json({ error: 'Vault token not valid for this organization' });
  }
  req.vaultKey = payload.vk;
  next();
}

router.use(requireAuth);
router.use('/:orgId', requireOrgMember);

function requireWriteRole(req, res, next) {
  if (req.membership?.role === 'viewer') return res.status(403).json({ error: 'Viewers cannot modify this vault' });
  next();
}

function mapItem(r, key) {
  let password = '';
  try { password = decryptSecret(r.password_encrypted, key); } catch { password = ''; }
  return {
    id: r.id,
    orgId: r.org_id,
    title: r.title,
    username: r.username,
    password,
    url: r.url,
    notes: r.notes,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

router.get('/:orgId/items', requireVault, (req, res) => {
  const rows = db.prepare(`
    SELECT v.*, u.name as created_by_name
    FROM vault_items v
    LEFT JOIN users u ON u.id = v.created_by
    WHERE v.org_id = ?
    ORDER BY v.updated_at DESC
  `).all(req.params.orgId);

  const items = rows.map((r) => ({
    ...mapItem(r, req.vaultKey),
    createdByName: r.created_by_name,
  }));
  res.json({ items });
});

router.post('/:orgId/items', requireVault, requireWriteRole, (req, res) => {
  const { title, username, password, url, notes } = req.body || {};
  if (!title || !password) return res.status(400).json({ error: 'Title and password are required' });
  const id = uuid();
  const encrypted = encryptSecret(String(password), req.vaultKey);
  db.prepare(`
    INSERT INTO vault_items (id, org_id, title, username, password_encrypted, url, notes, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.params.orgId, title.trim(), username || '', encrypted, url || '', notes || '', req.user.id, req.user.id);
  const item = db.prepare('SELECT * FROM vault_items WHERE id = ?').get(id);
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'password_added', title: 'Password added', body: `${actor?.name || 'Someone'} added \"${title.trim()}\".` });
  res.status(201).json({ item: { ...mapItem(item, req.vaultKey), password: String(password) } });
});

router.put('/:orgId/items/:itemId', requireVault, requireWriteRole, (req, res) => {
  const { title, username, password, url, notes } = req.body || {};
  const existing = db.prepare('SELECT * FROM vault_items WHERE id = ? AND org_id = ?').get(req.params.itemId, req.params.orgId);
  if (!existing) return res.status(404).json({ error: 'Item not found' });
  if (!title) return res.status(400).json({ error: 'Title is required' });

  const encrypted = password ? encryptSecret(String(password), req.vaultKey) : existing.password_encrypted;
  db.prepare(`
    UPDATE vault_items
    SET title = ?, username = ?, password_encrypted = ?, url = ?, notes = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = ? AND org_id = ?
  `).run(title.trim(), username || '', encrypted, url || '', notes || '', req.user.id, req.params.itemId, req.params.orgId);

  const item = db.prepare('SELECT * FROM vault_items WHERE id = ?').get(req.params.itemId);
  const pwd = password ? String(password) : decryptSecret(item.password_encrypted, req.vaultKey);
  res.json({ item: { ...mapItem(item, req.vaultKey), password: pwd } });
});

router.delete('/:orgId/items/:itemId', requireVault, requireWriteRole, (req, res) => {
  const existing = db.prepare('SELECT id, title FROM vault_items WHERE id = ? AND org_id = ?').get(req.params.itemId, req.params.orgId);
  if (!existing) return res.status(404).json({ error: 'Item not found' });
  db.prepare('DELETE FROM vault_items WHERE id = ? AND org_id = ?').run(req.params.itemId, req.params.orgId);
  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
  notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'password_deleted', title: 'Password removed', body: `${actor?.name || 'Someone'} removed "${existing.title}".` });
  res.json({ ok: true });
});

router.delete('/:orgId/items', requireVault, requireWriteRole, (req, res) => {
  const result = db.prepare('DELETE FROM vault_items WHERE org_id = ?').run(req.params.orgId);
  if (result.changes > 0) {
    const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
    notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'vault_cleared', title: 'Vault cleared', body: `${actor?.name || 'Someone'} removed ${result.changes} item(s) from the vault.` });
  }
  res.json({ ok: true, deleted: result.changes });
});

router.post('/:orgId/import', requireVault, requireWriteRole, (req, res) => {
  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'No items to import' });
  if (items.length > 500) return res.status(400).json({ error: 'Import limit is 500 items at a time' });

  const insert = db.prepare(`
    INSERT INTO vault_items (id, org_id, title, username, password_encrypted, url, notes, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let imported = 0;
  let skipped = 0;
  db.exec('BEGIN');
  try {
    for (const raw of items) {
      const title = String(raw.title || raw.name || '').trim();
      const password = String(raw.password || '').trim();
      if (!title || !password) { skipped++; continue; }
      const encrypted = encryptSecret(password, req.vaultKey);
      insert.run(
        uuid(),
        req.params.orgId,
        title,
        String(raw.username || raw.user || raw.login || raw.email || '').trim(),
        encrypted,
        String(raw.url || raw.uri || raw.website || raw.login_uri || '').trim(),
        String(raw.notes || raw.note || raw.extra || '').trim(),
        req.user.id,
        req.user.id
      );
      imported++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  if (imported > 0) {
    const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.user.id);
    notifyOrg({ orgId: req.params.orgId, actorId: req.user.id, type: 'passwords_imported', title: 'Passwords imported', body: `${actor?.name || 'Someone'} imported ${imported} password(s).` });
  }
  res.json({ imported, skipped });
});

export default router;
