-- 0020_shop_inventory.sql: Plant Shop stock moves from the Google Sheet into D1 (single source of truth)
CREATE TABLE IF NOT EXISTS shop_inventory (
  plant_id TEXT PRIMARY KEY NOT NULL,
  plant_name TEXT NOT NULL,
  latin_name TEXT,
  latin_key TEXT,
  genus_key TEXT,
  category TEXT,
  pot_size TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0,
  available_qty INTEGER NOT NULL DEFAULT 0,
  allow_preorder INTEGER NOT NULL DEFAULT 0,
  preorder_button_color TEXT,
  ready_window TEXT,
  notes TEXT,
  image_url TEXT,
  host_notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_shop_inv_latin ON shop_inventory(latin_key);
CREATE INDEX IF NOT EXISTS idx_shop_inv_genus ON shop_inventory(genus_key);

CREATE TABLE IF NOT EXISTS shop_inventory_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plant_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  order_id TEXT,
  actor TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_shop_inv_log_plant ON shop_inventory_log(plant_id, created_at DESC);

-- Guards against double stock decrements when an order is marked paid more than once
ALTER TABLE shop_orders ADD COLUMN stock_committed_at TEXT;
