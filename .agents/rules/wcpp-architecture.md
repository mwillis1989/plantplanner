# West Coast Plant Project (plantproject.ca) — Architecture Rules

## Stack
- **Runtime & Hosting:** Cloudflare Workers + Static Assets (`wrangler.jsonc`), `*.workers.dev` staging (do not touch `www.plantproject.ca` GitHub Pages DNS until cutover).
- **Backend:** Hono (`worker/src/index.ts`), Drizzle ORM + Cloudflare D1 (`plantproject-db`, `migrations/`), Arctic (OAuth).
- **Tooling:** Node 20 LTS (`~/.config/nvm`), TypeScript (`strict`), Biome (`biome check worker scripts`), Vitest (`vitest run`).

## File Map
- `worker/src/index.ts` — Hono Worker entrypoint (`/api/health`, `ASSETS.fetch` passthrough).
- `worker/src/db/schema.ts` & `migrations/` — Drizzle D1 schema and SQL migrations.
- `wrangler.jsonc` — Worker, D1 (`DB`), Static Assets (`ASSETS`, `run_worker_first`), observability.
- `.assetsignore` — Blocks server/config/secret files from static asset deployment.
- `sw.js` — Offline Service Worker (must bypass dynamic/auth/API routes).
- `docs/BUILD_LEDGER.md` — Persistent deployment, verification, and lessons log.

## Token Discipline — DO NOT Read Large Legacy JS Wholesale
- **Never** read `js/site.js` or `js/bed-simulator-*.js` end-to-end. Use targeted line reads at verified hooks only:
  - `js/site.js`: lines `2626-2685` & `2880-2893`
  - `js/bed-simulator-core.js`: lines `6824-7060`
  - `js/bed-simulator-ui.js`: lines `5239`, `5970-6005`, `7126`
  - `header.html`: lines `523-549`
  - `js/admin.js`: lines `109-130`

## Security, `.assetsignore` & `sw.js` Rules
- **`.assetsignore`:** Must always exclude `.dev.vars*`, `.env*`, `worker/`, `migrations/`, `scripts/`, `docs/`, `.agents/`, `node_modules/`, `.git/`, `dist/`, `package*.json`, `wrangler.jsonc`, `tsconfig.json`, `vitest.config.ts`, `drizzle.config.ts`, `biome.json`, `GEMINI.md`, `*.py`.
- **`sw.js`:** Bypass fetch handler completely for all HTML document navigations (`if (req.mode === "navigate") return;`) and for `/^\/(api|auth|login|profile|dashboard|settings|pricing|admin|unsubscribe)(\/|$)/i`. Never precache or SW-cache HTML pages (they carry Worker-injected `window.__WCPP_SESSION__` state), and never call `fetch(req, { redirect: "manual" })` on navigation requests (causes Chrome `ERR_FAILED`). Never cache responses with `Cache-Control: no-store` or `Set-Cookie`. Always bump `CACHE_NAME` after asset/SW edits.
- **Secrets:** Never read or print `.env*` or `.dev.vars` values (inspect keys with `cut -d= -f1` only). Never commit `.dev.vars`. Never run destructive DB commands.
- **Media:** Never generate or embed AI images/artwork (real botanical photography + clean `<svg>` UI icons only).

## Verification
- Use `/home/willismdr/env/bin/python` for Playwright headless browser checks and Python data scripts.
- Run `npm run typecheck && npm run lint && npm run test && npm run build` before committing.
- When running `wrangler dev` locally with `assets.directory: "."`, pass `--persist-to /tmp/plantproject-wrangler` to avoid `.wrangler/` file-watcher reload loops.
