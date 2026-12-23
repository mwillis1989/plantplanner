import type { AppEnv } from "./auth";

export interface DemandRow {
  latin_key: string;
  common_name: string | null;
  subject_type: string;
  scans_week: number;
  scans_4w: number;
  notify_count: number;
  in_shop: number;
  current_stock: number;
}

function mondayIso(weeksAgo = 0): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff - weeksAgo * 7);
  return d.toISOString().slice(0, 10);
}

/** Query top scanned species (last 4 weeks) joined with shop stock and Notify-me signups. */
export async function fetchNurseryDemand(db: D1Database, limit = 30): Promise<DemandRow[]> {
  const thisWeek = mondayIso(0);
  const fourWeeksAgo = mondayIso(3);
  const res = await db
    .prepare(
      `SELECT
         d.latin_key,
         MAX(d.common_name) AS common_name,
         d.subject_type,
         SUM(CASE WHEN d.week_start = ? THEN d.scan_count ELSE 0 END) AS scans_week,
         SUM(d.scan_count) AS scans_4w,
         COALESCE((
           SELECT COUNT(*) FROM stock_notify n
           JOIN shop_inventory si2 ON si2.plant_id = n.plant_id
           WHERE si2.latin_key = d.latin_key AND n.confirmed = 1 AND n.notified_at IS NULL
         ), 0) AS notify_count,
         CASE WHEN EXISTS (SELECT 1 FROM shop_inventory si WHERE si.latin_key = d.latin_key AND si.is_active = 1) THEN 1 ELSE 0 END AS in_shop,
         COALESCE((SELECT SUM(si.available_qty) FROM shop_inventory si WHERE si.latin_key = d.latin_key AND si.is_active = 1), 0) AS current_stock
       FROM species_demand d
       WHERE d.week_start >= ?
       GROUP BY d.latin_key, d.subject_type
       ORDER BY scans_4w DESC, notify_count DESC
       LIMIT ?`,
    )
    .bind(thisWeek, fourWeeksAgo, limit)
    .all<DemandRow>();
  return res.results ?? [];
}

/**
 * Push weekly demand rows to Notion "Nursery Demand Tracker — plantproject.ca".
 * Quietly skips if NOTION_TOKEN or NOTION_DEMAND_DB_ID is not configured.
 * Never overwrites your manual "Propagation Status" on existing rows.
 */
export async function syncDemandToNotion(env: AppEnv["Bindings"]): Promise<{ synced: number; skipped?: string }> {
  const token = (env.NOTION_TOKEN || "").trim();
  const dbId = (env.NOTION_DEMAND_DB_ID || "").trim();
  if (!token || !dbId) return { synced: 0, skipped: "missing_config" };

  const rows = await fetchNurseryDemand(env.DB, 30);
  if (!rows.length) return { synced: 0, skipped: "no_demand_rows" };

  const headers = {
    Authorization: `Bearer ${token}`,
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json",
  };

  // Fetch existing pages in the database keyed by Species title
  const existing = new Map<string, string>();
  const qRes = await fetch(`https://api.notion.com/v1/databases/${dbId}/query`, {
    method: "POST",
    headers,
    body: JSON.stringify({ page_size: 100 }),
  });
  if (qRes.ok) {
    const qJson = (await qRes.json()) as {
      results?: Array<{ id: string; properties?: { Species?: { title?: Array<{ plain_text?: string }> } } }>;
    };
    for (const page of qJson.results ?? []) {
      const title = page.properties?.Species?.title?.[0]?.plain_text?.trim().toLowerCase();
      if (title) existing.set(title, page.id);
    }
  }

  let synced = 0;
  for (const r of rows) {
    const speciesTitle = r.latin_key.replace(/^\w/, (c) => c.toUpperCase());
    const props = {
      Species: { title: [{ text: { content: speciesTitle } }] },
      "Common Name": { rich_text: [{ text: { content: r.common_name || "" } }] },
      Type: { select: { name: r.subject_type === "insect" ? "Insect" : "Plant" } },
      "Scans This Week": { number: Number(r.scans_week) || 0 },
      "Scans (4 Weeks)": { number: Number(r.scans_4w) || 0 },
      "Notify-Me Signups": { number: Number(r.notify_count) || 0 },
      "In Shop": { checkbox: Boolean(r.in_shop) },
      "Current Stock": { number: Number(r.current_stock) || 0 },
    };

    const pageId = existing.get(r.latin_key.toLowerCase());
    const res = pageId
      ? await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ properties: props }),
        })
      : await fetch("https://api.notion.com/v1/pages", {
          method: "POST",
          headers,
          body: JSON.stringify({ parent: { database_id: dbId }, properties: props }),
        });
    if (res.ok) synced++;
  }

  return { synced };
}
