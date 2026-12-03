-- Migration 0004: Newsletter preferences, onboarding, roles, and audit logs
ALTER TABLE users ADD COLUMN newsletter_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN newsletter_updated_at TEXT;
ALTER TABLE users ADD COLUMN newsletter_unsubscribe_token TEXT;
ALTER TABLE users ADD COLUMN onboarding_completed_at TEXT;
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE users ADD COLUMN suspended_at TEXT;

UPDATE users
SET newsletter_unsubscribe_token = lower(hex(randomblob(24)))
WHERE newsletter_unsubscribe_token IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_newsletter_unsubscribe_token
  ON users(newsletter_unsubscribe_token);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON audit_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_user_id
  ON audit_logs(actor_user_id);
