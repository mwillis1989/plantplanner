#!/usr/bin/env node
// Builds worker/src/data/asset-map.generated.json for the protected /admin/asset-map page.
// = automatic scan (files, sizes, git status, who-references-what, D1 tables, duplicates, orphans)
// + hand-curated lineage from scripts/asset-lineage.json (merges, enrichments, history).
// Output lives under worker/ (excluded by .assetsignore) so it is never served as a static file.
import { execSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "worker/src/data/asset-map.generated.json");
const LINEAGE = path.join(ROOT, "scripts/asset-lineage.json");
const SKIP_DIRS = new Set(["node_modules", ".git", ".wrangler", "__pycache__", "venv", ".drizzle"]);
const SKIP_SUBTREES = ["play-store/build/", "play-store/app/build/", "play-store/.gradle/"];
const TEXT_EXT = new Set([".html", ".js", ".mjs", ".ts", ".css", ".xml", ".txt", ".py", ".webmanifest"]);
const SCAN_JSON = new Set(["manifest.json", "admin-manifest.json", "package.json", "wrangler.jsonc", "data/extra/manifest.json"]);

const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");
const sh = (cmd) => {
  try {
    return execSync(cmd, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
};

// ---------- 1. Walk the working tree ----------
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    const r = rel(full);
    if (SKIP_SUBTREES.some((s) => `${r}/`.startsWith(s))) continue;
    if (e.isDirectory()) walk(full, out);
    else if (e.isFile()) out.push(r);
  }
  return out;
}
const files = walk(ROOT).filter((f) => f !== rel(OUT)).sort();

// ---------- 2. .assetsignore -> is the file publicly served? ----------
const ignoreRules = fs.existsSync(path.join(ROOT, ".assetsignore"))
  ? fs.readFileSync(path.join(ROOT, ".assetsignore"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
  : [];
const globToRe = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*")}$`);
function isPublic(f) {
  for (const rule of ignoreRules) {
    const r = rule.replace(/\/\*\*$/, "/");
    if (r.endsWith("/")) {
      if (f.startsWith(r) || f.includes(`/${r}`)) return false;
    } else if (r.includes("*")) {
      const re = globToRe(r);
      if (re.test(f) || re.test(path.posix.basename(f))) return false;
    } else if (f === r || path.posix.basename(f) === r) return false;
  }
  return true;
}

// ---------- 3. Git: tracked / status / first-added / last-changed ----------
const tracked = new Set(sh("git ls-files").split("\n").filter(Boolean));
const status = new Map();
for (const line of sh("git status --porcelain").split("\n")) {
  if (!line.trim()) continue;
  const code = line.slice(0, 2).trim();
  const p = line.slice(3).replace(/^"|"$/g, "");
  status.set(p.endsWith("/") ? p : p, code === "??" ? "untracked" : code.includes("D") ? "deleted" : code.includes("M") ? "modified" : code);
}
const firstAdded = new Map();
const lastChanged = new Map();
let curDate = "";
for (const line of sh("git log --format=@%ad --date=short --name-only").split("\n")) {
  if (line.startsWith("@")) curDate = line.slice(1);
  else if (line.trim()) {
    if (!lastChanged.has(line)) lastChanged.set(line, curDate);
    firstAdded.set(line, curDate); // log is newest-first, so last write wins = oldest
  }
}
const lastCommit = sh("git log -1 --format=%ad --date=short").trim();
const untrackedDirs = [...status.entries()].filter(([p, s]) => s === "untracked" && p.endsWith("/")).map(([p]) => p);
function gitState(f) {
  if (status.has(f)) return status.get(f);
  if (untrackedDirs.some((d) => f.startsWith(d))) return "untracked";
  if (tracked.has(f)) return "committed";
  return "ignored";
}

// ---------- 4. Categorise ----------
const CATS = [
  ["plant-data", "Plant Data"],
  ["datasets", "Other Datasets"],
  ["d1", "D1 Database Tables"],
  ["pages", "Pages (HTML)"],
  ["js", "JavaScript"],
  ["css", "Stylesheets"],
  ["worker", "Worker (SSR, API, Auth)"],
  ["images", "Images & Icons"],
  ["seo", "SEO, Feeds & Manifests"],
  ["build", "Build Scripts & Config"],
  ["external", "External Sources"],
  ["app", "Android App (Play Store)"],
  ["docs", "Docs, Notes & Agent Rules"],
  ["stale", "Stale & Build Output"],
];
function category(f) {
  const ext = path.posix.extname(f).toLowerCase();
  const base = path.posix.basename(f);
  if (f.startsWith("js:/") || f.startsWith("dist/") || /\.(bak|orig|tmp)$/.test(f)) return "stale";
  if (/^data\/(plants_|plant_slug|extra\/)/.test(f) || f === "js/extra-plants.js") return f.startsWith("js/") ? "js" : "plant-data";
  if (f.startsWith("data/")) return "datasets";
  if (f.startsWith("migrations/")) return "d1";
  if (f.startsWith("worker/")) return "worker";
  if (f.startsWith("play-store/")) return "app";
  if (f.startsWith("docs/") || f.startsWith(".agents/") || f.startsWith("greenhouse-notes/") || ext === ".md") return "docs";
  if (/\.(png|jpe?g|svg|ico|webp|avif|gif)$/i.test(f)) return "images";
  if (ext === ".xml" || ext === ".txt" || base === "CNAME" || /manifest\.json$/.test(base) || base === "llms.txt") return "seo";
  if (ext === ".html" || f.startsWith("calculate/")) return "pages";
  if (ext === ".css") return "css";
  if (f.startsWith("scripts/") || ext === ".py" || /^(package(-lock)?\.json|wrangler\.jsonc|tsconfig\.json|biome\.json|vitest\.config\.ts|drizzle\.config\.ts|\.[a-z].*)$/.test(base)) return "build";
  if (ext === ".js" || ext === ".mjs") return "js";
  return "build";
}

// ---------- 5. Nodes ----------
const nodes = new Map();
const dupHash = new Map();
for (const f of files) {
  const st = fs.statSync(path.join(ROOT, f));
  let hash = "";
  if (st.size > 0 && st.size < 8 * 1024 * 1024) hash = crypto.createHash("sha1").update(fs.readFileSync(path.join(ROOT, f))).digest("hex");
  if (hash) dupHash.set(hash, [...(dupHash.get(hash) || []), f]);
  nodes.set(f, {
    id: f,
    label: path.posix.basename(f),
    cat: category(f),
    size: st.size,
    public: isPublic(f),
    git: gitState(f),
    added: firstAdded.get(f) || "",
    changed: lastChanged.get(f) || "",
    mtime: st.mtime.toISOString().slice(0, 10),
  });
}

nodes.set(rel(OUT), { id: rel(OUT), label: path.posix.basename(OUT), cat: "worker", size: 0, public: false, git: gitState(rel(OUT)), added: "", changed: "", mtime: new Date().toISOString().slice(0, 10), note: "This map. Bundled into the Worker, never served as a static file." });

// Deleted-but-tracked files: group the 200+ static species pages into one node.
const deleted = sh("git ls-files --deleted").split("\n").filter(Boolean);
const deletedSpecies = deleted.filter((d) => /^species-.+\.html$/.test(d));
for (const d of deleted) {
  if (deletedSpecies.includes(d)) continue;
  nodes.set(d, { id: d, label: path.posix.basename(d), cat: "stale", size: 0, public: false, git: "deleted", added: firstAdded.get(d) || "", changed: lastChanged.get(d) || "", mtime: "" });
}

const lineage = JSON.parse(fs.readFileSync(LINEAGE, "utf8"));
const edges = [];
const edgeKey = new Set();
function addEdge(e) {
  const k = `${e.from}|${e.to}|${e.kind}|${e.via || ""}`;
  if (edgeKey.has(k)) return;
  edgeKey.add(k);
  edges.push(e);
}

// ---------- 6. D1 tables from migrations ----------
const tableRe = /CREATE TABLE(?: IF NOT EXISTS)?\s+[`"]?([a-z_]+)/gi;
const tables = new Set();
for (const f of files.filter((x) => x.startsWith("migrations/") && x.endsWith(".sql"))) {
  const sql = fs.readFileSync(path.join(ROOT, f), "utf8");
  for (const m of sql.matchAll(tableRe)) {
    const t = m[1].toLowerCase();
    tables.add(t);
    if (!nodes.has(`d1:${t}`)) nodes.set(`d1:${t}`, { id: `d1:${t}`, label: t, cat: "d1", size: 0, public: false, git: "remote", added: firstAdded.get(f) || "", changed: "", mtime: "", note: `Created in ${path.posix.basename(f)}` });
    addEdge({ from: f, to: `d1:${t}`, kind: "generated", evidence: "code", note: "CREATE TABLE" });
  }
}

// ---------- 7. Reference scan: who uses what ----------
const byBase = new Map();
for (const f of files) {
  if (f.startsWith("js:/") || f.startsWith("dist/") || f.startsWith("play-store/") || f.startsWith("docs/") || f.startsWith(".agents/")) continue;
  const b = path.posix.basename(f);
  byBase.set(b, [...(byBase.get(b) || []), f]);
}
const GENERIC = new Set(["index.ts", "index.html", "manifest.json", "schema.ts", "layout.ts", "admin.ts", "README.md", "package.json", "CNAME", "auth.ts", "billing.ts", "error.ts", "errors.ts", "plants.ts", "greenhouse.ts", "settings.ts", "profile.ts", "login.ts", "pricing.ts", "legal.ts", "dashboard.ts", "curator.ts", "account.ts", "maps.ts", "solar.ts", "features.ts", "session.ts", "locks.ts", "stripe.ts", "referrals.ts", "newsletter.ts", "entitlements.ts", "redirect.ts", "onboarding.ts", "unsubscribe.ts"]);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const names = [...byBase.keys()].filter((b) => !GENERIC.has(b) && b.length > 4).sort((a, b) => b.length - a.length);
const bigRe = new RegExp(`(?:^|[\\s"'\`(/=,:])(${names.map(escRe).join("|")})(?=[\\s"'\`)?#,;:]|$)`, "g");

function resolveRef(base, content, from) {
  const cands = byBase.get(base) || [];
  if (cands.length === 1) return cands;
  const hit = cands.filter((c) => content.includes(c));
  if (hit.length) return hit;
  const sameDir = cands.filter((c) => path.posix.dirname(c) === path.posix.dirname(from));
  return sameDir.length ? sameDir : cands.filter((c) => !c.includes("/"));
}

for (const f of files) {
  const ext = path.posix.extname(f).toLowerCase();
  if (!(TEXT_EXT.has(ext) || SCAN_JSON.has(f) || SCAN_JSON.has(path.posix.basename(f)))) continue;
  if (/^(dist|js:|js\/vendor|docs|\.agents|greenhouse-notes|play-store)\//.test(f) || f === "package-lock.json") continue;
  const n = nodes.get(f);
  if (n.size > 3 * 1024 * 1024) continue;
  const content = fs.readFileSync(path.join(ROOT, f), "utf8");
  const seen = new Set();
  for (const m of content.matchAll(bigRe)) {
    for (const target of resolveRef(m[1], content, f)) {
      if (target === f || seen.has(target)) continue;
      seen.add(target);
      addEdge({ from: target, to: f, kind: "consumes", evidence: "scan" });
    }
  }
  // Lazy-loaded shard pattern sp_${L}.json
  if (/sp_\$\{|"sp_" ?\+|'sp_' ?\+/.test(content)) addEdge({ from: "data/extra/sp_*.json", to: f, kind: "consumes", evidence: "scan", note: "lazy per-letter shard fetch" });
  // Worker files that touch D1 tables
  if (f.startsWith("worker/") && !f.includes(".test.")) {
    for (const t of tables) if (new RegExp(`\\b${t}\\b`).test(content)) addEdge({ from: `d1:${t}`, to: f, kind: "consumes", evidence: "scan" });
    const routes = [...content.matchAll(/\.(get|post|put|patch|delete|all)\(\s*"([^"]+)"/g)].map((m) => `${m[1].toUpperCase()} ${m[2]}`);
    if (routes.length) n.routes = routes;
  }
}

// Shard group node + species group node
const shards = files.filter((f) => /^data\/extra\/sp_.+\.json$/.test(f));
nodes.set("data/extra/sp_*.json", { id: "data/extra/sp_*.json", label: `sp_*.json (${shards.length} shards)`, cat: "plant-data", size: shards.reduce((s, f) => s + nodes.get(f).size, 0), public: true, git: gitState(shards[0] || ""), added: firstAdded.get(shards[0]) || "", changed: "", mtime: "", children: shards });
for (const s of shards) nodes.delete(s);
const blogImgs = files.filter((f) => f.startsWith("assets/blog/"));
if (deletedSpecies.length) {
  nodes.set("species-*.html (213 static pages)", { id: "species-*.html (213 static pages)", label: `species-*.html (${deletedSpecies.length} deleted static pages)`, cat: "stale", size: 0, public: false, git: "deleted", added: firstAdded.get(deletedSpecies[0]) || "", changed: "", mtime: "" });
}
nodes.set("assets/blog/*.jpg", { id: "assets/blog/*.jpg", label: `Blog thumbnails (${blogImgs.length})`, cat: "images", size: blogImgs.reduce((s, f) => s + nodes.get(f).size, 0), public: true, git: gitState(blogImgs[0] || ""), added: "", changed: "", mtime: "", children: blogImgs });
nodes.set("route:/species/<slug>", { id: "route:/species/<slug>", label: "/species/<slug> (Worker SSR)", cat: "worker", size: 0, public: true, git: "", added: "", changed: "", mtime: "" });
nodes.set("d1:*", { id: "d1:*", label: `All D1 tables (${tables.size})`, cat: "d1", size: 0, public: false, git: "remote", added: "", changed: "", mtime: "" });
nodes.set("migrations/*.sql", { id: "migrations/*.sql", label: "migrations/*.sql", cat: "d1", size: 0, public: false, git: "", added: "", changed: "", mtime: "" });

// ---------- 8. Merge hand-curated lineage ----------
for (const [id, ext] of Object.entries(lineage.external || {})) {
  nodes.set(id, { id, label: ext.label, cat: "external", size: 0, public: false, git: "", added: "", changed: "", mtime: "", note: `${ext.path} — ${ext.note}` });
}
for (const e of lineage.edges || []) {
  addEdge({ ...e });
  for (const end of [e.from, e.to]) {
    if (!nodes.has(end)) nodes.set(end, { id: end, label: path.posix.basename(end), cat: end.startsWith("d1:") ? "d1" : "stale", size: 0, public: false, git: "missing", added: "", changed: "", mtime: "", note: "Named in lineage but not found on disk" });
  }
}
// Re-point scan edges that hit individual shards / blog images to their group nodes.
for (const e of edges) {
  if (/^data\/extra\/sp_.+\.json$/.test(e.from) && !nodes.has(e.from)) e.from = "data/extra/sp_*.json";
  if (/^data\/extra\/sp_.+\.json$/.test(e.to) && !nodes.has(e.to)) e.to = "data/extra/sp_*.json";
}

// ---------- 9. Flags: duplicates, orphans, stale ----------
const flags = [...(lineage.flags || [])];
for (const [, group] of dupHash) {
  const g = group.filter((f) => !f.startsWith("dist/"));
  if (g.length > 1) flags.push({ asset: g.join(", "), kind: "duplicate", severity: g.some((f) => f.startsWith("js:/")) ? "high" : "low", note: "Byte-identical files", auto: true });
}
const inbound = new Map();
for (const e of edges) if (e.kind === "consumes") inbound.set(e.from, (inbound.get(e.from) || 0) + 1);
const lineageIds = new Set((lineage.edges || []).flatMap((e) => [e.from, e.to]));
const ENTRY = /^(index|404|offline|header|footer|sidebar|sw|admin-sw)\.(html|js)$|^(robots\.txt|ads\.txt|llms\.txt|CNAME|favicon\.ico|apple-touch-icon\.png|wcpp.+\.txt)$/;
for (const n of nodes.values()) {
  n.usedBy = inbound.get(n.id) || 0;
  if (n.git === "deleted" || n.git === "missing") continue;
  if (!["js", "css", "images", "datasets", "plant-data"].includes(n.cat)) continue;
  if (n.usedBy === 0 && !lineageIds.has(n.id) && !ENTRY.test(n.label) && !n.children) {
    flags.push({ asset: n.id, kind: "orphan", severity: "low", note: "No references found by the scanner (may be loaded dynamically; verify before removing)", auto: true });
  }
}
const sitemapPages = fs.existsSync(path.join(ROOT, "sitemap-pages.xml")) ? fs.readFileSync(path.join(ROOT, "sitemap-pages.xml"), "utf8") : "";
for (const n of nodes.values()) {
  if (n.cat !== "pages" || ENTRY.test(n.label) || n.git === "deleted") continue;
  const slug = n.label.replace(/\.html$/, "");
  if (n.usedBy === 0 && !sitemapPages.includes(`/${slug}`)) flags.push({ asset: n.id, kind: "orphan", severity: "medium", note: "Page not linked from any other file and not in sitemap-pages.xml", auto: true });
}
for (const n of nodes.values()) {
  if (n.public && n.cat === "stale" && n.git !== "deleted") flags.push({ asset: n.id, kind: "exposed", severity: "medium", note: "Stale file is publicly downloadable", auto: true });
}

// ---------- 10. Write ----------
const catStats = CATS.map(([id, label]) => {
  const list = [...nodes.values()].filter((n) => n.cat === id);
  return { id, label, count: list.length, bytes: list.reduce((s, n) => s + (n.size || 0), 0) };
});
const out = {
  generatedAt: new Date().toISOString(),
  lastCommit,
  totals: { files: files.length, nodes: nodes.size, edges: edges.length, flags: flags.length, d1Tables: tables.size, untracked: [...nodes.values()].filter((n) => n.git === "untracked").length, publicFiles: [...nodes.values()].filter((n) => n.public && n.size > 0).length },
  categories: catStats,
  nodes: [...nodes.values()],
  edges,
  flags,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`asset-map: ${out.totals.nodes} nodes, ${out.totals.edges} edges, ${out.totals.flags} flags -> ${rel(OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
