-- Migration 0005: Reusable server-tracked feature previews (e.g., 5-day Greenhouse Designer preview)
CREATE TABLE IF NOT EXISTS feature_previews (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  started_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_feature_previews_user_feature
  ON feature_previews(user_id, feature_key);
