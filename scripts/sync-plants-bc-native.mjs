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
const outPath = path.join(root, "data", "plants_bc_native.json");

const master = JSON.parse(fs.readFileSync(masterPath, "utf8"));
const slugs = JSON.parse(fs.readFileSync(slugsPath, "utf8"));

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
  out.push(obj);
}

if (missing.length > 0) {
  console.error(`sync-plants-bc-native: ${missing.length} slug(s) missing from master:`, missing.slice(0, 10));
  process.exit(1);
}

fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n", "utf8");
console.log(`sync-plants-bc-native: wrote ${out.length} BC native plants to data/plants_bc_native.json from plants_master.json`);
