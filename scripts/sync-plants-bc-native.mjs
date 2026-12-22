#!/usr/bin/env node
/**
 * Single Source of Truth builder:
 * Generates data/plants_bc_native.json from data/plants_master.json
 * using the canonical slug list in data/plants_bc_native_slugs.json.
 *
 * Run automatically as part of `npm run deploy`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const masterPath = path.join(root, "data", "plants_master.json");
const slugsPath = path.join(root, "data", "plants_bc_native_slugs.json");
const soilMediaPath = path.join(root, "data", "bc_native_soil_media.json");
const outPath = path.join(root, "data", "plants_bc_native.json");

const master = JSON.parse(fs.readFileSync(masterPath, "utf8"));
const slugs = JSON.parse(fs.readFileSync(slugsPath, "utf8"));
const soilBySlug = new Map();
if (fs.existsSync(soilMediaPath)) {
  const soilRows = JSON.parse(fs.readFileSync(soilMediaPath, "utf8"));
  for (const r of soilRows) {
    const k = String(r.slug ?? "").trim().toLowerCase();
    if (k) soilBySlug.set(k, r);
  }
}

const cols = master.columns;
const rows = master.rows;
const slugIdx = cols.indexOf("URL_Slug");
if (slugIdx === -1) {
  console.error("sync-plants-bc-native: URL_Slug column not found in plants_master.json");
  process.exit(1);
}

const bySlug = new Map();
for (const row of rows) {
  const s = String(row[slugIdx] ?? "").trim().toLowerCase();
  if (s && !bySlug.has(s)) bySlug.set(s, row);
}

const out = [];
const missing = [];
for (const slug of slugs) {
  const row = bySlug.get(String(slug).trim().toLowerCase());
  if (!row) {
    missing.push(slug);
    continue;
  }
  const obj = {};
  for (let i = 0; i < cols.length; i++) {
    obj[cols[i]] = row[i] ?? "";
  }
  const soil = soilBySlug.get(String(slug).trim().toLowerCase());
  if (soil) {
    obj.USDA_Texture_Class = soil.usda_texture_class ?? "";
    obj.Ideal_Sand_Pct = soil.sand_pct ?? "";
    obj.Ideal_Silt_Pct = soil.silt_pct ?? "";
    obj.Ideal_Clay_Pct = soil.clay_pct ?? "";
    obj.Container_Guild = soil.container_guild ?? "";
    obj.Container_Media_Mix = soil.container_guild_mix ?? "";
    obj.Published_Media_Ratio_Pct = soil.published_ratio_pct ?? "";
    obj.Soil_Media_Evidence_Tier = soil.evidence_tier ?? "";
    obj.Soil_Media_Protocol_Source = soil.protocol_source ?? "";
    obj.Soil_Media_Protocol_URL = soil.protocol_url ?? "";
    obj.Soil_Media_Protocol_Citation = soil.protocol_citation ?? "";
    obj.Soil_Media_Protocol_Quote = soil.protocol_quote ?? "";
  }
  out.push(obj);
}

if (missing.length > 0) {
  console.error(`sync-plants-bc-native: ${missing.length} slug(s) missing from master:`, missing.slice(0, 10));
  process.exit(1);
}

fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n", "utf8");
const soilMerged = out.filter((r) => r.USDA_Texture_Class).length;
console.log(`sync-plants-bc-native: wrote ${out.length} BC native plants (${soilMerged} with soil media) to data/plants_bc_native.json`);
