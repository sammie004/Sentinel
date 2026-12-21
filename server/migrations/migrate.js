import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const dbPath = process.env.DB_PATH
  ? path.resolve(__dirname, '..', process.env.DB_PATH)
  : path.resolve(__dirname, '../data/sentinel.db');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  totp_secret TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  shared_password_hash TEXT NOT NULL,
  vault_key_wrapped_by_password TEXT NOT NULL,
  vault_key_wrapped_by_server TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  org_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','admin','member')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, org_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  title TEXT NOT NULL,
  username TEXT,
  password_encrypted TEXT NOT NULL,
  url TEXT,
  notes TEXT,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_account_id TEXT NOT NULL,
  email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(provider, provider_account_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  email TEXT,
  token TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  accepted_by TEXT,
  accepted_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_invitations_org ON invitations(org_id);
CREATE INDEX IF NOT EXISTS idx_invitations_token ON invitations(token);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_org ON memberships(org_id);
CREATE INDEX IF NOT EXISTS idx_vault_items_org ON vault_items(org_id);
`);

function hasColumn(table, col) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
}
function addColumn(table, col, def) {
  if (!hasColumn(table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}

addColumn('users', 'account_type', "TEXT NOT NULL DEFAULT 'personal'");
addColumn('users', 'job_role', "TEXT");
addColumn('organizations', 'allowed_email_domain', "TEXT");
addColumn('organizations', 'allowed_roles', 'TEXT NOT NULL DEFAULT \'["admin","member","viewer"]\'');
addColumn('organizations', 'default_role', "TEXT NOT NULL DEFAULT 'member'");
addColumn('organizations', 'role_mappings', "TEXT NOT NULL DEFAULT '[]'");
addColumn('organizations', 'require_approval', "INTEGER NOT NULL DEFAULT 1");
addColumn('organizations', 'max_members', "INTEGER");

db.exec(`
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  actor_id TEXT,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  read_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (notification_id, user_id),
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_notifications_org ON notifications(org_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);
`);
addColumn('oauth_accounts', 'provider_roles', "TEXT");
addColumn('oauth_accounts', 'provider_groups', "TEXT");
addColumn('oauth_accounts', 'profile_data', "TEXT");

db.exec(`
CREATE TABLE IF NOT EXISTS join_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  requested_role TEXT NOT NULL DEFAULT 'member',
  detected_role TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','denied')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  resolved_by TEXT,
  FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(org_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_join_requests_org ON join_requests(org_id);
CREATE INDEX IF NOT EXISTS idx_join_requests_user ON join_requests(user_id);
`);

function rebuildMembershipsIfNeeded() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='memberships'").get();
  if (!row || !row.sql || !row.sql.includes("'viewer'")) {
    const hasOld = !!row;
    if (!hasOld) return;
    db.exec(`
      BEGIN;
      CREATE TABLE IF NOT EXISTS memberships_new (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        org_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('owner','admin','member','viewer')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, org_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
      );
      INSERT OR IGNORE INTO memberships_new (id, user_id, org_id, role, created_at)
        SELECT id, user_id, org_id, role, created_at FROM memberships;
      DROP TABLE memberships;
      ALTER TABLE memberships_new RENAME TO memberships;
      CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
      CREATE INDEX IF NOT EXISTS idx_memberships_org ON memberships(org_id);
      COMMIT;
    `);
  }
}

function rebuildInvitationsIfNeeded() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='invitations'").get();
  if (!row || !row.sql || !row.sql.includes("'viewer'")) {
    if (!row) return;
    db.exec(`
      BEGIN;
      CREATE TABLE IF NOT EXISTS invitations_new (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        email TEXT,
        token TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin','viewer')),
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL,
        accepted_by TEXT,
        accepted_at TEXT,
        revoked INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL
      );
      INSERT OR IGNORE INTO invitations_new (id, org_id, email, token, role, created_by, created_at, expires_at, accepted_by, accepted_at, revoked)
        SELECT id, org_id, email, token, role, created_by, created_at, expires_at, accepted_by, accepted_at, revoked FROM invitations;
      DROP TABLE invitations;
      ALTER TABLE invitations_new RENAME TO invitations;
      CREATE INDEX IF NOT EXISTS idx_invitations_org ON invitations(org_id);
      CREATE INDEX IF NOT EXISTS idx_invitations_token ON invitations(token);
      COMMIT;
    `);
  }
}

rebuildMembershipsIfNeeded();
rebuildInvitationsIfNeeded();

console.log(`Database migrated successfully at ${dbPath}`);
db.close();
