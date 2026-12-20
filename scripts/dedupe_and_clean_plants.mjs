import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");

const MASTER_PATH = path.join(dataDir, "plants_master.json");
const P212_PATH = path.join(dataDir, "plants_bc_native.json");
const ALIASES_PATH = path.join(dataDir, "plant_slug_aliases.json");

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function normLatin(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normCommon(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[’'`"]/g, "")
    .replace(/[-–—_/]/g, " ")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function makeSlug(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isPopulated(v) {
  if (v === null || v === undefined) return false;
  const s = String(v).trim();
  if (!s) return false;
  const low = s.toLowerCase();
  return low !== "n/a" && low !== "none" && low !== "null" && low !== "undefined" && low !== "-";
}

function countPopulated(obj) {
  let n = 0;
  for (const v of Object.values(obj)) {
    if (isPopulated(v)) n++;
  }
  return n;
}

const LOWER_WORDS = new Set(["of", "in", "on", "at", "to", "for", "and", "or", "the", "a", "an", "with", "by", "from"]);

function toTitleCaseCommon(raw) {
  let s = String(raw || "").trim().replace(/`/g, "'");
  if (!s) return "";
  // Only title-case if it starts with a lowercase letter (e.g. "big bluestem grass", "century plant")
  // Preserve already-curated mixed-case names like "Douglas-fir" or "Miner's Lettuce"
  if (!/^[a-z]/.test(s)) return s;
  const words = s.split(/\s+/);
  return words
    .map((w, idx) => {
      if (idx > 0 && LOWER_WORDS.has(w.toLowerCase())) return w.toLowerCase();
      return w
        .split("-")
        .map((seg, sIdx) => {
          if (!seg) return seg;
          if (idx > 0 && sIdx > 0 && LOWER_WORDS.has(seg.toLowerCase())) return seg.toLowerCase();
          return seg.charAt(0).toUpperCase() + seg.slice(1);
        })
        .join("-");
    })
    .join(" ");
}

function mergeSemicolonField(existing, incoming) {
  const seen = new Set();
  const out = [];
  for (const raw of [existing, incoming]) {
    if (!isPopulated(raw)) continue;
    for (const part of String(raw).split(/\s*;\s*/)) {
      const t = part.trim();
      if (!t) continue;
      const k = t.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(t);
      }
    }
  }
  return out.join("; ");
}

function appendNote(existing, note) {
  if (!isPopulated(note)) return existing || "";
  const ex = String(existing || "").trim();
  const n = String(note).trim();
  if (!ex) return n;
  const exNorm = ex.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const nNorm = n.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  if (exNorm.includes(nNorm.slice(0, Math.min(45, nNorm.length)))) return ex;
  return `${ex}; ${n}`;
}

// Curated Plant_Guild_Associations for the 31 BC study species (clean association chips + optional prose moved to Saanich_Study_Data)
const CURATED_GUILDS = {
  "melica-subulata": {
    tags: "Pseudotsuga–Berberis Forest; Abies–Alnus Forest",
  },
  "rosa-gymnocarpa": {
    tags: "Pseudotsuga–Berberis Forest",
  },
  "acer-macrophyllum": {
    tags: "Pseudotsuga–Berberis–Tiarella–Alnus Community; Mesic Pseudotsuga Forest; Coastal Mesic Community Complex",
    note: "Roemer (Saanich) study: More shade-tolerant than Pseudotsuga menziesii in the mesic zonal forest alongside Thuja plicata, Taxus brevifolia, and Abies grandis; often co-dominant on cool northeast-facing lower slopes.",
  },
  "pseudotsuga-menziesii": {
    tags: "Pseudotsuga–Berberis Forest; Pseudotsuga–Berberis–Melica Community; Pseudotsuga–Berberis–Tiarella–Alnus Community; Arbutus–Pseudotsuga Woodland; Abies–Alnus Forest",
    note: "Roemer (Saanich) study: Dominant canopy tree of the mesic zonal Pseudotsuga–Berberis association (Pseudotsugeto-Mahonietum nervosae), spanning dry Arbutus–Pseudotsuga sites to moist Abies–Alnus forests.",
  },
  "berberis-nervosa": {
    tags: "Pseudotsuga–Berberis Forest; Pseudotsuga–Berberis–Melica Community",
  },
  "quercus-garryana": {
    tags: "Quercus–Erythronium Association; Quercus–Geranium Association; Garry Oak Meadow",
    note: "Roemer (Saanich) study: In the shallow-soil Quercus–Erythronium association, moisture deficit and shallow bedrock limit conifers; in deeper-soil Quercus–Geranium stands, periodic fire and stand history maintain the open oak canopy.",
  },
  "philadelphus-lewisii": {
    tags: "Pseudotsuga–Berberis–Melica Community",
  },
  "holodiscus-discolor": {
    tags: "Pseudotsuga–Berberis–Melica Community; Pioneer Pseudotsuga Forest Understory",
  },
  "alnus-rubra": {
    tags: "Alnus–Athyrium Association; Abies–Alnus Forest; Mixed Thuja–Alnus Forest; Populus–Pyrus Wetland Forest; Alnus–Athyrium–Gaultheria Community",
  },
  "gaultheria-shallon": {
    tags: "Pseudotsuga–Berberis Forest; Pioneer Pseudotsuga Forest Understory",
  },
  "rubus-spectabilis": {
    tags: "Alnus–Athyrium Riparian Forest; Moist Coastal Shrub Understory",
    note: "Roemer (Saanich) study: Characteristic moist-forest shrub co-occurring in wet riparian plots with Montia and Streptopus.",
  },
  "pinus-contorta": {
    tags: "Pinus contorta–Rhododendron groenlandicum Bog Forest; Coastal Peat Bog",
  },
  "carex-obnupta": {
    tags: "Populus–Pyrus Wetland Forest; Carex obnupta Sedge Marsh; Willow–Cottonwood Riparian",
    note: "Roemer (Saanich) study: Forms dense, homogeneous herb layers (Carex obnupta facies) with heavy seasonal litter accumulation in Populus–Pyrus forests and wet sedge marshes.",
  },
  "polystichum-munitum": {
    tags: "Pseudotsuga–Berberis–Tiarella–Alnus Community",
  },
  "lysimachia-latifolia": {
    tags: "Pseudotsuga–Berberis Forest",
  },
  "rhododendron-groenlandicum": {
    tags: "Pinus contorta–Rhododendron groenlandicum Bog Forest; Coastal Peat Bog",
  },
  "achlys-triphylla": {
    tags: "Pseudotsuga–Berberis Forest",
  },
  "taxus-brevifolia": {
    tags: "Pseudotsuga Forest; Alnus–Athyrium Forest; Mesic Community Complex",
  },
  "abies-grandis": {
    tags: "Pseudotsuga–Berberis–Tiarella–Alnus Community; Abies–Alnus Forest; Populus–Pyrus Wetland Forest; Mesic Pseudotsuga Forest",
    note: "Roemer (Saanich) study: Shade-tolerant conifer that establishes rapidly after selective logging of Pseudotsuga before codominating with Thuja plicata and Acer macrophyllum; sensitive to fire at all ages and subject to windthrow on seasonally flooded valley soils.",
  },
  "populus-trichocarpa": {
    tags: "Populus–Pyrus Wetland Forest; Carex obnupta Sedge Marsh; Abies–Alnus Forest",
    note: "Roemer (Saanich) study: Dominant edaphic climax tree of the Populus–Pyrus association on flat marine terraces, maintained by extreme seasonal watertable fluctuations between winter and summer; windthrow hollows expose wet mineral seedbeds.",
  },
  "thuja-plicata": {
    tags: "Mixed Thuja–Alnus Forest; Alnus–Athyrium Forest; Pseudotsuga Forest; Mesic-to-Moist Valley Forest",
    note: "Roemer (Saanich) study: Thrives on moist slopefoot organic soils and transitions with Tsuga heterophylla; shows low vitality and early windthrow elimination in seasonally flooded Populus–Pyrus stands with extreme winter–summer watertable swings.",
  },
  "equisetum-telmateia": {
    tags: "Alnus–Athyrium Seepage Forest; Lysichiton–Athyrium Wetland",
  },
  "tiarella-trifoliata": {
    tags: "Pseudotsuga–Berberis Forest; Abies–Alnus Forest",
  },
  "eurhynchium-oreganum": {
    tags: "Pseudotsuga–Berberis Forest",
  },
  "eurhynchium-stokesii": {
    tags: "Pseudotsuga–Berberis Forest; Abies–Alnus Forest",
  },
  "festuca-subuliflora": {
    tags: "Pseudotsuga–Berberis Forest",
  },
  "ledum-groenlandicum": {
    tags: "Pinus contorta–Rhododendron groenlandicum Bog Forest; Coastal Peat Bog",
  },
  "lysichiton-americanum": {
    tags: "Alnus–Athyrium Association; Alnus–Athyrium–Gaultheria Community; Coastal Skunk Cabbage Swamp",
    note: "Roemer (Saanich) study: Forms a discontinuous herb layer with Athyrium filix-femina, Streptopus amplexifolius, and Equisetum telmateia, providing dense summer shade and wind shelter on wet seepage soils.",
  },
  "poa-pratensis": {
    tags: "Quercus–Geranium Association",
  },
  "streptopus-amplexifolius": {
    tags: "Alnus–Athyrium Seepage Forest; Lysichiton–Athyrium Wetland",
  },
  "trillium-ovatum": {
    tags: "Pseudotsuga–Berberis Forest; Abies–Alnus Forest",
  },
};

function applyGuildCuration(rec) {
  const slug = String(rec.URL_Slug || "").trim();
  const curated = CURATED_GUILDS[slug];
  if (!curated) return false;
  rec.Plant_Guild_Associations = curated.tags;
  if (curated.note) {
    rec.Saanich_Study_Data = appendNote(rec.Saanich_Study_Data, curated.note);
  }
  return true;
}

function reconstructTrinomial(rec) {
  const slug = String(rec.URL_Slug || "").trim();
  const latin = String(rec.Latin_Name || "").trim();
  if (!slug || !latin) return latin;
  if (/\b(ssp\.|subsp\.|var\.|f\.)\b/i.test(latin)) return latin;

  const m = slug.match(/-(ssp|subsp|var|f)-([a-z0-9-]+)$/i);
  if (!m) return latin;
  const rankRaw = m[1].toLowerCase();
  const rank = rankRaw === "subsp" ? "ssp." : `${rankRaw}.`;
  const subEpithet = m[2].replace(/-2$/, "").replace(/-/g, " ");

  // Check if Present_Subtaxa_BC already has the exact formatted trinomial
  const subField = String(rec.Present_Subtaxa_BC || "").trim();
  if (subField) {
    const candidates = subField.split(/[;,]/).map((s) => s.trim());
    const hit = candidates.find((c) => {
      const cl = c.toLowerCase();
      return cl.startsWith(latin.toLowerCase()) && cl.includes(subEpithet.toLowerCase());
    });
    if (hit) return hit;
  }

  return `${latin} ${rank} ${subEpithet}`;
}

function isAutonymSlug(slug, latin) {
  const parts = normLatin(latin).split(" ");
  const epithet = parts[1] || "";
  if (!epithet) return false;
  const m = String(slug || "").match(/-(ssp|subsp|var|f)-([a-z]+)(?:-2)?$/i);
  if (!m) return false;
  return m[2].toLowerCase() === epithet.toLowerCase();
}

function isSubtaxonSlug(slug) {
  return /-(ssp|subsp|var|f)-([a-z0-9-]+)$/i.test(String(slug || ""));
}

// 1. Load datasets
const p212 = readJson(P212_PATH);
const p212Slugs = new Set(p212.map((r) => String(r.URL_Slug || "").trim()).filter(Boolean));
let p212GuildsFixed = 0;
for (const r of p212) {
  if (applyGuildCuration(r)) p212GuildsFixed++;
  if (r.Common_Name_Primary && r.Common_Name_Primary.includes("`")) {
    r.Common_Name_Primary = r.Common_Name_Primary.replace(/`/g, "'");
  }
}

const masterRaw = readJson(MASTER_PATH);
const cols = masterRaw.columns;
const rows = masterRaw.rows.map((arr) => {
  const obj = {};
  for (let i = 0; i < cols.length; i++) obj[cols[i]] = arr[i];
  return obj;
});

let masterGuildsFixed = 0;
for (const r of rows) {
  if (applyGuildCuration(r)) masterGuildsFixed++;
}

// 2. Group by normalized bare Latin_Name to classify exact dupes, autonyms, -sp dupes, and distinct subtaxa
const byNormLatin = new Map();
for (const r of rows) {
  const k = normLatin(r.Latin_Name);
  if (!k) continue;
  if (!byNormLatin.has(k)) byNormLatin.set(k, []);
  byNormLatin.get(k).push(r);
}

const slugAliases = {};
const toDrop = new Set();
let mergedAutonyms = 0;
let mergedPureDups = 0;
let mergedSpSuffix = 0;
let restoredTrinomials = 0;

function pickCanonical(candidates) {
  return [...candidates].sort((a, b) => {
    const a212 = p212Slugs.has(a.URL_Slug) ? 1 : 0;
    const b212 = p212Slugs.has(b.URL_Slug) ? 1 : 0;
    if (b212 !== a212) return b212 - a212;
    const aBase = (!isSubtaxonSlug(a.URL_Slug) && !/-sp$/.test(a.URL_Slug) && !/-2$/.test(a.URL_Slug)) ? 1 : 0;
    const bBase = (!isSubtaxonSlug(b.URL_Slug) && !/-sp$/.test(b.URL_Slug) && !/-2$/.test(b.URL_Slug)) ? 1 : 0;
    if (bBase !== aBase) return bBase - aBase;
    const aHasX = /-x-/.test(a.URL_Slug) ? 1 : 0;
    const bHasX = /-x-/.test(b.URL_Slug) ? 1 : 0;
    if (bHasX !== aHasX) return bHasX - aHasX;
    return countPopulated(b) - countPopulated(a);
  })[0];
}

function mergeRowInto(winner, loser) {
  for (const col of cols) {
    if (col === "Row_ID" || col === "URL_Slug" || col === "Latin_Name") continue;
    const wVal = winner[col];
    const lVal = loser[col];
    if (!isPopulated(lVal)) continue;

    if (col === "Common_Name_Primary") {
      if (!isPopulated(wVal)) {
        winner[col] = lVal;
      } else if (normCommon(wVal) !== normCommon(lVal)) {
        winner.Common_Names_Alt = mergeSemicolonField(winner.Common_Names_Alt, lVal);
      }
      continue;
    }
    if (col === "Common_Names_Alt" || col === "Present_Subtaxa_BC" || col === "Search_Keywords_Index" || col === "Synonyms_Basionyms") {
      winner[col] = mergeSemicolonField(wVal, lVal);
      continue;
    }
    if (!isPopulated(wVal)) {
      winner[col] = lVal;
    }
  }
  // Ensure loser's primary common name is searchable
  if (isPopulated(loser.Common_Name_Primary)) {
    winner.Search_Keywords_Index = mergeSemicolonField(winner.Search_Keywords_Index, loser.Common_Name_Primary);
  }
  const loserSlug = String(loser.URL_Slug || "").trim();
  const winnerSlug = String(winner.URL_Slug || "").trim();
  if (loserSlug && winnerSlug && loserSlug !== winnerSlug) {
    slugAliases[loserSlug] = winnerSlug;
  }
  toDrop.add(loser);
}

for (const [nLat, list] of byNormLatin.entries()) {
  // Separate distinct non-autonym subtaxa from base/autonym/-sp candidates
  const basePool = [];
  const distinctSubtaxa = [];

  for (const r of list) {
    const slug = String(r.URL_Slug || "").trim();
    if (isSubtaxonSlug(slug) && !isAutonymSlug(slug, r.Latin_Name)) {
      distinctSubtaxa.push(r);
    } else {
      basePool.push(r);
    }
  }

  // Merge everything inside basePool (base species + autonyms + hybrid dupes + -sp dupes)
  if (basePool.length > 1) {
    const winner = pickCanonical(basePool);
    for (const r of basePool) {
      if (r === winner) continue;
      if (isAutonymSlug(r.URL_Slug, r.Latin_Name)) mergedAutonyms++;
      else if (/-sp$/.test(String(r.URL_Slug || ""))) mergedSpSuffix++;
      else mergedPureDups++;
      mergeRowInto(winner, r);
    }
  }

  // For distinct non-autonym subtaxa, restore full trinomial Latin_Name (var./ssp.)
  // And if multiple rows share the exact same restored trinomial, merge them too!
  const subByTrinomial = new Map();
  for (const r of distinctSubtaxa) {
    const full = reconstructTrinomial(r);
    if (full !== r.Latin_Name) {
      r.Latin_Name = full;
      restoredTrinomials++;
    }
    const tk = normLatin(r.Latin_Name);
    if (!subByTrinomial.has(tk)) subByTrinomial.set(tk, []);
    subByTrinomial.get(tk).push(r);
  }
  for (const [, subList] of subByTrinomial.entries()) {
    if (subList.length > 1) {
      const winner = pickCanonical(subList);
      for (const r of subList) {
        if (r === winner) continue;
        mergedPureDups++;
        mergeRowInto(winner, r);
      }
    }
  }
}

// Also restore trinomials on singleton subtaxa whose Latin_Name was stripped to bare binomial!
for (const r of rows) {
  if (toDrop.has(r)) continue;
  if (isSubtaxonSlug(r.URL_Slug) && !/\b(ssp\.|subsp\.|var\.|f\.)\b/i.test(String(r.Latin_Name || ""))) {
    const full = reconstructTrinomial(r);
    if (full !== r.Latin_Name) {
      r.Latin_Name = full;
      restoredTrinomials++;
    }
  }
}

// Also check for taxonomic synonym duplicate: ledum-groenlandicum vs rhododendron-groenlandicum
const keptRows = rows.filter((r) => !toDrop.has(r));
const bySlugKept = new Map(keptRows.map((r) => [r.URL_Slug, r]));
if (bySlugKept.has("rhododendron-groenlandicum") && bySlugKept.has("ledum-groenlandicum")) {
  mergeRowInto(bySlugKept.get("rhododendron-groenlandicum"), bySlugKept.get("ledum-groenlandicum"));
  mergedPureDups++;
}

// Final post-merge cleanup: Common_Name_Primary Title Case + backtick fix, plus second pass check for any exact normLatin collision
const finalRows = [];
const seenFinalLatin = new Map();
let titleCasedCount = 0;
let backtickFixedCount = 0;

for (const r of rows) {
  if (toDrop.has(r)) continue;
  const origCom = String(r.Common_Name_Primary || "");
  if (origCom.includes("`")) backtickFixedCount++;
  const fixedCom = toTitleCaseCommon(origCom);
  if (fixedCom !== origCom) {
    r.Common_Name_Primary = fixedCom;
    if (/^[a-z]/.test(origCom.trim())) titleCasedCount++;
  }

  const lk = normLatin(r.Latin_Name);
  if (lk && seenFinalLatin.has(lk)) {
    const prev = seenFinalLatin.get(lk);
    const winner = pickCanonical([prev, r]);
    const loser = winner === prev ? r : prev;
    mergeRowInto(winner, loser);
    mergedPureDups++;
    if (winner === r) {
      const idx = finalRows.indexOf(prev);
      if (idx >= 0) finalRows[idx] = r;
      seenFinalLatin.set(lk, r);
    }
    continue;
  }
  if (lk) seenFinalLatin.set(lk, r);
  finalRows.push(r);
}

// Write updated plants_bc_native.json, plants_master.json, and plant_slug_aliases.json
fs.writeFileSync(P212_PATH, `${JSON.stringify(p212, null, 2)}\n`, "utf8");

const masterOut = {
  columns: cols,
  rows: finalRows.map((r) => cols.map((c) => (r[c] === undefined ? "" : r[c]))),
};
fs.writeFileSync(MASTER_PATH, JSON.stringify(masterOut), "utf8");

// Sort alias map deterministically
const sortedAliases = Object.fromEntries(Object.entries(slugAliases).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(ALIASES_PATH, `${JSON.stringify(sortedAliases, null, 2)}\n`, "utf8");

console.log("Dedupe & clean complete:", {
  beforeMaster: rows.length,
  afterMaster: finalRows.length,
  removedRows: rows.length - finalRows.length,
  mergedAutonyms,
  mergedPureDups,
  mergedSpSuffix,
  restoredTrinomials,
  masterGuildsFixed,
  p212GuildsFixed,
  titleCasedCount,
  backtickFixedCount,
  slugAliasesWritten: Object.keys(sortedAliases).length,
});
