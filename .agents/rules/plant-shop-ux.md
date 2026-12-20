---
trigger: model_decision
description: Plant Shop (orders.html) cart, checkout, fulfillment, and catalog UX rules.
---

# Plant Shop & Local Pickup (`orders.html`) Standards

- **Dynamic Categories (Never Hardcode a Closed List)**: Always render `#categoryFilterGroup` pills dynamically from `activeCatalog` (`item.Category`) plus curator-added custom categories (`wcpp_shop_custom_categories` via `+ Add Category`), mapping core labels (`Native Plant` → `BC Native Plants`, `Vegetable & Herb Start` → `Veggies & Herbs`) while automatically surfacing any additional nursery categories (e.g., `Flowers`, `Perennials`, `Fruit & Berries`).
- **Unobstructed Customer Storefront Flow**: Keep the page ordered as **Available Plants** → **Your Order** → **Payment & Surrey Pickup**, with the curator-only **Orders Queue** (`Staff`) placed below Pickup so staff tools never interrupt checkout. Use crisp storefront headings (no numbered worksheet prefixes or raw emoji glyphs).
- **Preserve Plant Card Depth & Live Cart Feedback**: Never strip botanical/ecological descriptions, Latin name pills, pollinator/host badges, or pot/price metadata from catalog cards. Keep `#heroCartCount` and the sticky bottom cart bar (`#stickyCartBar`) synchronized inside `renderCart()`, and keep custom plant requests tucked inside the collapsible `#customRequestDetails` toggle.
- **Dual Checkout, BC Tax & Guest Flow**: Offer both **Stripe (Card / Apple Pay / Google Pay)** and **Interac e-Transfer** (`willismdr@gmail.com`) at checkout, allowing guest checkout (auto-prefilling signed-in users via `/api/auth/me`). Always add **5% BC GST + 7% BC PST (12% total)** on top of listed CAD prices, shown as separate GST/PST lines in the cart and passed as explicit line items to Stripe Checkout. Automatically disable Stripe with a clear note when the cart includes any `$0` custom plant request.
- **D1 `shop_orders` & Stripe Webhook Isolation**: Store all Plant Shop orders in D1 table `shop_orders` (never drop or collide with the legacy `plant_orders` table in remote D1; always check `PRAGMA table_info(...)` before authoring migrations). Reuse `/api/billing/webhook` (`checkout.session.completed`) by branching on `session.metadata?.orderType === "plant_shop"` and returning early before Pro subscription logic.
