import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import {
  type AuthBindings,
  hashSessionToken,
  SESSION_COOKIE_NAME,
} from "../src/lib/auth";
import { setStripeClientFactoryForTests } from "../src/lib/stripe";

type StoredSubscription = {
  id: string;
  user_id: string;
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  plan_id: string;
  status: string;
  interval: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  created_at: string;
  updated_at: string;
};

type StoredWebhookEvent = {
  event_id: string;
  event_type: string;
  processed_at: string;
};

type StoredSession = {
  session_id: string;
  token_hash: string;
  expires_at: string;
  user_id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  last_sign_in_at: string | null;
  created_at: string;
};

class MockBillingD1 {
  subscriptions = new Map<string, StoredSubscription>();
  processedEvents = new Map<string, StoredWebhookEvent>();
  sessions = new Map<string, StoredSession>();

  prepare(sql: string) {
    const db = this;
    const normalizedSql = sql.replace(/\s+/g, " ").trim();
    let params: unknown[] = [];

    const executeRun = async () => {
      if (
        normalizedSql.startsWith(
          "INSERT OR IGNORE INTO processed_webhook_events",
        )
      ) {
        const [event_id, event_type, processed_at] = params as [
          string,
          string,
          string,
        ];
        if (!db.processedEvents.has(event_id)) {
          db.processedEvents.set(event_id, {
            event_id,
            event_type,
            processed_at,
          });
        }
        return { success: true };
      }

      if (normalizedSql.startsWith("INSERT INTO subscriptions")) {
        if (params.length === 5) {
          // Lazily linked customer insert
          const [id, user_id, stripe_customer_id, created_at, updated_at] =
            params as [string, string, string, string, string];
          const existing = db.subscriptions.get(user_id);
          db.subscriptions.set(user_id, {
            id: existing?.id ?? id,
            user_id,
            stripe_customer_id,
            stripe_subscription_id: existing?.stripe_subscription_id ?? null,
            stripe_price_id: existing?.stripe_price_id ?? null,
            plan_id: existing?.plan_id ?? "free",
            status: existing?.status ?? "incomplete",
            interval: existing?.interval ?? null,
            current_period_start: existing?.current_period_start ?? null,
            current_period_end: existing?.current_period_end ?? null,
            cancel_at_period_end: existing?.cancel_at_period_end ?? 0,
            created_at: existing?.created_at ?? created_at,
            updated_at,
          });
          return { success: true };
        }

        const [
          id,
          user_id,
          stripe_customer_id,
          stripe_subscription_id,
          stripe_price_id,
          plan_id,
          status,
          interval,
          current_period_start,
          current_period_end,
          cancel_at_period_end,
          created_at,
          updated_at,
        ] = params as [
          string,
          string,
          string,
          string | null,
          string | null,
          string,
          string,
          string | null,
          string | null,
          string | null,
          number,
          string,
          string,
        ];
        const existing = db.subscriptions.get(user_id);
        db.subscriptions.set(user_id, {
          id: existing?.id ?? id,
          user_id,
          stripe_customer_id,
          stripe_subscription_id,
          stripe_price_id,
          plan_id,
          status,
          interval,
          current_period_start,
          current_period_end,
          cancel_at_period_end,
          created_at: existing?.created_at ?? created_at,
          updated_at,
        });
        return { success: true };
      }

      throw new Error(`Unhandled run SQL in MockBillingD1: ${normalizedSql}`);
    };

    const stmt = {
      bind(...args: unknown[]) {
        params = args;
        return stmt;
      },
      async first<T>() {
        if (normalizedSql.includes("FROM sessions s INNER JOIN users u")) {
          const [tokenHash, nowIso] = params as [string, string];
          const found = db.sessions.get(tokenHash);
          if (found && found.expires_at > nowIso) {
            return found as unknown as T;
          }
          return null;
        }
        if (
          normalizedSql.startsWith(
            "SELECT event_id FROM processed_webhook_events",
          )
        ) {
          const [eventId] = params as [string];
          const found = db.processedEvents.get(eventId);
          return found ? ({ event_id: found.event_id } as unknown as T) : null;
        }
        if (
          normalizedSql.startsWith(
            "SELECT stripe_customer_id FROM subscriptions WHERE user_id = ?",
          )
        ) {
          const [userId] = params as [string];
          const found = db.subscriptions.get(userId);
          return found
            ? ({ stripe_customer_id: found.stripe_customer_id } as unknown as T)
            : null;
        }
        if (
          normalizedSql.startsWith(
            "SELECT user_id FROM subscriptions WHERE stripe_customer_id = ?",
          )
        ) {
          const [customerId] = params as [string];
          for (const sub of db.subscriptions.values()) {
            if (sub.stripe_customer_id === customerId) {
              return { user_id: sub.user_id } as unknown as T;
            }
          }
          return null;
        }
        throw new Error(
          `Unhandled first SQL in MockBillingD1: ${normalizedSql}`,
        );
      },
      run: executeRun,
    };

    return stmt;
  }

  async batch(stmts: Array<{ run: () => Promise<unknown> }>) {
    const results = [];
    for (const stmt of stmts) {
      results.push(await stmt.run());
    }
    return results;
  }
}

const TEST_WEBHOOK_SECRET = "whsec_test_plantproject_1234567890";
const TEST_PRICE_MONTHLY = "price_test_pro_monthly";
const TEST_PRICE_YEARLY = "price_test_pro_yearly";

function createTestEnv(db: MockBillingD1): AuthBindings {
  return {
    DB: db as unknown as D1Database,
    ASSETS: {
      fetch: async () => new Response("Not Found", { status: 404 }),
    } as unknown as Fetcher,
    ENVIRONMENT: "staging",
    STRIPE_SECRET_KEY: "sk_test_fake_key_for_unit_tests",
    STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    STRIPE_PRICE_PRO_MONTHLY: TEST_PRICE_MONTHLY,
    STRIPE_PRICE_PRO_YEARLY: TEST_PRICE_YEARLY,
  };
}

describe("Stripe billing & webhooks", () => {
  let db: MockBillingD1;
  let env: AuthBindings;
  const retrieveSubscriptionMock = vi.fn();
  const createCustomerMock = vi.fn();
  const createCheckoutSessionMock = vi.fn();
  const createPortalSessionMock = vi.fn();

  beforeEach(() => {
    db = new MockBillingD1();
    env = createTestEnv(db);
    retrieveSubscriptionMock.mockReset();
    createCustomerMock.mockReset();
    createCheckoutSessionMock.mockReset();
    createPortalSessionMock.mockReset();

    setStripeClientFactoryForTests(
      () =>
        ({
          subscriptions: {
            retrieve: retrieveSubscriptionMock,
          },
          customers: {
            create: createCustomerMock,
          },
          checkout: {
            sessions: {
              create: createCheckoutSessionMock,
            },
          },
          billingPortal: {
            sessions: {
              create: createPortalSessionMock,
            },
          },
        }) as unknown as Stripe,
    );
  });

  afterEach(() => {
    setStripeClientFactoryForTests(null);
  });

  it("valid signed webhook updates subscriptions and inserts processed_webhook_events", async () => {
    const eventPayload = JSON.stringify({
      id: "evt_test_001",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_001",
          object: "checkout.session",
          customer: "cus_test_001",
          subscription: "sub_test_001",
          client_reference_id: "user_123",
          metadata: { userId: "user_123" },
        },
      },
    });

    retrieveSubscriptionMock.mockResolvedValueOnce({
      id: "sub_test_001",
      customer: "cus_test_001",
      status: "active",
      cancel_at_period_end: false,
      metadata: { userId: "user_123" },
      items: {
        data: [
          {
            current_period_start: 1764720000,
            current_period_end: 1767398400,
            price: {
              id: TEST_PRICE_MONTHLY,
              recurring: { interval: "month" },
            },
          },
        ],
      },
    });

    const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: eventPayload,
      secret: TEST_WEBHOOK_SECRET,
      cryptoProvider: Stripe.createSubtleCryptoProvider(),
    });

    const res = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/webhooks/stripe",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": sig,
          },
          body: eventPayload,
        },
      ),
      env,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(retrieveSubscriptionMock).toHaveBeenCalledWith("sub_test_001");

    const sub = db.subscriptions.get("user_123");
    expect(sub).toBeDefined();
    expect(sub?.stripe_customer_id).toBe("cus_test_001");
    expect(sub?.stripe_subscription_id).toBe("sub_test_001");
    expect(sub?.stripe_price_id).toBe(TEST_PRICE_MONTHLY);
    expect(sub?.plan_id).toBe("pro");
    expect(sub?.status).toBe("active");
    expect(sub?.interval).toBe("month");
    expect(sub?.cancel_at_period_end).toBe(0);

    const processed = db.processedEvents.get("evt_test_001");
    expect(processed).toBeDefined();
    expect(processed?.event_type).toBe("checkout.session.completed");
  });

  it("duplicate evt_... replay returns 200 no-op without mutating state", async () => {
    db.processedEvents.set("evt_test_dup", {
      event_id: "evt_test_dup",
      event_type: "customer.subscription.updated",
      processed_at: "2026-12-02T00:00:00.000Z",
    });

    const eventPayload = JSON.stringify({
      id: "evt_test_dup",
      object: "event",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_test_dup",
          object: "subscription",
          customer: "cus_test_dup",
          status: "canceled",
        },
      },
    });

    const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: eventPayload,
      secret: TEST_WEBHOOK_SECRET,
      cryptoProvider: Stripe.createSubtleCryptoProvider(),
    });

    const res = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/webhooks/stripe",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": sig,
          },
          body: eventPayload,
        },
      ),
      env,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, duplicate: true });
    expect(retrieveSubscriptionMock).not.toHaveBeenCalled();
    expect(db.subscriptions.size).toBe(0);
  });

  it("returns 400 when stripe-signature is missing or invalid", async () => {
    const missingSigRes = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/webhooks/stripe",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: "evt_missing_sig" }),
        },
      ),
      env,
    );
    expect(missingSigRes.status).toBe(400);

    const invalidSigRes = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/webhooks/stripe",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": "t=12345,v1=invalid_signature",
          },
          body: JSON.stringify({ id: "evt_invalid_sig" }),
        },
      ),
      env,
    );
    expect(invalidSigRes.status).toBe(400);
  });

  it("checkout endpoint rejects unauthenticated calls (401) and unknown plan IDs (400)", async () => {
    const unauthRes = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/billing/checkout",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://plantproject.willismdr.workers.dev",
          },
          body: JSON.stringify({ planId: "pro", interval: "month" }),
        },
      ),
      env,
    );
    expect(unauthRes.status).toBe(401);

    const rawToken = "test-session-token-123";
    const tokenHash = await hashSessionToken(rawToken);
    db.sessions.set(tokenHash, {
      session_id: "sess_1",
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      user_id: "user_123",
      email: "gardener@example.com",
      name: "West Coast Gardener",
      avatar_url: null,
      last_sign_in_at: null,
      created_at: new Date().toISOString(),
    });

    const badPlanRes = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/billing/checkout",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://plantproject.willismdr.workers.dev",
            cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
          },
          body: JSON.stringify({ planId: "enterprise", interval: "month" }),
        },
      ),
      env,
    );
    expect(badPlanRes.status).toBe(400);

    createCustomerMock.mockResolvedValueOnce({ id: "cus_lazy_123" });
    createCheckoutSessionMock.mockResolvedValueOnce({
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });

    const okRes = await app.fetch(
      new Request(
        "https://plantproject.willismdr.workers.dev/api/billing/checkout",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://plantproject.willismdr.workers.dev",
            cookie: `${SESSION_COOKIE_NAME}=${rawToken}`,
          },
          body: JSON.stringify({ planId: "pro", interval: "year" }),
        },
      ),
      env,
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
    expect(createCheckoutSessionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "cus_lazy_123",
        client_reference_id: "user_123",
        line_items: [{ price: TEST_PRICE_YEARLY, quantity: 1 }],
        success_url:
          "https://plantproject.willismdr.workers.dev/settings/billing?checkout=success",
        cancel_url:
          "https://plantproject.willismdr.workers.dev/pricing?checkout=canceled",
      }),
    );
  });
});
