-- Antigravity Usage Monitor snapshots & sync token config
CREATE TABLE IF NOT EXISTS usage_monitor_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_label TEXT NOT NULL DEFAULT 'local',
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_usage_monitor_snapshots_created
  ON usage_monitor_snapshots (created_at DESC);

CREATE TABLE IF NOT EXISTS usage_monitor_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
