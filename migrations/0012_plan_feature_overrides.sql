CREATE TABLE IF NOT EXISTS plan_feature_overrides (
  plan_id TEXT NOT NULL,
  feature_key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (plan_id, feature_key)
);
