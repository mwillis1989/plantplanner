-- Migration 0006: Cloud-saved multi-greenhouse projects & shareable read-only links
CREATE TABLE IF NOT EXISTS greenhouse_projects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  share_slug TEXT UNIQUE,
  is_public INTEGER NOT NULL DEFAULT 0,
  state_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_greenhouse_projects_user
  ON greenhouse_projects(user_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_greenhouse_projects_share
  ON greenhouse_projects(share_slug);
