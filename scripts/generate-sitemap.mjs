// Regenerates sitemap.xml (sitemap index), sitemap-pages.xml, sitemap-plants.xml,
// and worker/src/data/plants-seo-index.ts for dynamic Worker SEO injection.
// Indexable pages only: skips files with a noindex robots meta.
import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

const BASE = "https://www.plantproject.ca";
const SKIP = new Set(["header.html", "footer.html", "sidebar.html", "species.html"]);
const files = readdirSync(".").filter((f) => f.endsWith(".html") && !SKIP.has(f));

function lastmod(f) {
  try {
    const d = execSync(`git log -1 --format=%cs -- "${f}"`, { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
    if (d) return d;
  } catch {}
  try {
    return statSync(f).mtime.toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildCleanDescription(plant) {
  const common = (plant.Common_Name_Primary || "").trim();
  const latin = (plant.Latin_Name || "").trim();
  const family = (plant.Family || "").trim();
  const rawDesc = String(plant.Description_Botanical || "")
    .replace(/\s+/g, " ")
    .trim();

  let base = rawDesc;
  if (!base) {
    base = `${common} (${latin})${family ? `, a BC native plant in the ${family} family` : " — BC native plant profile"}. Explore growing conditions, ecological role, and pollinator value on West Coast Plant Project.`;
  } else if (!base.toLowerCase().includes(common.toLowerCase())) {
    base = `${common} (${latin}): ${base}`;
  }

  // Trim cleanly at sentence or word boundary between 110 and 155 chars (no trailing "...")
  if (base.length > 155) {
    const slice = base.slice(0, 155);
    const lastPeriod = slice.lastIndexOf(". ");
    if (lastPeriod >= 95) {
      base = slice.slice(0, lastPeriod + 1);
    } else {
      const lastSpace = slice.lastIndexOf(" ");
      base = `${slice.slice(0, lastSpace > 80 ? lastSpace : 150).replace(/[,;:\-\s]+$/, "")}.`;
    }
  }
  return base;
}

const today = new Date().toISOString().slice(0, 10);

// 1. Core static + Worker SSR pages -> sitemap-pages.xml
const pageUrls = [];
for (const f of files) {
  const html = readFileSync(f, "utf8");
  if (/<meta[^>]+name=["']robots["'][^>]*noindex/i.test(html)) continue;
  const loc = f === "index.html" ? `${BASE}/` : `${BASE}/${f}`;
  pageUrls.push({
    loc,
    lastmod: lastmod(f),
    pri: f === "index.html" ? 0 : f.startsWith("species-") ? 2 : 1,
  });
}
pageUrls.push({ loc: `${BASE}/pricing`, lastmod: lastmod("worker/src/views/pricing.ts") || today, pri: 1 });
pageUrls.push({ loc: `${BASE}/terms`, lastmod: lastmod("worker/src/views/legal.ts") || today, pri: 1 });
pageUrls.push({ loc: `${BASE}/contact`, lastmod: lastmod("worker/src/views/legal.ts") || today, pri: 1 });
pageUrls.sort((a, b) => a.pri - b.pri || a.loc.localeCompare(b.loc));

const pagesXml =
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  pageUrls
    .map((u) => `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join("\n") +
  `\n</urlset>\n`;
writeFileSync("sitemap-pages.xml", pagesXml);

// 2. Curated 212 BC Native Plant profiles -> sitemap-plants.xml + worker/src/data/plants-seo-index.ts
const plantsLastmod = lastmod("data/plants_bc_native.json") || today;
const plantsRaw = JSON.parse(readFileSync("data/plants_bc_native.json", "utf8"));
const plantUrls = [];
const seoIndex = {};
const seenSlugs = new Set();

for (const p of plantsRaw) {
  const slug = String(p.URL_Slug || "").trim();
  const latin = String(p.Latin_Name || "").trim();
  const common = String(p.Common_Name_Primary || latin).trim();
  if (!slug || seenSlugs.has(slug)) continue;
  seenSlugs.add(slug);

  const loc = `${BASE}/plants.html?plant=${encodeURIComponent(slug)}`;
  plantUrls.push({ loc, lastmod: plantsLastmod });
  seoIndex[slug] = {
    commonName: common,
    latinName: latin,
    family: String(p.Family || "").trim(),
    description: buildCleanDescription(p),
  };
}
plantUrls.sort((a, b) => a.loc.localeCompare(b.loc));

const plantsXml =
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  plantUrls
    .map((u) => `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join("\n") +
  `\n</urlset>\n`;
writeFileSync("sitemap-plants.xml", plantsXml);

// 3. Sitemap Index -> sitemap.xml
const latestPageDate = pageUrls.reduce((acc, u) => (u.lastmod > acc ? u.lastmod : acc), "2026-01-01");
const indexXml =
  `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  `  <sitemap><loc>${BASE}/sitemap-pages.xml</loc><lastmod>${latestPageDate}</lastmod></sitemap>\n` +
  `  <sitemap><loc>${BASE}/sitemap-plants.xml</loc><lastmod>${plantsLastmod}</lastmod></sitemap>\n` +
  `</sitemapindex>\n`;
writeFileSync("sitemap.xml", indexXml);

// 4. Build-time Worker SEO lookup for dynamic /plants.html?plant=<slug> injection
mkdirSync("worker/src/data", { recursive: true });
const tsContent =
  `// Auto-generated by scripts/generate-sitemap.mjs — do not edit manually.\n` +
  `export interface PlantSeoEntry {\n` +
  `  commonName: string;\n` +
  `  latinName: string;\n` +
  `  family: string;\n` +
  `  description: string;\n` +
  `}\n\n` +
  `export const PLANTS_SEO_INDEX: Record<string, PlantSeoEntry> = ${JSON.stringify(seoIndex, null, 2)};\n`;
writeFileSync("worker/src/data/plants-seo-index.ts", tsContent);

console.log(
  `sitemap.xml (index): ${pageUrls.length} core pages + ${plantUrls.length} BC Native Plant profiles (${pageUrls.length + plantUrls.length} total URLs)`,
);
