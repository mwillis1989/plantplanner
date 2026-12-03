import type Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";
import { setStripeClientFactoryForTests } from "../src/lib/stripe";

type TestUser = {
  id: string;
  email: string;
  name: string;
  newsletter_opt_in: number;
  newsletter_updated_at: string | null;
  newsletter_unsubscribe_token: string;
  onboarding_completed_at: string | null;
  role: string;
  suspended_at: string | null;
};

type TestSession = {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
};

function createAccountTestDb() {
  const users = new Map<string, TestUser>();
  const sessions = new Map<string, TestSession>();
  const oauthAccounts = new Map<string, { id: string; user_id: string }>();
  const subscriptions = new Map<
    string,
    { user_id: string; stripe_subscription_id: string | null; status: string }
  >();
  const savedPlants = new Map<string, { id: string; user_id: string }>();
  const gardenBeds = new Map<string, { id: string; user_id: string }>();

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
            last_sign_in_at: "2026-12-01T00:00:00.000Z",
            created_at: "2026-11-01T00:00:00.000Z",
          } as unknown as T;
        }
        if (s.includes("FROM users WHERE newsletter_unsubscribe_token = ?")) {
          const token = String(args[0]);
          const u = Array.from(users.values()).find(
            (x) => x.newsletter_unsubscribe_token === token,
          );
          return (u ? { id: u.id, email: u.email } : null) as unknown as T;
        }
        if (s.includes("FROM subscriptions WHERE user_id = ?")) {
          const userId = String(args[0]);
          return (subscriptions.get(userId) ?? null) as unknown as T;
        }
        return null;
      },
      async run() {
        if (
          s.startsWith(
            "UPDATE users SET newsletter_opt_in = ?, newsletter_updated_at = ?, updated_at = ? WHERE id = ?",
          )
        ) {
          const u = users.get(String(args[3]));
          if (u) {
            u.newsletter_opt_in = Number(args[0]);
            u.newsletter_updated_at = String(args[1]);
          }
          return { success: true };
        }
        if (
          s.startsWith(
            "UPDATE users SET newsletter_opt_in = 0, newsletter_updated_at = ?, updated_at = ? WHERE id = ?",
          )
        ) {
          const u = users.get(String(args[2]));
          if (u) {
            u.newsletter_opt_in = 0;
            u.newsletter_updated_at = String(args[0]);
          }
          return { success: true };
        }
        if (s.startsWith("DELETE FROM sessions WHERE user_id = ?")) {
          const userId = String(args[0]);
          for (const [k, v] of sessions.entries()) {
            if (v.user_id === userId) sessions.delete(k);
          }
          return { success: true };
        }
        if (s.startsWith("DELETE FROM saved_plants WHERE user_id = ?")) {
          const userId = String(args[0]);
          for (const [k, v] of savedPlants.entries()) {
            if (v.user_id === userId) savedPlants.delete(k);
          }
          return { success: true };
        }
        if (s.startsWith("DELETE FROM garden_bed_designs WHERE user_id = ?")) {
          const userId = String(args[0]);
          for (const [k, v] of gardenBeds.entries()) {
            if (v.user_id === userId) gardenBeds.delete(k);
          }
          return { success: true };
        }
        if (s.startsWith("DELETE FROM subscriptions WHERE user_id = ?")) {
          subscriptions.delete(String(args[0]));
          return { success: true };
        }
        if (s.startsWith("DELETE FROM oauth_accounts WHERE user_id = ?")) {
          const userId = String(args[0]);
          for (const [k, v] of oauthAccounts.entries()) {
            if (v.user_id === userId) oauthAccounts.delete(k);
          }
          return { success: true };
        }
        if (s.startsWith("DELETE FROM users WHERE id = ?")) {
          users.delete(String(args[0]));
          return { success: true };
        }
        return { success: true };
      },
    };
  };

  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return makeStatement(sql, args);
        },
      };
    },
    async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
      const results = [];
      for (const st of stmts) {
        results.push(await st.run());
      }
      return results;
    },
  } as unknown as D1Database;

  return {
    db,
    users,
    sessions,
    oauthAccounts,
    subscriptions,
    savedPlants,
    gardenBeds,
  };
}

function makeEnv(db: D1Database) {
  return {
    DB: db,
    ASSETS: {
      fetch: async () => new Response("Not Found", { status: 404 }),
    } as unknown as Fetcher,
    STRIPE_SECRET_KEY: "sk_test_fake",
  };
}

const ORIGIN = "https://plantproject.willismdr.workers.dev";

afterEach(() => {
  setStripeClientFactoryForTests(null);
});

describe("Account, newsletter & unsubscribe routes", () => {
  it("toggles newsletterOptIn and updates newsletterUpdatedAt", async () => {
    const store = createAccountTestDb();
    store.users.set("u1", {
      id: "u1",
      email: "cedar@example.com",
      name: "Cedar",
      newsletter_opt_in: 0,
      newsletter_updated_at: null,
      newsletter_unsubscribe_token: "a".repeat(48),
      onboarding_completed_at: "2026-12-01T00:00:00.000Z",
      role: "USER",
      suspended_at: null,
    });
    const rawToken = "sess-token-1";
    store.sessions.set("s1", {
      id: "s1",
      user_id: "u1",
      token_hash: await hashSessionToken(rawToken),
      expires_at: "2099-01-01T00:00:00.000Z",
    });

    const res = await app.request(
      `${ORIGIN}/api/account/newsletter`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          Cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
        },
        body: JSON.stringify({ newsletterOptIn: true }),
      },
      makeEnv(store.db),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      newsletterOptIn: boolean;
      newsletterUpdatedAt: string;
    };
    expect(json.ok).toBe(true);
    expect(json.newsletterOptIn).toBe(true);
    expect(typeof json.newsletterUpdatedAt).toBe("string");
    expect(store.users.get("u1")?.newsletter_opt_in).toBe(1);
    expect(store.users.get("u1")?.newsletter_updated_at).toBe(
      json.newsletterUpdatedAt,
    );
  });

  it("public /unsubscribe?token=... opts user out without auth and rejects bogus tokens", async () => {
    const store = createAccountTestDb();
    const validToken = "b".repeat(48);
    store.users.set("u2", {
      id: "u2",
      email: "salal@example.com",
      name: "Salal",
      newsletter_opt_in: 1,
      newsletter_updated_at: "2026-11-01T00:00:00.000Z",
      newsletter_unsubscribe_token: validToken,
      onboarding_completed_at: "2026-11-01T00:00:00.000Z",
      role: "USER",
      suspended_at: null,
    });

    const badRes = await app.request(
      `${ORIGIN}/unsubscribe?token=invalid-token`,
      { method: "GET" },
      makeEnv(store.db),
    );
    expect(badRes.status).toBe(400);
    expect(store.users.get("u2")?.newsletter_opt_in).toBe(1);

    const okRes = await app.request(
      `${ORIGIN}/unsubscribe?token=${validToken}`,
      { method: "GET" },
      makeEnv(store.db),
    );
    expect(okRes.status).toBe(200);
    expect(store.users.get("u2")?.newsletter_opt_in).toBe(0);
    expect(store.users.get("u2")?.newsletter_updated_at).not.toBe(
      "2026-11-01T00:00:00.000Z",
    );
  });

  it("POST /api/account/logout-all revokes all sessions for the user", async () => {
    const store = createAccountTestDb();
    store.users.set("u3", {
      id: "u3",
      email: "fern@example.com",
      name: "Fern",
      newsletter_opt_in: 0,
      newsletter_updated_at: null,
      newsletter_unsubscribe_token: "c".repeat(48),
      onboarding_completed_at: null,
      role: "USER",
      suspended_at: null,
    });
    const tokenA = "sess-token-a";
    const tokenB = "sess-token-b";
    store.sessions.set("sA", {
      id: "sA",
      user_id: "u3",
      token_hash: await hashSessionToken(tokenA),
      expires_at: "2099-01-01T00:00:00.000Z",
    });
    store.sessions.set("sB", {
      id: "sB",
      user_id: "u3",
      token_hash: await hashSessionToken(tokenB),
      expires_at: "2099-01-01T00:00:00.000Z",
    });

    const res = await app.request(
      `${ORIGIN}/api/account/logout-all`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Origin: ORIGIN,
          Cookie: `${SESSION_COOKIE_NAME}=${tokenA}`,
        },
      },
      makeEnv(store.db),
    );

    expect(res.status).toBe(200);
    expect(store.sessions.size).toBe(0);
  });

  it("POST /api/account/delete rejects wrong confirmation and cancels active Stripe subscription before deleting user data", async () => {
    const store = createAccountTestDb();
    store.users.set("u4", {
      id: "u4",
      email: "maple@example.com",
      name: "Maple",
      newsletter_opt_in: 1,
      newsletter_updated_at: null,
      newsletter_unsubscribe_token: "d".repeat(48),
      onboarding_completed_at: null,
      role: "USER",
      suspended_at: null,
    });
    const rawToken = "sess-token-del";
    store.sessions.set("sDel", {
      id: "sDel",
      user_id: "u4",
      token_hash: await hashSessionToken(rawToken),
      expires_at: "2099-01-01T00:00:00.000Z",
    });
    store.oauthAccounts.set("oa1", { id: "oa1", user_id: "u4" });
    store.subscriptions.set("u4", {
      user_id: "u4",
      stripe_subscription_id: "sub_active_123",
      status: "active",
    });
    store.savedPlants.set("sp1", { id: "sp1", user_id: "u4" });
    store.gardenBeds.set("gb1", { id: "gb1", user_id: "u4" });

    const cancelMock = vi.fn().mockResolvedValue({ id: "sub_active_123" });
    setStripeClientFactoryForTests(
      () =>
        ({
          subscriptions: { cancel: cancelMock },
        }) as unknown as Stripe,
    );

    const badRes = await app.request(
      `${ORIGIN}/api/account/delete`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Origin: ORIGIN,
          Cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
        },
        body: JSON.stringify({ confirmation: "delete" }),
      },
      makeEnv(store.db),
    );
    expect(badRes.status).toBe(400);
    expect(cancelMock).not.toHaveBeenCalled();
    expect(store.users.has("u4")).toBe(true);

    const okRes = await app.request(
      `${ORIGIN}/api/account/delete`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Origin: ORIGIN,
          Cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
        },
        body: JSON.stringify({ confirmation: "DELETE" }),
      },
      makeEnv(store.db),
    );
    expect(okRes.status).toBe(200);
    expect(cancelMock).toHaveBeenCalledWith("sub_active_123");
    expect(store.users.has("u4")).toBe(false);
    expect(store.sessions.size).toBe(0);
    expect(store.oauthAccounts.size).toBe(0);
    expect(store.subscriptions.size).toBe(0);
    expect(store.savedPlants.size).toBe(0);
    expect(store.gardenBeds.size).toBe(0);
  });
});
