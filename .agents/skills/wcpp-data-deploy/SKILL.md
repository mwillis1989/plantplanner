---
name: wcpp-data-deploy
description: Runbook for cleaning plant datasets, rebuilding data/extra/ shards, cache-busting sw.js and asset URLs, and verifying local & live plantproject.ca deployments via Playwright.
---

# WCPP Data Cleanup & Deployment Runbook

Use this skill whenever cleaning plant CSV/JSON datasets, rebuilding `data/extra/`, or publishing updates to `https://www.plantproject.ca`.

## 1. Environment
Always use `/home/willismdr/env/bin/python` for Python scripts and headless Playwright checks (system `python3` does not have `pandas`, `numpy`, or `playwright`).

## 2. Cleaning & Rebuilding `data/extra/`
Run the standalone cleaner and shard builder from `/home/willismdr/plantplanner`:

```bash
# Audit existing data without writing
/home/willismdr/env/bin/python scripts/clean_plant_database.py --audit-only

# Rebuild data/extra/ shards with strict BC Origin_BC native checks & zero-leak assertions
/home/willismdr/env/bin/python scripts/clean_plant_database.py --build-extra

# Clean local master CSV/JSON archives (writes to *_clean outputs without overwriting raw backups)
/home/willismdr/env/bin/python scripts/clean_plant_database.py --clean-local
```

Verify zero leaks before committing:
- `0` hits for `calscape` and `0` hits for `gardenia.net` across the repo (while preserving valid botanical names such as genus *Gardenia* and cultivar `'Gardenia'`).
- `0` boilerplate hits (`$25 fee`, `reCAPTCHA`, `Add to Collection`, `Buy Plants`, `IN THIS ARTICLE`, `Read more Read less`, scraped FAQ toxicity strings).
- `0` `_nativeBase` flags pointing to `Introduced` BC flora.

## 3. Post-Edit Cache-Busting Checklist
After **any** edit to `js/`, `css/`, `data/`, or HTML pages:
1. Bump `CACHE_NAME` in `sw.js` (e.g., `wcpp-cache-v20261129c`).
2. Confirm `js/extra-plants.js` remains in `NETWORK_FIRST_RE` and `shouldCacheResponse` excludes both `plants_master_4590.json` and `/\/data\/extra\//i`.
3. Bump `?v=` query strings on every modified `<script>` and `<link>` tag across affected HTML files.
4. If `data/extra/` was rebuilt, bump `DATA_VER` in `js/extra-plants.js`.

## 4. Local & Live Playwright Verification Checklist
1. Start a local static server from `/home/willismdr/plantplanner`:
   ```bash
   /home/willismdr/env/bin/python -m http.server 8765 --bind 127.0.0.1
   ```
2. Run headless Chromium Playwright checks against `http://127.0.0.1:8765`:
   - Zero `console.error` and zero `pageerror` events across all touched pages.
   - Verify origin badge accuracy:
     - Native BC flora (e.g. *Camassia quamash* / Common Camas) -> green `Native Plant`.
     - Introduced BC flora (e.g. *Taraxacum officinale* / Dandelion, *Acer rubrum*, *Abies concolor*) -> amber `Introduced in BC`.
     - Extended catalog species / cultivars / non-BC subspecies (e.g. *Acer glabrum var. diffusum*) -> `Non-Native Plant` (+ `Cultivar` or `Subspecies / Var.`).
   - Verify interactive flows (search, toggles, modal hydration, variant switcher, companion links) and zero scraped boilerplate in rendered DOM.
3. Merge branch to `main`, push to `origin/main`, wait for GitHub Pages deploy, and re-run the Playwright verification against `https://www.plantproject.ca` (also confirming the new `sw.js` `CACHE_NAME` is live).
