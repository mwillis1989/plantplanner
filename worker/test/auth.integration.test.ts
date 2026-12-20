import { exportJWK, generateKeyPair, SignJWT } from "jose";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import app from "../src/index";
import { resetGoogleJwksCacheForTests } from "../src/lib/auth";

type UserRecord = {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
  last_sign_in_at: string | null;
};

type OAuthAccountRecord = {
  id: string;
  user_id: string;
  provider: string;
  provider_account_id: string;
  created_at: string;
};

type SessionRecord = {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  created_at: string;
};

function createMockD1() {
  const users: UserRecord[] = [];
  const oauthAccounts: OAuthAccountRecord[] = [];
  const sessions: SessionRecord[] = [];

  function executeStatement(sql: string, args: unknown[]) {
    const normalized = sql.replace(/\s+/g, " ").trim();

    if (normalized === "SELECT 1 AS ok") {
      return { first: { ok: 1 } };
    }

    if (
      normalized.startsWith(
        "SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_account_id = ?",
      )
    ) {
      const [provider, providerAccountId] = args as [string, string];
      const match = oauthAccounts.find(
        (a) =>
          a.provider === provider &&
          a.provider_account_id === providerAccountId,
      );
      return { first: match ? { user_id: match.user_id } : null };
    }

    if (normalized.startsWith("SELECT id FROM users WHERE email = ?")) {
      const [email] = args as [string];
      const match = users.find((u) => u.email === email);
      return { first: match ? { id: match.id } : null };
    }

    if (normalized.startsWith("SELECT id FROM users WHERE referral_code = ?")) {
      return { first: null };
    }

    if (normalized.startsWith("INSERT INTO users")) {
      const [
        id,
        email,
        name,
        avatar_url,
        created_at,
        updated_at,
        last_sign_in_at,
      ] = args as [
        string,
        string,
        string | null,
        string | null,
        string,
        string,
        string | null,
      ];
      if (users.some((u) => u.email === email)) {
        throw new Error("UNIQUE constraint failed: users.email");
      }
      users.push({
        id,
        email,
        name,
        avatar_url,
        created_at,
        updated_at,
        last_sign_in_at,
      });
      return { first: null };
    }

    if (normalized.startsWith("UPDATE users SET name = ?")) {
      const [name, avatar_url, updated_at, last_sign_in_at, id] = args as [
        string | null,
        string | null,
        string,
        string,
        string,
      ];
      const user = users.find((u) => u.id === id);
      if (user) {
        user.name = name;
        user.avatar_url = avatar_url;
        user.updated_at = updated_at;
        user.last_sign_in_at = last_sign_in_at;
      }
      return { first: null };
    }

    if (normalized.startsWith("INSERT INTO oauth_accounts")) {
      const [id, user_id, provider, provider_account_id, created_at] = args as [
        string,
        string,
        string,
        string,
        string,
      ];
      oauthAccounts.push({
        id,
        user_id,
        provider,
        provider_account_id,
        created_at,
      });
      return { first: null };
    }

    if (normalized.startsWith("INSERT INTO sessions")) {
      const [id, user_id, token_hash, expires_at, created_at] = args as [
        string,
        string,
        string,
        string,
        string,
      ];
      sessions.push({ id, user_id, token_hash, expires_at, created_at });
      return { first: null };
    }

    if (normalized.includes("FROM sessions s INNER JOIN users u")) {
      const [tokenHash, nowIso] = args as [string, string];
      const session = sessions.find(
        (s) => s.token_hash === tokenHash && s.expires_at > nowIso,
      );
      if (!session) {
        return { first: null };
      }
      const user = users.find((u) => u.id === session.user_id);
      if (!user) {
        return { first: null };
      }
      return {
        first: {
          session_id: session.id,
          expires_at: session.expires_at,
          user_id: user.id,
          email: user.email,
          name: user.name,
          avatar_url: user.avatar_url,
          last_sign_in_at: user.last_sign_in_at,
          created_at: user.created_at,
        },
      };
    }

    if (normalized === "DELETE FROM sessions WHERE id = ?") {
      const [id] = args as [string];
      const idx = sessions.findIndex((s) => s.id === id);
      if (idx >= 0) sessions.splice(idx, 1);
      return { first: null };
    }

    if (normalized === "DELETE FROM sessions WHERE token_hash = ?") {
      const [tokenHash] = args as [string];
      const idx = sessions.findIndex((s) => s.token_hash === tokenHash);
      if (idx >= 0) sessions.splice(idx, 1);
      return { first: null };
    }

    if (
      normalized.includes("FROM subscriptions WHERE user_id = ?") ||
      normalized.includes("FROM feature_previews WHERE user_id = ?")
    ) {
      return { first: null };
    }

    throw new Error(`Unhandled SQL in mock D1: ${normalized}`);
  }

  const db = {
    prepare(sql: string) {
      let boundArgs: unknown[] = [];
      const stmt = {
        bind(...args: unknown[]) {
          boundArgs = args;
          return stmt;
        },
        async first<T>() {
          return executeStatement(sql, boundArgs).first as T | null;
        },
        async run() {
          executeStatement(sql, boundArgs);
          return { success: true };
        },
        _exec() {
          return executeStatement(sql, boundArgs);
        },
      };
      return stmt;
    },
    async batch(stmts: Array<{ _exec: () => unknown }>) {
      return stmts.map((s) => {
        s._exec();
        return { success: true };
      });
    },
  };

  return {
    db: db as unknown as D1Database,
    users,
    oauthAccounts,
    sessions,
  };
}

function parseSetCookies(res: Response): Record<string, string> {
  const cookies: Record<string, string> = {};
  const headers = (
    res.headers as Headers & { getSetCookie(): string[] }
  ).getSetCookie();
  for (const header of headers) {
    const [pair] = header.split(";");
    if (!pair) continue;
    const eqIdx = pair.indexOf("=");
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    cookies[name] = value;
  }
  return cookies;
}

function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

describe("Google OAuth 2.0 & DB sessions integration", () => {
  const CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
  const CLIENT_SECRET = "test-google-client-secret";
  const ORIGIN = "http://127.0.0.1:8787";

  let privateKey: CryptoKey;
  let publicJwk: Record<string, unknown>;
  let nextIdToken = "";

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const exported = await exportJWK(pair.publicKey);
    publicJwk = { ...exported, kid: "test-kid-1", alg: "RS256", use: "sig" };
  });

  beforeEach(() => {
    resetGoogleJwksCacheForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (url === "https://www.googleapis.com/oauth2/v3/certs") {
          return new Response(JSON.stringify({ keys: [publicJwk] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url === "https://oauth2.googleapis.com/token") {
          return new Response(
            JSON.stringify({
              access_token: "mock-access-token",
              token_type: "Bearer",
              expires_in: 3600,
              id_token: nextIdToken,
            }),
            {
              status: 200,
              headers: { "content-type": "application/json" },
            },
          );
        }
        throw new Error(`Unexpected fetch in test: ${url}`);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function signGoogleIdToken(claims: {
    sub: string;
    email: string;
    email_verified: boolean;
    name?: string;
    picture?: string;
    nonce: string;
  }) {
    return new SignJWT({
      sub: claims.sub,
      email: claims.email,
      email_verified: claims.email_verified,
      name: claims.name,
      picture: claims.picture,
      nonce: claims.nonce,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
      .setIssuer("https://accounts.google.com")
      .setAudience(CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  }

  function makeEnv(db: D1Database) {
    return {
      DB: db,
      ASSETS: {
        fetch: async () => new Response("Not Found", { status: 404 }),
      } as unknown as Fetcher,
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      AUTH_SECRET: "test-auth-secret",
    };
  }

  async function startOAuthFlow(
    env: ReturnType<typeof makeEnv>,
    callbackUrl = "/profile",
  ) {
    const startRes = await app.request(
      `${ORIGIN}/auth/google?callbackUrl=${encodeURIComponent(callbackUrl)}`,
      {
        method: "POST",
        headers: { Origin: ORIGIN },
      },
      env,
    );
    expect(startRes.status).toBe(302);
    const location = startRes.headers.get("location");
    expect(location).toBeTruthy();
    const redirectUrl = new URL(location ?? "");
    expect(redirectUrl.hostname).toBe("accounts.google.com");
    expect(redirectUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(redirectUrl.searchParams.get("prompt")).toBe("select_account");
    expect(redirectUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(redirectUrl.searchParams.get("redirect_uri")).toBe(
      `${ORIGIN}/auth/google/callback`,
    );

    const cookies = parseSetCookies(startRes);
    const state = redirectUrl.searchParams.get("state") ?? "";
    const nonce = redirectUrl.searchParams.get("nonce") ?? "";
    expect(cookies.wcpp_oauth_state).toBe(state);
    expect(cookies.wcpp_oauth_nonce).toBe(nonce);

    return { cookies, state, nonce };
  }

  it("creates user, oauth_account, and session atomically on first sign-in and validates /api/auth/me", async () => {
    const mock = createMockD1();
    const env = makeEnv(mock.db);

    const { cookies, state, nonce } = await startOAuthFlow(env, "/dashboard");
    nextIdToken = await signGoogleIdToken({
      sub: "google-sub-123",
      email: "Jane.Doe@example.com",
      email_verified: true,
      name: "Jane Doe",
      picture: "https://lh3.googleusercontent.com/a/jane",
      nonce,
    });

    const cbRes = await app.request(
      `${ORIGIN}/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      {
        method: "GET",
        headers: { Cookie: cookieHeader(cookies) },
      },
      env,
    );

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe("/dashboard");
    expect(mock.users).toHaveLength(1);
    expect(mock.oauthAccounts).toHaveLength(1);
    expect(mock.sessions).toHaveLength(1);
    expect(mock.users[0]?.email).toBe("jane.doe@example.com");

    const cbCookies = parseSetCookies(cbRes);
    expect(cbCookies.wcpp_session).toBeTruthy();
    expect(cbCookies.wcpp_toast).toBe("welcome");

    const meRes = await app.request(
      `${ORIGIN}/api/auth/me`,
      {
        method: "GET",
        headers: { Cookie: `wcpp_session=${cbCookies.wcpp_session}` },
      },
      env,
    );
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get("cache-control")).toBe("no-store");
    const meJson = (await meRes.json()) as {
      user: { email: string; firstName: string; name: string } | null;
    };
    expect(meJson.user?.email).toBe("jane.doe@example.com");
    expect(meJson.user?.firstName).toBe("Jane");
    expect(meJson.user?.name).toBe("Jane Doe");
  });

  it("updates lastSignInAt, name, and avatarUrl for a returning Google user", async () => {
    const mock = createMockD1();
    mock.users.push({
      id: "user-1",
      email: "returning@example.com",
      name: "Old Name",
      avatar_url: "https://example.com/old.png",
      created_at: "2025-01-01T00:00:00.000Z",
      updated_at: "2025-01-01T00:00:00.000Z",
      last_sign_in_at: "2025-01-01T00:00:00.000Z",
    });
    mock.oauthAccounts.push({
      id: "oa-1",
      user_id: "user-1",
      provider: "google",
      provider_account_id: "google-sub-returning",
      created_at: "2025-01-01T00:00:00.000Z",
    });

    const env = makeEnv(mock.db);
    const { cookies, state, nonce } = await startOAuthFlow(env);
    nextIdToken = await signGoogleIdToken({
      sub: "google-sub-returning",
      email: "returning@example.com",
      email_verified: true,
      name: "New Name",
      picture: "https://example.com/new.png",
      nonce,
    });

    const cbRes = await app.request(
      `${ORIGIN}/auth/google/callback?code=auth-code-2&state=${encodeURIComponent(state)}`,
      {
        method: "GET",
        headers: { Cookie: cookieHeader(cookies) },
      },
      env,
    );

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe("/profile");
    expect(mock.users).toHaveLength(1);
    expect(mock.users[0]?.name).toBe("New Name");
    expect(mock.users[0]?.avatar_url).toBe("https://example.com/new.png");
    expect(mock.users[0]?.last_sign_in_at).not.toBe("2025-01-01T00:00:00.000Z");
    expect(mock.sessions).toHaveLength(1);
  });

  it("rejects unverified Google emails with /auth/error?error=Verification", async () => {
    const mock = createMockD1();
    const env = makeEnv(mock.db);
    const { cookies, state, nonce } = await startOAuthFlow(env);

    nextIdToken = await signGoogleIdToken({
      sub: "google-sub-unverified",
      email: "unverified@example.com",
      email_verified: false,
      name: "Unverified User",
      nonce,
    });

    const cbRes = await app.request(
      `${ORIGIN}/auth/google/callback?code=auth-code-3&state=${encodeURIComponent(state)}`,
      {
        method: "GET",
        headers: { Cookie: cookieHeader(cookies) },
      },
      env,
    );

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "/auth/error?error=Verification",
    );
    expect(mock.users).toHaveLength(0);
    expect(mock.sessions).toHaveLength(0);
  });

  it("refuses to auto-link when email already exists and redirects to OAuthAccountNotLinked", async () => {
    const mock = createMockD1();
    mock.users.push({
      id: "existing-user-1",
      email: "collision@example.com",
      name: "Existing User",
      avatar_url: null,
      created_at: "2025-01-01T00:00:00.000Z",
      updated_at: "2025-01-01T00:00:00.000Z",
      last_sign_in_at: null,
    });

    const env = makeEnv(mock.db);
    const { cookies, state, nonce } = await startOAuthFlow(env);

    nextIdToken = await signGoogleIdToken({
      sub: "google-sub-different",
      email: "collision@example.com",
      email_verified: true,
      name: "Different Account",
      nonce,
    });

    const cbRes = await app.request(
      `${ORIGIN}/auth/google/callback?code=auth-code-4&state=${encodeURIComponent(state)}`,
      {
        method: "GET",
        headers: { Cookie: cookieHeader(cookies) },
      },
      env,
    );

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "/auth/error?error=OAuthAccountNotLinked",
    );
    expect(mock.oauthAccounts).toHaveLength(0);
    expect(mock.sessions).toHaveLength(0);
  });

  it("invalidates session on POST /auth/logout and clears session cookie", async () => {
    const mock = createMockD1();
    const env = makeEnv(mock.db);
    const { cookies, state, nonce } = await startOAuthFlow(env);

    nextIdToken = await signGoogleIdToken({
      sub: "google-sub-logout",
      email: "logout@example.com",
      email_verified: true,
      name: "Logout User",
      nonce,
    });

    const cbRes = await app.request(
      `${ORIGIN}/auth/google/callback?code=auth-code-5&state=${encodeURIComponent(state)}`,
      {
        method: "GET",
        headers: { Cookie: cookieHeader(cookies) },
      },
      env,
    );
    const sessionToken = parseSetCookies(cbRes).wcpp_session;
    expect(sessionToken).toBeTruthy();
    expect(mock.sessions).toHaveLength(1);

    const logoutRes = await app.request(
      `${ORIGIN}/auth/logout`,
      {
        method: "POST",
        headers: {
          Origin: ORIGIN,
          Cookie: `wcpp_session=${sessionToken}`,
        },
      },
      env,
    );
    expect(logoutRes.status).toBe(302);
    expect(mock.sessions).toHaveLength(0);
    expect(parseSetCookies(logoutRes).wcpp_toast).toBe("signed_out");

    const meAfter = await app.request(
      `${ORIGIN}/api/auth/me`,
      {
        method: "GET",
        headers: { Cookie: `wcpp_session=${sessionToken}` },
      },
      env,
    );
    expect(await meAfter.json()).toEqual({ user: null, greenhouseAccess: null });
  });

  it("rejects cross-origin POST /auth/logout with 403 CSRF error", async () => {
    const mock = createMockD1();
    const env = makeEnv(mock.db);

    const res = await app.request(
      `${ORIGIN}/auth/logout`,
      {
        method: "POST",
        headers: { Origin: "https://evil.example" },
      },
      env,
    );
    expect(res.status).toBe(403);
  });
});
