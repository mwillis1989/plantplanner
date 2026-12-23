import type { AppEnv } from "./auth";
import { listInventory, toPublicItem } from "./shop-inventory";

export type AdminQuickLink = {
  id: string;
  label: string;
  url: string;
  category: "Analytics" | "Operations" | "Commerce" | "Platform" | "Site";
  note: string;
};

export const QUICK_LINKS_SETTING_KEY = "admin_quick_links_v1";

export const DEFAULT_ADMIN_QUICK_LINKS: AdminQuickLink[] = [
  {
    id: "ga4",
    label: "Google Analytics (GA4)",
    url: "https://analytics.google.com/",
    category: "Analytics",
    note: "Live traffic, conversions & top plant pages",
  },
  {
    id: "gtm",
    label: "Google Tag Manager",
    url: "https://tagmanager.google.com/",
    category: "Analytics",
    note: "Container GTM-NRCV68K6",
  },
  {
    id: "gsc",
    label: "Google Search Console",
    url: "https://search.google.com/search-console?resource_id=sc-domain%3Aplantproject.ca",
    category: "Analytics",
    note: "Indexing, sitemaps & search queries",
  },
  {
    id: "sheets",
    label: "Orders & Inventory Sheet",
    url: "https://docs.google.com/spreadsheets/",
    category: "Operations",
    note: "Edit live Google Sheet backing shop inventory & orders",
  },
  {
    id: "stripe",
    label: "Stripe Dashboard",
    url: "https://dashboard.stripe.com/",
    category: "Commerce",
    note: "Pro subscriptions, invoices & payouts",
  },
  {
    id: "cloudflare",
    label: "Cloudflare Workers & D1",
    url: "https://dash.cloudflare.com/",
    category: "Platform",
    note: "Worker logs, D1 database & DNS for plantproject.ca",
  },
  {
    id: "github",
    label: "GitHub Repository",
    url: "https://github.com/mwillis1989/plantplanner",
    category: "Platform",
    note: "Source code, commits & release history",
  },
  {
    id: "shop",
    label: "Live Plant Shop",
    url: "https://www.plantproject.ca/orders.html",
    category: "Site",
    note: "Customer-facing Surrey plant orders & pre-orders",
  },
];

const VALID_CATEGORIES = new Set<AdminQuickLink["category"]>([
  "Analytics",
  "Operations",
  "Commerce",
  "Platform",
  "Site",
]);

export function sanitizeQuickLinks(input: unknown): AdminQuickLink[] {
  if (!Array.isArray(input)) return DEFAULT_ADMIN_QUICK_LINKS;
  const out: AdminQuickLink[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < input.length && out.length < 24; i++) {
    const raw = input[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") continue;
    const label = String(raw.label ?? "").trim().slice(0, 64);
    const urlRaw = String(raw.url ?? "").trim().slice(0, 500);
    if (!label || !urlRaw) continue;
    if (!/^(https?:\/\/|\/)/i.test(urlRaw)) continue;
    const rawId = String(raw.id ?? `link-${i + 1}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 40);
    const id = rawId && !seen.has(rawId) ? rawId : `link-${out.length + 1}`;
    seen.add(id);
    const catRaw = String(raw.category ?? "Site").trim() as AdminQuickLink["category"];
    const category = VALID_CATEGORIES.has(catRaw) ? catRaw : "Site";
    const note = String(raw.note ?? "").trim().slice(0, 120);
    out.push({ id, label, url: urlRaw, category, note });
  }
  return out.length > 0 ? out : DEFAULT_ADMIN_QUICK_LINKS;
}

export async function loadAdminQuickLinks(db: D1Database): Promise<AdminQuickLink[]> {
  try {
    const row = await db
      .prepare("SELECT value_json FROM admin_settings WHERE key = ? LIMIT 1")
      .bind(QUICK_LINKS_SETTING_KEY)
      .first<{ value_json: string }>();
    if (!row?.value_json) return DEFAULT_ADMIN_QUICK_LINKS;
    const parsed = JSON.parse(row.value_json);
    return sanitizeQuickLinks(parsed);
  } catch {
    return DEFAULT_ADMIN_QUICK_LINKS;
  }
}

export async function saveAdminQuickLinks(
  db: D1Database,
  links: AdminQuickLink[],
  actorEmail: string | null,
): Promise<AdminQuickLink[]> {
  const sanitized = sanitizeQuickLinks(links);
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO admin_settings (key, value_json, updated_at, updated_by)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`,
    )
    .bind(QUICK_LINKS_SETTING_KEY, JSON.stringify(sanitized), now, actorEmail)
    .run();
  return sanitized;
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      // ignore CR
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, "").trim());
  const records: Record<string, string>[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = cols[c] ?? "";
    }
    records.push(obj);
  }
  return records;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 4500): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "text/csv,text/plain,*/*" },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchAssetJson<T>(
  env: AppEnv["Bindings"],
  requestUrl: string,
  path: string,
): Promise<T | null> {
  try {
    const url = new URL(path, requestUrl);
    const res = await env.ASSETS.fetch(new Request(url.toString()));
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchAssetText(
  env: AppEnv["Bindings"],
  requestUrl: string,
  path: string,
): Promise<string | null> {
  try {
    const url = new URL(path, requestUrl);
    const res = await env.ASSETS.fetch(new Request(url.toString()));
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export type InventoryWatchItem = {
  id: string;
  name: string;
  latinName: string;
  potSize: string;
  price: string;
  qty: number;
  status: string;
  allowPreOrder: boolean;
  level: "out" | "low" | "preorder" | "ok";
};

export type PreOrderSummaryItem = {
  id: string;
  date: string;
  customer: string;
  email: string;
  city: string;
  plantName: string;
  qty: string;
  status: string;
  pending: boolean;
};

export type OrderSummaryItem = {
  date: string;
  customer: string;
  email: string;
  summary: string;
  total: string;
  status: string;
};

export type SitemapUrlEntry = {
  loc: string;
  path: string;
  lastmod: string | null;
  changefreq: string | null;
  priority: string | null;
  sourceSitemap: string;
  category: "Core & Tools" | "Guides" | "Articles & Notes" | "Plant Profiles" | "Other";
  canonicalOk: boolean;
  duplicate: boolean;
};

export type ChildSitemapSummary = {
  loc: string;
  path: string;
  lastmod: string | null;
  urlCount: number;
  byteLength: number;
  ok: boolean;
};

export type SitemapAuditResult = {
  isIndex: boolean;
  childSitemaps: ChildSitemapSummary[];
  totalUrls: number;
  uniqueUrls: number;
  duplicateCount: number;
  nonCanonicalCount: number;
  missingLastmodCount: number;
  latestLastmod: string | null;
  oldestLastmod: string | null;
  byteLength: number;
  robotsTxtHasSitemap: boolean;
  robotsTxtLine: string | null;
  categories: Record<string, number>;
  entries: SitemapUrlEntry[];
  rawXml: string;
};

function classifySitemapPath(path: string, fullLoc = ""): SitemapUrlEntry["category"] {
  if (
    path.startsWith("/plants/") ||
    path.startsWith("/species-") ||
    fullLoc.includes("/plants.html?plant=")
  ) {
    return "Plant Profiles";
  }
  if (path.startsWith("/guide-") || path.includes("guide")) return "Guides";
  if (path.startsWith("/articles") || path.startsWith("/blog") || path.startsWith("/this-week")) {
    return "Articles & Notes";
  }
  if (
    path === "/" ||
    /\/(plant-planner|plants|garden|greenhouse|calculators|bios|calendar|orders|seed-library|flora-index|latin|pricing)\.html?$/i.test(
      path,
    )
  ) {
    return "Core & Tools";
  }
  return "Other";
}

function parseUrlBlocks(
  xml: string,
  sourceSitemap: string,
  seen: Set<string>,
): SitemapUrlEntry[] {
  const urlBlocks = xml.match(/<url\b[^>]*>[\s\S]*?<\/url>/gi) ?? [];
  const entries: SitemapUrlEntry[] = [];
  for (const block of urlBlocks) {
    const locMatch = block.match(/<loc>([\s\S]*?)<\/loc>/i);
    if (!locMatch) continue;
    const loc = locMatch[1].trim();
    const lastmodMatch = block.match(/<lastmod>([\s\S]*?)<\/lastmod>/i);
    const lastmod = lastmodMatch ? lastmodMatch[1].trim() : null;
    const changefreqMatch = block.match(/<changefreq>([\s\S]*?)<\/changefreq>/i);
    const changefreq = changefreqMatch ? changefreqMatch[1].trim() : null;
    const priorityMatch = block.match(/<priority>([\s\S]*?)<\/priority>/i);
    const priority = priorityMatch ? priorityMatch[1].trim() : null;

    const canonicalOk = loc.startsWith("https://www.plantproject.ca/");
    const duplicate = seen.has(loc);
    seen.add(loc);

    let path = loc;
    try {
      const u = new URL(loc);
      path = (u.pathname || "/") + (u.search || "");
    } catch {
      path = loc;
    }
    const category = classifySitemapPath(path, loc);

    entries.push({
      loc,
      path,
      lastmod,
      changefreq,
      priority,
      sourceSitemap,
      category,
      canonicalOk,
      duplicate,
    });
  }
  return entries;
}

function summarizeSitemapEntries(
  entries: SitemapUrlEntry[],
  rawXml: string,
  byteLength: number,
  isIndex: boolean,
  childSitemaps: ChildSitemapSummary[],
): SitemapAuditResult {
  const categories: Record<string, number> = {
    "Core & Tools": 0,
    Guides: 0,
    "Articles & Notes": 0,
    "Plant Profiles": 0,
    Other: 0,
  };
  let duplicateCount = 0;
  let nonCanonicalCount = 0;
  let missingLastmodCount = 0;
  let latestLastmod: string | null = null;
  let oldestLastmod: string | null = null;
  const unique = new Set<string>();

  for (const e of entries) {
    unique.add(e.loc);
    if (e.duplicate) duplicateCount++;
    if (!e.canonicalOk) nonCanonicalCount++;
    if (!e.lastmod) {
      missingLastmodCount++;
    } else {
      if (!latestLastmod || e.lastmod > latestLastmod) latestLastmod = e.lastmod;
      if (!oldestLastmod || e.lastmod < oldestLastmod) oldestLastmod = e.lastmod;
    }
    categories[e.category] = (categories[e.category] ?? 0) + 1;
  }

  return {
    isIndex,
    childSitemaps,
    totalUrls: entries.length,
    uniqueUrls: unique.size,
    duplicateCount,
    nonCanonicalCount,
    missingLastmodCount,
    latestLastmod,
    oldestLastmod,
    byteLength,
    robotsTxtHasSitemap: false,
    robotsTxtLine: null,
    categories,
    entries,
    rawXml,
  };
}

export function parseSitemapXml(xml: string): SitemapAuditResult {
  const seen = new Set<string>();
  const entries = parseUrlBlocks(xml, "/sitemap.xml", seen);
  return summarizeSitemapEntries(entries, xml, xml.length, false, []);
}

export async function fetchSitemapAudit(
  env: AppEnv["Bindings"],
  requestUrl: string,
): Promise<SitemapAuditResult> {
  const [xmlRaw, robotsTxt] = await Promise.all([
    fetchAssetText(env, requestUrl, "/sitemap.xml"),
    fetchAssetText(env, requestUrl, "/robots.txt"),
  ]);
  const xml = xmlRaw ?? "";
  const sitemapBlocks = xml.match(/<sitemap\b[^>]*>[\s\S]*?<\/sitemap>/gi) ?? [];

  let audit: SitemapAuditResult;
  if (sitemapBlocks.length > 0) {
    const childSpecs = sitemapBlocks
      .map((block) => {
        const locMatch = block.match(/<loc>([\s\S]*?)<\/loc>/i);
        if (!locMatch) return null;
        const loc = locMatch[1].trim();
        const lastmodMatch = block.match(/<lastmod>([\s\S]*?)<\/lastmod>/i);
        const lastmod = lastmodMatch ? lastmodMatch[1].trim() : null;
        let path = loc;
        try {
          path = new URL(loc).pathname || "/";
        } catch {
          path = loc;
        }
        return { loc, path, lastmod };
      })
      .filter((x): x is { loc: string; path: string; lastmod: string | null } => Boolean(x));

    const childXmls = await Promise.all(
      childSpecs.map((spec) => fetchAssetText(env, requestUrl, spec.path)),
    );

    const seen = new Set<string>();
    const allEntries: SitemapUrlEntry[] = [];
    const childSitemaps: ChildSitemapSummary[] = [];
    let totalBytes = xml.length;

    childSpecs.forEach((spec, idx) => {
      const cXml = childXmls[idx] ?? "";
      totalBytes += cXml.length;
      const parsed = cXml ? parseUrlBlocks(cXml, spec.path, seen) : [];
      allEntries.push(...parsed);
      childSitemaps.push({
        loc: spec.loc,
        path: spec.path,
        lastmod: spec.lastmod,
        urlCount: parsed.length,
        byteLength: cXml.length,
        ok: Boolean(cXml) && parsed.length > 0,
      });
    });

    audit = summarizeSitemapEntries(allEntries, xml, totalBytes, true, childSitemaps);
  } else {
    audit = parseSitemapXml(xml);
  }

  const robotsMatch = (robotsTxt ?? "").match(/^\s*Sitemap:\s*(.+)$/im);
  if (robotsMatch) {
    audit.robotsTxtLine = robotsMatch[1].trim();
    audit.robotsTxtHasSitemap = /https:\/\/www\.plantproject\.ca\/sitemap\.xml/i.test(
      audit.robotsTxtLine,
    );
  }
  return audit;
}

const KNOWN_WORKER_ROUTES = new Set([
  "/pricing",
  "/login",
  "/signup",
  "/register",
  "/privacy",
  "/terms",
  "/contact",
  "/unsubscribe",
]);

export async function checkSitemapPaths(
  env: AppEnv["Bindings"],
  requestUrl: string,
  rawPaths: string[],
): Promise<Array<{ path: string; status: number; ok: boolean; note: string; ms: number }>> {
  const safePaths = rawPaths
    .map((p) => String(p ?? "").trim())
    .filter((p) => p.startsWith("/") && !p.startsWith("//"))
    .slice(0, 40);

  const results = await Promise.all(
    safePaths.map(async (path) => {
      const t0 = Date.now();
      if (KNOWN_WORKER_ROUTES.has(path)) {
        return { path, status: 200, ok: true, note: "Worker SSR route", ms: Date.now() - t0 };
      }
      try {
        const assetPath = path === "/" ? "/index.html" : path;
        const url = new URL(assetPath, requestUrl);
        const res = await env.ASSETS.fetch(new Request(url.toString(), { method: "HEAD" }));
        if (res.ok) {
          return { path, status: res.status, ok: true, note: "Static asset OK", ms: Date.now() - t0 };
        }
        // Fallback GET in case HEAD isn't accepted for a particular asset
        const getRes = await env.ASSETS.fetch(new Request(url.toString(), { method: "GET" }));
        return {
          path,
          status: getRes.status,
          ok: getRes.ok,
          note: getRes.ok ? "Static asset OK" : "Not found in assets",
          ms: Date.now() - t0,
        };
      } catch {
        return { path, status: 500, ok: false, note: "Fetch error", ms: Date.now() - t0 };
      }
    }),
  );

  return results;
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const exact = row[cand];
    if (exact !== undefined && exact !== null && String(exact).trim() !== "") {
      return String(exact).trim();
    }
    const lower = cand.toLowerCase();
    for (const [k, v] of entries) {
      if (k.toLowerCase() === lower && v !== undefined && v !== null && String(v).trim() !== "") {
        return String(v).trim();
      }
    }
  }
  for (const cand of candidates) {
    const lower = cand.toLowerCase();
    for (const [k, v] of entries) {
      if (
        k.toLowerCase().includes(lower) &&
        v !== undefined &&
        v !== null &&
        String(v).trim() !== ""
      ) {
        return String(v).trim();
      }
    }
  }
  return "";
}

type CuratorBucket = {
  patches?: Record<string, Record<string, unknown>>;
  added?: Record<string, unknown>[];
  deleted?: string[];
  addedColumns?: string[];
  fullReplace?: Record<string, unknown>[] | null;
};

async function loadCuratorBuckets(
  db: D1Database | undefined,
  datasetKeys: string[],
): Promise<Record<string, CuratorBucket>> {
  const out: Record<string, CuratorBucket> = {};
  if (!db || !datasetKeys.length) return out;
  try {
    const placeholders = datasetKeys.map(() => "?").join(", ");
    const res = await db
      .prepare(
        `SELECT dataset_key, bucket_json FROM curator_overrides WHERE dataset_key IN (${placeholders})`,
      )
      .bind(...datasetKeys)
      .all<{ dataset_key: string; bucket_json: string }>();
    for (const row of res.results ?? []) {
      if (!row.bucket_json) continue;
      try {
        const parsed = JSON.parse(row.bucket_json) as CuratorBucket;
        if (parsed && typeof parsed === "object") {
          out[row.dataset_key] = parsed;
        }
      } catch {
        // ignore malformed bucket
      }
    }
  } catch {
    // curator_overrides table may not exist in minimal test envs
  }
  return out;
}

function applyCuratorBucket(
  b: CuratorBucket | undefined,
  baseRecords: Record<string, unknown>[],
  idField: string,
): Record<string, unknown>[] {
  if (!b) return Array.isArray(baseRecords) ? baseRecords.slice() : [];
  const source = Array.isArray(b.fullReplace)
    ? b.fullReplace
    : Array.isArray(baseRecords)
      ? baseRecords
      : [];
  const deletedSet = new Set((b.deleted ?? []).map(String));
  const extraCols = Array.isArray(b.addedColumns) ? b.addedColumns : [];

  const out: Record<string, unknown>[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < source.length; i++) {
    const raw = source[i];
    const idVal = String(raw[idField] ?? raw.id ?? raw.name ?? `row-${i}`);
    if (deletedSet.has(idVal)) continue;
    seenIds.add(idVal);

    const rec: Record<string, unknown> = { ...raw };
    for (const c of extraCols) {
      if (!(c in rec)) rec[c] = "";
    }
    if (b.patches && b.patches[idVal]) {
      Object.assign(rec, b.patches[idVal]);
    }
    out.push(rec);
  }

  if (Array.isArray(b.added)) {
    b.added.forEach((rawAdded, idx) => {
      const idVal = String(rawAdded[idField] ?? rawAdded.id ?? rawAdded.name ?? `added-${idx}`);
      if (deletedSet.has(idVal) || seenIds.has(idVal)) return;
      const rec: Record<string, unknown> = { ...rawAdded };
      for (const c of extraCols) {
        if (!(c in rec)) rec[c] = "";
      }
      if (b.patches && b.patches[idVal]) {
        Object.assign(rec, b.patches[idVal]);
      }
      out.push(rec);
    });
  }

  return out;
}

function mergeCatalogByPlantId(
  localList: Record<string, unknown>[],
  remoteList: Record<string, unknown>[],
): Record<string, unknown>[] {
  const map = new Map<string, Record<string, unknown>>();
  (localList ?? []).forEach((item, idx) => {
    const k = String(item.Plant_ID ?? item.Item_ID ?? item.ID ?? `LOC-${idx}`).trim();
    map.set(k, item);
  });
  (remoteList ?? []).forEach((item, idx) => {
    const k = String(item.Plant_ID ?? item.Item_ID ?? item.ID ?? `REM-${idx}`).trim();
    const prev = map.get(k);
    if (prev) {
      const nonBlank: Record<string, unknown> = {};
      for (const [field, v] of Object.entries(item)) {
        if (v !== undefined && v !== null && String(v).trim() !== "") {
          nonBlank[field] = v;
        }
      }
      map.set(k, { ...prev, ...nonBlank });
    } else {
      map.set(k, item);
    }
  });
  return Array.from(map.values());
}

/**
 * Legacy stock (pre-D1): static JSON merged with the published Google Sheet CSV, then curator
 * `orders_catalog` overrides. Used once to seed D1 `shop_inventory` and as a fallback if D1 is empty.
 */
export async function loadLegacyInventoryRows(
  env: AppEnv["Bindings"],
  requestUrl: string,
): Promise<{ rows: Record<string, unknown>[]; source: "google-sheet" | "static-json" }> {
  const cfg =
    (await fetchAssetJson<{ inventorySheetCsv?: string }>(env, requestUrl, "/data/orders_config.json")) ?? {};
  const [csvText, staticInv, buckets] = await Promise.all([
    cfg.inventorySheetCsv ? fetchTextWithTimeout(cfg.inventorySheetCsv) : Promise.resolve(null),
    fetchAssetJson<Record<string, unknown>[]>(env, requestUrl, "/data/orders_inventory.json"),
    loadCuratorBuckets(env.DB, ["orders_catalog"]),
  ]);
  let rows: Record<string, unknown>[] = Array.isArray(staticInv) ? staticInv : [];
  let source: "google-sheet" | "static-json" = "static-json";
  if (csvText) {
    const parsed = parseCsv(csvText);
    if (parsed.length > 0) {
      rows = rows.length > 0 ? mergeCatalogByPlantId(rows, parsed) : parsed;
      source = "google-sheet";
    }
  }
  rows = applyCuratorBucket(buckets.orders_catalog, rows, "Plant_ID");
  return { rows, source };
}

export async function fetchAdminOpsSummary(
  env: AppEnv["Bindings"],
  requestUrl: string,
) {
  const ordersCfg =
    (await fetchAssetJson<{
      ordersSheetCsv?: string;
      inventorySheetCsv?: string;
      notifyEmail?: string;
    }>(env, requestUrl, "/data/orders_config.json")) ?? {};

  const [invCsvText, ordersCsvText, staticInv, staticPreorders, sitemapAudit, curatorBuckets] =
    await Promise.all([
      ordersCfg.inventorySheetCsv
        ? fetchTextWithTimeout(ordersCfg.inventorySheetCsv)
        : Promise.resolve(null),
      ordersCfg.ordersSheetCsv
        ? fetchTextWithTimeout(ordersCfg.ordersSheetCsv)
        : Promise.resolve(null),
      fetchAssetJson<Record<string, unknown>[]>(
        env,
        requestUrl,
        "/data/orders_inventory.json",
      ),
      fetchAssetJson<Record<string, unknown>[]>(
        env,
        requestUrl,
        "/data/preorders_base.json",
      ),
      fetchSitemapAudit(env, requestUrl),
      loadCuratorBuckets(env.DB, ["orders_catalog", "preorders_log", "orders_log"]),
    ]);

  let invSource: "d1" | "google-sheet" | "static-json" = "static-json";
  let invRows: Record<string, unknown>[] = Array.isArray(staticInv) ? staticInv : [];
  let invOverridesApplied = false;
  const d1Rows = env.DB ? await listInventory(env.DB).catch(() => []) : [];
  if (d1Rows.length > 0) {
    invRows = d1Rows.map((r) => toPublicItem(r) as unknown as Record<string, unknown>);
    invSource = "d1";
  } else {
    if (invCsvText) {
      const parsed = parseCsv(invCsvText);
      if (parsed.length > 0) {
        invRows = invRows.length > 0 ? mergeCatalogByPlantId(invRows, parsed) : parsed;
        invSource = "google-sheet";
      }
    }
    invOverridesApplied = Boolean(curatorBuckets.orders_catalog);
    invRows = applyCuratorBucket(curatorBuckets.orders_catalog, invRows, "Plant_ID");
  }

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let preorderOpenCount = 0;
  const watchlist: InventoryWatchItem[] = [];

  for (const row of invRows) {
    const id = pickField(row, ["Plant_ID", "SKU", "ID"]);
    const name = pickField(row, ["Plant_Name", "Name", "Common_Name"]);
    if (!name && !id) continue;
    const latinName = pickField(row, ["Latin_Name", "Scientific_Name"]);
    const potSize = pickField(row, ["Pot_Size_Format", "Pot_Size", "Size"]);
    const price = pickField(row, ["Price_CAD", "Price"]);
    const qtyRaw = pickField(row, ["Available_Qty", "Qty", "Quantity", "Stock"]);
    const qty = qtyRaw !== "" && Number.isFinite(Number(qtyRaw)) ? Number(qtyRaw) : 0;
    const status = pickField(row, ["Availability_Status", "Status"]) || (qty > 0 ? "In Stock" : "Out of Stock");
    const allowPreOrder = /^(yes|true|1|y)$/i.test(
      pickField(row, ["Allow_PreOrder", "PreOrder"]),
    );

    const statusLower = status.toLowerCase();
    const isPreOrderStatus = statusLower.includes("pre-order") || statusLower.includes("preorder");
    const isOut =
      qty <= 0 ||
      statusLower.includes("out of stock") ||
      statusLower.includes("not in stock") ||
      statusLower.includes("sold out");

    if (allowPreOrder || isPreOrderStatus) preorderOpenCount++;

    let level: InventoryWatchItem["level"] = "ok";
    if (isOut) {
      outOfStockCount++;
      level = allowPreOrder || isPreOrderStatus ? "preorder" : "out";
    } else if (qty <= 3) {
      inStockCount++;
      lowStockCount++;
      level = "low";
    } else {
      inStockCount++;
      level = "ok";
    }

    watchlist.push({
      id: id || name,
      name: name || id,
      latinName,
      potSize,
      price,
      qty,
      status,
      allowPreOrder,
      level,
    });
  }

  const levelRank: Record<InventoryWatchItem["level"], number> = {
    out: 0,
    low: 1,
    preorder: 2,
    ok: 3,
  };
  watchlist.sort((a, b) => levelRank[a.level] - levelRank[b.level] || a.qty - b.qty);

  // Pre-orders (static base + D1 curator overrides)
  const preBase = Array.isArray(staticPreorders) ? staticPreorders : [];
  const preRows = applyCuratorBucket(curatorBuckets.preorders_log, preBase, "PreOrder_ID");
  let pendingPreorderCount = 0;
  const preorderItems: PreOrderSummaryItem[] = preRows
    .map((row) => {
      const status = pickField(row, ["Status"]) || "Pending";
      const pending = !/^(notified|fulfilled|completed|cancelled|closed)/i.test(status);
      if (pending) pendingPreorderCount++;
      const first = pickField(row, ["First_Name"]);
      const last = pickField(row, ["Last_Name"]);
      return {
        id: pickField(row, ["PreOrder_ID", "ID"]),
        date: pickField(row, ["Date_Registered", "Date"]),
        customer: [first, last].filter(Boolean).join(" ") || pickField(row, ["Name", "Customer"]) || "Customer",
        email: pickField(row, ["Email"]),
        city: pickField(row, ["City"]),
        plantName: pickField(row, ["Plant_Name", "Plant"]),
        qty: pickField(row, ["Qty_Needed", "Qty"]) || "1",
        status,
        pending,
      };
    })
    .reverse()
    .slice(0, 15);

  // Live Orders Sheet (+ D1 curator overrides)
  let ordersSource: "google-sheet" | "curator" | "unavailable" = "unavailable";
  let orderItems: OrderSummaryItem[] = [];
  let totalOrdersCount = 0;
  let recentOrders7d = 0;
  const parsedOrdersBase: Record<string, unknown>[] = ordersCsvText ? parseCsv(ordersCsvText) : [];
  if (ordersCsvText) {
    ordersSource = "google-sheet";
  } else if (curatorBuckets.orders_log) {
    ordersSource = "curator";
  }
  const mergedOrders = applyCuratorBucket(curatorBuckets.orders_log, parsedOrdersBase, "Order_ID");
  if (ordersSource !== "unavailable") {
    totalOrdersCount = mergedOrders.length;
    const sevenDaysAgo = Date.now() - 7 * 86400 * 1000;
    const normalized = mergedOrders.map((row) => {
      const date = pickField(row, ["Order_Date", "Timestamp", "Date", "Created"]);
      const parsedTs = Date.parse(date);
      if (!Number.isNaN(parsedTs) && parsedTs >= sevenDaysAgo) {
        recentOrders7d++;
      }
      const customer =
        pickField(row, ["Customer_Name", "Full_Name", "Name", "Buyer"]) ||
        [pickField(row, ["First_Name"]), pickField(row, ["Last_Name"])]
          .filter(Boolean)
          .join(" ") ||
        "Order";
      const itemSummary = pickField(row, ["Items", "Order_Summary", "Item_Name", "Plant_Name", "Products", "Details"]);
      const qtyStr = pickField(row, ["Qty", "Quantity"]);
      const summary = itemSummary && qtyStr && !itemSummary.includes("×") ? `${itemSummary} × ${qtyStr}` : itemSummary;
      return {
        date: date.slice(0, 19),
        customer,
        email: pickField(row, ["Email", "Customer_Email", "Contact"]),
        summary,
        total: pickField(row, ["Total_CAD", "Total", "Order_Total", "Subtotal", "Amount", "Price"]),
        status: pickField(row, ["Status", "Order_Status", "Payment_Status"]) || "Logged",
      };
    });
    orderItems = normalized.reverse().slice(0, 15);
  }

  return {
    fetchedAt: new Date().toISOString(),
    inventory: {
      source: invSource,
      hasOverrides: invOverridesApplied,
      totalSkus: watchlist.length,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      preorderOpenCount,
      watchlist: watchlist.slice(0, 25),
    },
    preorders: {
      totalCount: preRows.length,
      pendingCount: pendingPreorderCount,
      items: preorderItems,
    },
    orders: {
      source: ordersSource,
      hasOverrides: Boolean(curatorBuckets.orders_log),
      totalCount: totalOrdersCount,
      recentCount7d: recentOrders7d,
      items: orderItems,
    },
    sitemap: {
      totalUrls: sitemapAudit.totalUrls,
      latestLastmod: sitemapAudit.latestLastmod,
      duplicateCount: sitemapAudit.duplicateCount,
      nonCanonicalCount: sitemapAudit.nonCanonicalCount,
    },
    notifyEmail: ordersCfg.notifyEmail ?? "willismdr@gmail.com",
  };
}
