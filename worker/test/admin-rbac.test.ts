import { describe, expect, it } from "vitest";
import app from "../src/index";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";

type TestUser = {
  id: string;
  email: string;
  name: string | null;
  newsletter_opt_in: number;
  newsletter_updated_at: string | null;
  onboarding_completed_at: string | null;
  role: string;
  suspended_at: string | null;
  created_at: string;
  last_sign_in_at: string | null;
};

type TestSession = {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
};

function createAdminTestDb() {
  const users = new Map<string, TestUser>();
  const sessions = new Map<string, TestSession>();
  const auditLogs: Array<{
    id: string;
    actor_user_id: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata_json: string | null;
    created_at: string;
  }> = [];

  const makeStatement = (sql: string, args: unknown[] = []) => {
    const s = sql.replace(/\s+/g, " ").trim();
    return {
      sql: s,
      args,
      async first<T>() {
        if (s.includes("FROM sessions s INNER JOIN users u")) {
          const tokenHash = String(args[0]);
          const sess = Array.from(sessions.values()).find(
            (x) => x.token_hash === tokenHash,
          );
          if (!sess) return null;
          const u = users.get(sess.user_id);
          if (!u) return null;
          return {
            session_id: sess.id,
            expires_at: sess.expires_at,
            user_id: u.id,
            email: u.email,
            name: u.name,
            avatar_url: null,
            newsletter_opt_in: u.newsletter_opt_in,
            newsletter_updated_at: u.newsletter_updated_at,
            onboarding_completed_at: u.onboarding_completed_at,
            role: u.role,
            suspended_at: u.suspended_at,
            last_sign_in_at: u.last_sign_in_at,
            created_at: u.created_at,
          } as T;
        }
        if (s === "SELECT COUNT(*) AS count FROM users") {
          return { count: users.size } as T;
        }
        if (s.includes("FROM users WHERE newsletter_opt_in = 1")) {
          const count = Array.from(users.values()).filter(
            (u) => u.newsletter_opt_in === 1,
          ).length;
          return { count } as T;
        }
        if (s.startsWith("SELECT COUNT(*) AS count FROM")) {
          return { count: 0 } as T;
        }
        return null;
      },
      async all<T>() {
        if (s.includes("FROM audit_logs")) {
          return { results: auditLogs as T[] };
        }
        if (s.includes("FROM subscriptions s INNER JOIN users u")) {
          return { results: [] as T[] };
        }
        if (s.includes("FROM users WHERE newsletter_opt_in = 1")) {
          const list = Array.from(users.values()).filter(
            (u) => u.newsletter_opt_in === 1,
          );
          return { results: list as T[] };
        }
        if (s.includes("FROM users")) {
          let list = Array.from(users.values());
          if (s.includes("newsletter_opt_in = 1")) {
            list = list.filter((u) => u.newsletter_opt_in === 1);
          }
          return { results: list as T[] };
        }
        return { results: [] as T[] };
      },
      async run() {
        return { success: true };
      },
      bind(...nextArgs: unknown[]) {
        return makeStatement(s, nextArgs);
      },
    };
  };

  const db = {
    prepare(sql: string) {
      return makeStatement(sql, []);
    },
    async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
      return Promise.all(stmts.map((st) => st.run()));
    },
  } as unknown as D1Database;

  return { db, users, sessions, auditLogs };
}

function createEnv(db: D1Database) {
  return {
    DB: db,
    ASSETS: {
      async fetch(req: Request) {
        const url = new URL(req.url);
        if (url.pathname === "/admin.html") {
          return new Response(
            "<!doctype html><html><head><title>Curator</title></head><body>Curator Studio</body></html>",
            {
              status: 200,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            },
          );
        }
        return new Response("Not Found", { status: 404 });
      },
    } as unknown as Fetcher,
    AUTH_SECRET: "test-secret",
  };
}

async function seedUserWithSession(
  ctx: ReturnType<typeof createAdminTestDb>,
  user: TestUser,
  rawToken: string,
) {
  ctx.users.set(user.id, user);
  const tokenHash = await hashSessionToken(rawToken);
  ctx.sessions.set(`sess-${user.id}`, {
    id: `sess-${user.id}`,
    user_id: user.id,
    token_hash: tokenHash,
    expires_at: "2099-01-01T00:00:00.000Z",
  });
}

describe("Admin RBAC, Newsletter CSV Export & Legal/Error Routes", () => {
  it("redirects signed-out users to /login on admin pages and returns 401 on admin API", async () => {
    const ctx = createAdminTestDb();
    const env = createEnv(ctx.db);

    const resAdmin = await app.request("http://localhost/admin", {}, env);
    expect(resAdmin.status).toBe(302);
    expect(resAdmin.headers.get("location")).toContain("/login?callbackUrl=");

    const resCurator = await app.request(
      "http://localhost/admin.html",
      {},
      env,
    );
    expect(resCurator.status).toBe(302);
    expect(resCurator.headers.get("location")).toContain("/login?callbackUrl=");

    const resCsv = await app.request(
      "http://localhost/api/admin/newsletter/export.csv",
      {},
      env,
    );
    expect(resCsv.status).toBe(401);
  });

  it("returns 403 for non-admin users on all admin pages, /admin.html, and CSV export", async () => {
    const ctx = createAdminTestDb();
    await seedUserWithSession(
      ctx,
      {
        id: "u-regular",
        email: "member@example.com",
        name: "Regular Member",
        newsletter_opt_in: 1,
        newsletter_updated_at: "2026-12-01T00:00:00.000Z",
        onboarding_completed_at: "2026-12-01T00:00:00.000Z",
        role: "USER",
        suspended_at: null,
        created_at: "2026-12-01T00:00:00.000Z",
        last_sign_in_at: "2026-12-01T00:00:00.000Z",
      },
      "tok-regular",
    );
    const env = createEnv(ctx.db);
    const headers = { Cookie: `${SESSION_COOKIE_NAME}=tok-regular` };

    for (const path of [
      "/admin",
      "/admin/users",
      "/admin/subscriptions",
      "/admin.html",
      "/api/admin/newsletter/export.csv",
    ]) {
      const res = await app.request(
        `http://localhost${path}`,
        { headers },
        env,
      );
      expect(res.status, `Expected 403 on ${path}`).toBe(403);
    }
  });

  it("rejects suspended users cleanly with 403", async () => {
    const ctx = createAdminTestDb();
    await seedUserWithSession(
      ctx,
      {
        id: "u-suspended",
        email: "suspended@example.com",
        name: "Suspended User",
        newsletter_opt_in: 0,
        newsletter_updated_at: null,
        onboarding_completed_at: "2026-12-01T00:00:00.000Z",
        role: "ADMIN",
        suspended_at: "2026-12-02T00:00:00.000Z",
        created_at: "2026-12-01T00:00:00.000Z",
        last_sign_in_at: "2026-12-01T00:00:00.000Z",
      },
      "tok-suspended",
    );
    const env = createEnv(ctx.db);
    const headers = { Cookie: `${SESSION_COOKIE_NAME}=tok-suspended` };

    const resAdmin = await app.request(
      "http://localhost/admin",
      { headers },
      env,
    );
    expect(resAdmin.status).toBe(403);
    expect(await resAdmin.text()).toContain("suspended");

    const resDash = await app.request(
      "http://localhost/dashboard",
      { headers },
      env,
    );
    expect(resDash.status).toBe(403);
  });

  it("grants 200 to admin, supports opted_in filter, and exports ONLY newsletter_opt_in = 1 users as RFC-4180 CSV", async () => {
    const ctx = createAdminTestDb();
    await seedUserWithSession(
      ctx,
      {
        id: "u-admin",
        email: "admin@example.com",
        name: 'Admin, "Chief"',
        newsletter_opt_in: 1,
        newsletter_updated_at: "2026-12-01T10:00:00.000Z",
        onboarding_completed_at: "2026-12-01T00:00:00.000Z",
        role: "ADMIN",
        suspended_at: null,
        created_at: "2026-12-01T00:00:00.000Z",
        last_sign_in_at: "2026-12-01T00:00:00.000Z",
      },
      "tok-admin",
    );
    ctx.users.set("u-opted-out", {
      id: "u-opted-out",
      email: "optout@example.com",
      name: "Opted Out User",
      newsletter_opt_in: 0,
      newsletter_updated_at: null,
      onboarding_completed_at: "2026-12-01T00:00:00.000Z",
      role: "USER",
      suspended_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
      last_sign_in_at: null,
    });

    const env = createEnv(ctx.db);
    const headers = { Cookie: `${SESSION_COOKIE_NAME}=tok-admin` };

    const resAdmin = await app.request(
      "http://localhost/admin",
      { headers },
      env,
    );
    expect(resAdmin.status).toBe(200);
    expect(await resAdmin.text()).toContain("Curator Data Studio");

    const resFiltered = await app.request(
      "http://localhost/admin/users?newsletter=opted_in",
      { headers },
      env,
    );
    expect(resFiltered.status).toBe(200);
    const filteredHtml = await resFiltered.text();
    expect(filteredHtml).toContain("admin@example.com");
    expect(filteredHtml).not.toContain("optout@example.com");

    const resCurator = await app.request(
      "http://localhost/admin.html",
      { headers },
      env,
    );
    expect(resCurator.status).toBe(200);

    const resCsv = await app.request(
      "http://localhost/api/admin/newsletter/export.csv",
      { headers },
      env,
    );
    expect(resCsv.status).toBe(200);
    expect(resCsv.headers.get("content-type")).toContain("text/csv");
    const csv = await resCsv.text();
    expect(csv).toContain("admin@example.com");
    expect(csv).toContain('"Admin, ""Chief"""');
    expect(csv).not.toContain("optout@example.com");
  });

  it("serves branded /privacy, /terms, /contact, /delete-account and 404 pages", async () => {
    const ctx = createAdminTestDb();
    const env = createEnv(ctx.db);

    for (const path of ["/privacy", "/terms", "/contact", "/delete-account"]) {
      const res = await app.request(`http://localhost${path}`, {}, env);
      expect(res.status, `Expected 200 on ${path}`).toBe(200);
      const html = await res.text();
      expect(html).toContain("West Coast Plant Project");
      expect(html).not.toContain("[COMPANY_NAME]");
    }

    const res404 = await app.request(
      "http://localhost/this-does-not-exist",
      {},
      env,
    );
    expect(res404.status).toBe(404);
    expect(await res404.text()).toContain("404");
  });
});
