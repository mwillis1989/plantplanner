-- Device groups, per-device prefs and UI prefs for the Greenhouse Live Sensors table + floating Climate Zone panel
CREATE TABLE IF NOT EXISTS greenhouse_device_groups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_index INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0,
  ranges_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_gh_groups_user ON greenhouse_device_groups(user_id);

CREATE TABLE IF NOT EXISTS greenhouse_device_prefs (
  user_id TEXT NOT NULL,
  device_key TEXT NOT NULL,
  group_id TEXT,
  alias TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  sort_index INTEGER NOT NULL DEFAULT 0,
  first_seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_key)
);

ALTER TABLE greenhouse_sensor_configs ADD COLUMN ui_prefs_json TEXT NOT NULL DEFAULT '{}';
