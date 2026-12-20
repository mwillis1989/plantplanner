#!/usr/bin/env node
/**
 * Two-way sync between:
 *   1. Live D1 `curator_overrides` (dataset_key = 'site_copy') -> local *.html, header.html, worker/src/views/layout.ts
 *   2. Local top-level *.html + header.html -> data/site_pages_base.json (base rows for Curator Data Studio)
 *
 * Usage:
 *   node scripts/sync-site-copy.mjs               # Pull live D1 overrides into HTML, then regenerate site_pages_base.json
 *   node scripts/sync-site-copy.mjs --extract-only # Only regenerate data/site_pages_base.json from local HTML
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const EXTRACT_ONLY = process.argv.includes("--extract-only");

const EXCLUDED_FILES = new Set(["header.html", "footer.html", "sidebar.html"]);

function normalizePath(raw) {
  const cleaned = String(raw || "/").split("?")[0].split("#")[0].trim();
  if (!cleaned || cleaned === "/" || cleaned === "/index.html" || cleaned === "index.html") {
    return "/";
  }
  const withSlash = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  return withSlash.length > 1 && withSlash.endsWith("/") ? withSlash.slice(0, -1) : withSlash;
}

function pathToFilename(normPath) {
  if (normPath === "/") return "index.html";
  return normPath.replace(/^\/+/, "");
}

function decodeEntities(str) {
  if (!str) return "";
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&rsquo;/g, "’")
    .replace(/&lsquo;/g, "‘")
    .replace(/&rdquo;/g, "”")
    .replace(/&ldquo;/g, "“")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function escapeHtmlText(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttr(str) {
  return escapeHtmlText(str).replace(/"/g, "&quot;");
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function extractNavLabelsFromHeader(headerHtml) {
  const map = new Map();
  const order = [];
  const anchorRe = /<a\b([^>]*)href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(headerHtml)) !== null) {
    const attrs = `${m[1]} ${m[3]}`;
    const rawHref = m[2];
    const inner = m[4];
    if (!rawHref.startsWith("/")) continue;
    if (/class="[^"]*(?:gh-brand|wcpp-brand|wcpp-signin-link|cta-button)/.test(attrs)) continue;
    const norm = normalizePath(rawHref);
    if (map.has(norm)) continue;
    // Prefer first <span> text if present (dropdown links have <span>Label</span><span>→</span>)
    const spanMatch = inner.match(/<span[^>]*>([\s\S]*?)<\/span>/i);
    const label = stripTags(spanMatch ? spanMatch[1] : inner).replace(/[→\u2192]+$/, "").trim();
    if (label) {
      map.set(norm, label);
      order.push(norm);
    }
  }
  return { map, order };
}

function extractPageMetadata(html) {
  // 1. <title>
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";

  // 2. <meta name="description" content="...">
  let metaDescription = "";
  const metaMatch1 = html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i);
  const metaMatch2 = html.match(/<meta\b[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i);
  if (metaMatch1) metaDescription = decodeEntities(metaMatch1[1]).replace(/\s+/g, " ").trim();
  else if (metaMatch2) metaDescription = decodeEntities(metaMatch2[1]).replace(/\s+/g, " ").trim();

  // 3. Primary <h1>
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const h1 = h1Match ? stripTags(h1Match[1]) : "";

  // 4. Primary subtitle
  let subtitle = "";
  const subClassRe =
    /<(p|div)\b[^>]*class="[^"]*\b(?:hero-sub|page-subtitle|fe-subtitle|wcpp-studio-header-sub|guide-subtitle)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/i;
  const subClassMatch = html.match(subClassRe);
  if (subClassMatch) {
    subtitle = stripTags(subClassMatch[2]);
  } else if (h1Match) {
    const afterH1 = html.slice(h1Match.index + h1Match[0].length, h1Match.index + h1Match[0].length + 600);
    const nextPMatch = afterH1.match(/^\s*<p\b[^>]*>([\s\S]*?)<\/p>/i);
    if (nextPMatch) {
      subtitle = stripTags(nextPMatch[1]);
    }
  }

  return { title, h1, subtitle, metaDescription };
}

function updateNavLabelInFile(filePath, normPath, newLabel) {
  if (!fs.existsSync(filePath)) return false;
  let content = fs.readFileSync(filePath, "utf8");
  const escaped = escapeHtmlText(newLabel);
  let changed = false;

  const updated = content.replace(
    /<a\b([^>]*)href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/gi,
    (full, pre, rawHref, post, inner) => {
      if (!rawHref.startsWith("/")) return full;
      const attrs = `${pre} ${post}`;
      if (/class="[^"]*(?:gh-brand|wcpp-brand|wcpp-signin-link|cta-button)/.test(attrs)) return full;
      if (normalizePath(rawHref) !== normPath) return full;

      // Dropdown link pattern: <span>Label</span><span>→</span>
      if (/^\s*<span[^>]*>[\s\S]*?<\/span>\s*<span[^>]*>[\s\S]*?<\/span>\s*$/i.test(inner)) {
        const nextInner = inner.replace(/(<span[^>]*>)([\s\S]*?)(<\/span>)/i, `$1${escaped}$3`);
        if (nextInner !== inner) {
          changed = true;
          return `<a${pre}href="${rawHref}"${post}>${nextInner}</a>`;
        }
        return full;
      }

      // Plain text link (no child tags)
      if (!/<[a-z]/i.test(inner)) {
        if (stripTags(inner) !== newLabel) {
          changed = true;
          return `<a${pre}href="${rawHref}"${post}>${escaped}</a>`;
        }
      }
      return full;
    },
  );

  if (changed) {
    fs.writeFileSync(filePath, updated, "utf8");
  }
  return changed;
}

function bakeOverridesIntoHtml(patches) {
  let htmlFilesUpdated = 0;
  let navFilesUpdated = 0;
  const headerPath = path.join(ROOT, "header.html");
  const layoutPath = path.join(ROOT, "worker/src/views/layout.ts");

  for (const [rawKey, rawPatch] of Object.entries(patches || {})) {
    if (!rawPatch || typeof rawPatch !== "object") continue;
    const normPath = normalizePath(rawKey);
    const title = typeof rawPatch.title === "string" ? rawPatch.title.trim() : "";
    const metaDescription =
      typeof rawPatch.metaDescription === "string" ? rawPatch.metaDescription.trim() : "";
    const h1 = typeof rawPatch.h1 === "string" ? rawPatch.h1.trim() : "";
    const subtitle = typeof rawPatch.subtitle === "string" ? rawPatch.subtitle.trim() : "";
    const navLabel = typeof rawPatch.navLabel === "string" ? rawPatch.navLabel.trim() : "";

    if (navLabel) {
      if (updateNavLabelInFile(headerPath, normPath, navLabel)) navFilesUpdated++;
      if (updateNavLabelInFile(layoutPath, normPath, navLabel)) navFilesUpdated++;
    }

    const filename = pathToFilename(normPath);
    if (!filename.endsWith(".html") || EXCLUDED_FILES.has(filename)) continue;
    const filePath = path.join(ROOT, filename);
    if (!fs.existsSync(filePath)) continue;

    let html = fs.readFileSync(filePath, "utf8");
    let changed = false;

    if (title) {
      const next = html.replace(/(<title[^>]*>)([\s\S]*?)(<\/title>)/i, (m, open, cur, close) => {
        if (stripTags(cur) === title) return m;
        changed = true;
        return `${open}${escapeHtmlText(title)}${close}`;
      });
      html = next;
    }

    if (metaDescription) {
      let replacedMeta = false;
      html = html.replace(
        /(<meta\b[^>]*name=["']description["'][^>]*content=["'])([\s\S]*?)(["'][^>]*>)/i,
        (m, pre, cur, post) => {
          replacedMeta = true;
          if (decodeEntities(cur).trim() === metaDescription) return m;
          changed = true;
          return `${pre}${escapeHtmlAttr(metaDescription)}${post}`;
        },
      );
      if (!replacedMeta) {
        html = html.replace(
          /(<meta\b[^>]*content=["'])([\s\S]*?)(["'][^>]*name=["']description["'][^>]*>)/i,
          (m, pre, cur, post) => {
            if (decodeEntities(cur).trim() === metaDescription) return m;
            changed = true;
            return `${pre}${escapeHtmlAttr(metaDescription)}${post}`;
          },
        );
      }
    }

    if (h1) {
      html = html.replace(/(<h1\b[^>]*>)([\s\S]*?)(<\/h1>)/i, (m, open, cur, close) => {
        if (stripTags(cur) === h1) return m;
        // Preserve leading <svg> icon if present
        const svgMatch = cur.match(/^(\s*<svg[\s\S]*?<\/svg>\s*)/i);
        changed = true;
        return `${open}${svgMatch ? svgMatch[1] : ""}${escapeHtmlText(h1)}${close}`;
      });
    }

    if (subtitle) {
      let replacedSub = false;
      html = html.replace(
        /(<(?:p|div)\b[^>]*class="[^"]*\b(?:hero-sub|page-subtitle|fe-subtitle|wcpp-studio-header-sub|guide-subtitle)\b[^"]*"[^>]*>)([\s\S]*?)(<\/(?:p|div)>)/i,
        (m, open, cur, close) => {
          replacedSub = true;
          if (stripTags(cur) === subtitle) return m;
          changed = true;
          return `${open}${escapeHtmlText(subtitle)}${close}`;
        },
      );
      if (!replacedSub) {
        html = html.replace(
          /(<h1\b[^>]*>[\s\S]*?<\/h1>\s*<p\b[^>]*>)([\s\S]*?)(<\/p>)/i,
          (m, open, cur, close) => {
            if (stripTags(cur) === subtitle) return m;
            changed = true;
            return `${open}${escapeHtmlText(subtitle)}${close}`;
          },
        );
      }
    }

    if (changed) {
      fs.writeFileSync(filePath, html, "utf8");
      htmlFilesUpdated++;
      console.log(`  Baked D1 site_copy edits into ${filename}`);
    }
  }

  return { htmlFilesUpdated, navFilesUpdated };
}

function fetchLiveSiteCopyFromD1() {
  try {
    const out = execFileSync(
      "npx",
      [
        "wrangler",
        "d1",
        "execute",
        "plantproject-db",
        "--remote",
        "--json",
        "--command",
        "SELECT bucket_json FROM curator_overrides WHERE dataset_key = 'site_copy' LIMIT 1;",
      ],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    const parsed = JSON.parse(out);
    const rows = Array.isArray(parsed) && parsed[0]?.results ? parsed[0].results : [];
    if (!rows.length || !rows[0].bucket_json) return null;
    const bucket = JSON.parse(rows[0].bucket_json);
    return bucket && typeof bucket === "object" && bucket.patches ? bucket.patches : null;
  } catch (err) {
    console.warn(
      `[sync-site-copy] Skipping remote D1 pull (${err?.message?.split("\n")[0] || "unavailable"}). Proceeding with local HTML extraction.`,
    );
    return null;
  }
}

function main() {
  if (!EXTRACT_ONLY) {
    const patches = fetchLiveSiteCopyFromD1();
    if (patches && Object.keys(patches).length > 0) {
      const { htmlFilesUpdated, navFilesUpdated } = bakeOverridesIntoHtml(patches);
      console.log(
        `[sync-site-copy] Pulled ${Object.keys(patches).length} D1 patch(es): updated ${htmlFilesUpdated} HTML file(s), ${navFilesUpdated} nav reference(s).`,
      );
    } else {
      console.log("[sync-site-copy] No remote D1 site_copy patches to bake.");
    }
  }

  const headerHtml = fs.existsSync(path.join(ROOT, "header.html"))
    ? fs.readFileSync(path.join(ROOT, "header.html"), "utf8")
    : "";
  const { map: navMap, order: navOrder } = extractNavLabelsFromHeader(headerHtml);

  const htmlFiles = fs
    .readdirSync(ROOT)
    .filter(
      (f) =>
        f.endsWith(".html") &&
        !EXCLUDED_FILES.has(f) &&
        !f.startsWith("species-"),
    );

  const records = htmlFiles.map((file) => {
    const normPath = file === "index.html" ? "/" : `/${file}`;
    const html = fs.readFileSync(path.join(ROOT, file), "utf8");
    const meta = extractPageMetadata(html);
    return {
      Path: normPath,
      navLabel: navMap.get(normPath) || "",
      title: meta.title,
      h1: meta.h1,
      subtitle: meta.subtitle,
      metaDescription: meta.metaDescription,
    };
  });

  // Sort: "/" first, then curated header.html nav order, then alphabetical
  const orderIdx = new Map(navOrder.map((p, i) => [p, i + 1]));
  records.sort((a, b) => {
    if (a.Path === "/") return -1;
    if (b.Path === "/") return 1;
    const ia = orderIdx.get(a.Path) ?? 9999;
    const ib = orderIdx.get(b.Path) ?? 9999;
    if (ia !== ib) return ia - ib;
    return a.Path.localeCompare(b.Path);
  });

  const outPath = path.join(ROOT, "data/site_pages_base.json");
  fs.writeFileSync(outPath, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  console.log(`[sync-site-copy] Wrote ${records.length} page records to data/site_pages_base.json.`);
}

main();
