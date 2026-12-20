import { describe, expect, it } from "vitest";
import type { AuthBindings } from "../src/lib/auth";
import {
  getUserEntitlements,
  type PlaySubscriptionRow,
  type SubscriptionRow,
} from "../src/lib/entitlements";
import { normalizePlaySubscriptionV2 } from "../src/lib/google-play";

function createDualMockDb(options: {
  stripeRow?: Partial<SubscriptionRow> | null;
  playRow?: Partial<PlaySubscriptionRow> | null;
}): D1Database {
  const stripeRow: SubscriptionRow | null = options.stripeRow
    ? {
        id: options.stripeRow.id ?? "sub_stripe_1",
        user_id: options.stripeRow.user_id ?? "user_1",
        stripe_customer_id:
          options.stripeRow.stripe_customer_id ?? "cus_test_123",
        stripe_subscription_id:
          options.stripeRow.stripe_subscription_id ?? "sub_test_123",
        stripe_price_id:
          options.stripeRow.stripe_price_id ?? "price_pro_monthly",
        plan_id: options.stripeRow.plan_id ?? "pro",
        status: options.stripeRow.status ?? "active",
        interval: options.stripeRow.interval ?? "month",
        current_period_start:
          options.stripeRow.current_period_start ?? "2026-12-01T00:00:00.000Z",
        current_period_end:
          options.stripeRow.current_period_end ?? "2027-01-01T00:00:00.000Z",
        cancel_at_period_end: options.stripeRow.cancel_at_period_end ?? 0,
        created_at: options.stripeRow.created_at ?? "2026-12-01T00:00:00.000Z",
        updated_at: options.stripeRow.updated_at ?? "2026-12-01T00:00:00.000Z",
      }
    : null;

  const playRow: PlaySubscriptionRow | null = options.playRow
    ? {
        id: options.playRow.id ?? "sub_play_1",
        user_id: options.playRow.user_id ?? "user_1",
        package_name: options.playRow.package_name ?? "ca.plantproject.app",
        product_id: options.playRow.product_id ?? "pro_monthly",
        purchase_token: options.playRow.purchase_token ?? "tok_play_123",
        order_id: options.playRow.order_id ?? "GPA.1234-5678",
        plan_id: options.playRow.plan_id ?? "pro",
        status: options.playRow.status ?? "active",
        interval: options.playRow.interval ?? "month",
        current_period_start:
          options.playRow.current_period_start ?? "2026-12-01T00:00:00.000Z",
        current_period_end:
          options.playRow.current_period_end ?? "2027-01-01T00:00:00.000Z",
        cancel_at_period_end: options.playRow.cancel_at_period_end ?? 0,
        acknowledged: options.playRow.acknowledged ?? 1,
        last_verified_at:
          options.playRow.last_verified_at ?? "2026-12-01T00:00:00.000Z",
        created_at: options.playRow.created_at ?? "2026-12-01T00:00:00.000Z",
        updated_at: options.playRow.updated_at ?? "2026-12-01T00:00:00.000Z",
      }
    : null;

  return {
    prepare(sql: string) {
      const isPlay = /FROM\s+play_subscriptions/i.test(sql);
      return {
        bind() {
          return {
            async first<T>() {
              return (isPlay ? playRow : stripeRow) as unknown as T;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

function createStubEnv(db: D1Database): AuthBindings {
  return {
    DB: db,
    ASSETS: {
      fetch: async () => new Response("Not Found", { status: 404 }),
    } as unknown as Fetcher,
  };
}

describe("Google Play Billing cross-platform entitlements", () => {
  it("normalizes Google Play Subscriptions v2 responses accurately", () => {
    const db = createDualMockDb({});
    const env = createStubEnv(db);

    const active = normalizePlaySubscriptionV2(env, "tok_active_1", {
      startTime: "2026-12-01T00:00:00Z",
      subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
      latestOrderId: "GPA.1234-5678",
      acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
      lineItems: [
        {
          productId: "pro_yearly",
          expiryTime: "2027-12-01T00:00:00Z",
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    expect(active.status).toBe("active");
    expect(active.interval).toBe("year");
    expect(active.cancelAtPeriodEnd).toBe(false);
    expect(active.acknowledged).toBe(true);

    const canceled = normalizePlaySubscriptionV2(env, "tok_canceled_1", {
      subscriptionState: "SUBSCRIPTION_STATE_CANCELED",
      acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
      lineItems: [
        {
          productId: "pro_monthly",
          expiryTime: "2027-01-01T00:00:00Z",
          autoRenewingPlan: { autoRenewEnabled: false },
        },
      ],
    });

    expect(canceled.status).toBe("canceled");
    expect(canceled.interval).toBe("month");
    expect(canceled.cancelAtPeriodEnd).toBe(true);
  });

  it("unlocks Pro across web and Android when a Google Play subscription is active", async () => {
    const db = createDualMockDb({
      playRow: {
        product_id: "pro_monthly",
        status: "active",
        interval: "month",
        current_period_end: "2027-01-06T00:00:00.000Z",
      },
    });

    const ent = await getUserEntitlements(
      db,
      "user_1",
      new Date("2026-12-10T00:00:00Z"),
    );

    expect(ent.isPro).toBe(true);
    expect(ent.effectivePlanId).toBe("pro");
    expect(ent.billingProvider).toBe("google_play");
    expect(ent.playProductId).toBe("pro_monthly");
    expect(ent.entitlements.canUseSolarShadeMap).toBe(true);
    expect(ent.entitlements.maxSavedPlants).toBe(Number.POSITIVE_INFINITY);
  });

  it("retains Pro access until period end on cancellation and reverts to Free after expiry", async () => {
    const db = createDualMockDb({
      playRow: {
        product_id: "pro_monthly",
        status: "canceled",
        interval: "month",
        cancel_at_period_end: 1,
        current_period_end: "2026-12-20T00:00:00.000Z",
      },
    });

    const beforeExpiry = await getUserEntitlements(
      db,
      "user_1",
      new Date("2026-12-15T00:00:00Z"),
    );
    expect(beforeExpiry.isPro).toBe(true);
    expect(beforeExpiry.billingProvider).toBe("google_play");
    expect(beforeExpiry.cancelAtPeriodEnd).toBe(true);

    const afterExpiry = await getUserEntitlements(
      db,
      "user_1",
      new Date("2026-12-21T00:00:00Z"),
    );
    expect(afterExpiry.isPro).toBe(false);
    expect(afterExpiry.effectivePlanId).toBe("free");
  });
});
