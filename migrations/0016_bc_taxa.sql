-- BC Taxa datasets (Fungi, Algae, Liverworts & Hornworts, Slime Molds, BC Fauna)
CREATE TABLE IF NOT EXISTS bc_taxa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  taxon_group TEXT NOT NULL,
  scientific_name TEXT NOT NULL,
  common_name TEXT NOT NULL DEFAULT '',
  family TEXT NOT NULL DEFAULT '',
  species_group TEXT NOT NULL DEFAULT '',
  origin_status TEXT NOT NULL DEFAULT '',
  provincial_status TEXT NOT NULL DEFAULT '',
  bc_list TEXT NOT NULL DEFAULT '',
  cosewic TEXT NOT NULL DEFAULT '',
  edibility_tag TEXT NOT NULL DEFAULT '',
  morphology_tags TEXT NOT NULL DEFAULT '',
  habitat_tags TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  synonyms TEXT NOT NULL DEFAULT '',
  citation TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_sci ON bc_taxa(taxon_group, scientific_name);
CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_family ON bc_taxa(taxon_group, family);
CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_bclist ON bc_taxa(taxon_group, bc_list);
CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_origin ON bc_taxa(taxon_group, origin_status);
CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_spgroup ON bc_taxa(taxon_group, species_group);
CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_edibility ON bc_taxa(taxon_group, edibility_tag);

CREATE VIRTUAL TABLE IF NOT EXISTS bc_taxa_fts USING fts5(
  scientific_name,
  common_name,
  family,
  species_group,
  synonyms,
  summary,
  content='bc_taxa',
  content_rowid='id'
);
