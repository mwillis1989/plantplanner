import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { requireAdminApi, requireAdminPage } from "../middleware/session";
import {
  type AdminAuditLogRow,
  type AdminSubscriptionRow,
  type AdminUserRow,
  renderAdminOverviewPage,
  renderAdminSubscriptionsPage,
  renderAdminUsersPage,
} from "../views/admin";
import { AUTH_ASSET_VERSION, serializeSessionForClient } from "../views/layout";

export const adminRoutes = new Hono<AppEnv>();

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
      "(LOWER(email) LIKE LOWER(?) OR LOWER(COALESCE(name, '')) LIKE LOWER(?))",
    );
    const like = `%${query}%`;
    binds.push(like, like);
  }
  if (newsletterFilter === "opted_in") {
    clauses.push("newsletter_opt_in = 1");
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `SELECT id, email, name, role, suspended_at, newsletter_opt_in, newsletter_updated_at, created_at, last_sign_in_at
               FROM users
               ${whereSql}
               ORDER BY created_at DESC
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
    }>();

  const users: AdminUserRow[] = (res.results ?? []).map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role ?? "USER",
    suspendedAt: r.suspended_at,
    newsletterOptIn: Number(r.newsletter_opt_in ?? 0) === 1,
    newsletterUpdatedAt: r.newsletter_updated_at,
    createdAt: r.created_at,
    lastSignInAt: r.last_sign_in_at,
  }));

  return c.html(
    renderAdminUsersPage({
      user,
      users,
      query,
      newsletterFilter,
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

  return c.html(renderAdminSubscriptionsPage({ user, subscriptions }), 200);
});

async function serveProtectedCuratorPage(c: import("hono").Context<AppEnv>) {
  const user = c.get("user");
  const assetUrl = new URL("/admin.html", c.req.url);
  const res = await c.env.ASSETS.fetch(new Request(assetUrl.toString()));
  if (res.status !== 200) {
    return c.text("Curator Data Studio not found", 404);
  }

  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "private, no-store");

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
