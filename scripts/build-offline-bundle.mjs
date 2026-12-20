#!/usr/bin/env node
/**
 * Build a self-contained offline disaster-recovery bundle for plantproject.ca:
 *   dist/plantproject-offline-latest.zip
 *
 * Includes:
 *   - site/                  All public HTML, CSS, JS, data/, assets/ (no secrets/worker/play-store)
 *   - offline-data/          Full D1 bc_taxa export (gzipped JSON) + offline-manifest.json
 *   - offline-server.mjs     Zero-dependency Node.js local server emulating /api/taxa*
 *   - start-offline.sh       1-click launcher for ChromeOS / Linux / macOS
 *   - start-offline.bat      1-click launcher for Windows
 *   - README-OFFLINE.txt     Quick start instructions
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "dist", "offline-bundle");
const SITE_DIR = path.join(OUT_DIR, "site");
const DATA_OUT_DIR = path.join(OUT_DIR, "offline-data");
const ZIP_PATH = path.join(ROOT, "dist", "plantproject-offline-latest.zip");
const TMP_SQL = path.join(ROOT, "dist", ".tmp-bc-taxa-export.sql");
const TMP_DB = path.join(ROOT, "dist", ".tmp-bc-taxa-export.sqlite");
const TMP_JSON = path.join(ROOT, "dist", ".tmp-bc-taxa-export.json");

const PUBLIC_ROOT_EXTS = new Set([
  ".html",
  ".xml",
  ".json",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".ico",
  ".txt",
  ".webmanifest",
]);

const EXCLUDED_ROOT_FILES = new Set([
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vitest.config.ts",
  "drizzle.config.ts",
  "biome.json",
  "wrangler.jsonc",
  "admin-manifest.json",
]);

const PUBLIC_DIRS = ["css", "js", "data", "assets"];

function ensureCleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function shouldSkipPath(name) {
  if (name.startsWith(".")) return true;
  if (name.endsWith(".bak") || name.endsWith(".log") || name.endsWith(".zip")) return true;
  if (name.endsWith(".py") || name.endsWith(".keystore") || name.endsWith(".jks")) return true;
  return false;
}

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (shouldSkipPath(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      count += 1;
    }
  }
  return count;
}

function exportBcTaxaFromD1() {
  const reuseExport = process.argv.includes("--reuse-export") && fs.existsSync(TMP_SQL);
  fs.mkdirSync(path.join(ROOT, "dist"), { recursive: true });
  fs.rmSync(TMP_DB, { force: true });
  fs.rmSync(TMP_JSON, { force: true });

  if (reuseExport) {
    console.log("1/5 Reusing existing D1 SQL export...");
  } else {
    console.log("1/5 Exporting bc_taxa from remote D1 (plantproject-db)...");
    fs.rmSync(TMP_SQL, { force: true });
    execFileSync(
      "npx",
      [
        "wrangler",
        "d1",
        "export",
        "plantproject-db",
        "--remote",
        "--skip-confirmation",
        "--table=bc_taxa",
        "--output",
        TMP_SQL,
      ],
      { stdio: "inherit", cwd: ROOT },
    );
  }

  console.log("2/5 Converting SQL export to compact JSON...");
  const pyScript = `
import json, sqlite3, sys
sql_path, json_path = sys.argv[1], sys.argv[2]
conn = sqlite3.connect(":memory:")
conn.execute("PRAGMA synchronous=OFF")
conn.execute("PRAGMA journal_mode=MEMORY")
with open(sql_path, "r", encoding="utf-8", errors="replace") as f:
    sql_text = f.read()
conn.executescript("BEGIN;\\n" + sql_text + "\\nCOMMIT;")
conn.row_factory = sqlite3.Row
cur = conn.execute("""
  SELECT id, slug, taxon_group, scientific_name, common_name,
         family, species_group, origin_status, provincial_status,
         bc_list, cosewic, edibility_tag, morphology_tags,
         habitat_tags, summary, synonyms, citation, details_json, is_hidden
  FROM bc_taxa
  ORDER BY id ASC
""")
rows = [dict(r) for r in cur.fetchall()]
conn.close()
with open(json_path, "w", encoding="utf-8") as out:
    json.dump(rows, out, ensure_ascii=False, separators=(",", ":"))
counts = {}
for r in rows:
    g = r.get("taxon_group") or "unknown"
    counts[g] = counts.get(g, 0) + 1
print(json.dumps({"total": len(rows), "counts": counts}))
`;
  const summaryRaw = execFileSync("python3", ["-c", pyScript, TMP_SQL, TMP_JSON], {
    encoding: "utf8",
  }).trim();
  const summary = JSON.parse(summaryRaw);

  fs.mkdirSync(DATA_OUT_DIR, { recursive: true });
  const rawJson = fs.readFileSync(TMP_JSON);
  const gzipped = zlib.gzipSync(rawJson, { level: 9 });
  fs.writeFileSync(path.join(DATA_OUT_DIR, "bc_taxa.json.gz"), gzipped);

  const manifest = {
    name: "West Coast Plant Project Offline Bundle",
    version: new Date().toISOString().slice(0, 10),
    builtAt: new Date().toISOString(),
    totalTaxa: summary.total,
    groupCounts: summary.counts,
    rawJsonBytes: rawJson.length,
    gzipBytes: gzipped.length,
  };
  fs.writeFileSync(
    path.join(DATA_OUT_DIR, "offline-manifest.json"),
    JSON.stringify(manifest, null, 2),
  );

  // Cleanup temp export files
  fs.rmSync(TMP_SQL, { force: true });
  fs.rmSync(TMP_DB, { force: true });
  fs.rmSync(TMP_JSON, { force: true });

  console.log(
    `    Exported ${summary.total} taxa (${(rawJson.length / 1024 / 1024).toFixed(1)} MB raw -> ${(gzipped.length / 1024 / 1024).toFixed(1)} MB gzipped).`,
  );
  return manifest;
}

function stageStaticSite() {
  console.log("3/5 Staging public site files...");
  fs.mkdirSync(SITE_DIR, { recursive: true });
  let fileCount = 0;

  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (shouldSkipPath(entry.name)) continue;
    if (EXCLUDED_ROOT_FILES.has(entry.name)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!PUBLIC_ROOT_EXTS.has(ext)) continue;
    fs.copyFileSync(path.join(ROOT, entry.name), path.join(SITE_DIR, entry.name));
    fileCount += 1;
  }

  for (const dir of PUBLIC_DIRS) {
    fileCount += copyDirRecursive(path.join(ROOT, dir), path.join(SITE_DIR, dir));
  }

  console.log(`    Staged ${fileCount} static files.`);
  return fileCount;
}

function writeOfflineServerAndLaunchers() {
  console.log("4/5 Writing offline-server.mjs and 1-click launchers...");

  const serverSource = `#!/usr/bin/env node
/**
 * Zero-dependency offline server for West Coast Plant Project (plantproject.ca).
 * Serves ./site and emulates /api/taxa*, /api/auth/session, /api/site-copy, /api/stats.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.join(__dirname, "site");
const DATA_DIR = path.join(__dirname, "offline-data");
const PORT = Number.parseInt(process.env.PORT || "4173", 10) || 4173;
const HOST = "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

const VALID_GROUPS = new Set(["fungi", "algae", "bryophytes", "slime_molds", "fauna"]);

const FAUNA_CATEGORIES = [
  {
    key: "insects",
    label: "Insects",
    groups: [
      "Coleoptera", "Lepidoptera", "Hemiptera", "Trichoptera", "Hymenoptera",
      "Diptera", "Orthoptera", "Grasshoppers, Katydids and Crickets", "Ephemeroptera", "Odonata",
      "Mosquitoes", "Neuroptera", "Raphidioptera", "Megaloptera", "Mecoptera",
      "Grylloblattodea", "Blattodea", "Plecoptera", "Dermaptera", "Isoptera",
      "Strepsiptera", "Protura", "Thysanura", "Zygentoma", "Mantodea", "Collembola",
      "Thysanoptera", "Phthiraptera", "Psocoptera", "Psocodea", "Phasmatodea",
      "Siphonaptera", "Archaeognatha", "Insecta",
    ],
  },
  { key: "fish", label: "Fish", groups: ["Fish"] },
  { key: "birds", label: "Birds", groups: ["Birds"] },
  { key: "mammals", label: "Mammals", groups: ["Mammals", "Bats", "Pinnipeds"] },
  { key: "herps", label: "Reptiles & Amphibians", groups: ["Reptiles", "Amphibians"] },
  { key: "spiders_myriapods", label: "Spiders & Ticks", groups: ["Spiders", "Ticks", "Millipedes", "Centipedes"] },
  {
    key: "crustaceans",
    label: "Crustaceans",
    groups: [
      "Amphipods", "Crabs, Shrimps and Crayfish", "Cladocerans",
      "Isopods", "Barnacles", "Copepods", "Ostracods",
    ],
  },
  {
    key: "molluscs",
    label: "Molluscs",
    groups: ["Gastropods", "Bivalves", "Land Snails", "Molluscs", "Chitons", "Cephalopoda"],
  },
  {
    key: "marine_worms",
    label: "Marine Inverts & Worms",
    groups: [
      "Polychaete Worms", "Echinoderms", "Glass Sponges", "Corals",
      "Sea Anemones", "Ribbon Worms", "Hydroids",
    ],
  },
  { key: "other", label: "Other", groups: [] },
];

const FAUNA_GROUP_TO_CAT = new Map();
for (const cat of FAUNA_CATEGORIES) {
  for (const g of cat.groups) {
    FAUNA_GROUP_TO_CAT.set(g, cat.key);
  }
}

console.log("Loading offline BC taxa database...");
const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "offline-manifest.json"), "utf8"));
const rawTaxa = JSON.parse(
  zlib.gunzipSync(fs.readFileSync(path.join(DATA_DIR, "bc_taxa.json.gz"))).toString("utf8"),
);
const visibleTaxa = rawTaxa.filter((r) => !r.is_hidden);
const taxaById = new Map();
const taxaByGroup = new Map();
for (const g of VALID_GROUPS) taxaByGroup.set(g, []);
for (const row of visibleTaxa) {
  taxaById.set(row.id, row);
  const bucket = taxaByGroup.get(row.taxon_group);
  if (bucket) bucket.push(row);
  row._haystack = [
    row.scientific_name,
    row.common_name,
    row.family,
    row.species_group,
    row.summary,
    row.synonyms,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}
console.log(\`Loaded \${visibleTaxa.length} visible taxa (bundle built \${manifest.builtAt}).\`);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function splitTags(rawList) {
  const counts = new Map();
  for (const raw of rawList) {
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const tag = part.trim();
      if (!tag || tag.startsWith("#") || tag.toLowerCase() === "unknown" || tag.toLowerCase() === "unlisted") {
        continue;
      }
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 80)
    .map(([tag]) => tag);
}

function countBy(rows, field, { excludeUnlisted = false, limit = 0, alphaSort = false } = {}) {
  const counts = new Map();
  for (const r of rows) {
    const val = (r[field] || "").trim();
    if (!val) continue;
    if (excludeUnlisted && val.toLowerCase() === "unlisted") continue;
    counts.set(val, (counts.get(val) || 0) + 1);
  }
  let entries = Array.from(counts.entries());
  entries.sort(alphaSort ? (a, b) => a[0].localeCompare(b[0]) : (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (limit > 0) entries = entries.slice(0, limit);
  return entries.map(([value, count]) => ({ value, count }));
}

function stripListItem(row) {
  return {
    id: row.id,
    slug: row.slug,
    taxon_group: row.taxon_group,
    scientific_name: row.scientific_name,
    common_name: row.common_name,
    family: row.family,
    species_group: row.species_group,
    origin_status: row.origin_status,
    provincial_status: row.provincial_status,
    bc_list: row.bc_list,
    cosewic: row.cosewic,
    edibility_tag: row.edibility_tag,
    morphology_tags: row.morphology_tags,
    habitat_tags: row.habitat_tags,
    summary: row.summary,
    is_hidden: row.is_hidden || 0,
  };
}

function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (pathname === "/api/auth/session") {
    return sendJson(res, 200, { authenticated: false, user: null, offline: true });
  }
  if (pathname === "/api/site-copy") {
    return sendJson(res, 200, {});
  }
  if (pathname === "/api/curator/overrides") {
    return sendJson(res, 200, { overrides: {} });
  }
  if (pathname === "/api/stats") {
    return sendJson(res, 200, manifest);
  }

  if (pathname === "/api/taxa/counts") {
    const counts = { fungi: 0, algae: 0, bryophytes: 0, slime_molds: 0, fauna: 0 };
    for (const cat of FAUNA_CATEGORIES) counts[cat.key] = 0;
    let total = 0;
    for (const g of VALID_GROUPS) {
      const list = taxaByGroup.get(g) || [];
      counts[g] = list.length;
      total += list.length;
    }
    for (const r of taxaByGroup.get("fauna") || []) {
      const catKey = FAUNA_GROUP_TO_CAT.get(r.species_group || "") || "other";
      counts[catKey] = (counts[catKey] || 0) + 1;
    }
    return sendJson(res, 200, { total, counts });
  }

  if (pathname === "/api/taxa/facets") {
    const group = (url.searchParams.get("group") || "").trim().toLowerCase();
    if (!VALID_GROUPS.has(group)) {
      return sendJson(res, 400, { error: "Invalid or missing taxon group." });
    }
    const faunaCat = (url.searchParams.get("fauna_cat") || "").trim().toLowerCase();
    let rows = taxaByGroup.get(group) || [];
    if (group === "fauna" && faunaCat) {
      rows = rows.filter((r) => (FAUNA_GROUP_TO_CAT.get(r.species_group || "") || "other") === faunaCat);
    }
    let faunaCategories = [];
    if (group === "fauna") {
      const allFauna = taxaByGroup.get("fauna") || [];
      const catCounts = new Map();
      for (const r of allFauna) {
        const catKey = FAUNA_GROUP_TO_CAT.get(r.species_group || "") || "other";
        catCounts.set(catKey, (catCounts.get(catKey) || 0) + 1);
      }
      faunaCategories = FAUNA_CATEGORIES.map((c) => ({
        key: c.key,
        label: c.label,
        count: catCounts.get(c.key) || 0,
      })).filter((c) => c.count > 0);
    }
    return sendJson(res, 200, {
      group,
      families: countBy(rows, "family", { limit: 500, alphaSort: true }),
      originStatuses: countBy(rows, "origin_status"),
      bcLists: countBy(rows, "bc_list", { excludeUnlisted: true, alphaSort: true }),
      speciesGroups: group === "fauna" ? countBy(rows, "species_group", { limit: 100 }) : [],
      faunaCategories,
      edibilityTags: group === "fungi" ? countBy(rows, "edibility_tag") : [],
      morphologyTags: group === "fungi" ? splitTags(rows.map((r) => r.morphology_tags)) : [],
      habitatTags: group === "fungi" ? splitTags(rows.map((r) => r.habitat_tags)) : [],
    });
  }

  if (pathname === "/api/taxa") {
    const group = (url.searchParams.get("group") || "").trim().toLowerCase();
    if (!VALID_GROUPS.has(group)) {
      return sendJson(res, 400, { error: "Invalid or missing taxon group." });
    }
    const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 120);
    const tokens = q ? q.split(/\\s+/).filter(Boolean).slice(0, 6) : [];
    const family = (url.searchParams.get("family") || "").trim();
    const origin = (url.searchParams.get("origin") || "").trim();
    const bcList = (url.searchParams.get("bc_list") || "").trim();
    const speciesGroup = (url.searchParams.get("species_group") || "").trim();
    const faunaCat = (url.searchParams.get("fauna_cat") || "").trim().toLowerCase();
    const edibility = (url.searchParams.get("edibility") || "").trim();
    const morphology = (url.searchParams.get("morphology") || "").trim().toLowerCase();
    const habitat = (url.searchParams.get("habitat") || "").trim().toLowerCase();
    const sort = (url.searchParams.get("sort") || "common").trim().toLowerCase();
    const letter = (url.searchParams.get("letter") || "").trim().toUpperCase();
    const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(200, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "36", 10) || 36));

    let rows = taxaByGroup.get(group) || [];
    rows = rows.filter((r) => {
      if (tokens.length && !tokens.every((t) => r._haystack.includes(t))) return false;
      if (family && r.family !== family) return false;
      if (origin && r.origin_status !== origin) return false;
      if (bcList && r.bc_list !== bcList) return false;
      if (speciesGroup) {
        if (r.species_group !== speciesGroup) return false;
      } else if (faunaCat && group === "fauna") {
        if ((FAUNA_GROUP_TO_CAT.get(r.species_group || "") || "other") !== faunaCat) return false;
      }
      if (edibility && r.edibility_tag !== edibility) return false;
      if (morphology && !\`, \${(r.morphology_tags || "").toLowerCase()}, \`.includes(\`, \${morphology}, \`)) return false;
      if (habitat && !\`, \${(r.habitat_tags || "").toLowerCase()}, \`.includes(\`, \${habitat}, \`)) return false;
      if (/^[A-Z]$/.test(letter)) {
        const display = (r.common_name || r.scientific_name || "").toUpperCase();
        const sci = (r.scientific_name || "").toUpperCase();
        if (!display.startsWith(letter) && !sci.startsWith(letter)) return false;
      }
      return true;
    });

    rows = rows.slice();
    if (sort === "latin") {
      rows.sort((a, b) => (a.scientific_name || "").toLowerCase().localeCompare((b.scientific_name || "").toLowerCase()));
    } else if (sort === "family") {
      rows.sort((a, b) => {
        const af = a.family ? 0 : 1;
        const bf = b.family ? 0 : 1;
        if (af !== bf) return af - bf;
        return (a.family || "").toLowerCase().localeCompare((b.family || "").toLowerCase()) ||
          (a.scientific_name || "").toLowerCase().localeCompare((b.scientific_name || "").toLowerCase());
      });
    } else {
      rows.sort((a, b) => {
        const ac = a.common_name ? 0 : 1;
        const bc = b.common_name ? 0 : 1;
        if (ac !== bc) return ac - bc;
        const an = (a.common_name || a.scientific_name || "").toLowerCase();
        const bn = (b.common_name || b.scientific_name || "").toLowerCase();
        return an.localeCompare(bn) || (a.scientific_name || "").toLowerCase().localeCompare((b.scientific_name || "").toLowerCase());
      });
    }

    const total = rows.length;
    const offset = (page - 1) * limit;
    const items = rows.slice(offset, offset + limit).map(stripListItem);
    return sendJson(res, 200, {
      group,
      items,
      total,
      page,
      limit,
      hasMore: offset + items.length < total,
    });
  }

  const taxonMatch = pathname.match(/^\\/api\\/taxa\\/(\\d+)$/);
  if (taxonMatch) {
    const id = Number.parseInt(taxonMatch[1], 10);
    const row = taxaById.get(id);
    if (!row) return sendJson(res, 404, { error: "Taxon not found." });
    let details = {};
    if (row.details_json) {
      try {
        const parsed = JSON.parse(row.details_json);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) details = parsed;
      } catch {}
    }
    const { details_json, _haystack, ...rest } = row;
    return sendJson(res, 200, { ...rest, details });
  }

  return sendJson(res, 200, { offline: true, ok: true });
}

function serveStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === "/") reqPath = "/index.html";
  const resolved = path.resolve(SITE_DIR, "." + reqPath);
  if (!resolved.startsWith(SITE_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }
  let filePath = resolved;
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath) && !path.extname(filePath)) {
    const withHtml = filePath + ".html";
    if (fs.existsSync(withHtml)) filePath = withHtml;
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found: " + reqPath);
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", \`http://\${HOST}:\${PORT}\`);
  if (url.pathname.startsWith("/api/")) {
    return handleApi(req, res, url);
  }
  return serveStatic(req, res, url);
});

server.listen(PORT, HOST, () => {
  console.log(\`\\nWest Coast Plant Project (OFFLINE) is running at:\`);
  console.log(\`  http://\${HOST}:\${PORT}\\n\`);
  console.log(\`Press Ctrl+C to stop.\\n\`);
});
`;
  fs.writeFileSync(path.join(OUT_DIR, "offline-server.mjs"), serverSource, "utf8");

  const shLauncher = `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required to run the offline server."
  echo "Install Node.js 18+ from https://nodejs.org/ and try again."
  exit 1
fi
URL="http://127.0.0.1:\${PORT:-4173}"
(sleep 1 && (command -v xdg-open >/dev/null 2>&1 && xdg-open "$URL" >/dev/null 2>&1 || command -v open >/dev/null 2>&1 && open "$URL" >/dev/null 2>&1 || true)) &
exec node offline-server.mjs
`;
  const shPath = path.join(OUT_DIR, "start-offline.sh");
  fs.writeFileSync(shPath, shLauncher, { mode: 0o755 });

  const batLauncher = `@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18+ is required to run the offline server.
  echo Download it from https://nodejs.org/
  pause
  exit /b 1
)
start "" http://127.0.0.1:4173
node offline-server.mjs
pause
`;
  fs.writeFileSync(path.join(OUT_DIR, "start-offline.bat"), batLauncher, "utf8");

  const readme = `West Coast Plant Project — Offline Disaster-Recovery Bundle
============================================================

1. Unzip this archive anywhere on your computer.
2. Make sure Node.js 18 or newer is installed (no npm install needed!).
3. Launch:
   - Linux / ChromeOS / macOS: ./start-offline.sh  (or: node offline-server.mjs)
   - Windows:                  double-click start-offline.bat
4. Open http://127.0.0.1:4173 in your browser.

All plant profiles, Plant Planner, Garden Bed Designer, Greenhouse Studio,
Calculators, Global Quick Search, and the full BC Flora & Fauna database
(offline-data/bc_taxa.json.gz) run locally with zero internet connection.
`;
  fs.writeFileSync(path.join(OUT_DIR, "README-OFFLINE.txt"), readme, "utf8");
}

function packageZip() {
  console.log("5/5 Packaging dist/plantproject-offline-latest.zip...");
  fs.rmSync(ZIP_PATH, { force: true });
  const pyZip = `
import os, sys, zipfile
src_dir, zip_path = sys.argv[1], sys.argv[2]
count = 0
with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs.sort()
        files.sort()
        for fname in files:
            full = os.path.join(root, fname)
            arc = os.path.relpath(full, src_dir)
            zf.write(full, arc)
            count += 1
print(count)
`;
  const archivedCount = execFileSync("python3", ["-c", pyZip, OUT_DIR, ZIP_PATH], {
    encoding: "utf8",
  }).trim();
  const stats = fs.statSync(ZIP_PATH);
  console.log(
    `Done! ${ZIP_PATH} (${(stats.size / 1024 / 1024).toFixed(1)} MB, ${archivedCount} files).`,
  );
}

function main() {
  ensureCleanDir(OUT_DIR);
  exportBcTaxaFromD1();
  stageStaticSite();
  writeOfflineServerAndLaunchers();
  packageZip();
}

main();
