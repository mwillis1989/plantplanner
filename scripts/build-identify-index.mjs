#!/usr/bin/env node
/**
 * Builds slim lookup indexes for the Cloudflare Worker identifier endpoints:
 *   - data/identify_care_index.json  (plant Latin key -> care snapshot + top insect visitors)
 *   - data/identify_host_index.json  (insect Latin key -> host plant Latin names)
 * Keeps Worker memory tiny instead of parsing the 25 MB plants_master.json at request time.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function speciesKey(raw) {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[×]/g, "x")
    .replace(/\([^)]*\)/g, " ")
    .replace(/['"‘’“”]/g, "")
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const parts = cleaned.split(" ").filter(Boolean);
  if (parts.length >= 3 && parts[1] === "x") return parts.slice(0, 3).join(" ");
  return parts.slice(0, 2).join(" ");
}

function cleanStr(v, max = 260) {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : "";
}

// 1. Load BC native slugs
let nativeSlugs = new Set();
try {
  const raw = JSON.parse(readFileSync(resolve(ROOT, "data/plants_bc_native_slugs.json"), "utf8"));
  if (Array.isArray(raw)) nativeSlugs = new Set(raw.map((s) => String(s).toLowerCase()));
  else if (raw && Array.isArray(raw.slugs)) nativeSlugs = new Set(raw.slugs.map((s) => String(s).toLowerCase()));
} catch {}

// 2. Build insect -> host plants index AND reverse plant -> insect visitors map
const hostIndex = {};
const plantVisitors = new Map(); // plantSpeciesKey -> [{ name, latin, group, slug }]
try {
  const insects = JSON.parse(readFileSync(resolve(ROOT, "data/insect_profiles.json"), "utf8"));
  for (const [rawKey, prof] of Object.entries(insects)) {
    if (!prof || !Array.isArray(prof.hosts) || !prof.hosts.length) continue;
    const ik = speciesKey(rawKey);
    if (!ik) continue;
    const hostLatins = [];
    for (const h of prof.hosts) {
      const hl = cleanStr(h.latin || h.scientific_name || "", 120);
      if (!hl) continue;
      hostLatins.push(hl);
      const pk = speciesKey(hl);
      if (pk) {
        let list = plantVisitors.get(pk);
        if (!list) {
          list = [];
          plantVisitors.set(pk, list);
        }
        if (list.length < 8) {
          list.push({
            latin: rawKey.replace(/^\w/, (c) => c.toUpperCase()),
            group: cleanStr(prof.group, 40),
            slug: cleanStr(prof.slug, 100),
          });
        }
      }
    }
    if (hostLatins.length) {
      hostIndex[ik] = Array.from(new Set(hostLatins)).slice(0, 20);
    }
  }
} catch (err) {
  console.warn("Warning: could not read data/insect_profiles.json:", err.message);
}

// 3. Build plant care index from plants_master.json
const careIndex = {};
const master = JSON.parse(readFileSync(resolve(ROOT, "data/plants_master.json"), "utf8"));
const cols = master.columns || [];
const idx = (name) => cols.indexOf(name);
const I = {
  slug: idx("URL_Slug"),
  latin: idx("Latin_Name"),
  common: idx("Common_Name_Primary"),
  type: idx("Plant_Type_Tags"),
  height: idx("Height_Display"),
  light: idx("Light_Tags"),
  moisture: idx("Moisture_Tags"),
  moistureNotes: idx("Moisture_Notes"),
  soil: idx("Soil_Texture_Tags"),
  soilNotes: idx("Soil_Preferences_Narrative"),
  watering: idx("Summer_Watering"),
  zone: idx("Canadian_Hardiness_Zone"),
  bloom: idx("Bloom_Months"),
  sowing: idx("Sowing_Protocol_Time"),
  pruning: idx("Pruning_Management"),
  maintenance: idx("Maintenance_Level"),
  pollinators: idx("Pollinators"),
  edibility: idx("Edibility_Status"),
  toxicity: idx("Warnings_Toxicity_Pests"),
};

for (const row of master.rows || []) {
  const latin = I.latin >= 0 ? cleanStr(row[I.latin], 140) : "";
  if (!latin) continue;
  const key = speciesKey(latin);
  if (!key || careIndex[key]) continue;
  const slug = I.slug >= 0 ? cleanStr(row[I.slug], 120) : "";
  const entry = {
    slug,
    name: I.common >= 0 ? cleanStr(row[I.common], 120) : "",
    latin,
    type: I.type >= 0 ? cleanStr(row[I.type], 100) : "",
    height: I.height >= 0 ? cleanStr(row[I.height], 80) : "",
    light: I.light >= 0 ? cleanStr(row[I.light], 100) : "",
    moisture: I.moisture >= 0 ? cleanStr(row[I.moisture], 100) : "",
    moistureNotes: I.moistureNotes >= 0 ? cleanStr(row[I.moistureNotes], 220) : "",
    soil: I.soil >= 0 ? cleanStr(row[I.soil], 100) : "",
    soilNotes: I.soilNotes >= 0 ? cleanStr(row[I.soilNotes], 220) : "",
    watering: I.watering >= 0 ? cleanStr(row[I.watering], 160) : "",
    zone: I.zone >= 0 ? cleanStr(row[I.zone], 60) : "",
    bloom: I.bloom >= 0 ? cleanStr(row[I.bloom], 80) : "",
    sowing: I.sowing >= 0 ? cleanStr(row[I.sowing], 180) : "",
    pruning: I.pruning >= 0 ? cleanStr(row[I.pruning], 200) : "",
    maintenance: I.maintenance >= 0 ? cleanStr(row[I.maintenance], 80) : "",
    pollinators: I.pollinators >= 0 ? cleanStr(row[I.pollinators], 180) : "",
    edibility: I.edibility >= 0 ? cleanStr(row[I.edibility], 120) : "",
    toxicity: I.toxicity >= 0 ? cleanStr(row[I.toxicity], 220) : "",
    isBcNative: slug ? nativeSlugs.has(slug.toLowerCase()) : false,
  };
  const visitors = plantVisitors.get(key);
  if (visitors && visitors.length) entry.visitors = visitors;
  // Strip empty strings to keep JSON compact
  for (const k of Object.keys(entry)) {
    if (entry[k] === "" || entry[k] === false) delete entry[k];
  }
  careIndex[key] = entry;
}

const careOut = JSON.stringify(careIndex);
const hostOut = JSON.stringify(hostIndex);
writeFileSync(resolve(ROOT, "data/identify_care_index.json"), careOut);
writeFileSync(resolve(ROOT, "data/identify_host_index.json"), hostOut);
console.log(
  `Built identify_care_index.json (${Object.keys(careIndex).length} plants, ${(careOut.length / 1024).toFixed(0)} KB) ` +
    `and identify_host_index.json (${Object.keys(hostIndex).length} insects, ${(hostOut.length / 1024).toFixed(0)} KB)`,
);
