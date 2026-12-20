---
trigger: model_decision
description: Live nursery inventory sync, stock status, pre-order, and D1 override rules for orders.html and admin.html.
---

# Live Inventory Stock Sync (`orders_catalog`)

- **Always hydrate stock buttons from live `orders_catalog` overrides**: Any static or dynamic stock button (`orders.html#LP-...`, `[data-wcpp-stock-for]`, or entity modal stock pills) must apply `WCPPAdmin.applyOverrides("orders_catalog", list, "Plant_ID")` via `WCPPInventory` so Curator Data Studio changes take effect immediately without a redeploy.
- **Support all three stock states**: Always keep stock buttons visible and transition them cleanly between **In Stock**, **Pre-Order**, and **Out of Stock** (styled with `.wcpp-order-out`). Never treat `Available_Qty <= 0` with `Allow_PreOrder: No` as `Pre-Order`, and always match `Not in Stock`, `Out of Stock`, `Sold Out`, and `Unavailable` as out-of-stock.
- **Inline Quick Inventory Editing for Signed-In Curators**: Always tag rendered stock badges, status pills, and static order links (`orders.html#LP-...`, `.plant-status-pill`, `.wcpp-inv-badge`) with `data-inv-plant-id="<Plant_ID>"` and `.wcpp-inv-editable`. When `WCPPAdmin.isLoggedIn()` is true, clicking any tagged badge opens `WCPPInventory.openQuickEditor(plantId)` (in `js/site.js`), which saves to `orders_catalog`, flushes immediately to D1 via `saveAllPendingToCloud()`, clears `wcpp_inv_sheet_cache_v1`, re-hydrates static links, and dispatches `wcpp:inventory-updated`.
- **Server-Side Admin & Ops Sync (`curator_overrides` in D1)**: Any Cloudflare Worker route or admin summary (e.g. `/api/admin/ops-summary` in `worker/src/lib/admin-ops.ts`) that reads `orders_catalog`, `preorders_log`, or `orders_log` must load and apply the corresponding D1 `curator_overrides` bucket (`patches`, `added`, `deleted`, `fullReplace`) on top of the base JSON / Google Sheet feed (merging `orders_inventory.json` + Google Sheet by `Plant_ID` to match `orders.html`), and match `Item_Name` / `Total_CAD` / `Not in Stock` so `/admin` KPIs and tables never diverge from Curator Data Studio (`/admin/curator`).
