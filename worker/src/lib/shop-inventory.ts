import type { D1Database } from "@cloudflare/workers-types";

/** Row as stored in D1 `shop_inventory`. */
export interface ShopInventoryRow {
  plant_id: string;
  plant_name: string;
  latin_name: string | null;
  latin_key: string | null;
  genus_key: string | null;
  category: string | null;
  pot_size: string | null;
  price_cents: number;
  available_qty: number;
  allow_preorder: number;
  preorder_button_color: string | null;
  ready_window: string | null;
  notes: string | null;
  image_url: string | null;
  host_notes: string | null;
  sort_order: number;
  is_active: number;
  updated_at: string;
}

/** Public shape — keeps the legacy Google Sheet column names so existing shop UI code keeps working. */
export interface PublicInventoryItem {
  Plant_ID: string;
  Plant_Name: string;
  Latin_Name: string;
  Category: string;
  Pot_Size_Format: string;
  Price_CAD: string;
  Available_Qty: string;
  Availability_Status: string;
  Ready_Window: string;
  Notes: string;
  Image_URL: string;
  Allow_PreOrder: "Yes" | "No";
  PreOrder_Button_Color: string;
  Host_Bees_Insects: string;
}

/** Compact match shape used by identification results. */
export interface ShopMatch {
  plantId: string;
  name: string;
  latinName: string;
  potSize: string;
  priceCents: number;
  availableQty: number;
  allowPreorder: boolean;
  readyWindow: string;
  imageUrl: string;
  orderUrl: string;
  inStock: boolean;
}

export function latinKey(raw: unknown): string {
  return String(raw ?? "")
    .toLowerCase()
    .replace(/[×]/g, "x")
    .replace(/\([^)]*\)/g, " ")
    .replace(/['"‘’“”]/g, "")
    .replace(/\b(var|subsp|ssp|cv|f)\.?\s+/g, "$1 ")
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Rosa nutkana" → "rosa nutkana"; "Fragaria x ananassa" stays; cultivar quotes stripped. Species key = first two words. */
export function speciesKey(raw: unknown): string {
  const parts = latinKey(raw).split(" ").filter(Boolean);
  if (parts.length >= 3 && parts[1] === "x") return parts.slice(0, 3).join(" ");
  return parts.slice(0, 2).join(" ");
}

export function genusKey(raw: unknown): string {
  return latinKey(raw).split(" ")[0] || "";
}

function str(v: unknown, max = 500): string {
  return String(v ?? "").trim().slice(0, max);
}

function parsePriceCents(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.min(1_000_000, Math.round(n * 100)) : 0;
}

function parseQty(v: unknown): number {
  const n = Math.floor(Number(String(v ?? "").replace(/[^0-9-]/g, "")));
  return Number.isFinite(n) && n > 0 ? Math.min(100_000, n) : 0;
}

function parseYes(v: unknown): boolean {
  return /^(yes|true|1|y)$/i.test(String(v ?? "").trim());
}

function pick(row: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = row[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

export function availabilityLabel(row: Pick<ShopInventoryRow, "available_qty" | "allow_preorder">): string {
  if (row.available_qty > 0) return "In Stock";
  return row.allow_preorder ? "Pre-Order" : "Not in Stock";
}

export function toPublicItem(row: ShopInventoryRow): PublicInventoryItem {
  return {
    Plant_ID: row.plant_id,
    Plant_Name: row.plant_name,
    Latin_Name: row.latin_name ?? "",
    Category: row.category ?? "",
    Pot_Size_Format: row.pot_size ?? "",
    Price_CAD: (row.price_cents / 100).toFixed(2),
    Available_Qty: String(row.available_qty),
    Availability_Status: availabilityLabel(row),
    Ready_Window: row.ready_window ?? "",
    Notes: row.notes ?? "",
    Image_URL: row.image_url ?? "",
    Allow_PreOrder: row.allow_preorder ? "Yes" : "No",
    PreOrder_Button_Color: row.preorder_button_color ?? "",
    Host_Bees_Insects: row.host_notes ?? "",
  };
}

export function toShopMatch(row: ShopInventoryRow): ShopMatch {
  return {
    plantId: row.plant_id,
    name: row.plant_name,
    latinName: row.latin_name ?? "",
    potSize: row.pot_size ?? "",
    priceCents: row.price_cents,
    availableQty: row.available_qty,
    allowPreorder: Boolean(row.allow_preorder),
    readyWindow: row.ready_window ?? "",
    imageUrl: row.image_url ?? "",
    orderUrl: `/orders.html?add=${encodeURIComponent(row.plant_id)}&qty=1`,
    inStock: row.available_qty > 0,
  };
}

/** Normalise a legacy sheet/JSON record (or admin form body) into a D1 row. Returns null if unusable. */
export function normalizeLegacyRecord(
  raw: Record<string, unknown>,
  sortOrder = 0,
): Omit<ShopInventoryRow, "updated_at"> | null {
  const plantId = str(pick(raw, ["Plant_ID", "plantId", "SKU", "ID"]), 80);
  const name = str(pick(raw, ["Plant_Name", "plantName", "Name", "Common_Name"]), 160);
  if (!plantId || !name) return null;
  const latin = str(pick(raw, ["Latin_Name", "latinName", "Scientific_Name"]), 160);
  return {
    plant_id: plantId,
    plant_name: name,
    latin_name: latin || null,
    latin_key: latin ? speciesKey(latin) : null,
    genus_key: latin ? genusKey(latin) : null,
    category: str(pick(raw, ["Category", "category"]), 80) || null,
    pot_size: str(pick(raw, ["Pot_Size_Format", "potSize", "Pot_Size", "Size"]), 80) || null,
    price_cents:
      raw.priceCents !== undefined
        ? Math.max(0, Math.min(1_000_000, Math.round(Number(raw.priceCents) || 0)))
        : parsePriceCents(pick(raw, ["Price_CAD", "Price"])),
    available_qty: parseQty(pick(raw, ["Available_Qty", "availableQty", "Qty", "Quantity", "Stock"])),
    allow_preorder: parseYes(pick(raw, ["Allow_PreOrder", "allowPreorder", "PreOrder"])) ? 1 : 0,
    preorder_button_color: str(pick(raw, ["PreOrder_Button_Color"]), 40) || null,
    ready_window: str(pick(raw, ["Ready_Window", "readyWindow"]), 80) || null,
    notes: str(pick(raw, ["Notes", "notes"]), 600) || null,
    image_url: str(pick(raw, ["Image_URL", "imageUrl"]), 500) || null,
    host_notes: str(pick(raw, ["Host_Bees_Insects", "hostNotes"]), 800) || null,
    sort_order: sortOrder,
    is_active: raw.isActive === false || raw.is_active === 0 ? 0 : 1,
  };
}

const UPSERT_SQL = `INSERT INTO shop_inventory (
    plant_id, plant_name, latin_name, latin_key, genus_key, category, pot_size,
    price_cents, available_qty, allow_preorder, preorder_button_color, ready_window,
    notes, image_url, host_notes, sort_order, is_active, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  ON CONFLICT(plant_id) DO UPDATE SET
    plant_name = excluded.plant_name, latin_name = excluded.latin_name,
    latin_key = excluded.latin_key, genus_key = excluded.genus_key,
    category = excluded.category, pot_size = excluded.pot_size,
    price_cents = excluded.price_cents, available_qty = excluded.available_qty,
    allow_preorder = excluded.allow_preorder, preorder_button_color = excluded.preorder_button_color,
    ready_window = excluded.ready_window, notes = excluded.notes, image_url = excluded.image_url,
    host_notes = excluded.host_notes, sort_order = excluded.sort_order,
    is_active = excluded.is_active, updated_at = datetime('now')`;

function bindUpsert(db: D1Database, r: Omit<ShopInventoryRow, "updated_at">) {
  return db.prepare(UPSERT_SQL).bind(
    r.plant_id, r.plant_name, r.latin_name, r.latin_key, r.genus_key, r.category, r.pot_size,
    r.price_cents, r.available_qty, r.allow_preorder, r.preorder_button_color, r.ready_window,
    r.notes, r.image_url, r.host_notes, r.sort_order, r.is_active,
  );
}

export async function countInventory(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM shop_inventory").first<{ n: number }>();
  return Number(row?.n ?? 0);
}

export async function listInventory(
  db: D1Database,
  opts: { includeInactive?: boolean } = {},
): Promise<ShopInventoryRow[]> {
  const where = opts.includeInactive ? "" : "WHERE is_active = 1";
  const res = await db
    .prepare(`SELECT * FROM shop_inventory ${where} ORDER BY sort_order ASC, plant_name ASC`)
    .all<ShopInventoryRow>();
  return res.results ?? [];
}

export async function getInventoryByIds(db: D1Database, ids: string[]): Promise<Map<string, ShopInventoryRow>> {
  const unique = Array.from(new Set(ids.filter(Boolean))).slice(0, 60);
  const out = new Map<string, ShopInventoryRow>();
  if (!unique.length) return out;
  const res = await db
    .prepare(`SELECT * FROM shop_inventory WHERE plant_id IN (${unique.map(() => "?").join(",")})`)
    .bind(...unique)
    .all<ShopInventoryRow>();
  for (const r of res.results ?? []) out.set(r.plant_id, r);
  return out;
}

/** Bulk upsert legacy records (one-time import / admin re-import). */
export async function importLegacyRecords(
  db: D1Database,
  records: Record<string, unknown>[],
  actor = "import",
): Promise<number> {
  const rows = records
    .map((r, i) => normalizeLegacyRecord(r, i))
    .filter((r): r is Omit<ShopInventoryRow, "updated_at"> => r !== null);
  if (!rows.length) return 0;
  const stmts = rows.map((r) => bindUpsert(db, r));
  stmts.push(
    db
      .prepare(
        "INSERT INTO shop_inventory_log (plant_id, delta, reason, actor) VALUES ('*', ?, 'import', ?)",
      )
      .bind(rows.length, actor),
  );
  await db.batch(stmts);
  return rows.length;
}

/**
 * Upsert one SKU from the admin dashboard. Returns the previous qty (null if new) so callers can
 * detect a 0 → >0 restock and fire "Notify me" emails.
 */
export async function upsertInventoryItem(
  db: D1Database,
  raw: Record<string, unknown>,
  actor: string,
): Promise<{ row: ShopInventoryRow; previousQty: number | null } | null> {
  const existing = await db
    .prepare("SELECT * FROM shop_inventory WHERE plant_id = ?")
    .bind(str(raw.Plant_ID ?? raw.plantId, 80))
    .first<ShopInventoryRow>();
  const merged: Record<string, unknown> = existing
    ? { ...toPublicItem(existing), sortOrder: existing.sort_order, ...raw }
    : raw;
  const norm = normalizeLegacyRecord(merged, existing?.sort_order ?? 999);
  if (!norm) return null;
  const delta = norm.available_qty - (existing?.available_qty ?? 0);
  await db.batch([
    bindUpsert(db, norm),
    db
      .prepare(
        "INSERT INTO shop_inventory_log (plant_id, delta, reason, actor) VALUES (?, ?, ?, ?)",
      )
      .bind(norm.plant_id, delta, existing ? "admin_edit" : "admin_create", actor),
  ]);
  const row = await db
    .prepare("SELECT * FROM shop_inventory WHERE plant_id = ?")
    .bind(norm.plant_id)
    .first<ShopInventoryRow>();
  return row ? { row, previousQty: existing ? existing.available_qty : null } : null;
}

/** Shop matches for an identified plant: exact species first, then same genus. */
export async function matchPlantInShop(
  db: D1Database,
  scientificName: string,
): Promise<{ matchType: "species" | "genus" | "none"; rows: ShopInventoryRow[] }> {
  const sKey = speciesKey(scientificName);
  const gKey = genusKey(scientificName);
  if (!gKey) return { matchType: "none", rows: [] };
  if (sKey.includes(" ")) {
    const exact = await db
      .prepare("SELECT * FROM shop_inventory WHERE is_active = 1 AND latin_key = ? ORDER BY available_qty DESC")
      .bind(sKey)
      .all<ShopInventoryRow>();
    if (exact.results?.length) return { matchType: "species", rows: exact.results };
  }
  const genus = await db
    .prepare("SELECT * FROM shop_inventory WHERE is_active = 1 AND genus_key = ? ORDER BY available_qty DESC LIMIT 6")
    .bind(gKey)
    .all<ShopInventoryRow>();
  return genus.results?.length ? { matchType: "genus", rows: genus.results } : { matchType: "none", rows: [] };
}

/** Shop rows whose species key is in the given Latin list (insect host plants, nectar plants, …). */
export async function matchLatinsInShop(db: D1Database, latins: string[]): Promise<ShopInventoryRow[]> {
  const keys = Array.from(new Set(latins.map(speciesKey).filter((k) => k.includes(" ")))).slice(0, 90);
  if (!keys.length) return [];
  const res = await db
    .prepare(
      `SELECT * FROM shop_inventory WHERE is_active = 1 AND latin_key IN (${keys.map(() => "?").join(",")}) ORDER BY available_qty DESC LIMIT 8`,
    )
    .bind(...keys)
    .all<ShopInventoryRow>();
  return res.results ?? [];
}

/**
 * Decrement stock once for a paid order. Safe to call repeatedly: the first caller atomically
 * stamps `stock_committed_at`; later calls are no-ops. Pre-order lines don't reduce on-hand stock.
 */
export async function commitOrderStock(db: D1Database, orderId: string, actor: string): Promise<boolean> {
  const claim = await db
    .prepare(
      "UPDATE shop_orders SET stock_committed_at = datetime('now') WHERE order_id = ? AND stock_committed_at IS NULL",
    )
    .bind(orderId)
    .run();
  if (!claim.meta.changes) return false;
  const order = await db
    .prepare("SELECT items_json FROM shop_orders WHERE order_id = ?")
    .bind(orderId)
    .first<{ items_json: string }>();
  let items: Array<{ id?: string; qty?: number; orderMode?: string }> = [];
  try {
    const parsed = JSON.parse(order?.items_json || "[]");
    if (Array.isArray(parsed)) items = parsed;
  } catch {
    items = [];
  }
  const stmts = items
    .filter((it) => it && it.id && it.orderMode !== "Pre-Order" && Number(it.qty) > 0)
    .flatMap((it) => {
      const qty = Math.floor(Number(it.qty));
      return [
        db
          .prepare(
            "UPDATE shop_inventory SET available_qty = MAX(0, available_qty - ?), updated_at = datetime('now') WHERE plant_id = ?",
          )
          .bind(qty, String(it.id)),
        db
          .prepare(
            "INSERT INTO shop_inventory_log (plant_id, delta, reason, order_id, actor) VALUES (?, ?, 'order_paid', ?, ?)",
          )
          .bind(String(it.id), -qty, orderId, actor),
      ];
    });
  if (stmts.length) await db.batch(stmts);
  return true;
}

/** Statuses that mean money has been received (Stripe or e-Transfer) or the plant has left the nursery. */
export function isPaidStatus(status: string): boolean {
  return /\b(paid|picked up|completed|fulfilled|delivered)\b/i.test(status) && !/unpaid|refund|cancel/i.test(status);
}
