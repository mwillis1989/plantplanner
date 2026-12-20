-- Allow curators/admins to hide incomplete BC taxa profiles from public results
ALTER TABLE bc_taxa ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_bc_taxa_group_hidden ON bc_taxa(taxon_group, is_hidden);
