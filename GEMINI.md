# West Coast Plant Project (`plantproject.ca`) — Project Rules

## 1. BC Origin Accuracy (`Origin_BC`)
- `data/plants_master_4590.json` (3,083 Native + 1,498 Introduced) and `data/plants_212.json` (206 Native + 6 Introduced) contain **both** Native and Introduced BC flora.
- **Never** assume a non-extra row is BC Native. Always check `String(p.Origin_BC || '').trim().toLowerCase() === 'native'` before rendering a `Native Plant` badge; label introduced rows `Introduced in BC`.
- When computing `_nativeBase` for extended-catalog cultivars/subspecies, filter `native_master4590.csv` strictly to `Origin_BC == 'Native'`. Never stamp non-BC extra subspecies as `Native Plant`.

## 2. Service Worker & Cache-Busting Hygiene
- After **any** edit to `js/`, `css/`, `data/`, or HTML pages, always:
  1. Bump `CACHE_NAME` in `sw.js` (e.g. `wcpp-cache-vYYYYMMDDx`).
  2. Bump `?v=` query strings on modified `<script>` / `<link>` tags and on `data/extra/` fetches in `js/extra-plants.js`.
- Never cache `plants_master_4590.json` or `data/extra/` shards inside Service Worker CacheStorage; keep `js/extra-plants.js` on the Network-First list.

## 3. Botanical Data Hygiene & Taxon Protection
- Run `scripts/clean_plant_database.py` (with built-in zero-leak assertions) whenever importing or rebuilding plant datasets.
- Strip all third-party site chrome (`$25 fee`, `reCAPTCHA`, `Add to Collection`, `Buy Plants`, `IN THIS ARTICLE`, `Read more Read less`, FAQ toxicity strings) and `Gardenia` / `Calscape` site references — while always **protecting valid botanical taxon names** (e.g. genus *Gardenia*, cultivar `'Gardenia'`).
- Preserve numeric commas (`2,000 ft`) when splitting list-style fields.
- Keep external supplier / biocontrol integrations strictly factual in original wording (no copied product names, marketing text, or usage instructions).
- Never generate, embed, or use AI images/artwork anywhere on `plantproject.ca` (real botanical photography + clean vector `<svg>` UI icons only).

## 4. Environment, Routine Publishing & Live Verification
- Use `/home/willismdr/env/bin/python` for data scripts and headless Playwright checks (`pandas`, `numpy`, and Chromium Playwright live there; system `python3` has no `pandas`).
- Work in verified chunks: test locally (`http://127.0.0.1:8765`), merge to `main`, push to `origin/main`, and verify the live deployment on `https://www.plantproject.ca` via Playwright (checking real rendered DOM, zero console/page errors, and active Service Worker version) before finishing each chunk.
- Keep `data/garden_crops.json` columns > index 73 (`References`) explicitly whitelisted in `garden.html` if intended to render.
