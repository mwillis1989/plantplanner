# West Coast Plant Project — Build Ledger

## Environment & Staging
- **Cloudflare Account:** `Willismdr@gmail.com's Account` (`b887a5c42ea84a307e04abed98835313`)
- **Staging Worker URL:** `https://plantproject.willismdr.workers.dev` (Version `d68eb223-15ed-4a9c-98c4-6cf0a0a4d4d8` — verified live)
- **Production Custom Domain (LIVE):** `https://www.plantproject.ca` (Cloudflare Workers Custom Domain, Version `2b6c0340-bb19-460f-8d63-ffc1d71690e3`, `ENVIRONMENT="production"`, Stripe Live Mode active, `willismdr@gmail.com` granted `ADMIN`)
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
| `db:generate` / `db:migrate:local` / `db:migrate:remote` / `admin:grant` / `deploy` | Drizzle, Wrangler D1, RBAC admin grant CLI (`npm run admin:grant -- <email> [--remote]`), & deploy scripts |

## D1 Schema & Migrations
- **`migrations/0001_auth.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `users`: `id` (UUID PK), `email` (UNIQUE NOT NULL), `name`, `avatar_url`, `created_at`, `updated_at`, `last_sign_in_at`.
  - `oauth_accounts`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `provider`, `provider_account_id`, `created_at`, UNIQUE `(provider, provider_account_id)`.
  - `sessions`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `token_hash` (SHA-256 UNIQUE), `expires_at`, `created_at`.

- **`migrations/0002_billing.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `subscriptions`: `id` (PK), `user_id` (UNIQUE FK -> `users.id` CASCADE), `stripe_customer_id` (UNIQUE), `stripe_subscription_id` (UNIQUE nullable), `stripe_price_id`, `plan_id`, `status` (`active`|`trialing`|`past_due`|`canceled`|`unpaid`|`incomplete`), `interval`, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `created_at`, `updated_at`.
  - `processed_webhook_events`: `event_id` (PK), `event_type`, `processed_at`.

- **`migrations/0003_garden_workspace.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `saved_plants`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `plant_id`, `common_name`, `latin_name`, `category` (`native`|`garden`), `nickname`, `notes`, `created_at`, `updated_at`, UNIQUE `(user_id, plant_id)`.
  - `garden_bed_designs`: `id` (PK), `user_id` (FK -> `users.id` CASCADE), `name`, `width` (real), `length` (real), `unit` (`ft`|`m`|`in`), `layout_data` (JSON text), `notes`, `created_at`, `updated_at`.

- **`migrations/0004_newsletter_and_admin.sql`** (applied local & remote) + `worker/src/db/schema.ts`:
  - `users` additive columns: `newsletter_opt_in` (default `0`), `newsletter_updated_at`, `newsletter_unsubscribe_token` (UNIQUE index, backfilled + generated on signup), `onboarding_completed_at`, `role` (default `'USER'`), `suspended_at`.
  - `audit_logs`: `id` (PK), `actor_user_id` (FK -> `users.id` SET NULL), `action`, `target_type`, `target_id`, `metadata_json`, `created_at`.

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
  - `HTMLRewriter` injects `window.__WCPP_SESSION__` (display fields only, never tokens) + `/js/wcpp-auth.js?v=20261202d` into `<head>` (`Cache-Control: private, no-cache` when session cookie present).
  - Mounts `#wcppAuthNavSlot` and `#wcppMobileAuthSlot` with pulse skeleton fallback, accessible `role="menu"` dropdown (Profile, Billing, Pricing, Switch Account, Sign Out), `BroadcastChannel("wcpp_auth")` cross-tab sync, and global `window.WCPPToast.show(msg, type)` / `window.WCPPAuth.mount()`.
- **Service Worker (`sw.js`):** Bypasses `/api`, `/auth`, `/login`, `/profile`, `/dashboard`, `/settings`, `/pricing`, `/admin`, `/unsubscribe`; `js/wcpp-auth.js` & `js/wcpp-cloud-sync.js` in `NETWORK_FIRST_RE`; `CACHE_NAME = "wcpp-cache-v20261202g"`.
- **Admin RBAC, Curator Studio & Legal/Error Views (`worker/src/routes/admin.ts`, `worker/src/views/{admin,legal,errors}.ts`, `scripts/admin-grant.ts`):**
  - `requireAdminPage` & `requireAdminApi` (`302` -> `/login` if signed out; `403` for `role !== "ADMIN"` or `suspended_at IS NOT NULL`).
  - `GET /admin` (live D1 metrics + recent `audit_logs` + link to `/admin/curator`), `GET /admin/users` (search + `?newsletter=opted_in` filter + suspend/unsuspend logged to `audit_logs`), `GET /admin/subscriptions`, `GET /api/admin/newsletter/export.csv` (RFC-4180 CSV of `newsletter_opt_in = 1` users).
  - `/admin.html` & `/admin/curator` protected behind `requireAdminPage`; `js/admin.js` authorizes via `window.__WCPP_SESSION__?.role === "ADMIN"` (client passphrase removed); `#headerCuratorBtn` / `#desktopDdCuratorBtn` / `#mobileCuratorBtn` hidden unless `role === "ADMIN"`.
  - Branded SSR `/privacy`, `/terms`, `/contact` (`[COMPANY_NAME]` placeholder), plus Worker `notFound` (404) and `onError` (500, preserving `HTTPException` responses with zero stack trace leaks).
- **Account, Onboarding & Dashboard (`worker/src/routes/account.ts`, `worker/src/views/{onboarding,unsubscribe,dashboard,settings}.ts`):**
  - `GET/POST /onboarding` (`requirePageAuth`): skippable welcome card (display name + unchecked newsletter opt-in + quick jumps).
  - `GET/POST /unsubscribe` (public, CSRF-exempt): one-click opt-out via `?token=` (`400` on invalid/missing token).
  - `GET /dashboard` (`requirePageAuth`): real DB bed designs + saved plants + live usage/limits + plan & newsletter pills.
  - `GET /settings` (`requirePageAuth`) + `PATCH /api/account/{profile,newsletter}`, `POST /api/account/logout-all`, `POST /api/account/delete` (requires `"DELETE"`, cancels active Stripe subscription first, deletes user & related rows, redirects to `/?deleted=1`).
- **Workspace APIs & SSR Dashboards (`worker/src/routes/{saved-plants,garden-beds}.ts`, `worker/src/views/dashboard-{plants,beds}.ts`, `js/wcpp-cloud-sync.js`):**
  - `GET/POST /api/saved-plants`, `PATCH/DELETE /api/saved-plants/:id` (25-plant Free limit -> `402 LIMIT_REACHED`); `GET /dashboard/plants` (`requirePageAuth`).
  - `GET/POST /api/garden-beds`, `GET/PATCH/DELETE /api/garden-beds/:id` (2-bed Free limit -> `402`, strict cross-user `404`), `POST /api/garden-beds/:id/duplicate` & `export-check` (Pro-only -> `403 PRO_REQUIRED`); `GET /dashboard/beds` (`requirePageAuth`).
  - `js/wcpp-cloud-sync.js` (injected via `HTMLRewriter` + `layout.ts`): optimistic heart sync + `pending_saved_plant` guest rescue (`js/site.js`), Bed Designer cloud bridge + `pending_bed_draft` rescue + Pro export/duplicate gating (`bed-simulator-core.js`, `bed-simulator-ui.js`).
- **Billing Plan Config (`worker/src/config/plans.ts`):** Exports `PLANS` (`free`: \$0, 25 plants, 2 beds; `pro`: \$6 CAD/mo, \$49 CAD/yr, unlimited + duplicate/export), `isPlanId`, `isBillingInterval`, `getStripePriceIdForPlan`, `resolvePlanFromStripePriceId`.
- **Server Entitlements (`worker/src/lib/entitlements.ts`):** Exports `getUserEntitlements(db, userId, now?)`, `hasFeatureAccess(db, userId, featureKey, now?)`, `checkUsageLimit(db, userId, resource, currentCount, now?)`, `requireFeature(db, userId, featureKey, now?)`, `getUserUsageCounts(db, userId)` (queries `saved_plants` & `garden_bed_designs`). Enforces 3-day `past_due` grace period, `canceled` access until `currentPeriodEnd`, and non-destructive downgrades.
- **Billing & Stripe Routes (`worker/src/routes/billing.ts`, `worker/src/lib/stripe.ts`, `worker/src/views/{pricing,billing}.ts`):**
  - `GET /pricing`: SSR CAD Monthly/Yearly toggle (`Save ~32%`), Free vs Pro cards from `plans.ts`, Checkout CTA (`POST /api/billing/checkout`), `?checkout=canceled` notice, FAQ.
  - `GET /settings/billing` (`requirePageAuth`): current plan badge, status pill (`Cancels on [Date]`, `Past due — grace period`), renewal date, live usage bars, Billing Portal CTA (`POST /api/billing/portal`), read-only `?checkout=success` banner.
  - `POST /api/billing/checkout` & `POST /api/billing/portal` (auth + CSRF); `POST /api/webhooks/stripe` (CSRF-exempt, raw body, idempotent `D1.batch`).
- **Checks:** `typecheck` PASS, `lint` PASS, `test` PASS (50/50 Vitest), `build` PASS.

## Conversation Log
- **Conv 1 (`feat/conv-1-worker-d1-bootstrap`):** Scaffolded Worker + Static Assets + D1 + Drizzle + Biome + Vitest, fixed `sw.js`, provisioned `plantproject-db`, deployed staging.
- **Conv 2 (`feat/mission-1-google-auth`):** Added `0001_auth.sql` + Drizzle schema, `sanitizeCallbackUrl` + 22 unit tests, Google OAuth 2.0 (`arctic` + `jose`) + CSRF + D1 sessions + 6 integration tests, uploaded `AUTH_SECRET`.
- **Conv 3 (`feat/mission-1-google-auth` -> merged to `main`):** Built SSR `/login`, `/profile`, `/auth/error`, `HTMLRewriter` session injection, zero-flicker navbar (`header.html` + `js/wcpp-auth.js`), `WCPPToast`, `BroadcastChannel` sync, deployed & verified staging.
- **Conv 4 (`feat/mission-2-stripe-billing`):** Added `plans.ts`, `0002_billing.sql` (local & remote), Stripe SDK (`createFetchHttpClient`, `sk_test_` guard), checkout/portal/webhook routes, and 4 Vitest webhook/checkout tests.
- **Conv 5 (`feat/mission-2-stripe-billing` -> merged to `main`):** Added server entitlements (`entitlements.ts` + 4 unit tests), SSR `/pricing` & `/settings/billing` views, dropdown Billing/Pricing links, deployed & verified staging.
- **Conv 6 (`feat/mission-3-garden-workspace-and-ops`):** Added `0003_garden_workspace.sql` (local & remote), `saved-plants.ts` & `garden-beds.ts` APIs, SSR `/dashboard/plants` & `/dashboard/beds`, `js/wcpp-cloud-sync.js` + surgical hooks, `workspace.test.ts` (41/41 tests).
- **Conv 7 (`feat/mission-3-garden-workspace-and-ops`):** Added `0004_newsletter_and_admin.sql` (local & remote), `/onboarding`, `/unsubscribe`, `/dashboard`, `/settings`, `account.ts` APIs (profile, newsletter, logout-all, Stripe-first account delete), navbar links + `/?deleted=1` toast, `account-newsletter.test.ts` (45/45 tests).
- **Conv 8 (`feat/mission-3-garden-workspace-and-ops` -> merged to `main`):** Added `requireAdminPage`/`requireAdminApi` + suspended-user rejection, `scripts/admin-grant.ts`, SSR `/admin` console + `/admin/users` + `/admin/subscriptions` + RFC-4180 `/api/admin/newsletter/export.csv`, protected `/admin.html` & `/admin/curator`, migrated `js/admin.js` to server RBAC, added SSR `/privacy`, `/terms`, `/contact` & branded `404`/`500` handlers, `admin-rbac.test.ts` (50/50 tests), deployed staging & merged to `main`.

## Lessons Learned
1. **Static Assets `run_worker_first` for `HTMLRewriter`:** Include `"/"` (and exclude HTML partials `!/header.html`, `!/sidebar.html`, `!/footer.html`) in `wrangler.jsonc` `run_worker_first` so the Worker intercepts HTML navigations while static assets bypass it.
2. **SQLite `ALTER TABLE` Unique Columns:** SQLite/D1 rejects `ALTER TABLE ... ADD COLUMN ... UNIQUE`; add the nullable column first, backfill with `lower(hex(randomblob(24)))`, then create a `UNIQUE INDEX`.
3. **Stripe-First Account Deletion:** Always cancel any active Stripe subscription before deleting D1 user/session rows, and abort with `502` if Stripe cancellation fails so users are never billed after deletion.
4. **Hono `onError` & `HTTPException`:** Always check `if (err instanceof HTTPException) return err.getResponse()` inside `app.onError` so middleware exceptions (such as Hono's `csrf()` 403) are not converted into `500` responses.
