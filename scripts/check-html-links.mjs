import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(["node_modules", ".wrangler", ".git", "dist"]);
const ATTR_RE = /\b(?:href|src|action|data-[a-z-]+)=\\"/i;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(ROOT);
const failures = [];

for (const file of files) {
  const raw = fs.readFileSync(file, "utf8");
  const stripped = raw.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  if (ATTR_RE.test(stripped)) {
    const matches = stripped.match(new RegExp(ATTR_RE.source, "gi")) || [];
    failures.push(`${path.relative(ROOT, file)} (${matches.length} escaped attribute${matches.length === 1 ? "" : "s"})`);
  }
}

if (failures.length > 0) {
  console.error("ERROR: Found backslash-escaped HTML attributes (e.g. href=\\\"...\\\"):");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log(`OK: Checked ${files.length} HTML files — 0 backslash-escaped attributes found.`);
