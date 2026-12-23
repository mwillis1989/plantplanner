import { Hono, type Context } from "hono";
import type { AppEnv } from "../lib/auth";
import { requireAdminApi, requireAdminPage } from "../middleware/session";
import { loadLegacyInventoryRows } from "../lib/admin-ops";
import {
  countInventory,
  importLegacyRecords,
  listInventory,
  toPublicItem,
  upsertInventoryItem,
  type ShopInventoryRow,
} from "../lib/shop-inventory";
import { renderAdminShopStockPage } from "../views/admin-shop-stock";
import { fetchNurseryDemand, syncDemandToNotion } from "../lib/notion-sync";

export const shopInventoryRoutes = new Hono<AppEnv>();

/** Hook for restock notifications (wired in by the Notify-me feature). */
export type RestockHandler = (
  env: AppEnv["Bindings"],
  row: ShopInventoryRow,
  requestUrl: string,
) => Promise<void>;
let restockHandler: RestockHandler | null = null;
export function setRestockHandler(fn: RestockHandler): void {
  restockHandler = fn;
}

/** One-time lazy seed: if D1 has no stock yet, import the legacy Google Sheet + JSON catalog. */
export async function ensureInventorySeeded(env: AppEnv["Bindings"], requestUrl: string): Promise<void> {
  if ((await countInventory(env.DB)) > 0) return;
  const legacy = await loadLegacyInventoryRows(env, requestUrl);
  if (legacy.rows.length) {
    await importLegacyRecords(env.DB, legacy.rows, `auto-seed:${legacy.source}`);
  }
}

// Public: live shop stock (legacy column names for drop-in compatibility)
shopInventoryRoutes.get("/api/shop/inventory", async (c) => {
  try {
    await ensureInventorySeeded(c.env, c.req.url);
    const rows = await listInventory(c.env.DB);
    c.header("Cache-Control", "public, max-age=30");
    return c.json({ ok: true, source: "d1", items: rows.map(toPublicItem) });
  } catch (err) {
    console.error("shop inventory load failed", err);
    c.header("Cache-Control", "no-store");
    return c.json({ ok: false, error: "Shop stock is temporarily unavailable." }, 503);
  }
});

// Admin: full list including hidden SKUs + recent stock log
shopInventoryRoutes.get("/api/admin/shop/inventory", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  await ensureInventorySeeded(c.env, c.req.url);
  const [rows, log] = await Promise.all([
    listInventory(c.env.DB, { includeInactive: true }),
    c.env.DB.prepare(
      "SELECT plant_id, delta, reason, order_id, actor, created_at FROM shop_inventory_log ORDER BY id DESC LIMIT 40",
    ).all(),
  ]);
  return c.json({
    ok: true,
    items: rows.map((r) => ({ ...toPublicItem(r), isActive: Boolean(r.is_active), updatedAt: r.updated_at })),
    log: log.results ?? [],
  });
});

async function handleUpsert(c: Context<AppEnv>, idFromPath?: string) {
  c.header("Cache-Control", "no-store");
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  if (idFromPath) body.Plant_ID = idFromPath;
  const plantId = String(body.Plant_ID ?? "").trim();
  if (!/^[A-Za-z0-9_.-]{2,80}$/.test(plantId)) {
    return c.json({ error: "Plant ID must be 2–80 letters, numbers, dashes or dots." }, 400);
  }
  const actor = c.get("user")?.email ?? "admin";
  const result = await upsertInventoryItem(c.env.DB, body, actor);
  if (!result) return c.json({ error: "Plant name and ID are required." }, 400);
  const restocked = (result.previousQty ?? 0) <= 0 && result.row.available_qty > 0;
  if (restocked && restockHandler) {
    c.executionCtx.waitUntil(restockHandler(c.env, result.row, c.req.url).catch((e) => console.error("restock notify", e)));
  }
  return c.json({ ok: true, item: toPublicItem(result.row), restocked });
}

shopInventoryRoutes.put("/api/admin/shop/inventory/:id", requireAdminApi, (c) =>
  handleUpsert(c, decodeURIComponent(c.req.param("id") || "")),
);
shopInventoryRoutes.post("/api/admin/shop/inventory", requireAdminApi, (c) => handleUpsert(c));

// Admin: re-import from the archived Google Sheet (overwrites matching SKUs)
shopInventoryRoutes.post("/api/admin/shop/inventory/reimport", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const legacy = await loadLegacyInventoryRows(c.env, c.req.url);
  const count = await importLegacyRecords(c.env.DB, legacy.rows, `reimport:${c.get("user")?.email ?? "admin"}`);
  return c.json({ ok: true, imported: count, source: legacy.source });
});

shopInventoryRoutes.get("/admin/shop-stock", requireAdminPage, (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fshop-stock", 302);
  const isAdminOrigin = new URL(c.req.url).hostname.startsWith("admin.");
  return c.html(renderAdminShopStockPage({ user, isAdminOrigin }), 200);
});

shopInventoryRoutes.get("/api/admin/demand", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const rows = await fetchNurseryDemand(c.env.DB, 30);
  return c.json({ ok: true, items: rows });
});

shopInventoryRoutes.post("/api/admin/demand/sync-notion", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const result = await syncDemandToNotion(c.env);
  return c.json({ ok: true, ...result });
});
