---
trigger: model_decision
description: Deep data, entity drawer, deep-link, dark mode, SEO, Garden Bed Designer state, and Flora Explorer conventions for plantproject.ca.
---

# plantproject.ca — Data & UI Conventions

## Token-Efficient Workflow
- Always read `~/plantproject_handoff.md` first for repo layout, test server (`python3 -m http.server 8765 --bind 127.0.0.1`), and Python/Playwright path (`~/env/bin/python`).
- Prefer targeted edits over full-file rewrites, and verify each chunk with a quick Playwright check before moving on.

## Native Status Enum (`data/garden_crops.json`)
- Allowed values for `Native Status`: `Native`, `Non-Native`, `Naturalized`, `Cultivar/Hybrid` (or empty).
- Rendered via `window.WCPPExtra.renderOriginPills(...)` and editable via dropdown in Curator Mode & Data Studio.

## Pests, Natural Predators & Pollinators Markup
- Format entries with both scientific and common names as: `Latin Name **(Common Name)**`
- The UI renders this as a single clickable search token: *Latin Name* (Common Name), searchable by either name.

## Zero-Waste Token & Context Discipline
- Never read or `cat` JSON/CSV files over 100 lines (`data/plants_bc_native.json`, `data/plants_master.json`, etc.) into LLM context. Inspect schemas with 1-line Python terminal commands and mutate data exclusively via local Python scripts.
- Before reading any `.html`, `.js`, `.ts`, or `.css` file, run `grep -n` in the terminal to locate exact line numbers and read only a 30–60 line window.
- Use short Python scripts for multi-file batch edits across HTML pages instead of opening 20+ files individually.

## Brand Palette & Canonical Conventions
- Canonical domain is always `https://www.plantproject.ca` (`www` + `https`).
- Never use default royal blue (`#2563eb`, `#1d4ed8`, `#dbeafe`) for avatars, role pills, or focus states. Use deep forest green (`#1b4332` / `#175226`), moss/sage (`#2d6a4f` / `#d8f3dc`), and warm botanical amber (`#fef3c7` / `#92400e`) for Admin badges.
- All Home/brand logo links must point to `href="/"` (never `home.html` or `/index.html`).

## Mobile Navbar & Dual-Header Parity (`≤ 640px`)
- Keep the mobile navbar a **single 58px row** synced with `body { padding-top: 58px !important; }` — never stack it into two rows (`flex-direction: column`) and never add competing `body .gh-header-inner` `!important` padding overrides in `css/site.css` that fight `header.html`.
- Render the brand as a `34×34px` forest-green leaf badge + **stacked 2-line editorial wordmark** (`.gh-brand-text` / `.wcpp-brand-text`: `"West Coast"` over `"Plant Project"`) on `≤ 640px`, expanding back to a single line on `≥ 641px`.
- Style mobile right-side controls as uniform `38×38px` minimalist borderless ghost icons (Search + `30×30px` forest-green avatar circle hiding name/chevron + icon-only Hamburger, with soft sage hover/tap tint).
- Any navbar change must keep **both** the main site header (`header.html` + `css/site.css` + `js/wcpp-auth.js`) and the SSR Dashboard/Admin header (`worker/src/views/layout.ts`) visually consistent on mobile.

## Agent-Operated Browser & Sandboxed Playwright QA
- For live web UI workflows (Google Apps Script deployment, authenticated dashboard/admin checks), operate the built-in browser subagent directly—only pause for user input if login/2FA or payment is required.
- For local visual QA when Chrome remote debugging is unavailable or sandboxed, run `~/env/bin/python` with Playwright and an **in-process** `http.server.ThreadingHTTPServer` (same network namespace), injecting `/js/wcpp-auth.js` + `window.__WCPP_SESSION__` to verify signed-in, signed-out, light, and dark mobile/desktop viewports before deploying.

## Interactive UI & Mobile Viewport Verification
- Before deploying changes to interactive tools (such as `garden.html`, the Physical Garden Map, modals, sliders, or drag/resize canvases):
  1. Test all interactive controls (buttons, toggles, sliders, drag/rotate/resize handles) in a real browser with zero console errors.
  2. Verify both **desktop (1280×800)** and **mobile (390×844)** viewports to catch overlapping labels, tiny touch targets, or fixed bars covering controls.
  3. Ensure SVG/canvas drag and resize handles have mobile-friendly hit targets and `touch-action: none` so touch gestures do not scroll the page.

## Garden Bed Designer (`garden.html`) Map & State Invariants
- **Preserve Google Maps DOM across re-renders**: Any full `renderSimulator()` call must detach and re-insert `#wcppBsGoogleMapHost` rather than destroying it, and `WCPPGardenMapOverlay.mountOrSyncMap` must re-attach existing map child nodes and trigger `resize` instead of calling `new google.maps.Map(...)` again.
- **In-place SVG updates for live interactions & timers**: Bed drags, time/sun sliders, and Season Time-Lapse interval ticks must update `#wcppBsFarmSvgLayer` in-place (never replace `.wcpp-bs-farm-svg-wrap` or run full `renderSimulator()` inside `setInterval`). Lock world bounds while Satellite View is active so dragging beds never shifts rulers or imagery alignment.
- **Exclude self-shading in shadow impact checks**: Any structure or block added to `computeCastShadowPolygons` must be skipped against itself (`poly.sourceId === block.id`) inside `analyzeMapShadeImpact`.
- **Single source of truth for map coordinates**: Never hardcode Vancouver (`49.2827, -123.1207`) inline across UI handlers; always resolve coordinates via `getActiveMapCoords()` (GPS → active climate city preset → fallback).
- **Pre-gate Pro API calls client-side**: Check session/Pro entitlement before requesting `/api/solar/data-layers` so signed-out or free users see the upgrade prompt with zero `403` console errors.
- **Concave custom-shape hit targets & horizontal SVG labels**: In `renderFarmSvg`, give custom shapes (`l.isCustom && l.geom`) a generous invisible hit `<path>` stroke plus a transparent bounding `<rect class="wcpp-bs-custom-hit-rect">` (`pointer-events: all` on `:hover`/`.is-selected`) so concave shapes (e.g., Crescent) drag cleanly instead of panning the map. Counter-rotate block, structure, and custom-shape area labels by `-angle` around their `(x, y)` anchor (on render and during live rotation/cancel), apply theme-matched `paint-order: stroke; stroke-width: 3px` halos (keeping dark text + light halo on inner area labels over light-filled shapes in `body.dark-mode`), and gate custom-shape area labels on `_farmLayers.blockNames`.
- **Floating chrome & z-index layering**:
  - Keep `.curator-floating-bar` at `z-index: 1050` — strictly below `.wcpp-bs-modal-backdrop` (`2400`), `#toast`/`#toastNotification` (`2500`), and `.wcpp-modal-backdrop` (`3000`) so it never covers modal buttons.
  - Keep `.curator-floating-bar` single-row (`flex-wrap: nowrap`) with a compact collapse toggle (`#dockCollapseBtn`, defaulting to collapsed on `≤ 640px`), and lift `#toast`/`#toastNotification` to `bottom: 68px !important` under `body.curator-mode`.
  - Dock collapsed `Open Sidebar` on `garden.html` at bottom-left (`bottom: 20px; left: 78px; right: auto;` next to `#themeToggleBtn`) with `.page-wrapper { padding-bottom: 76px; }` so it never overlaps `#wcppCuratorDock` or `Season Time-Lapse` (`Full Season` / `Dec`) at `1024×768`.

## Private Notes & Source Hygiene (Never Publish)
- **Never commit, push, or deploy personal notes**: Keep `greenhouse-notes/`, `~/plantproject_handoff.md`, and any private course or Google Drive notes strictly out of Git (`.gitignore`) and out of Cloudflare Workers static assets (`.assetsignore` / never reference from public HTML/JS).
- **Citation-Only Source Hygiene**: Never mention `KPU` or `Kwantlen` in column names, UI labels, badges, filters, plant prose, or exported CSV/Markdown. The **sole allowed exception** is formal source attribution inside `Bibliography_Citations` (e.g., `KPU Plant Database: https://plantdatabase.kpu.ca/Plant/<id>`).

## Plant Catalog Merge & Deduplication Invariants
- **Single Source of Truth (`data/plants_master.json`)**: Only edit `data/plants_master.json` (never edit `data/plants_bc_native.json` by hand). On every `npm run deploy`, `scripts/sync-plants-bc-native.mjs` automatically regenerates `data/plants_bc_native.json` from `data/plants_master.json` using `data/plants_bc_native_slugs.json`, followed by `plants_search_index.json` and `sitemap*.xml`.
- **Fill-Blanks-Only & Schema Parity**: When merging external datasets, never overwrite existing curated BC/Indigenous/ecological cells; fill blanks only on existing columns, keep both files on the exact same column schema, deduplicate by normalized `Latin_Name` (`×`/`x` hybrid normalization) + `Synonyms_Basionyms`, and run `node scripts/generate-site-stats.mjs` afterward.

## New-Page Launch Checklist
Whenever adding a new public page to `plantproject.ca`, update all of the following before deploying:
1. `header.html` — desktop dropdown + mobile drawer (preserving curated non-alphabetical order).
2. `js/site.js` — `corePages`, `QUICK_TOOLS_INDEX`, and `toolMetaByHref`.
3. `worker/src/views/layout.ts` — SSR Dashboard/Admin navigation bar.
4. `sitemap.xml` — canonical `https://www.plantproject.ca/<page>.html` entry.
5. Verify remote D1 migrations (`npx wrangler d1 migrations list plantproject-db --remote`) if the page uses new D1 tables.


## Unified Entity Tokens & Adaptive Drawer (`js/wcpp-entities.js`)
- **Single Cross-Entity Quick-View System**: Never hand-roll secondary plant, crop, insect, or Latin pop-ups or use `target="_blank"` links to `bios.html` inside interactive studios (`garden.html`, `greenhouse.html`, `bios.html`, `orders.html`, `sidebar.html`, `flora-index.html`, `plant-planner.html`). Always emit semantic `<button type="button" class="wcpp-token wcpp-token--bio|pest|plant|crop|latin" data-wcpp-entity="bio|plant|crop|latin" data-wcpp-id="...">` triggers or route quick-views through `window.WCPPEntities.open(type, id, triggerEl)`.
- **Opt-In Prose Auto-Linking & Live Stock**: Mark pollinator, pest, and ecological prose containers with `data-wcpp-autolink="bio"` (or `"bio,plant"`), and place `<span data-wcpp-stock-for="<Common>" data-wcpp-stock-latin="<Latin>" hidden></span>` slots so `WCPPEntities` hydrates live `orders_inventory.json` badges automatically.
- **Zero Script-Load Races**: Keep `/js/wcpp-entities.js` and `/js/wcpp-cloud-sync.js` eagerly injected (`async = false`) by `js/site.js`. Any page that renders dynamic lists/cards on initial load (`latin.html`, `orders.html`, `this-week.html`, `flora-explorer.js`) must listen for `wcpp:entities-ready` when `window.WCPPEntities` is not yet defined.

## Cross-Page Deep-Link Contract & SSR Parity
- **No Legacy Redirect Links**: Never link to `nativeplants.html`, `plant-quiz.html`, `native-plant-2.html`, or `calculate/index.html` in static HTML, JS, or `worker/src/views/*.ts`. Always link directly to `/plant-planner.html?mode=compare`, `/plant-planner.html?mode=matchmaker`, and `/calculators.html`.
- **Verify Both Sides of Query-Param Handoffs**: Whenever adding a cross-page URL parameter (`?q=`, `?entry=`, `?p1=`, `?plants=`, `?plant=`, `?addCrop=`, `?importDraft=`, `?calc=`), confirm the destination page actively parses and applies that parameter.
- **Clickable Search-Token Index Parity (`flora-explorer.js`)**: Whenever rendering clickable `data-filter-q` token pills from a detail dataset (`plants_bc_native.json`, `garden_crops.json`, etc.), always index those same backing fields into `plant.searchText` inside `ensureDetailDatasets()`, preload detail datasets in the background on directory load, and re-run `applyFilters()` if `state.query` is active when enrichment completes so token clicks and direct `?q=` links never return zero results.
- **Full-Stack Brand Voice & Accessibility Audit (HTML + JS + Worker Views)**: When auditing or modifying UI icons, ARIA dialogs (`role="dialog" aria-modal="true"`), `aria-pressed` toggles, skip links (`.skip-link` → `#main-content`), or nav labels, scan **all three layers**: static HTML, JS template strings (`*.js` and inline `<script>`), and Cloudflare Worker SSR views (`worker/src/views/*.ts`).
- **Headless Chromium Ready-State Polling**: In sandboxed headless `/usr/bin/chromium` QA scripts, always poll for `Boolean(window.WCPPEntities && document.readyState !== "loading")` before asserting DOM hydration (never rely on a short fixed `setTimeout` when pages reference external fonts or third-party scripts).

## Service Worker, Cache-Busters & Zero-404 Asset Hygiene
- **Bump `sw.js` + Unified `?v=` Together**: After major changes to `css/site.css`, `js/site.js`, `js/admin.js`, `js/wcpp-entities.js`, or `header.html`/`footer.html`/`sidebar.html`, bump `CACHE_NAME` in `sw.js`, ensure new core modules are listed in `PRECACHE_URLS` / `NETWORK_FIRST_RE`, and unify `?v=` query strings across all HTML files (matching both bare and `./`-prefixed paths) plus `AUTH_ASSET_VERSION` in `worker/src/views/layout.ts`.
- **Delete Dead Asset Markup at the Source**: Never rely on JS to hide deleted or banned images (`images/og-*.jpg`) after page load — remove the `<img>` tags from HTML and replace broken JSON-LD `"image"` URLs with `https://www.plantproject.ca/og-image.png`. Always use `/favicon.ico` and `/icon.svg` (never `favicon.svg`).
- **Defer Third-Party Embeds Behind Facades**: Never embed eager third-party `<iframe>` widgets (e.g., Google Maps, Spotify) on initial page load — render a lightweight click-to-load card with a direct external fallback link.

## Dark Mode Parity & Single Theme Toggle Owner
- **Single Theme Toggle Owner (`js/site.js`)**: Never add page-local `#themeToggleBtn` click handlers or write raw `'☀️'`/`'🌙'` emojis to theme buttons. `js/site.js` is the single owner of `#themeToggleBtn`, `#headerThemeToggleBtn`, and `#mobileThemeBtn` (click binding, inline `<svg>` icons, `aria-pressed`, and `wcpp:theme-change` dispatch).
- **Mandatory Dark Mode Support (Static HTML + Worker SSR)**: Every public page (including `plants.html`) and every Worker SSR view (`worker/src/views/*.ts`) must style cards, inputs, selects, badges, and dialogs with CSS variables (`var(--card-bg)`, `var(--page-bg)`, `var(--text-main)`, `var(--text-muted)`, `var(--border-soft)`) and `body.dark-mode` / `html.dark-mode` overrides — never hardcoded `#fff` surfaces.

## Keyboard, ARIA & SEO Hygiene
- **Zero Nested `role="dialog"`**: Place `role="dialog" aria-modal="true"` strictly on the outer modal container — never on hyphenated child elements (`.wcpp-modal-header`, `.wcpp-modal-body`, `.wcpp-modal-footer`, `.modal-card`), and guard batch regexes against `-` word boundaries.
- **Semantic `<button type="button">` Controls**: Always use `<button type="button">` (never `<span onclick=...>` or untyped `<button>`) for interactive filter chips, tags, guild presets, and action controls, and keep `aria-pressed="true"/"false"` synced on all toggleable filters.
- **Clean Canonical Surfaces (`sitemap.xml`, `manifest.json`, JSON-LD)**: Keep `noindex` redirect stubs (`nativeplants.html`, `plant-quiz.html`, `native-plant-2.html`) out of `sitemap.xml`, `manifest.json` shortcuts, `species-*.html` action bars, and JSON-LD structured data, and keep static fallback headings/counts season-neutral (`data-wcpp-stat`).
- **Sitemap Index & Live Button Progress**: Treat `/sitemap.xml` as a `<sitemapindex>` (recursively fetching child `<sitemap><loc>` files like `/sitemap-pages.xml` and `/sitemap-plants.xml`). When a header action button triggers a batched async job, always update the button's own text with live progress (`Checking X / Y...`) in addition to any below-the-fold progress bar.

- **WCAG AA `--text-muted` Floor**: Always use `#475569` (or darker) for light-mode `--text-muted` — never `#64748b` (4.38:1 on `#f4f6f5`, fails AA 4.5:1).
- **Direct `aria-hidden="true"` & `≥ 44px` Mobile Tap Targets**: Put `aria-hidden="true"` directly on decorative `<svg>` icons and `alt=""` mascot/placeholder `<img>` tags, and give interactive pills, buttons, inputs, and selects `min-height: 44px` (plus `min-width: 44px` for square icon/alpha/month buttons) at `@media (max-width: 640px)`.

## Worker Edge Security, Redirects & Input Accessibility
- **Baseline Edge Security Headers & 301 Redirects (`worker/src/index.ts`)**: Maintain global `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: SAMEORIGIN` middleware in `worker/src/index.ts`. Retire deprecated public URLs via `LEGACY_REDIRECTS` Edge `301` redirects (preserving incoming query strings) with Vitest coverage in `worker/src/index.test.ts`, rather than relying on client-side redirect stubs.
- **Worker SSR Chrome Parity (`worker/src/views/layout.ts`)**: Keep SSR `<head>` metadata (`/favicon.ico`, `/icon.svg`, `<meta name="theme-color" content="#166534" />`) and `#wcppSsrThemeBtn` (`aria-pressed="true"/"false"` + Moon/Sun inline `<svg>` swap) aligned with `header.html` and `js/site.js`.
- **Zero Unlabeled Inputs or Sliders**: Every visible `<input>` (search boxes, quantity fields, simulator `<input type="range">` sliders) and `<select>` without a `<label for>` must carry a descriptive `aria-label`. When updating dynamic template markup, run a static audit afterwards to confirm duplicate occurrences were not missed by a single-match replace.

## Flora Explorer Field & Token Hygiene (`js/flora-explorer.js`)
- **Never Comma-Split `Key: Val1, Val2` Pairs or Narrative Sentences**: Do not pass compound labeled strings (e.g., `Habit: Dense, Twiggy`, `Fall: Green-yellow, Yellow`) or prose notes (e.g., `Fall_Winter_Interest`) through `tokens: true` / `splitTokens()` (which splits on `,`). Split structured `Key: Value` fields only on `;`, keep comma-separated values inside their own pill, and render narrative sentences as a clean prose line beneath the pills.
- **Route Bundled Source Subfields to Their Semantic Row**: When a legacy dataset column bundles unrelated traits (e.g., `Foliage_Texture` containing `Habit:` and `Form:` alongside `Texture:`), parse and route each trait to its proper UI row (`Habit:` / `Form:` → `Canopy Layer & Growth Form`, `Texture:` → `Foliage & Seasonal Colour`) rather than rendering misplaced traits under the wrong heading.


## Flora Explorer Profile & Taxon Data Standards (`plants.html`, `js/flora-explorer.js`)
- **Verify Compact Tuple Indexes & Normalize Ranges**: Before unpacking array-tuple datasets (`data/plants_search_index.json`), verify column order in `scripts/generate-site-stats.mjs` (`r[5]` = `spreadCm`, `r[6]` = `heightCm`) and normalize numeric ranges (`min–max`) so reversed bounds never display.
- **Await Detail Datasets Before Rendering**: Always `await ensureDetailDatasets(plant)` *before* `fetchFullDetails(plant)` so `plant.nativeRec` and `plant.cropRow` are populated on first view, and ignore `#hash`-only `popstate` events on the same plant slug.
- **Always-Open Profile Sections (No Hidden Tabs/Accordions)**: Render every plant profile section permanently open on first view across desktop, laptop, and mobile. Use a clearly labeled `Jump to:` anchor strip for quick scrolling without active-tab styling that makes sections look hidden.
- **Standardized `<em>Latin name</em> (Common name)` & Local Static Lookups**: Consistently italicize Latin binomials across pests, diseases, predators, butterflies, moths, and host insects, and resolve common names from local static data (`data/insect_common_names.json` — never live per-visitor external API calls). Gate `Full BC Native Plant Profile` strictly on `plant.isBCNative` so introduced crops never link to native species pages.
- **Interactive Token & Deep-Link Integrity**: Render structured IPM/disease/biopesticide/companion tokens as real `<button>` or `<a>` controls (splitting `Species: sites`, `Pest (Bios)`, and `Plant (Reason)` cleanly before tokenizing), enrich `plant.searchText` with loaded crop columns so token clicks never return 0 results, and pass `&p1=<plant>` on Compare links to `/garden.html?view=compare`.
- **Canonical SW Caching for Query-Routed Pages**: Keep `plants.html` in `NETWORK_FIRST_RE` and canonicalize its cache key without query params in `sw.js` so `?plant=X` and `?q=Y&plant=X` always serve the same up-to-date shell.

## Standardized Two-Tier Banners, Cache-Busting & Curator Studio
- **Global `css/site.css?v=` Cache-Busting**: Whenever editing `css/site.css`, batch-update `css/site.css?v=...` across **all** `.html` files in the repo (not just the page currently being edited) alongside bumping `CACHE_NAME` in `sw.js`, so mobile browsers and Cloudflare edge never serve stale stylesheets.
- **Two-Tier Light Page Banners & `[hidden]` Hygiene**: Use `.wcpp-page-banner` on editorial/directory/guide pages and `.wcpp-studio-header` on interactive studios (`greenhouse.html`, `garden.html`, `calculators.html`, `bios.html`, `admin.html`) — light sage surface, `Fraunces` `<h1>` as the first heading in the DOM (never place `<h3>` in modals before `<h1>`), and `≥ 44px` tap targets. Never put inline `display:flex` on elements using the HTML `hidden` attribute.
- **Unified Curator Data Studio (`admin.html`) & Bottom-Right Admin Stack**: Keep `All Flora (20,453)` (`flora_plants`) as the default active sheet in the Google Drive / Sheets-style rail with 1-tap source filter pills (`All Plants`, `BC Native 212`, `BC Flora`, `Garden & Ornamentals`, `Garden Crops`), and keep `.wcpp-admin-lockbar` stacked cleanly above the bottom-right `Curator` pill so bottom-left stays clear on mobile.
- **Verify Batch HTML Edits**: After any Python/regex batch edit across HTML files, spot-check at least one modified line to confirm valid unescaped HTML attributes before deploying.

## End-to-End Feature Polish (Account & Growth Flows)
- **No Bare Utility Boxes**: Never ship user-facing account or growth features (e.g., Refer a Friend, Billing, Settings) as a single plain text input buried on one page. Always pair them with cohesive forest/sage visual hierarchy (editorial header, KPI tiles or milestone progress bar, and one-click actions like Copy / Web Share / Email).
- **Discoverable Entry Points**: Wire new account features into all natural touchpoints — `/profile`, `/pricing` (when billing-related), and both desktop & mobile account menus in `js/wcpp-auth.js`.
- **Inbound Link Feedback**: Whenever a feature uses inbound query parameters (`?ref=CODE`, etc.), render a clear, dismissible confirmation banner for signed-out visitors explaining the active invite/benefit with a direct CTA, and clear it automatically after sign-in.
