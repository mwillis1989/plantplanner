-- Migration 0006: Admin-controlled site-wide content locks (whole pages and page elements)
CREATE TABLE IF NOT EXISTS content_locks (
  id TEXT PRIMARY KEY NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('page', 'element')),
  path TEXT NOT NULL,
  selector TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  display_mode TEXT NOT NULL DEFAULT 'overlay' CHECK (display_mode IN ('overlay', 'hide')),
  enabled INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_content_locks_target
  ON content_locks(scope, path, selector);

CREATE INDEX IF NOT EXISTS idx_content_locks_path_enabled
  ON content_locks(path, enabled);
