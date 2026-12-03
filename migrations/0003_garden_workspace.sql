-- 0003_garden_workspace.sql: Cloud saved plants and garden bed designer persistence
CREATE TABLE IF NOT EXISTS saved_plants (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plant_id TEXT NOT NULL,
  common_name TEXT NOT NULL,
  latin_name TEXT,
  category TEXT NOT NULL DEFAULT 'garden' CHECK (category IN ('native', 'garden')),
  nickname TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS saved_plants_user_plant_unique
  ON saved_plants (user_id, plant_id);

CREATE INDEX IF NOT EXISTS idx_saved_plants_user_id
  ON saved_plants (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS garden_bed_designs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  width REAL NOT NULL DEFAULT 4,
  length REAL NOT NULL DEFAULT 8,
  unit TEXT NOT NULL DEFAULT 'ft' CHECK (unit IN ('ft', 'm', 'in')),
  layout_data TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_garden_bed_designs_user_id
  ON garden_bed_designs (user_id, updated_at DESC);
