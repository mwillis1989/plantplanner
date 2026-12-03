# West Coast Plant Project — Build Ledger

## Environment & Staging
- **Cloudflare Account:** `Willismdr@gmail.com's Account` (`b887a5c42ea84a307e04abed98835313`)
- **Staging Worker URL:** `https://plantproject.willismdr.workers.dev` (Version `9a51b96d-74bc-43bc-9fc9-86ac4ab174e2` — verified live via Playwright)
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
| `db:generate` / `db:migrate:local` / `db:migrate:remote` / `deploy` | Drizzle & Wrangler D1/deploy scripts |

## D1 Schema & Migrations
- **`migrations/0001_auth.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `users`: `id` (UUID PK), `email` (UNIQUE NOT NULL), `name`, `avatar_url`, `created_at`, `updated_at`, `last_sign_in_at`.
  - `oauth_accounts`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `provider`, `provider_account_id`, `created_at`, UNIQUE `(provider, provider_account_id)`.
  - `sessions`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `token_hash` (SHA-256 UNIQUE), `expires_at`, `created_at`.

- **`migrations/0002_billing.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `subscriptions`: `id` (PK), `user_id` (UNIQUE FK -> `users.id` CASCADE), `stripe_customer_id` (UNIQUE), `stripe_subscription_id` (UNIQUE nullable), `stripe_price_id`, `plan_id`, `status` (`active`|`trialing`|`past_due`|`canceled`|`unpaid`|`incomplete`), `interval`, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `created_at`, `updated_at`.
  - `processed_webhook_events`: `event_id` (PK), `event_type`, `processed_at`.

## Endpoints, Auth UI & Client Exports
- **`GET /api/health`:** `200 OK`, `{"ok":true,"db":"connected"}`, `Cache-Control: no-store`.
- **Auth API Routes (`worker/src/routes/auth.ts`):**
  - `POST /auth/google` (CSRF-checked) & `GET /auth/google/start`: PKCE `S256` + `state` + `nonce` in `HttpOnly; SameSite=Lax` cookies; redirects to Google (`scope=openid email profile`, `prompt=select_account`).
  - `GET /auth/google/callback`: verifies `state`, exchanges code via `arctic`, verifies ID token (`aud`/`iss`/`nonce`) via `jose` JWKS, enforces `email_verified === true`, refuses email auto-linking, upserts via `D1.batch(...)`, sets `wcpp_session` + `wcpp_toast=welcome`.
  - `POST /auth/logout` (CSRF-checked): deletes session in D1, clears `wcpp_session`, sets `wcpp_toast=signed_out`.
  - `GET /api/auth/me`: returns `{ user | null }` with `Cache-Control: no-store`.
- **SSR Auth Views (`worker/src/views/{layout,login,profile,error}.ts`):**
  - `GET /login`: 4-color Google button with submit spinner, `callbackUrl` banner, `UNCONFIGURED_` dev notice, redirects signed-in users.
  - `GET /profile` (`requirePageAuth`): high-res avatar (`referrerpolicy="no-referrer"` + initials fallback), verified badge, joined/last sign-in dates, Switch Account, Sign Out POST form.
  - `GET /auth/error`: friendly copy for `access_denied`, `OAuthAccountNotLinked`, `Configuration`, `Verification`, and default.
- **Zero-Flicker Navbar & Client (`js/wcpp-auth.js`, `header.html`, `worker/src/index.ts`):**
  - `HTMLRewriter` injects `window.__WCPP_SESSION__` (display fields only, never tokens) + `/js/wcpp-auth.js?v=20261202c` into `<head>` (`Cache-Control: private, no-cache` when session cookie present).
  - Mounts `#wcppAuthNavSlot` and `#wcppMobileAuthSlot` with pulse skeleton fallback, accessible `role="menu"` dropdown, `BroadcastChannel("wcpp_auth")` cross-tab sync, and global `window.WCPPToast.show(msg, type)` / `window.WCPPAuth.mount()`.
- **Service Worker (`sw.js`):** Bypasses `/api`, `/auth`, `/login`, `/profile`, `/dashboard`, `/settings`, `/pricing`, `/admin`, `/unsubscribe`; `js/wcpp-auth.js` in `NETWORK_FIRST_RE`; `CACHE_NAME = "wcpp-cache-v20261202c"`.
- **Billing Plan Config (`worker/src/config/plans.ts`):** Exports `PLANS` (`free`: \$0, 25 plants, 2 beds; `pro`: \$6 CAD/mo, \$49 CAD/yr, unlimited + duplicate/export), `isPlanId`, `isBillingInterval`, `getStripePriceIdForPlan`, `resolvePlanFromStripePriceId`.
- **Billing & Stripe Routes (`worker/src/routes/billing.ts`, `worker/src/lib/stripe.ts`):**
  - `POST /api/billing/checkout` (auth + CSRF): lazily links Stripe customer, resolves Price ID from `plans.ts`, returns `{ url }`.
  - `POST /api/billing/portal` (auth + CSRF): creates Stripe Billing Portal session returning to `/settings/billing`.
  - `POST /api/webhooks/stripe` (CSRF-exempt, raw body): verifies `stripe-signature` via `constructEventAsync`, enforces idempotency via `processed_webhook_events`, fetches canonical subscription before `D1.batch(...)` upsert.
- **Checks:** `typecheck` PASS, `lint` PASS, `test` PASS (35/35 Vitest), `build` PASS.

## Conversation Log
- **Conv 1 (`feat/conv-1-worker-d1-bootstrap`):** Scaffolded Worker + Static Assets + D1 + Drizzle + Biome + Vitest, fixed `sw.js`, provisioned `plantproject-db`, deployed staging.
- **Conv 2 (`feat/mission-1-google-auth`):** Added `0001_auth.sql` + Drizzle schema, `sanitizeCallbackUrl` + 22 unit tests, Google OAuth 2.0 (`arctic` + `jose`) + CSRF + D1 sessions + 6 integration tests, uploaded `AUTH_SECRET`.
- **Conv 3 (`feat/mission-1-google-auth` -> merged to `main`):** Built SSR `/login`, `/profile`, `/auth/error`, `HTMLRewriter` session injection, zero-flicker navbar (`header.html` + `js/wcpp-auth.js`), `WCPPToast`, `BroadcastChannel` sync, deployed & verified staging.
- **Conv 4 (`feat/mission-2-stripe-billing`):** Added `plans.ts`, `0002_billing.sql` (local & remote), Stripe SDK (`createFetchHttpClient`, `sk_test_` guard), checkout/portal/webhook routes, and 4 Vitest webhook/checkout tests.

## Lessons Learned
1. **Static Assets `run_worker_first` for `HTMLRewriter`:** Include `"/"` (and exclude HTML partials `!/header.html`, `!/sidebar.html`, `!/footer.html`) in `wrangler.jsonc` `run_worker_first` so the Worker intercepts HTML navigations while static assets bypass it.
2. **Stripe SDK on Cloudflare Workers:** Use `Stripe.createFetchHttpClient()` and `Stripe.createSubtleCryptoProvider()` with `constructEventAsync` for Workers-compatible API calls and webhook verification.
3. **Out-of-order webhook safety:** Always retrieve the canonical subscription from Stripe before upserting inside `D1.batch(...)` alongside `processed_webhook_events`.
