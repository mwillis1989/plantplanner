-- 0021_identify_engagement.sql: Demand tracking, restock Notify-me, care reminders, public sightings, trial tracking, My Plants fields

-- Anonymous species scan demand by week (no user_id, no photos)
CREATE TABLE IF NOT EXISTS species_demand (
  latin_key TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  common_name TEXT,
  week_start TEXT NOT NULL,
  scan_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (latin_key, subject_type, week_start)
);

CREATE INDEX IF NOT EXISTS idx_species_demand_week ON species_demand(week_start DESC, scan_count DESC);

-- Restock "Notify me" signups (guests confirm via token; signed-in users auto-confirmed)
CREATE TABLE IF NOT EXISTS stock_notify (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  user_id TEXT,
  plant_id TEXT NOT NULL,
  confirm_token TEXT,
  confirmed INTEGER NOT NULL DEFAULT 0,
  notified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(email, plant_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_notify_plant ON stock_notify(plant_id, confirmed, notified_at);

-- Pro weekly email care reminders
CREATE TABLE IF NOT EXISTS care_reminders (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  latin_key TEXT NOT NULL,
  common_name TEXT NOT NULL,
  plant_slug TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  last_sent_week TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, latin_key)
);

-- Public sighting sharing (Pro only, opt-in per sighting)
ALTER TABLE identifications ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE identifications ADD COLUMN share_slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ident_share_slug ON identifications(share_slug);

-- 7-day free Pro trial tracking (one per account + 48h reminder guard)
ALTER TABLE users ADD COLUMN trial_used_at TEXT;
ALTER TABLE subscriptions ADD COLUMN trial_reminder_sent_at TEXT;

-- My Plants extensions on existing saved_plants table
ALTER TABLE saved_plants ADD COLUMN site_name TEXT;
ALTER TABLE saved_plants ADD COLUMN site_type TEXT;
ALTER TABLE saved_plants ADD COLUMN light TEXT;
ALTER TABLE saved_plants ADD COLUMN planting TEXT;
ALTER TABLE saved_plants ADD COLUMN planted_at TEXT;
ALTER TABLE saved_plants ADD COLUMN last_watered_at TEXT;
ALTER TABLE saved_plants ADD COLUMN photo_r2_key TEXT;
ALTER TABLE saved_plants ADD COLUMN source_identification_id TEXT;

CREATE TABLE IF NOT EXISTS plant_care_log (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_plant_id TEXT NOT NULL,
  task TEXT NOT NULL,
  done_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_plant_care_log_plant ON plant_care_log(saved_plant_id, done_at DESC);

CREATE TABLE IF NOT EXISTS custom_care_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spot_name TEXT,
  saved_plant_id TEXT,
  title TEXT NOT NULL,
  due_at TEXT NOT NULL,
  repeat_days INTEGER NOT NULL DEFAULT 0,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_custom_care_tasks_user ON custom_care_tasks(user_id, done_at, due_at);

-- User town/weather preference for My Plants
ALTER TABLE users ADD COLUMN weather_location TEXT;
