---
trigger: always_on
---
# West Coast Plant Project (`plantproject.ca`) — Architecture Conventions

## Dynamic Bed Simulator Bundle Loading
- Bed Simulator assets (`css/bed-simulator.css`, `js/bed-simulator-core.js`, `js/bed-simulator-ui.js`, `js/garden-map-overlay.js`) are dynamically loaded by `loadBedSimBundle()` in `js/site.js`, **not** via static `<script>` tags in `garden.html`.
- When adding a new script module for the Garden / Bed Simulator, register it in `loadBedSimBundle()` in `js/site.js`.

## External APIs & Persistent Map Layers
- For Google Maps / external APIs, use a **split-key pattern**:
  - Public HTTP-referrer-restricted browser key in `wrangler.jsonc` `vars` (served via `/api/maps/config`).
  - Server-side secret via `wrangler secret put` for Worker-proxied endpoints (e.g., `/api/maps/elevation`) with per-IP rate limiting, `caches.default` caching, and a free fallback (Open-Meteo) when unconfigured.
- Keep persistent third-party DOM hosts (e.g., `#wcppBsGoogleMapHost`) separate from re-rendered SVG layers (`#wcppBsFarmSvgLayer`) so pan/zoom updates never destroy and reload billable map instances.
