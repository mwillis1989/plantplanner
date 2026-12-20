-- Greenhouse live sensors, Govee API credentials, and universal telemetry webhook

CREATE TABLE IF NOT EXISTS greenhouse_sensor_configs (
  user_id TEXT PRIMARY KEY,
  govee_api_key TEXT,
  webhook_token TEXT NOT NULL UNIQUE,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS greenhouse_telemetry (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'webhook',
  device_name TEXT NOT NULL DEFAULT 'Sensor',
  device_model TEXT,
  temp_c REAL,
  rh_pct REAL,
  co2_ppm REAL,
  par_ppfd REAL,
  ec_ms REAL,
  ph REAL,
  power_state TEXT,
  recorded_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_gh_telemetry_user_time
  ON greenhouse_telemetry(user_id, recorded_at DESC);
