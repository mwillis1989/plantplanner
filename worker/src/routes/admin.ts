import { type Context, Hono } from "hono";
import {
  checkSitemapPaths,
  fetchAdminOpsSummary,
  fetchSitemapAudit,
  loadAdminQuickLinks,
  sanitizeQuickLinks,
  saveAdminQuickLinks,
} from "../lib/admin-ops";
import type { AppEnv } from "../lib/auth";
import { getGreenhouseAccess } from "../lib/entitlements";
import {
  deleteContentLock,
  listAllLocks,
  type LockDisplayMode,
  type LockScope,
  updateContentLock,
  upsertContentLock,
} from "../lib/locks";
import {
  type NewsletterProvider,
  type NewsletterRecipient,
  sendNewsletter,
} from "../lib/newsletter";
import { requireAdminApi, requireAdminPage } from "../middleware/session";
import { renderAdminUsagePage } from "../views/admin-usage";
import {
  type AdminAuditLogRow,
  type AdminSubscriptionRow,
  type AdminUserRow,
  renderAdminNav,
  renderAdminOverviewPage,
  renderAdminSubscriptionsPage,
  renderAdminUsersPage,
} from "../views/admin";
import { renderAdminLocksPage } from "../views/admin-locks";
import { renderAdminSitemapPage } from "../views/admin-sitemap";
import { renderAssetMapGatePage, renderAssetMapPage } from "../views/admin-asset-map";
import {
  ASSET_MAP_PATH,
  MAX_FAILS as ASSET_MAP_MAX_FAILS,
  assetMapConfigured,
  grantAssetMapUnlock,
  hasAssetMapUnlock,
  logAssetMapEvent,
  recentAssetMapFails,
  revokeAssetMapUnlock,
  sameOriginPost,
  verifyAssetMapPassphrase,
} from "../lib/asset-map-gate";
import assetMapData from "../data/asset-map.generated.json";
import { renderAdminPlanFeaturesPage } from "../views/admin-plan-features";
import { FEATURE_BY_KEY, FEATURE_GROUPS, FEATURE_REGISTRY, PLAN_TIERS, validateFeatureValue } from "../config/features";
import { invalidateFeatureMatrix, loadFeatureMatrix } from "../lib/entitlements";
import { AUTH_ASSET_VERSION, serializeSessionForClient } from "../views/layout";

export const adminRoutes = new Hono<AppEnv>();

function isAdminOriginRequest(requestUrl: string): boolean {
  try {
    return new URL(requestUrl).hostname === "admin.plantproject.ca";
  } catch {
    return false;
  }
}

export function escapeCsvField(value: string | null | undefined): string {
  const str = value ?? "";
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

adminRoutes.get("/admin", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin", 302);

  const [
    usersCountRow,
    proSubsRow,
    savedPlantsRow,
    bedsRow,
    newsletterRow,
    logsRes,
    quickLinks,
  ] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{
      count: number;
    }>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM subscriptions WHERE plan_id = 'pro' AND status IN ('active', 'trialing')",
    ).first<{ count: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM saved_plants").first<{
      count: number;
    }>(),
    c.env.DB.prepare("SELECT COUNT(*) AS count FROM garden_bed_designs").first<{
      count: number;
    }>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM users WHERE newsletter_opt_in = 1",
    ).first<{ count: number }>(),
    c.env.DB.prepare(
      `SELECT l.id, u.email AS actor_email, l.action, l.target_type, l.target_id, l.metadata_json, l.created_at
       FROM audit_logs l
       LEFT JOIN users u ON u.id = l.actor_user_id
       ORDER BY l.created_at DESC
       LIMIT 20`,
    ).all<{
      id: string;
      actor_email: string | null;
      action: string;
      target_type: string | null;
      target_id: string | null;
      metadata_json: string | null;
      created_at: string;
    }>(),
    loadAdminQuickLinks(c.env.DB),
  ]);

  const auditLogs: AdminAuditLogRow[] = (logsRes.results ?? []).map((r) => ({
    id: r.id,
    actorEmail: r.actor_email,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    metadataJson: r.metadata_json,
    createdAt: r.created_at,
  }));

  return c.html(
    renderAdminOverviewPage({
      user,
      metrics: {
        totalUsers: Number(usersCountRow?.count ?? 0),
        activeProSubscriptions: Number(proSubsRow?.count ?? 0),
        savedPlantsCount: Number(savedPlantsRow?.count ?? 0),
        gardenBedDesignsCount: Number(bedsRow?.count ?? 0),
        newsletterSubscribersCount: Number(newsletterRow?.count ?? 0),
      },
      auditLogs,
      quickLinks,
      isAdminOrigin: isAdminOriginRequest(c.req.url),
    }),
    200,
  );
});

adminRoutes.get("/admin/users", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fusers", 302);

  const query = (c.req.query("q") ?? "").trim();
  const newsletterFilter = (c.req.query("newsletter") ?? "").trim();

  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (query.length > 0) {
    clauses.push(
      "(LOWER(u.email) LIKE LOWER(?) OR LOWER(COALESCE(u.name, '')) LIKE LOWER(?))",
    );
    const like = `%${query}%`;
    binds.push(like, like);
  }
  if (newsletterFilter === "opted_in") {
    clauses.push("u.newsletter_opt_in = 1");
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `SELECT u.id, u.email, u.name, u.role, u.suspended_at, u.newsletter_opt_in, u.newsletter_updated_at, u.created_at, u.last_sign_in_at,
                      s.plan_id AS sub_plan_id, s.status AS sub_status
               FROM users u
               LEFT JOIN subscriptions s ON s.user_id = u.id
               ${whereSql}
               ORDER BY u.created_at DESC
               LIMIT 200`;

  const res = await c.env.DB.prepare(sql)
    .bind(...binds)
    .all<{
      id: string;
      email: string;
      name: string | null;
      role: string | null;
      suspended_at: string | null;
      newsletter_opt_in: number | null;
      newsletter_updated_at: string | null;
      created_at: string;
      last_sign_in_at: string | null;
      sub_plan_id: string | null;
      sub_status: string | null;
    }>();

  const users: AdminUserRow[] = (res.results ?? []).map((r) => {
    const activePlan =
      (r.sub_plan_id === "pro" || r.sub_plan_id === "lifetime") &&
      (r.sub_status === "active" || r.sub_status === "trialing")
        ? r.sub_plan_id
        : "free";
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role ?? "USER",
      planId: activePlan,
      suspendedAt: r.suspended_at,
      newsletterOptIn: Number(r.newsletter_opt_in ?? 0) === 1,
      newsletterUpdatedAt: r.newsletter_updated_at,
      createdAt: r.created_at,
      lastSignInAt: r.last_sign_in_at,
    };
  });

  return c.html(
    renderAdminUsersPage({
      user,
      users,
      query,
      newsletterFilter,
      isAdminOrigin: isAdminOriginRequest(c.req.url),
    }),
    200,
  );
});

adminRoutes.post("/admin/users/:id/suspend", requireAdminPage, async (c) => {
  const actor = c.get("user");
  if (!actor) return c.redirect("/login?callbackUrl=%2Fadmin%2Fusers", 302);
  const targetId = c.req.param("id");
  if (targetId === actor.id) {
    return c.redirect("/admin/users", 302);
  }
  const nowIso = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE users SET suspended_at = ?, updated_at = ? WHERE id = ?",
    ).bind(nowIso, nowIso, targetId),
    c.env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, 'user.suspend', 'user', ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actor.id,
      targetId,
      JSON.stringify({ suspendedAt: nowIso }),
      nowIso,
    ),
  ]);
  return c.redirect("/admin/users", 302);
});

adminRoutes.post("/admin/users/:id/unsuspend", requireAdminPage, async (c) => {
  const actor = c.get("user");
  if (!actor) return c.redirect("/login?callbackUrl=%2Fadmin%2Fusers", 302);
  const targetId = c.req.param("id");
  const nowIso = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE users SET suspended_at = NULL, updated_at = ? WHERE id = ?",
    ).bind(nowIso, targetId),
    c.env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, 'user.unsuspend', 'user', ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actor.id,
      targetId,
      JSON.stringify({ unsuspendedAt: nowIso }),
      nowIso,
    ),
  ]);
  return c.redirect("/admin/users", 302);
});

async function handleAdminUserUpdate(
  c: Context<AppEnv>,
  targetId: string,
  body: Record<string, unknown>,
) {
  const actor = c.get("user");
  if (!actor) return c.json({ error: "Unauthorized" }, 401);

  const existing = await c.env.DB.prepare(
    "SELECT id, email, role, suspended_at, newsletter_opt_in FROM users WHERE id = ? LIMIT 1",
  )
    .bind(targetId)
    .first<{
      id: string;
      email: string;
      role: string;
      suspended_at: string | null;
      newsletter_opt_in: number;
    }>();

  if (!existing) {
    return c.json({ error: "User not found" }, 404);
  }

  const isSelf = targetId === actor.id;
  const rawPlan =
    typeof body.plan === "string" ? body.plan.trim().toLowerCase() : null;
  const rawRole =
    typeof body.role === "string" ? body.role.trim().toUpperCase() : null;
  const rawStatus =
    typeof body.status === "string" ? body.status.trim().toLowerCase() : null;
  const rawNewsletter =
    typeof body.newsletterOptIn === "boolean" ? body.newsletterOptIn : null;

  if (rawPlan && !["free", "pro", "lifetime"].includes(rawPlan)) {
    return c.json({ error: "Invalid plan" }, 400);
  }
  if (rawRole && !["USER", "CURATOR", "ADMIN"].includes(rawRole)) {
    return c.json({ error: "Invalid role" }, 400);
  }
  if (rawStatus && !["active", "suspended"].includes(rawStatus)) {
    return c.json({ error: "Invalid status" }, 400);
  }
  if (isSelf && rawRole && rawRole !== "ADMIN") {
    return c.json({ error: "Cannot demote your own admin role" }, 400);
  }
  if (isSelf && rawStatus === "suspended") {
    return c.json({ error: "Cannot suspend your own admin account" }, 400);
  }

  const nowIso = new Date().toISOString();
  const nextRole = rawRole ?? existing.role;
  const nextSuspendedAt =
    rawStatus === "suspended"
      ? (existing.suspended_at ?? nowIso)
      : rawStatus === "active"
        ? null
        : existing.suspended_at;
  const nextNewsletter =
    rawNewsletter !== null
      ? rawNewsletter
        ? 1
        : 0
      : existing.newsletter_opt_in;

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE users
       SET role = ?, suspended_at = ?, newsletter_opt_in = ?, newsletter_updated_at = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(
      nextRole,
      nextSuspendedAt,
      nextNewsletter,
      nowIso,
      nowIso,
      targetId,
    ),
  ];

  if (rawPlan) {
    const subRow = await c.env.DB.prepare(
      "SELECT id FROM subscriptions WHERE user_id = ? LIMIT 1",
    )
      .bind(targetId)
      .first<{ id: string }>();

    if (subRow) {
      if (rawPlan === "free") {
        stmts.push(
          c.env.DB.prepare(
            "UPDATE subscriptions SET plan_id = 'free', status = 'canceled', updated_at = ? WHERE user_id = ?",
          ).bind(nowIso, targetId),
        );
      } else {
        stmts.push(
          c.env.DB.prepare(
            "UPDATE subscriptions SET plan_id = ?, status = 'active', updated_at = ? WHERE user_id = ?",
          ).bind(rawPlan, nowIso, targetId),
        );
      }
    } else if (rawPlan !== "free") {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO subscriptions
            (id, user_id, stripe_customer_id, plan_id, status, interval, cancel_at_period_end, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'active', ?, 0, ?, ?)`,
        ).bind(
          crypto.randomUUID(),
          targetId,
          `admin_grant_${targetId}`,
          rawPlan,
          rawPlan === "lifetime" ? null : "year",
          nowIso,
          nowIso,
        ),
      );
    }
  }

  stmts.push(
    c.env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, 'user.admin_update', 'user', ?, ?, ?)`,
    ).bind(
      crypto.randomUUID(),
      actor.id,
      targetId,
      JSON.stringify({
        plan: rawPlan,
        role: nextRole,
        status: nextSuspendedAt ? "suspended" : "active",
        newsletterOptIn: nextNewsletter === 1,
      }),
      nowIso,
    ),
  );

  await c.env.DB.batch(stmts);
  return c.json({
    ok: true,
    user: {
      id: targetId,
      plan: rawPlan ?? "free",
      role: nextRole,
      status: nextSuspendedAt ? "suspended" : "active",
      newsletterOptIn: nextNewsletter === 1,
    },
  });
}

adminRoutes.patch("/api/admin/users/:id", requireAdminApi, async (c) => {
  const targetId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return handleAdminUserUpdate(c, targetId, body);
});

adminRoutes.post("/api/admin/users/update", requireAdminApi, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const targetId = typeof body.id === "string" ? body.id.trim() : "";
  if (!targetId) return c.json({ error: "Missing user id" }, 400);
  return handleAdminUserUpdate(c, targetId, body);
});

adminRoutes.get("/admin/subscriptions", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.redirect("/login?callbackUrl=%2Fadmin%2Fsubscriptions", 302);
  }

  const res = await c.env.DB.prepare(
    `SELECT s.id, u.email AS user_email, s.plan_id, s.status, s.interval, s.cancel_at_period_end, s.current_period_end, s.updated_at
     FROM subscriptions s
     INNER JOIN users u ON u.id = s.user_id
     ORDER BY s.updated_at DESC
     LIMIT 200`,
  ).all<{
    id: string;
    user_email: string;
    plan_id: string;
    status: string;
    interval: string | null;
    cancel_at_period_end: number | null;
    current_period_end: string | null;
    updated_at: string;
  }>();

  const subscriptions: AdminSubscriptionRow[] = (res.results ?? []).map(
    (r) => ({
      id: r.id,
      userEmail: r.user_email,
      planId: r.plan_id,
      status: r.status,
      interval: r.interval,
      cancelAtPeriodEnd: Number(r.cancel_at_period_end ?? 0) === 1,
      currentPeriodEnd: r.current_period_end,
      updatedAt: r.updated_at,
    }),
  );

  return c.html(
    renderAdminSubscriptionsPage({
      user,
      subscriptions,
      isAdminOrigin: isAdminOriginRequest(c.req.url),
    }),
    200,
  );
});

async function serveProtectedCuratorPage(c: import("hono").Context<AppEnv>) {
  const user = c.get("user");
  const isAdminOrigin = isAdminOriginRequest(c.req.url);
  const assetUrl = new URL("/admin.html", c.req.url);
  const res = await c.env.ASSETS.fetch(new Request(assetUrl.toString()));
  if (res.status !== 200) {
    return c.text("Curator Data Studio not found", 404);
  }

  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "private, no-store");

  const greenhouseAccess = user ? await getGreenhouseAccess(c.env, user) : null;
  const sessionScript = `<script>window.__WCPP_SESSION__=${serializeSessionForClient(user, greenhouseAccess)};</script><script src="/js/wcpp-auth.js?v=${AUTH_ASSET_VERSION}" defer></script><script src="/js/wcpp-cloud-sync.js?v=${AUTH_ASSET_VERSION}" defer></script>`;
  const baseResponse = new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });

  if (typeof HTMLRewriter === "undefined") {
    return baseResponse;
  }

  const adminAppBar = `<nav aria-label="WCPP Admin App switcher" style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center;margin:0 0 1rem;padding:0.55rem 0.85rem;border-radius:12px;background:#1b4332;color:#ecfdf5;font-size:0.84rem;font-weight:700;">
    <a href="/admin" style="color:#ecfdf5;text-decoration:none;padding:0.25rem 0.65rem;border-radius:999px;background:rgba(255,255,255,0.14);">&larr; WCPP Admin App</a>
    <a href="/admin/curator?dataset=orders_catalog" style="color:#d8f3dc;text-decoration:none;padding:0.25rem 0.55rem;">Inventory</a>
    <a href="/admin/curator?dataset=orders_log" style="color:#d8f3dc;text-decoration:none;padding:0.25rem 0.55rem;">Orders</a>
    <a href="/admin/curator?dataset=preorders_log" style="color:#d8f3dc;text-decoration:none;padding:0.25rem 0.55rem;">Pre-Orders</a>
    <a href="/admin/users#newsletter-studio" style="color:#d8f3dc;text-decoration:none;padding:0.25rem 0.55rem;">Newsletter</a>
    <a href="/admin/sitemap" style="color:#d8f3dc;text-decoration:none;padding:0.25rem 0.55rem;">Sitemap</a>
    <a href="/admin/locks" style="color:#d8f3dc;text-decoration:none;padding:0.25rem 0.55rem;">Locks</a>
  </nav>`;

  let rewriter = new HTMLRewriter()
    .on("head", {
      element(el) {
        el.prepend('<base href="/">', { html: true });
        el.append(sessionScript, { html: true });
      },
    })
    .on("main#main-content", {
      element(el) {
        el.prepend(adminAppBar, { html: true });
      },
    });

  if (isAdminOrigin) {
    rewriter = rewriter
      .on('link[rel="manifest"]', {
        element(el) {
          el.setAttribute("href", "/admin-manifest.json?v=20261206d");
        },
      })
      .on('link[rel="icon"]', {
        element(el) {
          el.setAttribute("href", "/admin-icon.svg?v=20261206d");
        },
      })
      .on('link[rel="apple-touch-icon"]', {
        element(el) {
          el.setAttribute("href", "/admin-icon-192.png?v=20261206d");
        },
      });
  }

  return rewriter.transform(baseResponse);
}

adminRoutes.get("/admin/curator", requireAdminPage, serveProtectedCuratorPage);
adminRoutes.get("/admin.html", requireAdminPage, serveProtectedCuratorPage);

adminRoutes.get(
  "/api/admin/newsletter/export.csv",
  requireAdminApi,
  async (c) => {
    const res = await c.env.DB.prepare(
      `SELECT id, email, name, newsletter_updated_at, created_at
       FROM users
       WHERE newsletter_opt_in = 1
       ORDER BY created_at DESC`,
    ).all<{
      id: string;
      email: string;
      name: string | null;
      newsletter_updated_at: string | null;
      created_at: string;
    }>();

    const header = "id,email,name,newsletter_updated_at,created_at";
    const lines = (res.results ?? []).map((r) =>
      [
        escapeCsvField(r.id),
        escapeCsvField(r.email),
        escapeCsvField(r.name),
        escapeCsvField(r.newsletter_updated_at),
        escapeCsvField(r.created_at),
      ].join(","),
    );
    const csv = `${[header, ...lines].join("\r\n")}\r\n`;

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="wcpp-newsletter-subscribers.csv"',
        "Cache-Control": "no-store",
      },
    });
  },
);

adminRoutes.post(
  "/api/admin/newsletter/send",
  requireAdminApi,
  async (c) => {
    const actor = c.get("user")!;
    let body: {
      subject?: string;
      preheader?: string;
      html?: string;
      replyTo?: string;
      provider?: NewsletterProvider;
      relayUrl?: string;
      recipients?: NewsletterRecipient[];
      isTest?: boolean;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "Invalid JSON body." }, 400);
    }

    const provider =
      body.provider === "resend" ||
      body.provider === "gmail_relay" ||
      body.provider === "auto"
        ? body.provider
        : "auto";

    const result = await sendNewsletter(c.env, {
      subject: body.subject ?? "",
      preheader: body.preheader ?? "",
      html: body.html ?? "",
      replyTo: body.replyTo ?? "willismdr@gmail.com",
      provider,
      relayUrl: body.relayUrl,
      recipients: Array.isArray(body.recipients) ? body.recipients : [],
    });

    try {
      await c.env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
         VALUES (?, ?, ?, 'newsletter', ?, ?, datetime('now'))`,
      )
        .bind(
          crypto.randomUUID(),
          actor.id,
          body.isTest ? "newsletter.test" : "newsletter.send",
          (body.subject ?? "").slice(0, 120),
          JSON.stringify({
            providerRequested: provider,
            providerUsed: result.providerUsed,
            sentCount: result.sentCount,
            failedCount: result.failedCount,
            fallbackReason: result.fallbackReason ?? null,
          }),
        )
        .run();
    } catch {
      // Non-fatal if audit_logs insert fails
    }

    return c.json(result, result.ok ? 200 : 400);
  },
);

adminRoutes.get("/admin/locks", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Flocks", 302);
  const locks = await listAllLocks(c.env.DB);
  const isAdminOrigin = isAdminOriginRequest(c.req.url);
  return c.html(
    renderAdminLocksPage({
      user,
      locks,
      adminNavHtml: renderAdminNav("locks", isAdminOrigin),
      isAdminOrigin,
    }),
    200,
  );
});

adminRoutes.get("/api/admin/locks", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const pathFilter = c.req.query("path") || undefined;
  const locks = await listAllLocks(c.env.DB, pathFilter);
  return c.json({ locks }, 200);
});

adminRoutes.post("/api/admin/locks", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const actor = c.get("user");
  if (!actor) return c.json({ error: "Unauthorized" }, 401);

  let body: {
    scope?: string;
    path?: string;
    selector?: string;
    label?: string;
    message?: string;
    displayMode?: string;
    enabled?: boolean;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  if (!body.path || !body.path.trim()) {
    return c.json({ error: "Page path is required." }, 400);
  }

  const scope: LockScope = body.scope === "element" ? "element" : "page";
  const displayMode: LockDisplayMode =
    body.displayMode === "hide" ? "hide" : "overlay";

  try {
    const lock = await upsertContentLock(c.env.DB, {
      scope,
      path: body.path,
      selector: body.selector,
      label: body.label,
      message: body.message,
      displayMode,
      enabled: body.enabled,
      createdBy: actor.id,
    });
    return c.json({ ok: true, lock }, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not save lock.";
    return c.json({ error: msg }, 400);
  }
});

adminRoutes.patch("/api/admin/locks/:id", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const id = c.req.param("id");
  let body: {
    enabled?: boolean;
    displayMode?: LockDisplayMode;
    label?: string;
    message?: string;
    selector?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const updated = await updateContentLock(c.env.DB, id, body);
  if (!updated) {
    return c.json({ error: "Lock not found" }, 404);
  }
  return c.json({ ok: true, lock: updated }, 200);
});

adminRoutes.delete("/api/admin/locks/:id", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const id = c.req.param("id");
  const deleted = await deleteContentLock(c.env.DB, id);
  if (!deleted) {
    return c.json({ error: "Lock not found" }, 404);
  }
  return c.json({ ok: true }, 200);
});

adminRoutes.get("/admin/sitemap", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fsitemap", 302);
  const audit = await fetchSitemapAudit(c.env, c.req.url);
  return c.html(
    renderAdminSitemapPage({
      user,
      audit,
      isAdminOrigin: isAdminOriginRequest(c.req.url),
    }),
    200,
  );
});

// ---- Asset Map: admin session + separate passphrase (ASSET_MAP_PASSPHRASE secret) ----
function assetMapHeaders(c: Context<AppEnv>) {
  c.header("Cache-Control", "no-store, private");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Frame-Options", "DENY");
}

adminRoutes.get(ASSET_MAP_PATH, requireAdminPage, async (c) => {
  assetMapHeaders(c);
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fasset-map", 302);
  const isAdminOrigin = isAdminOriginRequest(c.req.url);
  if (!assetMapConfigured(c) || !(await hasAssetMapUnlock(c, user.id))) {
    const lockedOut = (await recentAssetMapFails(c, user.id)) >= ASSET_MAP_MAX_FAILS;
    return c.html(
      renderAssetMapGatePage({
        user,
        isAdminOrigin,
        configured: assetMapConfigured(c),
        lockedOut,
        error: lockedOut ? "Too many wrong attempts. Try again in 15 minutes." : undefined,
      }),
      401,
    );
  }
  return c.html(renderAssetMapPage({ user, isAdminOrigin, data: assetMapData }), 200);
});

adminRoutes.post(`${ASSET_MAP_PATH}/unlock`, requireAdminPage, async (c) => {
  assetMapHeaders(c);
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fasset-map", 302);
  const isAdminOrigin = isAdminOriginRequest(c.req.url);
  const configured = assetMapConfigured(c);
  if (!configured || !sameOriginPost(c)) {
    return c.html(renderAssetMapGatePage({ user, isAdminOrigin, configured, error: configured ? "Request blocked." : undefined }), 403);
  }
  if ((await recentAssetMapFails(c, user.id)) >= ASSET_MAP_MAX_FAILS) {
    return c.html(renderAssetMapGatePage({ user, isAdminOrigin, configured, lockedOut: true, error: "Too many wrong attempts. Try again in 15 minutes." }), 429);
  }
  const form = await c.req.parseBody();
  const attempt = typeof form.passphrase === "string" ? form.passphrase.slice(0, 256) : "";
  if (!(await verifyAssetMapPassphrase(c, attempt))) {
    await logAssetMapEvent(c, user.id, "asset_map.unlock_fail");
    await new Promise((r) => setTimeout(r, 600));
    return c.html(renderAssetMapGatePage({ user, isAdminOrigin, configured, error: "That passphrase is not right." }), 401);
  }
  await logAssetMapEvent(c, user.id, "asset_map.unlock_ok");
  await grantAssetMapUnlock(c, user.id);
  return c.redirect(ASSET_MAP_PATH, 303);
});

adminRoutes.post(`${ASSET_MAP_PATH}/lock`, requireAdminPage, async (c) => {
  assetMapHeaders(c);
  revokeAssetMapUnlock(c);
  return c.redirect(ASSET_MAP_PATH, 303);
});

adminRoutes.get("/api/admin/ops-summary", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const summary = await fetchAdminOpsSummary(c.env, c.req.url);
  return c.json(summary, 200);
});

adminRoutes.get("/api/admin/sitemap-audit", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const audit = await fetchSitemapAudit(c.env, c.req.url);
  return c.json(
    {
      totalUrls: audit.totalUrls,
      uniqueUrls: audit.uniqueUrls,
      duplicateCount: audit.duplicateCount,
      nonCanonicalCount: audit.nonCanonicalCount,
      missingLastmodCount: audit.missingLastmodCount,
      latestLastmod: audit.latestLastmod,
      oldestLastmod: audit.oldestLastmod,
      byteLength: audit.byteLength,
      categories: audit.categories,
      entries: audit.entries,
    },
    200,
  );
});

adminRoutes.post("/api/admin/sitemap-check", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  let body: { paths?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }
  const paths = Array.isArray(body.paths) ? body.paths.map((p) => String(p)) : [];
  const results = await checkSitemapPaths(c.env, c.req.url, paths);
  return c.json({ ok: true, results }, 200);
});

adminRoutes.get("/api/admin/quick-links", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const links = await loadAdminQuickLinks(c.env.DB);
  return c.json({ ok: true, links }, 200);
});

adminRoutes.put("/api/admin/quick-links", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const actor = c.get("user");
  let body: { links?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }
  const sanitized = sanitizeQuickLinks(body.links);
  const saved = await saveAdminQuickLinks(
    c.env.DB,
    sanitized,
    actor?.email ?? null,
  );
  return c.json({ ok: true, links: saved }, 200);
});

// ─── Plan Features (tier → feature/limit matrix) ─────────────────────────────
export type PlanFeatureChange = { planId: string; key: string; value: unknown };

export function validatePlanFeatureChanges(raw: unknown): { ok: true; changes: Array<{ planId: string; key: string; value: boolean | number }> } | { ok: false; error: string } {
  if (!Array.isArray(raw) || !raw.length) return { ok: false, error: "changes array required" };
  if (raw.length > 500) return { ok: false, error: "Too many changes" };
  const tiers = new Set(PLAN_TIERS.map((t) => t.id));
  const out: Array<{ planId: string; key: string; value: boolean | number }> = [];
  for (const ch of raw as PlanFeatureChange[]) {
    const planId = String(ch?.planId || "");
    const key = String(ch?.key || "");
    if (!tiers.has(planId)) return { ok: false, error: `Unknown plan: ${planId}` };
    const def = FEATURE_BY_KEY[key];
    if (!def) return { ok: false, error: `Unknown feature: ${key}` };
    const value = validateFeatureValue(def, ch?.value);
    if (value === null) return { ok: false, error: `Invalid value for ${def.label} (${planId})` };
    out.push({ planId, key, value });
  }
  return { ok: true, changes: out };
}

adminRoutes.get("/admin/plan-features", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fplan-features", 302);
  return c.html(renderAdminPlanFeaturesPage({ user, isAdminOrigin: isAdminOriginRequest(c.req.url) }), 200);
});

adminRoutes.get("/api/admin/plan-features", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const overrides = await loadFeatureMatrix(c.env.DB, true);
  return c.json({ tiers: PLAN_TIERS, groups: FEATURE_GROUPS, features: FEATURE_REGISTRY, overrides }, 200);
});

adminRoutes.put("/api/admin/plan-features", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  const body = (await c.req.json().catch(() => null)) as { changes?: unknown } | null;
  const v = validatePlanFeatureChanges(body?.changes);
  if (!v.ok) return c.json({ error: v.error }, 400);
  const now = Math.floor(Date.now() / 1000);
  await c.env.DB.batch(v.changes.map((ch) => c.env.DB.prepare(
    "INSERT INTO plan_feature_overrides (plan_id, feature_key, value_json, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(plan_id, feature_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by"
  ).bind(ch.planId, ch.key, JSON.stringify(ch.value), now, user?.email || user?.id || null)));
  invalidateFeatureMatrix();
  return c.json({ ok: true, saved: v.changes.length, overrides: await loadFeatureMatrix(c.env.DB, true) }, 200);
});

adminRoutes.post("/api/admin/plan-features/reset", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const body = (await c.req.json().catch(() => null)) as { planId?: string; key?: string } | null;
  const key = String(body?.key || "");
  if (!FEATURE_BY_KEY[key]) return c.json({ error: "Unknown feature" }, 400);
  const planId = body?.planId ? String(body.planId) : null;
  if (planId && !PLAN_TIERS.some((t) => t.id === planId)) return c.json({ error: "Unknown plan" }, 400);
  if (planId) await c.env.DB.prepare("DELETE FROM plan_feature_overrides WHERE plan_id = ?1 AND feature_key = ?2").bind(planId, key).run();
  else await c.env.DB.prepare("DELETE FROM plan_feature_overrides WHERE feature_key = ?1").bind(key).run();
  invalidateFeatureMatrix();
  return c.json({ ok: true, overrides: await loadFeatureMatrix(c.env.DB, true) }, 200);
});

async function getOrCreateUsageToken(db: D1Database, rotate = false): Promise<string> {
  if (!rotate) {
    const row = await db
      .prepare("SELECT value FROM usage_monitor_config WHERE key = 'sync_token'")
      .first<{ value: string }>();
    if (row?.value) return row.value;
  }
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare(
      "INSERT INTO usage_monitor_config (key, value, updated_at) VALUES ('sync_token', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(token, now)
    .run();
  return token;
}

adminRoutes.get("/admin/usage", requireAdminPage, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.redirect("/login?callbackUrl=%2Fadmin%2Fusage", 302);
  return c.html(renderAdminUsagePage({ user, isAdminOrigin: isAdminOriginRequest(c.req.url) }), 200);
});

adminRoutes.get("/api/admin/usage", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const syncToken = await getOrCreateUsageToken(c.env.DB, false);
  const row = await c.env.DB.prepare(
    "SELECT id, host_label, payload_json, created_at FROM usage_monitor_snapshots ORDER BY created_at DESC LIMIT 1",
  ).first<{ id: number; host_label: string; payload_json: string; created_at: number }>();
  let latest: { id: number; host_label: string; created_at: number; payload: unknown } | null = null;
  if (row) {
    try {
      latest = {
        id: row.id,
        host_label: row.host_label,
        created_at: row.created_at,
        payload: JSON.parse(row.payload_json),
      };
    } catch {
      latest = null;
    }
  }
  return c.json({ syncToken, latest }, 200);
});

adminRoutes.post("/api/admin/usage/token", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const syncToken = await getOrCreateUsageToken(c.env.DB, true);
  return c.json({ ok: true, syncToken }, 200);
});

adminRoutes.post("/api/admin/usage/push", async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = c.req.header("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return c.json({ error: "Missing bearer token" }, 401);
  const row = await c.env.DB.prepare(
    "SELECT value FROM usage_monitor_config WHERE key = 'sync_token'",
  ).first<{ value: string }>();
  if (!row?.value || row.value !== token) {
    return c.json({ error: "Invalid sync token" }, 403);
  }
  const body = (await c.req.json().catch(() => null)) as {
    hostLabel?: string;
    payload?: unknown;
  } | null;
  if (!body || !body.payload || typeof body.payload !== "object") {
    return c.json({ error: "Invalid payload" }, 400);
  }
  const serialized = JSON.stringify(body.payload);
  if (serialized.length > 512 * 1024) {
    return c.json({ error: "Payload too large" }, 413);
  }
  const hostLabel = String(body.hostLabel || "local").slice(0, 80);
  const now = Math.floor(Date.now() / 1000);
  await c.env.DB.prepare(
    "INSERT INTO usage_monitor_snapshots (host_label, payload_json, created_at) VALUES (?1, ?2, ?3)",
  )
    .bind(hostLabel, serialized, now)
    .run();
  await c.env.DB.prepare(
    "DELETE FROM usage_monitor_snapshots WHERE id NOT IN (SELECT id FROM usage_monitor_snapshots ORDER BY created_at DESC LIMIT 50)",
  ).run();
  return c.json({ ok: true, created_at: now }, 200);
});

adminRoutes.get("/api/admin/offline-bundle", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const bundleUrl = (c.env.OFFLINE_BUNDLE_URL || "").trim();
  if (!bundleUrl) {
    return c.json(
      {
        error:
          "Offline bundle storage URL is not configured yet. Run npm run build-offline locally and configure OFFLINE_BUNDLE_URL (R2/GCS/Release).",
      },
      503,
    );
  }
  const headers: Record<string, string> = {};
  const token = (c.env.OFFLINE_BUNDLE_TOKEN || "").trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let upstream: Response;
  try {
    upstream = await fetch(bundleUrl, { headers });
  } catch {
    return c.json({ error: "Failed to fetch offline bundle from upstream storage." }, 502);
  }
  if (!upstream.ok || !upstream.body) {
    return c.json(
      { error: `Offline bundle upstream returned HTTP ${upstream.status}.` },
      502,
    );
  }
  const respHeaders = new Headers({
    "Content-Type": "application/zip",
    "Content-Disposition": 'attachment; filename="plantproject-offline-latest.zip"',
    "Cache-Control": "no-store",
  });
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) respHeaders.set("Content-Length", contentLength);
  return new Response(upstream.body, { status: 200, headers: respHeaders });
});

adminRoutes.get("/api/admin/offline-bundle/snapshot.json", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  c.header(
    "Content-Disposition",
    'attachment; filename="plantproject-d1-snapshot.json"',
  );

  const db = c.env.DB;
  let taxaCounts: Record<string, number> = {};
  let totalTaxa = 0;
  try {
    const res = await db
      .prepare("SELECT taxon_group, COUNT(*) AS cnt FROM bc_taxa GROUP BY taxon_group")
      .all<{ taxon_group: string; cnt: number }>();
    for (const row of res.results ?? []) {
      const cnt = Number(row.cnt) || 0;
      taxaCounts[row.taxon_group] = cnt;
      totalTaxa += cnt;
    }
  } catch {
    taxaCounts = {};
  }

  let contentLocks: unknown[] = [];
  try {
    const res = await db.prepare("SELECT * FROM content_locks ORDER BY id ASC").all();
    contentLocks = res.results ?? [];
  } catch {
    contentLocks = [];
  }

  let curatorOverrides: unknown[] = [];
  try {
    const res = await db.prepare("SELECT * FROM curator_overrides LIMIT 5000").all();
    curatorOverrides = res.results ?? [];
  } catch {
    curatorOverrides = [];
  }

  return c.json({
    name: "West Coast Plant Project D1 Snapshot",
    exportedAt: new Date().toISOString(),
    totalTaxa,
    taxaCounts,
    contentLocks,
    curatorOverrides,
  });
});
