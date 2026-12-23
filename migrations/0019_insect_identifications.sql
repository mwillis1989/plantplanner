-- Insect (and future Plant) Visual AI Identifications & Daily Rate Limits
CREATE TABLE IF NOT EXISTS identifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  subject_type TEXT NOT NULL DEFAULT 'insect',
  r2_key TEXT,
  mime_type TEXT,
  byte_size INTEGER,
  location_label TEXT,
  is_arthropod INTEGER NOT NULL DEFAULT 1,
  confidence_level TEXT NOT NULL,
  common_name TEXT NOT NULL,
  scientific_name TEXT NOT NULL,
  taxon_rank TEXT NOT NULL,
  taxon_order TEXT NOT NULL,
  taxon_family TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  ecological_role TEXT NOT NULL,
  result_json TEXT NOT NULL,
  matched_taxa_slug TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_identifications_user_created
  ON identifications(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_identifications_user_subject
  ON identifications(user_id, subject_type, created_at DESC);

CREATE TABLE IF NOT EXISTS identification_rate_limits (
  user_id TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  scan_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, day_utc),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_identification_rate_limits_day
  ON identification_rate_limits(day_utc);
