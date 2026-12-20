import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";

type SearchRow = [
  string, // 0: commonName
  string, // 1: latinName
  string, // 2: family
  string, // 3: plantType
  string, // 4: lightTags
  number, // 5: spreadCm
  number, // 6: heightCm
  string, // 7: src ("bc" | "sp" | "var")
];

interface CachedSearchIndex {
  total: number;
  rows: SearchRow[];
}

let cachedIndex: CachedSearchIndex | null = null;
let loadPromise: Promise<CachedSearchIndex | null> | null = null;

async function getSearchIndex(assets: Fetcher, origin: string): Promise<CachedSearchIndex | null> {
  if (cachedIndex) return cachedIndex;
  if (!loadPromise) {
    loadPromise = assets
      .fetch(new Request(new URL("/data/plants_search_index.json", origin).toString()))
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as CachedSearchIndex;
        if (data && Array.isArray(data.rows)) {
          cachedIndex = data;
          return cachedIndex;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        loadPromise = null;
      });
  }
  return loadPromise;
}

function deriveDefaults(row: SearchRow) {
  const [common, latin, family, plantType, lightTags, spreadCm, heightCm, src] = row;
  const lt = lightTags.toLowerCase();
  const pt = plantType.toLowerCase();
  const isFullSun = /full sun/.test(lt) && !/full shade/.test(lt);
  const isShade = /full shade|deep shade/.test(lt) && !/full sun/.test(lt);
  const isTree = /tree/.test(pt);
  const isShrub = /shrub/.test(pt);
  const isAnnual = /annual/.test(pt);

  const spacingCm =
    spreadCm > 0
      ? Math.max(15, Math.min(300, Math.round(spreadCm * 0.75)))
      : isTree
        ? 250
        : isShrub
          ? 100
          : isAnnual
            ? 30
            : 45;

  return {
    commonName: common || latin,
    latinName: latin,
    family: family || "Ornamental / Flora",
    plantType: plantType || (src === "bc" ? "BC Flora" : "Horticultural"),
    lightTags: lightTags || "Full Sun; Partial Sun",
    spreadCm: spreadCm || spacingCm,
    heightCm: heightCm || (isTree ? 500 : isShrub ? 150 : 60),
    spacingCm,
    source: src,
    // Greenhouse / climate defaults
    targetDliMin: isFullSun ? 14 : isShade ? 6 : 10,
    targetDliMax: isFullSun ? 22 : isShade ? 12 : 16,
    tempDayC: isAnnual ? 21 : 18,
    tempNightC: isAnnual ? 14 : 11,
  };
}

export const plantsRoutes = new Hono<AppEnv>();

plantsRoutes.get("/api/plants/search", async (c) => {
  const rawQ = String(c.req.query("q") || "").trim();
  const limitRaw = Number(c.req.query("limit") || 20);
  const limit = Math.max(1, Math.min(50, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 20));

  if (rawQ.length < 2) {
    return c.json({ query: rawQ, total: 0, results: [] });
  }

  const origin = new URL(c.req.url).origin;
  const idx = await getSearchIndex(c.env.ASSETS, origin);
  if (!idx) {
    return c.json({ error: "Plant search index unavailable" }, 503);
  }

  const normSearch = (s: string) =>
    s
      .toLowerCase()
      .replace(/×/g, "x")
      .replace(/['‘’‚‛"“”„‟`´]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const q = normSearch(rawQ);
  const prefixMatches: SearchRow[] = [];
  const subMatches: SearchRow[] = [];

  for (let i = 0; i < idx.rows.length; i++) {
    const row = idx.rows[i];
    const cLow = normSearch(row[0]);
    const lLow = normSearch(row[1]);
    if (cLow.startsWith(q) || lLow.startsWith(q)) {
      prefixMatches.push(row);
      if (prefixMatches.length >= limit) break;
    } else if (subMatches.length < limit && (cLow.includes(q) || lLow.includes(q))) {
      subMatches.push(row);
    }
  }

  const combined = prefixMatches.concat(subMatches).slice(0, limit);
  return c.json(
    {
      query: rawQ,
      catalogTotal: idx.total,
      results: combined.map(deriveDefaults),
    },
    200,
    {
      "Cache-Control": "public, max-age=300",
    },
  );
});

/**
 * GET /api/plants/browse?page=1&limit=48&scope=all|bc&q=
 * Fast edge-paginated plants endpoint (~8 KB/page) backed by cached plants_search_index.json.
 */
plantsRoutes.get("/api/plants/browse", async (c) => {
  const origin = new URL(c.req.url).origin;
  const idx = await getSearchIndex(c.env.ASSETS, origin);
  if (!idx) {
    return c.json({ error: "Plant search index unavailable" }, 503);
  }

  const page = Math.max(1, Number.parseInt(c.req.query("page") || "1", 10) || 1);
  const limit = Math.min(60, Math.max(1, Number.parseInt(c.req.query("limit") || "48", 10) || 48));
  const scope = (c.req.query("scope") || "all").trim().toLowerCase();
  const q = (c.req.query("q") || "").trim().toLowerCase();

  let rows = idx.rows;
  if (scope === "bc") {
    rows = rows.filter((r) => String((r as unknown as string[])[8] || "").toLowerCase() === "native");
  }
  if (q) {
    rows = rows.filter(
      (r) =>
        r[0].toLowerCase().includes(q) ||
        r[1].toLowerCase().includes(q) ||
        r[2].toLowerCase().includes(q),
    );
  }

  const total = rows.length;
  const offset = (page - 1) * limit;
  const slice = rows.slice(offset, offset + limit);

  return c.json(
    {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + slice.length < total,
      items: slice,
    },
    200,
    { "Cache-Control": "public, max-age=300" },
  );
});
