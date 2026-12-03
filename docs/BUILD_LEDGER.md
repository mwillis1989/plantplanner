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

## D1 Schema & Migrations
- **`migrations/0001_auth.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `users`: `id` (UUID PK), `email` (UNIQUE NOT NULL), `name`, `avatar_url`, `created_at`, `updated_at`, `last_sign_in_at`.
  - `oauth_accounts`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `provider`, `provider_account_id`, `created_at`, UNIQUE `(provider, provider_account_id)`.
  - `sessions`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `token_hash` (SHA-256 UNIQUE), `expires_at`, `created_at`.

## Endpoints, Auth & Middleware
- **`GET /api/health`:** `200 OK`, `{"ok":true,"db":"connected"}`, `Cache-Control: no-store`.
- **Auth Routes (`worker/src/routes/auth.ts`):**
  - `POST /auth/google` (CSRF-checked) & `GET /auth/google/start`: PKCE `S256` + `state` + `nonce` in `HttpOnly; SameSite=Lax` cookies; redirects to Google with `scope=openid email profile` & `prompt=select_account`.
  - `GET /auth/google/callback`: verifies `state`, exchanges code via `arctic`, verifies ID token (`aud`/`iss`/`nonce`) via `jose` JWKS, enforces `email_verified === true` (`/auth/error?error=Verification`), refuses email auto-linking (`/auth/error?error=OAuthAccountNotLinked`), upserts via `D1.batch(...)`, sets `wcpp_session` + `wcpp_toast=welcome`.
  - `POST /auth/logout` (CSRF-checked): deletes session in D1, clears `wcpp_session`, sets `wcpp_toast=signed_out`.
  - `GET /api/auth/me`: returns `{ user | null }` with `Cache-Control: no-store`.
- **Middleware & Helpers:** `sessionMiddleware`, `requirePageAuth` (`302` -> `/login?callbackUrl=...`), `requireApiAuth` (`401` JSON) in `worker/src/middleware/session.ts`; `sanitizeCallbackUrl` in `worker/src/lib/redirect.ts`; Hono `csrf()` on `POST`/`PATCH`/`DELETE` with `/api/webhooks/stripe` exempted.
- **Static Asset Security (`.assetsignore`):** `/.dev.vars`, `/.dev.vars.example`, `/wrangler.jsonc`, `/worker/src/index.ts` return `404`.
- **Service Worker (`sw.js`):** Bypasses `/api`, `/auth`, `/login`, `/profile`, `/dashboard`, `/settings`, `/pricing`, `/admin`, `/unsubscribe`; `CACHE_NAME = "wcpp-cache-v20261202b"`.
- **Checks:** `typecheck` PASS, `lint` PASS, `test` PASS (31/31 Vitest), `build` PASS.

## Conversation Log
- **Conv 1 (`feat/conv-1-worker-d1-bootstrap`):** Scaffolded Worker + Static Assets + D1 + Drizzle + Biome + Vitest, fixed `sw.js`, provisioned `plantproject-db`, deployed staging.
- **Conv 2 (`feat/mission-1-google-auth`):** Added `0001_auth.sql` + Drizzle schema (applied local & remote), `sanitizeCallbackUrl` + 22 unit tests, Google OAuth 2.0 (`arctic` + `jose`) + CSRF + D1 sessions + 6 integration tests, uploaded `AUTH_SECRET`.

## Lessons Learned
1. **Wrangler `compatibility_date` ceiling:** Local `workerd` in Wrangler 4.86.0 supports up to `"2026-05-03"`.
2. **Root-directory asset watch loop:** Pass `--persist-to /tmp/plantproject-wrangler` to `wrangler dev` to avoid `.wrangler/` reload loops.
3. **Arctic `fetch` stubbing in Vitest:** `arctic` passes a `Request` object (not a string/URL) to `fetch`; mocks must read `input.url` when `input instanceof Request`.
