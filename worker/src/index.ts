import { Hono } from "hono";
import { runScheduledGoveeSync } from "./routes/greenhouse";
import { getCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import {
  type AppEnv,
  type AuthBindings,
  getGoogleCredentials,
  SESSION_COOKIE_NAME,
} from "./lib/auth";
import {
  getGreenhouseAccess,
  getUserEntitlements,
  getUserUsageCounts,
} from "./lib/entitlements";
import { getPlayCatalogConfig } from "./lib/google-play";
import {
  canUserBypassLocks,
  getLocksForPath,
  isAdminRole,
  isProtectedLockPath,
  normalizeLockPath,
  serializeLocksForClient,
  toClientLockPayload,
} from "./lib/locks";
import { sanitizeCallbackUrl } from "./lib/redirect";
import {
  applySiteCopyRewriter,
  buildLayoutEarlyPaintCss,
  getSiteCopyPayload,
  serializeSiteCopyForClient,
} from "./lib/site-copy";
import { requirePageAuth, sessionMiddleware } from "./middleware/session";
import { accountRoutes } from "./routes/account";
import { adminRoutes } from "./routes/admin";
import { authRoutes } from "./routes/auth";
import { curatorRoutes } from "./routes/curator";
import { shopOrdersRoutes } from "./routes/shop-orders";
import { billingRoutes } from "./routes/billing";
import {
  type GardenBedDbRow,
  gardenBedsRoutes,
  toGardenBedApi,
} from "./routes/garden-beds";
import { greenhouseRoutes } from "./routes/greenhouse";
import { mapsRoutes } from "./routes/maps";
import { plantsRoutes } from "./routes/plants";
import { propagationRoutes } from "./routes/propagation";
import { solarRoutes } from "./routes/solar";
import { taxaRoutes } from "./routes/taxa";
import { identifyRoutes } from "./routes/identify";
import { myPlantsRoutes } from "./routes/my-plants";
import { shopInventoryRoutes } from "./routes/shop-inventory";
import {
  type SavedPlantDbRow,
  savedPlantsRoutes,
  toSavedPlantApi,
} from "./routes/saved-plants";
import { renderBillingPage } from "./views/billing";
import { renderDashboardPage } from "./views/dashboard";
import { renderDashboardBedsPage } from "./views/dashboard-beds";
import {
  renderDashboardGreenhousesPage,
  toGreenhouseProjectSummary,
} from "./views/dashboard-greenhouses";
import { renderDashboardPlantsPage } from "./views/dashboard-plants";
import { renderAuthErrorPage } from "./views/error";
import { renderNotFoundPage, renderServerErrorPage } from "./views/errors";
import { applyPlantSeoRewriter, buildPlantSeoMeta } from "./lib/plant-seo";
import { AUTH_ASSET_VERSION, serializeSessionForClient } from "./views/layout";
import {
  renderContactPage,
  renderDeleteAccountPage,
  renderPrivacyPage,
  renderTermsPage,
} from "./views/legal";
import { renderLoginPage } from "./views/login";
import { renderLockedPage } from "./views/locked-page";
import { renderOnboardingPage } from "./views/onboarding";
import { renderPricingPage } from "./views/pricing";
import { renderProfilePage } from "./views/profile";
import { renderSettingsPage } from "./views/settings";
import { renderUnsubscribePage } from "./views/unsubscribe";

export type Bindings = AuthBindings;

const CSRF_EXEMPT_PATHS = new Set<string>([
  "/api/webhooks/stripe",
  "/api/webhooks/google-play",
  "/api/greenhouse/telemetry",
  "/unsubscribe",
]);
const PARTIAL_HTML_PATHS = new Set<string>([
  "/header.html",
  "/sidebar.html",
  "/footer.html",
]);
const csrfProtection = csrf();

const app = new Hono<AppEnv>();

const LEGACY_REDIRECTS: Record<string, { target: string; defaultParams?: Record<string, string> }> = {
  "/nativeplants": { target: "/plant-planner.html", defaultParams: { mode: "compare" } },
  "/nativeplants.html": { target: "/plant-planner.html", defaultParams: { mode: "compare" } },
  "/native-plant-2": { target: "/plant-planner.html" },
  "/native-plant-2.html": { target: "/plant-planner.html" },
  "/plant-quiz": { target: "/plant-planner.html", defaultParams: { mode: "matchmaker" } },
  "/plant-quiz.html": { target: "/plant-planner.html", defaultParams: { mode: "matchmaker" } },
  "/home": { target: "/" },
  "/home.html": { target: "/" },
};

const ADMIN_APP_HOSTNAME = "admin.plantproject.ca";

function isAllowedOnAdminHost(pathname: string): boolean {
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/admin.html" ||
    pathname === "/login" ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/curator/") ||
    pathname === "/api/updates" ||
    pathname.startsWith("/api/updates/") ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/api/health" ||
    pathname === "/admin-manifest.json" ||
    pathname === "/admin-sw.js" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/sitemap-pages.xml" ||
    pathname === "/sitemap-plants.xml" ||
    pathname === "/llms.txt" ||
    pathname === "/header.html" ||
    pathname === "/footer.html" ||
    pathname.startsWith("/js/") ||
    pathname.startsWith("/css/") ||
    pathname.startsWith("/data/") ||
    pathname.startsWith("/admin-icon") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/icon")
  ) {
    return true;
  }
  return false;
}

app.use("*", async (c, next) => {
  const url = new URL(c.req.url);
  const method = c.req.method.toUpperCase();
  if (url.hostname === "plantproject.ca" && (method === "GET" || method === "HEAD")) {
    url.hostname = "www.plantproject.ca";
    return c.redirect(url.toString(), 301);
  }
  if (url.hostname === ADMIN_APP_HOSTNAME) {
    if (url.pathname === "/robots.txt") {
      return c.text("User-agent: *\nDisallow: /\n", 200, {
        "X-Robots-Tag": "noindex, nofollow",
        "Cache-Control": "no-store",
      });
    }
    if (url.pathname === "/" && (method === "GET" || method === "HEAD")) {
      return c.redirect("/admin", 302);
    }
    if (!isAllowedOnAdminHost(url.pathname)) {
      if (method === "GET" || method === "HEAD") {
        const publicDest = new URL(url.pathname + url.search, "https://www.plantproject.ca");
        return c.redirect(publicDest.toString(), 302);
      }
      return c.json({ error: "Not available on admin origin" }, 404);
    }
  }
  await next();
  if (url.hostname.endsWith(".workers.dev") || url.hostname === ADMIN_APP_HOSTNAME) {
    c.res.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
});

app.use("*", async (c, next) => {
  await next();
  if (!c.res.headers.has("X-Content-Type-Options")) {
    c.res.headers.set("X-Content-Type-Options", "nosniff");
  }
  if (!c.res.headers.has("Referrer-Policy")) {
    c.res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  if (!c.res.headers.has("X-Frame-Options")) {
    c.res.headers.set("X-Frame-Options", "SAMEORIGIN");
  }
  if (!c.res.headers.has("Permissions-Policy")) {
    c.res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  }
  if (c.req.url.startsWith("https://") && !c.res.headers.has("Strict-Transport-Security")) {
    c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
});

app.use("*", async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === "GET" || method === "HEAD") {
    const decodedPath = (() => {
      try {
        return decodeURIComponent(c.req.path);
      } catch {
        return c.req.path;
      }
    })();
    if (/^\/\\?"\//.test(decodedPath)) {
      const cleanPath = decodedPath.replace(/^\/\\?"/, "").replace(/\\?"$/, "");
      const reqUrl = new URL(c.req.url);
      const cleanParams = new URLSearchParams();
      reqUrl.searchParams.forEach((v, k) => {
        cleanParams.set(k, v.replace(/\\?"$/, ""));
      });
      const qs = cleanParams.toString();
      return c.redirect(qs ? `${cleanPath}?${qs}` : cleanPath, 301);
    }
    const lowerPath = c.req.path.toLowerCase();
    const speciesMatch = lowerPath.match(/^\/species-([a-z0-9-]+?)(?:\.html)?$/);
    if (speciesMatch) {
      return c.redirect(`/plants.html?plant=${encodeURIComponent(speciesMatch[1])}`, 301);
    }
    if (lowerPath === "/species.html" || lowerPath === "/species") {
      const reqUrl = new URL(c.req.url);
      const plant = reqUrl.searchParams.get("plant");
      return c.redirect(plant ? `/plants.html?plant=${encodeURIComponent(plant)}` : "/plants.html", 301);
    }
    const rule = LEGACY_REDIRECTS[lowerPath];
    if (rule) {
      const reqUrl = new URL(c.req.url);
      const dest = new URL(rule.target, reqUrl.origin);
      if (rule.defaultParams) {
        for (const [k, v] of Object.entries(rule.defaultParams)) {
          if (!reqUrl.searchParams.has(k)) dest.searchParams.set(k, v);
        }
      }
      reqUrl.searchParams.forEach((v, k) => dest.searchParams.set(k, v));
      const loc = dest.pathname + (dest.search || "");
      return c.redirect(loc, 301);
    }
  }
  await next();
});

app.use("*", async (c, next) => {
  if (CSRF_EXEMPT_PATHS.has(c.req.path)) {
    await next();
    return;
  }
  const method = c.req.method.toUpperCase();
  if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
    return csrfProtection(c, next);
  }
  await next();
});

app.use("*", sessionMiddleware);

app.get("/api/health", async (c) => {
  c.header("Cache-Control", "no-store");
  try {
    const row = await c.env.DB.prepare("SELECT 1 AS ok").first<{
      ok: number;
    }>();
    if (row?.ok === 1) {
      return c.json({ ok: true, db: "connected" }, 200);
    }
    return c.json({ ok: false, db: "unexpected" }, 503);
  } catch {
    return c.json({ ok: false, db: "error" }, 503);
  }
});

app.get("/robots.txt", async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

app.get("/login", (c) => {
  c.header("Cache-Control", "no-store");
  const reqUrl = new URL(c.req.url);
  const isAdminOrigin = reqUrl.hostname === ADMIN_APP_HOSTNAME;
  const rawCallback = c.req.query("callbackUrl");
  const callbackUrl = sanitizeCallbackUrl(
    rawCallback,
    isAdminOrigin ? "/admin" : "/profile",
  );
  const user = c.get("user");
  if (user) {
    return c.redirect(callbackUrl, 302);
  }
  if (isAdminOrigin) {
    const safeAdminTarget = callbackUrl.startsWith("/admin")
      ? callbackUrl
      : "/admin";
    const handoffHref = `https://www.plantproject.ca/auth/admin-handoff?callbackUrl=${encodeURIComponent(safeAdminTarget)}`;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Admin Sign In — West Coast Plant Project</title>
  <link rel="icon" type="image/svg+xml" href="/admin-icon.svg?v=20261206d" />
  <link rel="apple-touch-icon" href="/admin-icon-192.png?v=20261206d" />
  <link rel="manifest" href="/admin-manifest.json?v=20261206d" />
  <meta name="theme-color" content="#14532d" />
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f6f8f5; color: #1f2937; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 1.5rem; }
    .card { width: 100%; max-width: 420px; background: #ffffff; border: 1px solid #d1d5db; border-radius: 18px; padding: 2rem; box-shadow: 0 18px 40px rgba(15, 23, 42, 0.1); text-align: center; }
    .badge { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.25rem 0.7rem; border-radius: 999px; background: #d8f3dc; color: #14532d; font-size: 0.78rem; font-weight: 800; margin-bottom: 1rem; }
    h1 { margin: 0 0 0.5rem; font-size: 1.45rem; color: #14532d; }
    p { margin: 0 0 1.35rem; font-size: 0.9rem; color: #4b5563; line-height: 1.5; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.55rem; width: 100%; box-sizing: border-box; padding: 0.8rem 1rem; border-radius: 12px; background: #14532d; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 0.95rem; }
    .btn:hover { background: #166534; }
    .note { margin-top: 1.1rem; font-size: 0.78rem; color: #6b7280; }
  </style>
</head>
<body>
  <main class="card">
    <img src="/admin-icon.svg" alt="" width="64" height="64" style="border-radius:14px;margin-bottom:0.85rem;" />
    <div><span class="badge">Isolated Admin Origin &middot; admin.plantproject.ca</span></div>
    <h1>WCPP Admin App</h1>
    <p>Administrator sign-in required. Sessions on this origin are isolated from the public Plant Project app and use zero-cache transport.</p>
    <a class="btn" href="${handoffHref}">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      Sign In as Administrator
    </a>
    <p class="note">Restricted to accounts with <code>ADMIN</code> role in D1. Public visitors are redirected to <a href="https://www.plantproject.ca/" style="color:#14532d;font-weight:700;">plantproject.ca</a>.</p>
  </main>
</body>
</html>`;
    return c.html(html, 200);
  }
  const { clientId } = getGoogleCredentials(c.env);
  c.header("X-Robots-Tag", "noindex, nofollow");
  const html = renderLoginPage({
    user: null,
    callbackUrl,
    hasCallbackParam: Boolean(rawCallback && rawCallback.trim().length > 0),
    isUnconfigured: clientId.startsWith("UNCONFIGURED_"),
    mode: "login",
  });
  return c.html(html, 200);
});

for (const signupPath of ["/signup", "/register"]) {
  app.get(signupPath, (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex, nofollow");
    const rawCallback = c.req.query("callbackUrl");
    const callbackUrl = sanitizeCallbackUrl(rawCallback, "/dashboard");
    const user = c.get("user");
    if (user) {
      return c.redirect(callbackUrl, 302);
    }
    const { clientId } = getGoogleCredentials(c.env);
    const html = renderLoginPage({
      user: null,
      callbackUrl,
      hasCallbackParam: Boolean(rawCallback && rawCallback.trim().length > 0),
      isUnconfigured: clientId.startsWith("UNCONFIGURED_"),
      mode: "signup",
    });
    return c.html(html, 200);
  });
}

app.get("/profile", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fprofile", 302);
  }
  const entitlements = await getUserEntitlements(c.env.DB, user.id);
  return c.html(renderProfilePage(user, entitlements), 200);
});

app.get("/pricing", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  const entitlements = user
    ? await getUserEntitlements(c.env.DB, user.id)
    : null;
  const html = renderPricingPage({
    user,
    entitlements,
    checkoutCanceled: c.req.query("checkout") === "canceled",
    playConfig: getPlayCatalogConfig(c.env),
  });
  return c.html(html, 200);
});

app.get("/settings/billing", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fsettings%2Fbilling", 302);
  }
  const [entitlements, usage] = await Promise.all([
    getUserEntitlements(c.env.DB, user.id),
    getUserUsageCounts(c.env.DB, user.id),
  ]);
  const html = renderBillingPage({
    user,
    entitlements,
    usage,
    checkoutSuccess: c.req.query("checkout") === "success",
    checkoutProvider: c.req.query("provider") ?? null,
    playConfig: getPlayCatalogConfig(c.env),
  });
  return c.html(html, 200);
});

app.get("/auth/error", (c) => {
  c.header("Cache-Control", "no-store");
  const rawCallback = c.req.query("callbackUrl");
  const safeCallback =
    rawCallback && rawCallback.trim().length > 0
      ? sanitizeCallbackUrl(rawCallback, "/profile")
      : null;
  const html = renderAuthErrorPage({
    user: c.get("user"),
    errorCode: c.req.query("error"),
    reason: c.req.query("reason"),
    callbackUrl: safeCallback,
  });
  return c.html(html, 200);
});

app.get("/onboarding", requirePageAuth, (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fonboarding", 302);
  }
  if (user.onboardingCompletedAt) {
    return c.redirect("/dashboard", 302);
  }
  return c.html(renderOnboardingPage(user), 200);
});

app.post("/onboarding", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fonboarding", 302);
  }
  const body = await c.req.parseBody();
  const isSkip = body.action === "skip";
  const rawName =
    typeof body.displayName === "string" ? body.displayName.trim() : "";
  const nextName =
    !isSkip && rawName.length > 0 ? rawName.slice(0, 80) : user.name;
  const optIn = !isSkip && body.newsletterOptIn === "1";
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE users
     SET name = ?,
         newsletter_opt_in = ?,
         newsletter_updated_at = ?,
         onboarding_completed_at = ?,
         updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      nextName,
      optIn ? 1 : 0,
      optIn ? nowIso : user.newsletterUpdatedAt,
      nowIso,
      nowIso,
      user.id,
    )
    .run();

  const rawNext = typeof body.next === "string" ? body.next : "/dashboard";
  const redirectTarget = isSkip
    ? "/dashboard"
    : sanitizeCallbackUrl(rawNext, "/dashboard");
  return c.redirect(redirectTarget, 302);
});

async function handlePublicUnsubscribe(
  c: import("hono").Context<AppEnv>,
  rawToken: string | undefined,
) {
  c.header("Cache-Control", "no-store");
  const token = rawToken?.trim() ?? "";
  if (!token || token.length < 16) {
    return c.html(
      renderUnsubscribePage({ user: c.get("user"), status: "invalid" }),
      400,
    );
  }

  const found = await c.env.DB.prepare(
    "SELECT id, email FROM users WHERE newsletter_unsubscribe_token = ? LIMIT 1",
  )
    .bind(token)
    .first<{ id: string; email: string }>();

  if (!found) {
    return c.html(
      renderUnsubscribePage({ user: c.get("user"), status: "invalid" }),
      400,
    );
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE users
     SET newsletter_opt_in = 0,
         newsletter_updated_at = ?,
         updated_at = ?
     WHERE id = ?`,
  )
    .bind(nowIso, nowIso, found.id)
    .run();

  return c.html(
    renderUnsubscribePage({
      user: c.get("user"),
      status: "unsubscribed",
      email: found.email,
    }),
    200,
  );
}

app.get("/unsubscribe", (c) => {
  return handlePublicUnsubscribe(c, c.req.query("token"));
});

app.post("/unsubscribe", async (c) => {
  let token = c.req.query("token");
  if (!token) {
    const contentType = c.req.header("content-type") ?? "";
    if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      const body = await c.req.parseBody();
      if (typeof body.token === "string") {
        token = body.token;
      }
    }
  }
  return handlePublicUnsubscribe(c, token);
});

app.get("/dashboard", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fdashboard", 302);
  }
  const [entitlements, usage, bedsRes, plantsRes, ghRes, ghCountRow] =
    await Promise.all([
      getUserEntitlements(c.env.DB, user.id),
      getUserUsageCounts(c.env.DB, user.id),
      c.env.DB.prepare(
        `SELECT id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
         FROM garden_bed_designs
         WHERE user_id = ?
         ORDER BY updated_at DESC
         LIMIT 6`,
      )
        .bind(user.id)
        .all<GardenBedDbRow>(),
      c.env.DB.prepare(
        `SELECT id, user_id, plant_id, common_name, latin_name, category, nickname, notes, created_at, updated_at
         FROM saved_plants
         WHERE user_id = ?
         ORDER BY updated_at DESC
         LIMIT 6`,
      )
        .bind(user.id)
        .all<SavedPlantDbRow>(),
      c.env.DB.prepare(
        `SELECT id, name, share_slug, is_public, state_json, updated_at
         FROM greenhouse_projects
         WHERE user_id = ?
         ORDER BY updated_at DESC
         LIMIT 6`,
      )
        .bind(user.id)
        .all<{
          id: string;
          name: string;
          share_slug: string | null;
          is_public: number;
          state_json: string;
          updated_at: number;
        }>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM greenhouse_projects WHERE user_id = ?`,
      )
        .bind(user.id)
        .first<{ cnt: number }>(),
    ]);
  return c.html(
    renderDashboardPage({
      user,
      entitlements,
      usage: {
        ...usage,
        savedGreenhouses: Number(ghCountRow?.cnt ?? 0),
      },
      recentBeds: (bedsRes.results ?? []).map(toGardenBedApi),
      recentGreenhouses: (ghRes.results ?? []).map(toGreenhouseProjectSummary),
      recentPlants: (plantsRes.results ?? []).map(toSavedPlantApi),
    }),
    200,
  );
});

app.get("/settings", requirePageAuth, (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fsettings", 302);
  }
  return c.html(renderSettingsPage(user), 200);
});

app.get("/dashboard/plants", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fdashboard%2Fplants", 302);
  }
  const [rowsResult, entitlements] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, user_id, plant_id, common_name, latin_name, category, nickname, notes, created_at, updated_at
       FROM saved_plants
       WHERE user_id = ?
       ORDER BY updated_at DESC`,
    )
      .bind(user.id)
      .all<SavedPlantDbRow>(),
    getUserEntitlements(c.env.DB, user.id),
  ]);
  const items = (rowsResult.results ?? []).map(toSavedPlantApi);
  return c.html(renderDashboardPlantsPage({ user, entitlements, items }), 200);
});

app.get("/dashboard/beds", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fdashboard%2Fbeds", 302);
  }
  const [rowsResult, entitlements] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
       FROM garden_bed_designs
       WHERE user_id = ?
       ORDER BY updated_at DESC`,
    )
      .bind(user.id)
      .all<GardenBedDbRow>(),
    getUserEntitlements(c.env.DB, user.id),
  ]);
  const items = (rowsResult.results ?? []).map(toGardenBedApi);
  return c.html(renderDashboardBedsPage({ user, entitlements, items }), 200);
});

app.get("/dashboard/greenhouses", requirePageAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fdashboard%2Fgreenhouses", 302);
  }
  const [rowsResult, entitlements] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, name, share_slug, is_public, state_json, updated_at
       FROM greenhouse_projects
       WHERE user_id = ?
       ORDER BY updated_at DESC`,
    )
      .bind(user.id)
      .all<{
        id: string;
        name: string;
        share_slug: string | null;
        is_public: number;
        state_json: string;
        updated_at: number;
      }>(),
    getUserEntitlements(c.env.DB, user.id),
  ]);
  const items = (rowsResult.results ?? []).map(toGreenhouseProjectSummary);
  return c.html(
    renderDashboardGreenhousesPage({ user, entitlements, items }),
    200,
  );
});

app.get("/privacy", (c) => {
  return c.html(renderPrivacyPage(c.get("user")), 200);
});

app.get("/terms", (c) => {
  return c.html(renderTermsPage(c.get("user")), 200);
});

app.get("/contact", (c) => {
  return c.html(renderContactPage(c.get("user")), 200);
});

app.get("/delete-account", (c) => {
  return c.html(renderDeleteAccountPage(c.get("user")), 200);
});

app.get("/app", (c) => {
  const qs = new URL(c.req.url).search;
  return c.redirect(`/app.html${qs}`, 302);
});

app.route("/", authRoutes);
app.route("/", accountRoutes);
app.route("/", billingRoutes);
app.route("/", shopInventoryRoutes);
app.route("/", savedPlantsRoutes);
app.route("/", myPlantsRoutes);
app.route("/", gardenBedsRoutes);
app.route("/", greenhouseRoutes);
app.route("/", mapsRoutes);
app.route("/", plantsRoutes);
app.route("/", propagationRoutes);
app.route("/", taxaRoutes);
app.route("/", identifyRoutes);
app.route("/", solarRoutes);
app.route("/", adminRoutes);
app.route("/", curatorRoutes);
app.route("/", shopOrdersRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.html(renderNotFoundPage(c.get("user")), 404);
});

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return err.getResponse();
  }
  console.error("Unhandled Worker error:", err.message);
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Internal server error" }, 500);
  }
  return c.html(renderServerErrorPage(c.get("user")), 500);
});

app.all("*", async (c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Not found" }, 404);
  }
  const url = new URL(c.req.url);
  const pathname = url.pathname;
  const assetReq =
    pathname === "/"
      ? new Request(new URL("/index.html", url.origin), c.req.raw)
      : c.req.raw;
  const res = await c.env.ASSETS.fetch(assetReq);
  const contentType = res.headers.get("content-type") ?? "";

  if (res.status === 404) {
    if (/^\/[a-z0-9-]+$/i.test(pathname)) {
      const htmlUrl = new URL(`${pathname}.html`, url.origin);
      const htmlProbe = await c.env.ASSETS.fetch(
        new Request(htmlUrl, { method: "HEAD" }),
      );
      if (htmlProbe.status === 200) {
        return c.redirect(`${pathname}.html${url.search}`, 301);
      }
    }
    return c.html(renderNotFoundPage(c.get("user")), 404);
  }

  if (
    res.status !== 200 ||
    !contentType.includes("text/html") ||
    PARTIAL_HTML_PATHS.has(pathname)
  ) {
    return res;
  }

  const user = c.get("user");
  const isAdmin = isAdminRole(user);
  const normalizedPath = normalizeLockPath(pathname);
  const hasSessionCookie = Boolean(getCookie(c, SESSION_COOKIE_NAME));
  const [canBypass, pathLocks, siteCopy] = await Promise.all([
    canUserBypassLocks(c.env.DB, user),
    getLocksForPath(c.env.DB, normalizedPath, isAdmin),
    getSiteCopyPayload(c.env.DB, pathname),
  ]);

  if (!isProtectedLockPath(normalizedPath)) {
    const activePageLock = pathLocks.find(
      (l) => l.scope === "page" && l.enabled === 1 && l.path === normalizedPath,
    );
    if (activePageLock && !canBypass) {
      c.header("Cache-Control", "private, no-store");
      if (activePageLock.display_mode === "hide") {
        return c.redirect(
          `/pricing?locked=${encodeURIComponent(normalizedPath)}`,
          302,
        );
      }
      return c.html(
        renderLockedPage({ user, path: normalizedPath, lock: activePageLock }),
        200,
      );
    }
  }

  const headers = new Headers(res.headers);
  if (hasSessionCookie || user || pathLocks.length > 0) {
    headers.set("Cache-Control", "private, no-cache");
  }

  const greenhouseAccess = user ? await getGreenhouseAccess(c.env, user) : null;
  const lockPayload = toClientLockPayload(
    normalizedPath,
    pathLocks,
    canBypass,
    isAdmin,
  );
  const earlyLayoutCss = buildLayoutEarlyPaintCss(siteCopy);
  const adFreeCss = user
    ? `<style>.wcpp-ad-slot,ins.adsbygoogle,.google-auto-placed{display:none!important;}</style>`
    : "";
  const curatorScripts = isAdmin || user?.role === "CURATOR"
    ? `<script src="/js/wcpp-site-editor.js?v=${AUTH_ASSET_VERSION}" defer></script><script src="/js/wcpp-layout-grid.js?v=${AUTH_ASSET_VERSION}" defer></script>`
    : "";
  const sessionScript = `${earlyLayoutCss}${adFreeCss}<script>window.__WCPP_SESSION__=${serializeSessionForClient(user, greenhouseAccess)};window.__WCPP_LOCKS__=${serializeLocksForClient(lockPayload)};window.__WCPP_SITE_COPY__=${serializeSiteCopyForClient(siteCopy)};</script><script src="/js/wcpp-auth.js?v=${AUTH_ASSET_VERSION}" defer></script><script src="/js/wcpp-cloud-sync.js?v=${AUTH_ASSET_VERSION}" defer></script><script src="/js/wcpp-locks.js?v=${AUTH_ASSET_VERSION}" defer></script>${curatorScripts}`;
  const baseResponse = new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });

  if (typeof HTMLRewriter === "undefined") {
    return baseResponse;
  }

  let rewriter = new HTMLRewriter().on("head", {
    element(el) {
      el.append(sessionScript, { html: true });
    },
  });
  if (pathname === "/plants.html") {
    const plantSeo = buildPlantSeoMeta(url.searchParams.get("plant"));
    if (plantSeo) {
      rewriter = applyPlantSeoRewriter(rewriter, plantSeo);
    }
  }
  return applySiteCopyRewriter(rewriter, siteCopy).transform(baseResponse);
});

// Cron trigger: background Govee sync for paid users (Workers calls default.scheduled)
const worker = Object.assign(app, {
  async scheduled(_controller: ScheduledController, env: AppEnv["Bindings"], ctx: ExecutionContext) {
    ctx.waitUntil(
      runScheduledGoveeSync(env)
        .then((r) => console.log(JSON.stringify({ msg: "govee_cron", ...r })))
        .catch((err) => console.error(JSON.stringify({ msg: "govee_cron_error", error: String(err) })))
    );
  },
});

export default worker;
