import type { AppEnv } from "./auth";
import {
  listInventory,
  matchLatinsInShop,
  matchPlantInShop,
  speciesKey,
  toShopMatch,
  type ShopMatch,
} from "./shop-inventory";
import {
  buildCareCalendarEvents,
  type CalendarEvent,
  type CareSnapshot,
} from "./care-calendar";
import type { InsectIdentificationResult } from "../types/identify";

let careIndexCache: Record<string, CareSnapshot> | null = null;
let hostIndexCache: Record<string, string[]> | null = null;

async function fetchAssetJson<T>(
  env: AppEnv["Bindings"],
  requestUrl: string,
  path: string,
): Promise<T | null> {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, requestUrl).toString()));
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function getCareIndex(
  env: AppEnv["Bindings"],
  requestUrl: string,
): Promise<Record<string, CareSnapshot>> {
  if (careIndexCache) return careIndexCache;
  const loaded = await fetchAssetJson<Record<string, CareSnapshot>>(
    env,
    requestUrl,
    "/data/identify_care_index.json",
  );
  if (loaded && Object.keys(loaded).length > 0) {
    careIndexCache = loaded;
    return loaded;
  }
  return {};
}

export async function getHostIndex(
  env: AppEnv["Bindings"],
  requestUrl: string,
): Promise<Record<string, string[]>> {
  if (hostIndexCache) return hostIndexCache;
  const loaded = await fetchAssetJson<Record<string, string[]>>(
    env,
    requestUrl,
    "/data/identify_host_index.json",
  );
  if (loaded && Object.keys(loaded).length > 0) {
    hostIndexCache = loaded;
    return loaded;
  }
  return {};
}

export interface IdentifyShopMatches {
  inStock: ShopMatch[];
  comingSoon: ShopMatch[];
  matchType: "species" | "genus" | "host" | "role" | "none";
}

export interface IdentifyExtras {
  shopMatches: IdentifyShopMatches;
  care: CareSnapshot | null;
  calendar: CalendarEvent[];
  plantProfileUrl: string | null;
  propagation: Array<{ method: string; notes: string }> | null;
}

function getMondayUtc(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Record an anonymous species scan count (no user_id, no photo) for nursery demand planning. */
export async function recordSpeciesDemand(
  db: D1Database,
  scientificName: string,
  subjectType: string,
  commonName?: string,
): Promise<void> {
  const key = speciesKey(scientificName);
  if (!key || key === "unknown") return;
  const weekStart = getMondayUtc();
  try {
    await db
      .prepare(
        `INSERT INTO species_demand (latin_key, subject_type, common_name, week_start, scan_count)
         VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(latin_key, subject_type, week_start)
         DO UPDATE SET scan_count = scan_count + 1,
                       common_name = COALESCE(excluded.common_name, species_demand.common_name)`,
      )
      .bind(key, subjectType, (commonName || "").slice(0, 120) || null, weekStart)
      .run();
  } catch {
    // Non-fatal if migration hasn't run in a test DB
  }
}

export async function enrichIdentification(params: {
  env: AppEnv["Bindings"];
  requestUrl: string;
  subjectType: "insect" | "plant";
  result: InsectIdentificationResult;
}): Promise<IdentifyExtras> {
  const { env, requestUrl, subjectType, result } = params;
  const sci = result.identification?.scientific_name || "";
  const common = result.identification?.common_name || "";
  const sKey = speciesKey(sci);

  const emptyShop: IdentifyShopMatches = { inStock: [], comingSoon: [], matchType: "none" };
  if (!result.is_arthropod || !sKey || sKey === "unknown") {
    return { shopMatches: emptyShop, care: null, calendar: [], plantProfileUrl: null, propagation: null };
  }

  let care: CareSnapshot | null = null;
  let calendar: CalendarEvent[] = [];
  let plantProfileUrl: string | null = null;
  let propagation: Array<{ method: string; notes: string }> | null = null;
  let shopMatches: IdentifyShopMatches = emptyShop;

  if (subjectType === "plant") {
    const careIdx = await getCareIndex(env, requestUrl);
    care = careIdx[sKey] ?? null;
    if (care?.slug) {
      plantProfileUrl = `/plants.html?plant=${encodeURIComponent(care.slug)}`;
    }
    calendar = buildCareCalendarEvents({ commonName: common, scientificName: sci, care });

    try {
      const m = await matchPlantInShop(env.DB, sci);
      const all = m.rows.map(toShopMatch);
      shopMatches = {
        inStock: all.filter((x) => x.inStock),
        comingSoon: all.filter((x) => !x.inStock),
        matchType: m.matchType,
      };
    } catch {
      shopMatches = emptyShop;
    }

    // Optional propagation protocol from D1 (migration 0018)
    try {
      const propRow = await env.DB.prepare(
        `SELECT propagation_method, notes FROM propagation_protocols
         WHERE lower(scientific_name) = lower(?) LIMIT 3`,
      )
        .bind(sci)
        .all<{ propagation_method: string | null; notes: string | null }>();
      if (propRow.results?.length) {
        propagation = propRow.results
          .filter((r) => r.propagation_method || r.notes)
          .map((r) => ({ method: r.propagation_method || "Propagation", notes: r.notes || "" }));
      }
    } catch {
      propagation = null;
    }
  } else {
    // Insect: match host plants first, then fallback by ecological_role (pollinator/predator -> nectar plants)
    try {
      const hostIdx = await getHostIndex(env, requestUrl);
      const hosts = hostIdx[sKey] ?? [];
      if (hosts.length) {
        const matched = await matchLatinsInShop(env.DB, hosts);
        if (matched.length) {
          const all = matched.map(toShopMatch);
          shopMatches = {
            inStock: all.filter((x) => x.inStock),
            comingSoon: all.filter((x) => !x.inStock),
            matchType: "host",
          };
        }
      }
      if (shopMatches.matchType === "none") {
        const role = result.curiosity_card?.ecological_role;
        if (role === "pollinator" || role === "predator" || role === "parasitoid") {
          const allInv = await listInventory(env.DB);
          const nectar = allInv
            .filter((r) => r.available_qty > 0 && /bee|pollinat|nectar|hoverfl|hummingbird|butterfly/i.test(r.host_notes || r.notes || ""))
            .slice(0, 4)
            .map(toShopMatch);
          if (nectar.length) {
            shopMatches = { inStock: nectar, comingSoon: [], matchType: "role" };
          }
        }
      }
    } catch {
      shopMatches = emptyShop;
    }
  }

  return { shopMatches, care, calendar, plantProfileUrl, propagation };
}

/** First-find and milestone badges for Pro users after saving a sighting. */
export async function computeProBadges(
  db: D1Database,
  userId: string,
  subjectType: "insect" | "plant",
  taxonOrder?: string,
): Promise<string[]> {
  const badges: string[] = [];
  try {
    const countRow = await db
      .prepare("SELECT COUNT(*) AS n FROM identifications WHERE user_id = ? AND subject_type = ?")
      .bind(userId, subjectType)
      .first<{ n: number }>();
    const n = Number(countRow?.n ?? 0);
    if (n === 1) badges.push(subjectType === "plant" ? "First Plant Found" : "First Bug Found");
    else if (n === 10) badges.push(subjectType === "plant" ? "10 Plants Found" : "10 Insects Found");
    else if (n === 25) badges.push(subjectType === "plant" ? "25 Plants Found" : "25 Insects Found");

    if (subjectType === "insect" && taxonOrder) {
      const ordRow = await db
        .prepare("SELECT COUNT(*) AS n FROM identifications WHERE user_id = ? AND lower(taxon_order) = lower(?)")
        .bind(userId, taxonOrder)
        .first<{ n: number }>();
      if (Number(ordRow?.n ?? 0) === 1) {
        const friendly: Record<string, string> = {
          coleoptera: "First Beetle",
          hymenoptera: "First Bee or Wasp",
          lepidoptera: "First Butterfly or Moth",
          diptera: "First Fly",
          araneae: "First Spider",
          odonata: "First Dragonfly",
        };
        const label = friendly[taxonOrder.toLowerCase()];
        if (label) badges.push(label);
      }
    }
  } catch {
    // Non-fatal
  }
  return badges;
}
