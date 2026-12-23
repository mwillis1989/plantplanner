-- Native Plant Network (NPN) Propagation Protocols (US, Canada, Mexico)
-- Linked to WCPP plants via matched_plant_slug and searchable via FTS5.
CREATE TABLE IF NOT EXISTS propagation_protocols (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  protocol_id TEXT NOT NULL UNIQUE,
  source_url TEXT NOT NULL,
  matched_plant_slug TEXT NOT NULL DEFAULT '',
  is_bc_native INTEGER NOT NULL DEFAULT 0,
  binomial TEXT NOT NULL DEFAULT '',
  scientific_name TEXT NOT NULL DEFAULT '',
  common_name TEXT NOT NULL DEFAULT '',
  synonym TEXT NOT NULL DEFAULT '',
  family_scientific TEXT NOT NULL DEFAULT '',
  family_common TEXT NOT NULL DEFAULT '',
  propagation_method TEXT NOT NULL DEFAULT '',
  product_type TEXT NOT NULL DEFAULT '',
  stock_type TEXT NOT NULL DEFAULT '',
  state_province TEXT NOT NULL DEFAULT '',
  year TEXT NOT NULL DEFAULT '',
  ecotype TEXT NOT NULL DEFAULT '',
  organization TEXT NOT NULL DEFAULT '',
  citation TEXT NOT NULL DEFAULT '',
  fields_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_prop_matched_slug ON propagation_protocols(matched_plant_slug);
CREATE INDEX IF NOT EXISTS idx_prop_binomial ON propagation_protocols(binomial);
CREATE INDEX IF NOT EXISTS idx_prop_family ON propagation_protocols(family_scientific);
CREATE INDEX IF NOT EXISTS idx_prop_state ON propagation_protocols(state_province);
CREATE INDEX IF NOT EXISTS idx_prop_method ON propagation_protocols(propagation_method);
CREATE INDEX IF NOT EXISTS idx_prop_bc_native ON propagation_protocols(is_bc_native);

CREATE VIRTUAL TABLE IF NOT EXISTS propagation_protocols_fts USING fts5(
  binomial,
  scientific_name,
  common_name,
  synonym,
  family_scientific,
  propagation_method,
  state_province,
  ecotype,
  fields_json,
  content='propagation_protocols',
  content_rowid='id'
);
