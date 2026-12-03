import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import {
  type AppEnv,
  deriveFirstName,
  hashSessionToken,
  SESSION_COOKIE_NAME,
} from "../lib/auth";
import { renderForbiddenPage } from "../views/errors";

type SessionJoinRow = {
  session_id: string;
  expires_at: string;
  user_id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  newsletter_opt_in: number | null;
  newsletter_updated_at: string | null;
  onboarding_completed_at: string | null;
  role: string | null;
  suspended_at: string | null;
  last_sign_in_at: string | null;
  created_at: string;
};

export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  c.set("user", null);
  c.set("sessionId", null);

  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken) {
    await next();
    return;
  }

  try {
    const tokenHash = await hashSessionToken(rawToken);
    const nowIso = new Date().toISOString();
    const row = await c.env.DB.prepare(
      `SELECT
        s.id AS session_id,
        s.expires_at AS expires_at,
        u.id AS user_id,
        u.email AS email,
        u.name AS name,
        u.avatar_url AS avatar_url,
        u.newsletter_opt_in AS newsletter_opt_in,
        u.newsletter_updated_at AS newsletter_updated_at,
        u.onboarding_completed_at AS onboarding_completed_at,
        u.role AS role,
        u.suspended_at AS suspended_at,
        u.last_sign_in_at AS last_sign_in_at,
        u.created_at AS created_at
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
      LIMIT 1`,
    )
      .bind(tokenHash, nowIso)
      .first<SessionJoinRow>();

    if (row) {
      c.set("sessionId", row.session_id);
      c.set("user", {
        id: row.user_id,
        email: row.email,
        name: row.name,
        firstName: deriveFirstName(row.name, row.email),
        avatarUrl: row.avatar_url,
        newsletterOptIn: Number(row.newsletter_opt_in ?? 0) === 1,
        newsletterUpdatedAt: row.newsletter_updated_at ?? null,
        onboardingCompletedAt: row.onboarding_completed_at ?? null,
        role: row.role ?? "USER",
        suspendedAt: row.suspended_at ?? null,
        lastSignInAt: row.last_sign_in_at,
        createdAt: row.created_at,
      });
    }
  } catch {
    c.set("user", null);
    c.set("sessionId", null);
  }

  await next();
});

export const requirePageAuth = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    const url = new URL(c.req.url);
    const target = `${url.pathname}${url.search}`;
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(target)}`, 302);
  }
  if (user.suspendedAt) {
    c.header("Cache-Control", "no-store");
    return c.html(renderForbiddenPage(user, "suspended"), 403);
  }
  await next();
});

export const requireApiAuth = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Unauthorized" }, 401);
  }
  if (user.suspendedAt) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Account suspended" }, 403);
  }
  await next();
});

export const requireAdminPage = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    const url = new URL(c.req.url);
    const target = `${url.pathname}${url.search}`;
    return c.redirect(`/login?callbackUrl=${encodeURIComponent(target)}`, 302);
  }
  if (user.suspendedAt) {
    c.header("Cache-Control", "no-store");
    return c.html(renderForbiddenPage(user, "suspended"), 403);
  }
  if (user.role !== "ADMIN") {
    c.header("Cache-Control", "no-store");
    return c.html(renderForbiddenPage(user, "forbidden"), 403);
  }
  await next();
});

export const requireAdminApi = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Unauthorized" }, 401);
  }
  if (user.suspendedAt) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Account suspended" }, 403);
  }
  if (user.role !== "ADMIN") {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Forbidden" }, 403);
  }
  await next();
});
