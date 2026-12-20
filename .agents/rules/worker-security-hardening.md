---
trigger: always_on
description: Security guardrails for any edit to worker/ routes, middleware, headers, auth, webhooks, public POST endpoints, or wrangler secrets on plantproject.ca. Apply together with the cloudflare-security-check skill.
---

# Worker Security Hardening (plantproject.ca)

Complements the global `user_global` rules. For every change under `worker/src/`, apply these rules **and** automatically read and run `/home/willismdr/.agents/skills/cloudflare-security-check/SKILL.md` before `npm run deploy` — never wait for the user to invoke it.

- **CSRF Covers All Mutations**: The global `csrf()` middleware in `worker/src/index.ts` must cover `POST`, `PUT`, `PATCH`, and `DELETE`. Exempt only signature/token-authenticated webhooks via `CSRF_EXEMPT_PATHS` (`/api/webhooks/stripe`, `/api/webhooks/google-play`, `/api/greenhouse/telemetry`, `/unsubscribe`).
- **Auth + Suspension Together**: Every authenticated route group must enforce session (`401`) **and** `user.suspendedAt` (`403`) via `requireApiAuth` / `requireAdminApi` / `requireAdminPage` or a route-group `.use()` middleware. Never rely on ad-hoc `if (!user)` checks alone. Keep existing 401 JSON payloads (`{ error: "Authentication required" }` on `/api/greenhouse/*`) so `worker/test/*` stays green.
- **Public Write Endpoints**: Any unauthenticated `POST`/`PUT` (e.g. `/api/shop/orders`, `/api/maps/elevation`) needs per-IP rate limiting (`429`) and the optional Turnstile hook (`TURNSTILE_SECRET_KEY` → `siteverify`, skipped when the secret is unset so live checkout never breaks).
- **Baseline Response Headers**: Keep `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and HTTPS-only `Strict-Transport-Security` in the global header middleware. Do not add a strict global HTTP CSP without auditing every static page's third-party origins (GTM, Maps, Stripe, Spotify facades).
- **No CORS Opt-In**: Do not add `cors()` or `Access-Control-Allow-Origin` to authenticated endpoints; APIs stay same-origin.
- **Secrets Only via Wrangler**: Secrets (`AUTH_SECRET`, `STRIPE_*`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, …) live in Wrangler secret bindings and the `AuthBindings` type in `worker/src/lib/auth.ts`, never in `wrangler.jsonc` `vars` or client JS (browser Maps key is the one allowed exception).
- **Safe SQL & Redirects**: D1 queries use `.bind()` only (dynamic `IN (...)` placeholders are fine, raw value interpolation is not). Redirect targets from user input go through `sanitizeCallbackUrl`.
- **Tests Required**: Add or update a vitest case in `worker/src/index.test.ts` for each new guard (headers, CSRF, auth), run `npm run typecheck && npm test`, then after `npm run deploy` verify live with `curl` (headers, cross-origin `PUT` → `403`, unauthenticated `/api/greenhouse/projects` → `401`).
