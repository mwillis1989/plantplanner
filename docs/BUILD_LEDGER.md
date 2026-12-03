# West Coast Plant Project — Build Ledger

## Environment & Staging
- **Cloudflare Account:** `Willismdr@gmail.com's Account` (`b887a5c42ea84a307e04abed98835313`)
- **Staging Worker URL:** `https://plantproject.willismdr.workers.dev`
- **Production DNS (untouched):** `https://www.plantproject.ca` (GitHub Pages)
- **D1 Database:** `plantproject-db` (`80682cff-aee0-4f65-9790-5f7d89d9a767`, region `WNAM`, binding `DB`)
- **Node Tooling:** Node `v20.20.2` LTS / npm `10.8.2` via `nvm` (`~/.config/nvm`)

## NPM Scripts (`package.json`)
| Script | Command |
| --- | --- |
| `dev` | `wrangler dev --port 8787` (use `--persist-to /tmp/plantproject-wrangler` to avoid root watch loop) |
| `typecheck` | `tsc --noEmit` |
| `lint` | `biome check worker scripts` |
| `test` | `vitest run` |
| `build` | `wrangler deploy --dry-run --outdir dist` |
| `db:generate` | `drizzle-kit generate` |
| `db:migrate:local` | `wrangler d1 migrations apply plantproject-db --local` |
| `db:migrate:remote` | `wrangler d1 migrations apply plantproject-db --remote` |
| `deploy` | `wrangler deploy` |

## Endpoints & Verification Status
- **`GET /api/health`:** `200 OK`, `{"ok":true,"db":"connected"}`, `Cache-Control: no-store` (verified locally & on staging via `SELECT 1`).
- **Static Asset Security (`.assetsignore`):** `/.dev.vars`, `/.dev.vars.example`, `/wrangler.jsonc`, `/worker/src/index.ts` all return `404` locally and on staging.
- **Service Worker (`sw.js`):** Bypasses `/api`, `/auth`, `/login`, `/profile`, `/dashboard`, `/settings`, `/pricing`, `/admin`, `/unsubscribe`; skips caching `no-store` and `Set-Cookie`; preserves `redirect: "manual"` on navigation fetches; `CACHE_NAME = "wcpp-cache-v20261202b"`.
- **Checks:** `typecheck` PASS, `lint` PASS, `test` PASS (3/3 Vitest), `build` PASS, Playwright `/` & `/garden.html` 0 console/page errors (local & staging).

## Conversation Log
- **Conv 1 (`feat/conv-1-worker-d1-bootstrap`):** Installed Node 20 LTS via nvm, scaffolded Cloudflare Worker + Static Assets + D1 + Drizzle + Biome + Vitest, fixed `sw.js` dynamic-route bypass, provisioned `plantproject-db`, deployed staging Worker, installed persistent learning rules & ledger.

## Lessons Learned
1. **Wrangler `compatibility_date` ceiling:** Local `workerd` in Wrangler 4.86.0 supports up to `"2026-05-03"`; a newer date prevents `wrangler dev` from booting.
2. **Root-directory asset watch loop:** Because `assets.directory` is `"."`, local `wrangler dev` triggers reload loops when writing D1 state into `.wrangler/`; pass `--persist-to /tmp/plantproject-wrangler` for stable local dev.
3. **SW navigation redirects on Cloudflare Assets:** Cloudflare Static Assets redirects `*.html` (e.g. `/garden.html` -> `307 /garden`); `sw.js` must pass `redirect: isNavigation ? "manual" : "follow"` to `fetch(req, ...)` or Chromium aborts navigation with `net::ERR_FAILED`.
