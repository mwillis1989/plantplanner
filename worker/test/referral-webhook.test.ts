import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import type { AuthBindings } from "../src/lib/auth";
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

type StoredReferral = {
  id: string;
  referrer_user_id: string;
  referred_user_id: string;
  status: "signed_up" | "pending_manual" | "credited" | "voided";
  credit_amount_cents: number | null;
  stripe_invoice_id: string | null;
  stripe_balance_txn_id: string | null;
  created_at: string;
  qualified_at: string | null;
  credited_at: string | null;
};

class MockReferralWebhookD1 {
  subscriptions = new Map<string, StoredSubscription>();
  processedEvents = new Map<
    string,
    { event_id: string; event_type: string; processed_at: string }
  >();
  referrals = new Map<string, StoredReferral>();

  prepare(sql: string) {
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
        if (!this.processedEvents.has(event_id)) {
          this.processedEvents.set(event_id, {
            event_id,
            event_type,
            processed_at,
          });
          return { success: true, meta: { changes: 1 } };
        }
        return { success: true, meta: { changes: 0 } };
      }

      if (normalizedSql.startsWith("INSERT INTO subscriptions")) {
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
        const existing = this.subscriptions.get(user_id);
        this.subscriptions.set(user_id, {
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
        return { success: true, meta: { changes: 1 } };
      }

      if (
        normalizedSql.startsWith(
          "UPDATE referrals SET status = 'pending_manual'",
        )
      ) {
        const [stripe_invoice_id, credit_amount_cents, qualified_at, id] =
          params as [string, number, string, string];
        const ref = this.referrals.get(id);
        if (!ref || ref.status !== "signed_up") {
          return { success: true, meta: { changes: 0 } };
        }
        ref.status = "pending_manual";
        ref.stripe_invoice_id = stripe_invoice_id;
        ref.credit_amount_cents = credit_amount_cents;
        ref.qualified_at = qualified_at;
        return { success: true, meta: { changes: 1 } };
      }

      if (
        normalizedSql.startsWith("UPDATE referrals SET status = 'credited'")
      ) {
        const [
          credit_amount_cents,
          stripe_invoice_id,
          qualified_at,
          credited_at,
          id,
        ] = params as [number, string, string, string, string];
        const ref = this.referrals.get(id);
        if (!ref || ref.status !== "signed_up") {
          return { success: true, meta: { changes: 0 } };
        }
        ref.status = "credited";
        ref.credit_amount_cents = credit_amount_cents;
        ref.stripe_invoice_id = stripe_invoice_id;
        ref.qualified_at = qualified_at;
        ref.credited_at = credited_at;
        return { success: true, meta: { changes: 1 } };
      }

      if (
        normalizedSql.startsWith(
          "UPDATE referrals SET stripe_balance_txn_id = ?",
        )
      ) {
        const [stripe_balance_txn_id, id] = params as [string, string];
        const ref = this.referrals.get(id);
        if (!ref) return { success: true, meta: { changes: 0 } };
        ref.stripe_balance_txn_id = stripe_balance_txn_id;
        return { success: true, meta: { changes: 1 } };
      }

      if (
        normalizedSql.startsWith("UPDATE referrals SET status = 'signed_up'")
      ) {
        const [id] = params as [string];
        const ref = this.referrals.get(id);
        if (
          !ref ||
          ref.status !== "credited" ||
          ref.stripe_balance_txn_id !== null
        ) {
          return { success: true, meta: { changes: 0 } };
        }
        ref.status = "signed_up";
        ref.credit_amount_cents = null;
        ref.stripe_invoice_id = null;
        ref.qualified_at = null;
        ref.credited_at = null;
        return { success: true, meta: { changes: 1 } };
      }

      if (normalizedSql.startsWith("UPDATE referrals SET status = 'voided'")) {
        const [id] = params as [string];
        const ref = this.referrals.get(id);
        if (
          !ref ||
          (ref.status !== "signed_up" && ref.status !== "pending_manual")
        ) {
          return { success: true, meta: { changes: 0 } };
        }
        ref.status = "voided";
        return { success: true, meta: { changes: 1 } };
      }

      throw new Error(`Unhandled SQL run: ${normalizedSql}`);
    };

    const executeFirst = async () => {
      if (
        normalizedSql.startsWith(
          "SELECT event_id FROM processed_webhook_events",
        )
      ) {
        const [eventId] = params as [string];
        const found = this.processedEvents.get(eventId);
        return found ? { event_id: found.event_id } : null;
      }

      if (
        normalizedSql.startsWith(
          "SELECT user_id FROM subscriptions WHERE stripe_customer_id = ?",
        )
      ) {
        const [customerId] = params as [string];
        for (const sub of this.subscriptions.values()) {
          if (sub.stripe_customer_id === customerId) {
            return { user_id: sub.user_id };
          }
        }
        return null;
      }

      if (
        normalizedSql.startsWith(
          "SELECT stripe_customer_id FROM subscriptions WHERE user_id = ?",
        )
      ) {
        const [userId] = params as [string];
        const sub = this.subscriptions.get(userId);
        return sub ? { stripe_customer_id: sub.stripe_customer_id } : null;
      }

      if (
        normalizedSql.startsWith(
          "SELECT id, referrer_user_id, referred_user_id, status FROM referrals WHERE referred_user_id = ? AND status = 'signed_up'",
        )
      ) {
        const [referredUserId] = params as [string];
        for (const ref of this.referrals.values()) {
          if (
            ref.referred_user_id === referredUserId &&
            ref.status === "signed_up"
          ) {
            return {
              id: ref.id,
              referrer_user_id: ref.referrer_user_id,
              referred_user_id: ref.referred_user_id,
              status: ref.status,
            };
          }
        }
        return null;
      }

      if (
        normalizedSql.startsWith(
          "SELECT id, status FROM referrals WHERE referred_user_id = ?",
        )
      ) {
        const [referredUserId] = params as [string];
        for (const ref of this.referrals.values()) {
          if (ref.referred_user_id === referredUserId) {
            return { id: ref.id, status: ref.status };
          }
        }
        return null;
      }

      throw new Error(`Unhandled SQL first: ${normalizedSql}`);
    };

    const stmt = {
      bind(...bound: unknown[]) {
        params = bound;
        return stmt;
      },
      run: executeRun,
      first: executeFirst,
    };

    return stmt;
  }

  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    const results = [];
    for (const stmt of statements) {
      results.push(await stmt.run());
    }
    return results;
  }
}

const WEBHOOK_SECRET = "whsec_test_referral_secret";

async function signPayload(payload: string): Promise<string> {
  return Stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: WEBHOOK_SECRET,
  });
}

function makeEnv(db: MockReferralWebhookD1): AuthBindings {
  return {
    DB: db as unknown as D1Database,
    ASSETS: {
      fetch: async () => new Response("Not found", { status: 404 }),
    } as unknown as Fetcher,
    ENVIRONMENT: "test",
    AUTH_SECRET: "test-auth-secret",
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_PRICE_PRO_MONTHLY: "price_pro_monthly",
    STRIPE_PRICE_PRO_YEARLY: "price_pro_yearly",
  };
}

function makeCanonicalSubscription(
  customerId: string,
  userId: string,
): Stripe.Subscription {
  return {
    id: "sub_ref_1",
    object: "subscription",
    customer: customerId,
    status: "active",
    cancel_at_period_end: false,
    metadata: { userId },
    items: {
      object: "list",
      data: [
        {
          id: "si_1",
          price: {
            id: "price_pro_monthly",
            recurring: { interval: "month" },
          },
          current_period_start: 1735689600,
          current_period_end: 1738368000,
        },
      ],
    },
  } as unknown as Stripe.Subscription;
}

describe("Stripe referral webhook credits & refund guard", () => {
  let db: MockReferralWebhookD1;
  let createBalanceTransactionMock: ReturnType<typeof vi.fn>;
  let retrieveSubscriptionMock: ReturnType<typeof vi.fn>;
  let retrieveChargeMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    db = new MockReferralWebhookD1();
    createBalanceTransactionMock = vi.fn().mockResolvedValue({
      id: "cbtxn_123",
      amount: -300,
      currency: "cad",
    });
    retrieveSubscriptionMock = vi
      .fn()
      .mockResolvedValue(
        makeCanonicalSubscription("cus_friend", "user_friend"),
      );
    retrieveChargeMock = vi.fn().mockResolvedValue({
      id: "ch_1",
      customer: "cus_friend",
    });

    setStripeClientFactoryForTests(
      () =>
        ({
          subscriptions: { retrieve: retrieveSubscriptionMock },
          customers: { createBalanceTransaction: createBalanceTransactionMock },
          charges: { retrieve: retrieveChargeMock },
        }) as unknown as Stripe,
    );
  });

  afterEach(() => {
    setStripeClientFactoryForTests(null);
    vi.restoreAllMocks();
  });

  async function postWebhook(event: Record<string, unknown>) {
    const payload = JSON.stringify(event);
    const sig = await signPayload(payload);
    return app.request(
      "https://www.plantproject.ca/api/webhooks/stripe",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": sig,
        },
        body: payload,
      },
      makeEnv(db),
    );
  }

  it("credits Stripe referrer -300 cents CAD once on first paid invoice and is idempotent on retry", async () => {
    db.subscriptions.set("user_referrer", {
      id: "sub_row_ref",
      user_id: "user_referrer",
      stripe_customer_id: "cus_referrer",
      stripe_subscription_id: "sub_referrer",
      stripe_price_id: "price_pro_monthly",
      plan_id: "pro",
      status: "active",
      interval: "month",
      current_period_start: null,
      current_period_end: null,
      cancel_at_period_end: 0,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    db.referrals.set("ref_1", {
      id: "ref_1",
      referrer_user_id: "user_referrer",
      referred_user_id: "user_friend",
      status: "signed_up",
      credit_amount_cents: null,
      stripe_invoice_id: null,
      stripe_balance_txn_id: null,
      created_at: "2026-01-02T00:00:00.000Z",
      qualified_at: null,
      credited_at: null,
    });

    const invoiceEvent = {
      id: "evt_inv_paid_1",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_paid_1",
          customer: "cus_friend",
          subscription: "sub_ref_1",
          amount_paid: 600,
          currency: "cad",
        },
      },
    };

    const res1 = await postWebhook(invoiceEvent);
    expect(res1.status).toBe(200);
    expect(createBalanceTransactionMock).toHaveBeenCalledTimes(1);
    expect(createBalanceTransactionMock).toHaveBeenCalledWith(
      "cus_referrer",
      {
        amount: -300,
        currency: "cad",
        description:
          "Plant Project Pro referral credit ($3 CAD — 50% off a month)",
      },
      { idempotencyKey: "referral_credit_ref_1" },
    );

    const updated = db.referrals.get("ref_1");
    expect(updated?.status).toBe("credited");
    expect(updated?.credit_amount_cents).toBe(300);
    expect(updated?.stripe_invoice_id).toBe("in_paid_1");
    expect(updated?.stripe_balance_txn_id).toBe("cbtxn_123");
    expect(updated?.qualified_at).toBeTruthy();
    expect(updated?.credited_at).toBeTruthy();

    // Exact duplicate webhook retry
    const res2 = await postWebhook(invoiceEvent);
    expect(res2.status).toBe(200);
    expect(createBalanceTransactionMock).toHaveBeenCalledTimes(1);

    // Second monthly renewal invoice (new event ID) must not double-credit
    const res3 = await postWebhook({
      ...invoiceEvent,
      id: "evt_inv_paid_2",
      data: {
        object: {
          ...invoiceEvent.data.object,
          id: "in_paid_2",
        },
      },
    });
    expect(res3.status).toBe(200);
    expect(createBalanceTransactionMock).toHaveBeenCalledTimes(1);
  });

  it("marks referral pending_manual without failing when referrer has no stripeCustomerId", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    db.referrals.set("ref_android", {
      id: "ref_android",
      referrer_user_id: "user_android_referrer",
      referred_user_id: "user_friend",
      status: "signed_up",
      credit_amount_cents: null,
      stripe_invoice_id: null,
      stripe_balance_txn_id: null,
      created_at: "2026-01-02T00:00:00.000Z",
      qualified_at: null,
      credited_at: null,
    });

    const res = await postWebhook({
      id: "evt_inv_android_1",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_android_1",
          customer: "cus_friend",
          subscription: "sub_ref_1",
          amount_paid: 600,
          currency: "cad",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(createBalanceTransactionMock).not.toHaveBeenCalled();
    const updated = db.referrals.get("ref_android");
    expect(updated?.status).toBe("pending_manual");
    expect(updated?.stripe_invoice_id).toBe("in_android_1");
    expect(updated?.credit_amount_cents).toBe(300);
    expect(updated?.qualified_at).toBeTruthy();
    expect(infoSpy).toHaveBeenCalledOnce();
  });

  it("ignores $0 invoices", async () => {
    db.subscriptions.set("user_referrer", {
      id: "sub_row_ref",
      user_id: "user_referrer",
      stripe_customer_id: "cus_referrer",
      stripe_subscription_id: "sub_referrer",
      stripe_price_id: "price_pro_monthly",
      plan_id: "pro",
      status: "active",
      interval: "month",
      current_period_start: null,
      current_period_end: null,
      cancel_at_period_end: 0,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    db.referrals.set("ref_zero", {
      id: "ref_zero",
      referrer_user_id: "user_referrer",
      referred_user_id: "user_friend",
      status: "signed_up",
      credit_amount_cents: null,
      stripe_invoice_id: null,
      stripe_balance_txn_id: null,
      created_at: "2026-01-02T00:00:00.000Z",
      qualified_at: null,
      credited_at: null,
    });

    const res = await postWebhook({
      id: "evt_inv_zero_1",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_zero_1",
          customer: "cus_friend",
          subscription: "sub_ref_1",
          amount_paid: 0,
          currency: "cad",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(createBalanceTransactionMock).not.toHaveBeenCalled();
    expect(db.referrals.get("ref_zero")?.status).toBe("signed_up");
  });

  it("is a no-op for non-referred users", async () => {
    const res = await postWebhook({
      id: "evt_inv_noref_1",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_noref_1",
          customer: "cus_friend",
          subscription: "sub_ref_1",
          amount_paid: 600,
          currency: "cad",
        },
      },
    });

    expect(res.status).toBe(200);
    expect(createBalanceTransactionMock).not.toHaveBeenCalled();
  });

  it("voids pending_manual referral on charge.refunded and logs warning on credited referral", async () => {
    db.subscriptions.set("user_friend", {
      id: "sub_row_friend",
      user_id: "user_friend",
      stripe_customer_id: "cus_friend",
      stripe_subscription_id: "sub_ref_1",
      stripe_price_id: "price_pro_monthly",
      plan_id: "pro",
      status: "active",
      interval: "month",
      current_period_start: null,
      current_period_end: null,
      cancel_at_period_end: 0,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });

    db.referrals.set("ref_pending", {
      id: "ref_pending",
      referrer_user_id: "user_referrer",
      referred_user_id: "user_friend",
      status: "pending_manual",
      credit_amount_cents: 300,
      stripe_invoice_id: "in_1",
      stripe_balance_txn_id: null,
      created_at: "2026-01-02T00:00:00.000Z",
      qualified_at: "2026-01-03T00:00:00.000Z",
      credited_at: null,
    });

    const refundRes = await postWebhook({
      id: "evt_refund_1",
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_1",
          customer: "cus_friend",
        },
      },
    });
    expect(refundRes.status).toBe(200);
    expect(db.referrals.get("ref_pending")?.status).toBe("voided");

    // Credited referral on dispute -> logs warning, no auto-clawback
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    db.referrals.clear();
    db.referrals.set("ref_credited", {
      id: "ref_credited",
      referrer_user_id: "user_referrer",
      referred_user_id: "user_friend",
      status: "credited",
      credit_amount_cents: 300,
      stripe_invoice_id: "in_2",
      stripe_balance_txn_id: "cbtxn_999",
      created_at: "2026-01-02T00:00:00.000Z",
      qualified_at: "2026-01-03T00:00:00.000Z",
      credited_at: "2026-01-03T00:00:00.000Z",
    });

    const disputeRes = await postWebhook({
      id: "evt_dispute_1",
      type: "charge.dispute.created",
      data: {
        object: {
          id: "dp_1",
          charge: "ch_1",
        },
      },
    });
    expect(disputeRes.status).toBe(200);
    expect(db.referrals.get("ref_credited")?.status).toBe("credited");
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("ref_credited"),
    );
  });
});
