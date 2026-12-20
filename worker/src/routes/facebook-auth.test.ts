import { afterEach, describe, expect, it, vi } from "vitest";
import app, { type Bindings } from "../index";
import { computeFacebookAppSecretProof } from "../lib/auth";

function createMockDb(options?: {
  existingFacebookUserId?: string | null;
  existingEmailUserId?: string | null;
}) {
  const executedSql: Array<{ sql: string; params: unknown[] }> = [];
  const prepare = vi.fn((sql: string) => ({
    bind: (...params: unknown[]) => {
      const stmt = { sql, params };
      return {
        ...stmt,
        first: vi.fn(async () => {
          executedSql.push(stmt);
          if (sql.includes("FROM oauth_accounts WHERE provider = ?")) {
            return options?.existingFacebookUserId
              ? { user_id: options.existingFacebookUserId }
              : null;
          }
          if (sql.includes("SELECT id FROM users WHERE email = ?")) {
            return options?.existingEmailUserId
              ? { id: options.existingEmailUserId }
              : null;
          }
          return null;
        }),
      };
    },
  }));

  const batch = vi.fn(async (stmts: Array<{ sql: string; params: unknown[] }>) => {
    for (const s of stmts) {
      executedSql.push({ sql: s.sql, params: s.params });
    }
    return [];
  });

  return {
    db: { prepare, batch } as unknown as D1Database,
    executedSql,
    batch,
  };
}

function createEnv(db: D1Database): Bindings {
  return {
    DB: db,
    ASSETS: {
      fetch: vi.fn().mockResolvedValue(new Response("ok", { status: 200 })),
    } as unknown as Fetcher,
    FACEBOOK_APP_ID: "1234567890",
    FACEBOOK_APP_SECRET: "super-secret-fb-key",
  };
}

function getSetCookies(headers: Headers): string[] {
  const h = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") {
    return h.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Facebook OAuth routes", () => {
  it("redirects /auth/facebook/start to Meta v27.0 dialog with state cookie", async () => {
    const { db } = createMockDb();
    const env = createEnv(db);

    const res = await app.request(
      "https://www.plantproject.ca/auth/facebook/start?callbackUrl=%2Fprofile",
      {},
      env,
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    const location = new URL(res.headers.get("Location") ?? "");
    expect(location.origin).toBe("https://www.facebook.com");
    expect(location.pathname).toBe("/v27.0/dialog/oauth");
    expect(location.searchParams.get("client_id")).toBe("1234567890");
    expect(location.searchParams.get("redirect_uri")).toBe(
      "https://www.plantproject.ca/auth/facebook/callback",
    );
    expect(location.searchParams.get("scope")).toBe("public_profile,email");
    const state = location.searchParams.get("state");
    expect(state).toBeTruthy();

    const setCookies = getSetCookies(res.headers);
    const stateCookie = setCookies.find((c) =>
      c.startsWith("wcpp_fb_oauth_state="),
    );
    expect(stateCookie).toContain(`wcpp_fb_oauth_state=${state}`);
    expect(stateCookie).toContain("HttpOnly");
    expect(stateCookie).toContain("Secure");
    expect(stateCookie).toContain("SameSite=Lax");
  });

  it("supports auth_type=rerequest&scope=email on /auth/facebook/start", async () => {
    const { db } = createMockDb();
    const env = createEnv(db);

    const res = await app.request(
      "https://www.plantproject.ca/auth/facebook/start?auth_type=rerequest&scope=email",
      {},
      env,
    );

    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("Location") ?? "");
    expect(location.searchParams.get("auth_type")).toBe("rerequest");
    expect(location.searchParams.get("scope")).toBe("email");
  });

  it("rejects mismatched state on /auth/facebook/callback and clears state cookie", async () => {
    const { db } = createMockDb();
    const env = createEnv(db);

    const res = await app.request(
      "https://www.plantproject.ca/auth/facebook/callback?code=abc&state=wrong-state",
      {
        headers: {
          cookie: "wcpp_fb_oauth_state=expected-state",
        },
      },
      env,
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe(
      "/auth/error?error=OAuthCallback&reason=state_mismatch",
    );
    const cleared = getSetCookies(res.headers).find((c) =>
      c.startsWith("wcpp_fb_oauth_state="),
    );
    expect(cleared).toContain("Max-Age=0");
  });

  it("links Facebook to an existing Google user by email and issues wcpp_session", async () => {
    const { db, executedSql } = createMockDb({
      existingFacebookUserId: null,
      existingEmailUserId: "existing-google-user-1",
    });
    const env = createEnv(db);
    const expectedProof = await computeFacebookAppSecretProof(
      "fb-access-token-123",
      "super-secret-fb-key",
    );

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "fb-access-token-123" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { is_valid: true, app_id: "1234567890" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "fb-user-999",
            name: "Cedar Gardener",
            email: "cedar@example.com",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const res = await app.request(
      "https://www.plantproject.ca/auth/facebook/callback?code=fb-code-1&state=good-state",
      {
        headers: {
          cookie:
            "wcpp_fb_oauth_state=good-state; wcpp_fb_oauth_callback=%2Fdashboard",
        },
      },
      env,
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/dashboard");

    // Verify redirect: "manual" (Workers-safe no-follow) and appsecret_proof on /me
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual" });
    const meCallUrl = new URL(String(fetchSpy.mock.calls[2]?.[0]));
    expect(meCallUrl.pathname).toBe("/v27.0/me");
    expect(meCallUrl.searchParams.get("appsecret_proof")).toBe(expectedProof);

    // Verify linked to existing user without creating a duplicate users row
    expect(
      executedSql.some((s) => s.sql.includes("INSERT INTO users")),
    ).toBe(false);
    const linkStmt = executedSql.find((s) =>
      s.sql.includes("INSERT INTO oauth_accounts"),
    );
    expect(linkStmt?.params).toContain("existing-google-user-1");
    expect(linkStmt?.params).toContain("facebook");
    expect(linkStmt?.params).toContain("fb-user-999");

    const sessionCookie = getSetCookies(res.headers).find((c) =>
      c.startsWith("wcpp_session="),
    );
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("Secure");
    expect(sessionCookie).toContain("SameSite=Lax");
  });

  it("redirects to FacebookEmailRequired when Facebook returns no email", async () => {
    const { db, executedSql } = createMockDb();
    const env = createEnv(db);

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "fb-access-token-456" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { is_valid: true, app_id: "1234567890" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "fb-phone-only-user",
            name: "Phone Only User",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const res = await app.request(
      "https://www.plantproject.ca/auth/facebook/callback?code=fb-code-2&state=good-state",
      {
        headers: {
          cookie:
            "wcpp_fb_oauth_state=good-state; wcpp_fb_oauth_callback=%2Fprofile",
        },
      },
      env,
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe(
      "/auth/error?error=FacebookEmailRequired&callbackUrl=%2Fprofile",
    );
    expect(
      executedSql.some((s) => s.sql.includes("INSERT INTO users")),
    ).toBe(false);

    // Verify /auth/error renders the re-request URL
    const errRes = await app.request(
      "https://www.plantproject.ca/auth/error?error=FacebookEmailRequired&callbackUrl=%2Fprofile",
      {},
      env,
    );
    expect(errRes.status).toBe(200);
    const html = await errRes.text();
    expect(html).toContain(
      "/auth/facebook/start?auth_type=rerequest&amp;scope=email&amp;callbackUrl=%2Fprofile",
    );
  });
});
