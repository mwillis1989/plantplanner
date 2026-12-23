# plantproject.ca — Standardized Banners, Cache-Busting & Mobile Hygiene

## Two-Tier Page Banner Standard
- Always use the shared light warm-sage banner system in `css/site.css` instead of inventing bespoke hero classes:
  - **Editorial, Directory & Guide Pages**: `.wcpp-page-banner`
  - **Interactive Studios & Tools**: `.wcpp-studio-header` (`greenhouse.html`, `garden.html`, `calculators.html`, `bios.html`, `admin.html`)
- Keep all banner/tab interactive controls at `min-height: 44px` on mobile, and never leave redundant dark-hero white-text `.btn-hero` buttons on light surfaces.
- **Standardized Banner Link, Breadcrumb & Sub-Element Contrast**: Never leave legacy dark-hero light-text inline styles (e.g., `#bbf7d0`, `#dcfce7`, `#fff`, `rgba(255,255,255,...)`) on links, breadcrumbs, or stat chips inside `.wcpp-page-banner` or `.wcpp-studio-header`. Always rely on the shared `css/site.css` banner contrast rules (light mode: `#166534` / hover `#14532d`; dark mode: `#86efac` / hover `#bbf7d0`) and verify every child element (breadcrumbs, links, pills, buttons, subtitles) has high contrast in both light and dark modes on all current and future pages.

## Global `css/site.css?v=` Cache-Busting
- Whenever editing `css/site.css`, always batch-update `css/site.css?v=...` across **all** `.html` files in the repo (not just the single page being edited) alongside bumping `CACHE_NAME` in `sw.js`, so mobile browsers and Cloudflare edge cache never serve stale CSS.
- After any Python regex batch edit on HTML files, verify zero literal escaped quotes (`class=\"`) were introduced before deploying.

## Data JSON & Flora Explorer Cache-Busting (`plants_search_index.json`)
- Whenever updating `data/plants_master.json`, `data/garden_crops.json`, or any dataset that regenerates `data/plants_search_index.json`, always bump `DATA_VER` in `js/flora-explorer.js`, bump `js/flora-explorer.js?v=` in `plants.html`, and bump `CACHE_NAME` in `sw.js` before `npm run deploy`.
- Keep `data/plants_search_index.json` and `data/site_stats.json` in `NETWORK_FIRST_RE` in `sw.js`, exclude `plants_search_index.json` (>8 MB) from SW `CacheStorage` in `shouldCacheResponse`, and fetch `plants_search_index.json` with `{ cache: 'no-cache' }` so Flora Explorer totals (`All Plants`, `BC Native Plants`) never drift behind homepage `site_stats.json`.
- Keep every active explorer/modal JS bundle (including `js/flora-explorer.js` and `js/taxa-explorer.js`) in `NETWORK_FIRST_RE` in `sw.js` alongside `?v=` and `CACHE_NAME` bumps so mobile Chrome and Android TWA sessions never serve stale interactive UI scripts via Stale-While-Revalidate.
- When importing `.xlsx` plant spreadsheets, always check for Excel date-mangled Hardiness Zones (`datetime` with `m-d` format, e.g. `2026-03-09` = `Zone 3-9`), decode `Zone {month}-{day}`, and assert `0` date strings remain before writing CSV/JSON.

## Never Override `hidden` with Inline `display:flex`
- Never put inline `style="display:flex;..."` on contextual banners or panels that use the HTML `hidden` attribute (inline `display` overrides `[hidden]`). Always put `display: flex` in a CSS class and keep `[hidden] { display: none !important; }` in `css/site.css`.

## Accessibility & Mobile Floating-Pill Hygiene
- Keep `<h1>` as the **first** heading in the DOM on every page — never place `<h2>`/`<h3>` inside shared `header.html` modals or drawers (use styled `<p>` instead).
- Keep bottom floating admin controls (`Locks` + `Curator`) stacked cleanly in the bottom-right corner so the bottom-left stays clear for studio controls on mobile.

- **Synchronous `site.css`**: Always load `css/site.css` with a plain `<link rel="stylesheet">`. Never use the `preload … onload="this.rel='stylesheet'"` swap (or a `media="print"` swap) for local CSS — it causes FOUC and a hero layout jump on refresh. The async swap is allowed only for Google Fonts.
- **New `<img>` tags**: Always include `width`/`height` and `decoding="async"`; hero/LCP images use `loading="eager" fetchpriority="high"`, below-the-fold images use `loading="lazy"`.
