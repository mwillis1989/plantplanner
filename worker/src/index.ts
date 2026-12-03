import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import {
  type AppEnv,
  type AuthBindings,
  getGoogleCredentials,
  SESSION_COOKIE_NAME,
} from "./lib/auth";
import { getUserEntitlements, getUserUsageCounts } from "./lib/entitlements";
import { sanitizeCallbackUrl } from "./lib/redirect";
import { requirePageAuth, sessionMiddleware } from "./middleware/session";
import { accountRoutes } from "./routes/account";
import { adminRoutes } from "./routes/admin";
import { authRoutes } from "./routes/auth";
import { billingRoutes } from "./routes/billing";
import {
  type GardenBedDbRow,
  gardenBedsRoutes,
  toGardenBedApi,
} from "./routes/garden-beds";
import {
  type SavedPlantDbRow,
  savedPlantsRoutes,
  toSavedPlantApi,
} from "./routes/saved-plants";
import { renderBillingPage } from "./views/billing";
import { renderDashboardPage } from "./views/dashboard";
import { renderDashboardBedsPage } from "./views/dashboard-beds";
import { renderDashboardPlantsPage } from "./views/dashboard-plants";
import { renderAuthErrorPage } from "./views/error";
import { renderNotFoundPage, renderServerErrorPage } from "./views/errors";
import { AUTH_ASSET_VERSION, serializeSessionForClient } from "./views/layout";
import {
  renderContactPage,
  renderPrivacyPage,
  renderTermsPage,
} from "./views/legal";
import { renderLoginPage } from "./views/login";
import { renderOnboardingPage } from "./views/onboarding";
import { renderPricingPage } from "./views/pricing";
import { renderProfilePage } from "./views/profile";
import { renderSettingsPage } from "./views/settings";
import { renderUnsubscribePage } from "./views/unsubscribe";

export type Bindings = AuthBindings;

const CSRF_EXEMPT_PATHS = new Set<string>([
  "/api/webhooks/stripe",
  "/unsubscribe",
]);
const PARTIAL_HTML_PATHS = new Set<string>([
  "/header.html",
  "/sidebar.html",
  "/footer.html",
]);
const csrfProtection = csrf();

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  if (CSRF_EXEMPT_PATHS.has(c.req.path)) {
    await next();
    return;
  }
  const method = c.req.method.toUpperCase();
  if (method === "POST" || method === "PATCH" || method === "DELETE") {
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

app.get("/login", (c) => {
  c.header("Cache-Control", "no-store");
  const rawCallback = c.req.query("callbackUrl");
  const callbackUrl = sanitizeCallbackUrl(rawCallback, "/profile");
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
    mode: "login",
  });
  return c.html(html, 200);
});

for (const signupPath of ["/signup", "/register"]) {
  app.get(signupPath, (c) => {
    c.header("Cache-Control", "no-store");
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
  const [entitlements, usage, bedsRes, plantsRes] = await Promise.all([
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
  ]);
  return c.html(
    renderDashboardPage({
      user,
      entitlements,
      usage,
      recentBeds: (bedsRes.results ?? []).map(toGardenBedApi),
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

app.get("/privacy", (c) => {
  return c.html(renderPrivacyPage(c.get("user")), 200);
});

app.get("/terms", (c) => {
  return c.html(renderTermsPage(c.get("user")), 200);
});

app.get("/contact", (c) => {
  return c.html(renderContactPage(c.get("user")), 200);
});

app.route("/", authRoutes);
app.route("/", accountRoutes);
app.route("/", billingRoutes);
app.route("/", savedPlantsRoutes);
app.route("/", gardenBedsRoutes);
app.route("/", adminRoutes);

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
  const hasSessionCookie = Boolean(getCookie(c, SESSION_COOKIE_NAME));
  const headers = new Headers(res.headers);
  if (hasSessionCookie || user) {
    headers.set("Cache-Control", "private, no-cache");
  }

  const sessionScript = `<script>window.__WCPP_SESSION__=${serializeSessionForClient(user)};</script><script src="/js/wcpp-auth.js?v=${AUTH_ASSET_VERSION}" defer></script><script src="/js/wcpp-cloud-sync.js?v=${AUTH_ASSET_VERSION}" defer></script>`;
  const baseResponse = new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });

  if (typeof HTMLRewriter === "undefined") {
    return baseResponse;
  }

  return new HTMLRewriter()
    .on("head", {
      element(el) {
        el.append(sessionScript, { html: true });
      },
    })
    .transform(baseResponse);
});

export default app;
