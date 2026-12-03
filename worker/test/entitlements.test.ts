import { describe, expect, it } from "vitest";
import {
  checkUsageLimit,
  EntitlementError,
  getUserEntitlements,
  hasFeatureAccess,
  requireFeature,
  type SubscriptionRow,
} from "../src/lib/entitlements";

function createMockDb(row: Partial<SubscriptionRow> | null): D1Database {
  const fullRow: SubscriptionRow | null = row
    ? {
        id: row.id ?? "sub_row_1",
        user_id: row.user_id ?? "user_1",
        stripe_customer_id: row.stripe_customer_id ?? "cus_test_123",
        stripe_subscription_id: row.stripe_subscription_id ?? "sub_test_123",
        stripe_price_id: row.stripe_price_id ?? "price_pro_monthly",
        plan_id: row.plan_id ?? "pro",
        status: row.status ?? "active",
        interval: row.interval ?? "month",
        current_period_start:
          row.current_period_start ?? "2026-11-01T00:00:00.000Z",
        current_period_end:
          row.current_period_end !== undefined
            ? row.current_period_end
            : "2026-12-01T00:00:00.000Z",
        cancel_at_period_end: row.cancel_at_period_end ?? 0,
        created_at: row.created_at ?? "2026-11-01T00:00:00.000Z",
        updated_at: row.updated_at ?? "2026-12-01T00:00:00.000Z",
      }
    : null;

  return {
    prepare() {
      return {
        bind() {
          return {
            async first<T>() {
              return fullRow as unknown as T;
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

describe("server entitlements", () => {
  it("allows saving 2nd bed on Free, blocks 3rd bed on Free, and allows 3rd+ bed on Pro", async () => {
    const freeDb = createMockDb(null);
    const secondBedFree = await checkUsageLimit(
      freeDb,
      "user_1",
      "savedGardenBeds",
      1,
    );
    expect(secondBedFree.allowed).toBe(true);
    expect(secondBedFree.limit).toBe(2);
    expect(secondBedFree.remaining).toBe(1);

    const thirdBedFree = await checkUsageLimit(
      freeDb,
      "user_1",
      "savedGardenBeds",
      2,
    );
    expect(thirdBedFree.allowed).toBe(false);
    expect(thirdBedFree.limit).toBe(2);
    expect(thirdBedFree.remaining).toBe(0);

    const proDb = createMockDb({ plan_id: "pro", status: "active" });
    const thirdBedPro = await checkUsageLimit(
      proDb,
      "user_1",
      "savedGardenBeds",
      2,
    );
    expect(thirdBedPro.allowed).toBe(true);
    expect(thirdBedPro.limit).toBe(Number.POSITIVE_INFINITY);

    const tenthBedPro = await checkUsageLimit(
      proDb,
      "user_1",
      "savedGardenBeds",
      10,
    );
    expect(tenthBedPro.allowed).toBe(true);
  });

  it("retains Pro access for past_due within 3-day grace period and drops to Free after 3 days", async () => {
    const pastDueDb = createMockDb({
      plan_id: "pro",
      status: "past_due",
      current_period_end: "2026-12-01T00:00:00.000Z",
    });

    const withinGrace = await getUserEntitlements(
      pastDueDb,
      "user_1",
      new Date("2026-12-03T12:00:00.000Z"),
    );
    expect(withinGrace.isPro).toBe(true);
    expect(withinGrace.effectivePlanId).toBe("pro");
    expect(withinGrace.inGracePeriod).toBe(true);

    const afterGrace = await getUserEntitlements(
      pastDueDb,
      "user_1",
      new Date("2026-12-04T00:00:01.000Z"),
    );
    expect(afterGrace.isPro).toBe(false);
    expect(afterGrace.effectivePlanId).toBe("free");
    expect(afterGrace.inGracePeriod).toBe(false);

    const fallbackDb = createMockDb({
      plan_id: "pro",
      status: "past_due",
      current_period_end: null,
      updated_at: "2026-12-01T00:00:00.000Z",
    });
    const fallbackWithinGrace = await getUserEntitlements(
      fallbackDb,
      "user_1",
      new Date("2026-12-02T00:00:00.000Z"),
    );
    expect(fallbackWithinGrace.isPro).toBe(true);
    expect(fallbackWithinGrace.inGracePeriod).toBe(true);
  });

  it("retains Pro access for canceled subscription before currentPeriodEnd and drops after", async () => {
    const canceledDb = createMockDb({
      plan_id: "pro",
      status: "canceled",
      cancel_at_period_end: 1,
      current_period_end: "2026-12-15T00:00:00.000Z",
    });

    const beforeEnd = await getUserEntitlements(
      canceledDb,
      "user_1",
      new Date("2026-12-10T00:00:00.000Z"),
    );
    expect(beforeEnd.isPro).toBe(true);
    expect(beforeEnd.effectivePlanId).toBe("pro");
    expect(beforeEnd.cancelAtPeriodEnd).toBe(true);

    const afterEnd = await getUserEntitlements(
      canceledDb,
      "user_1",
      new Date("2026-12-15T00:00:01.000Z"),
    );
    expect(afterEnd.isPro).toBe(false);
    expect(afterEnd.effectivePlanId).toBe("free");
  });

  it("checks hasFeatureAccess and requireFeature for canDuplicateGardenBeds and canExportGardenPlan", async () => {
    const freeDb = createMockDb(null);
    expect(
      await hasFeatureAccess(freeDb, "user_1", "canDuplicateGardenBeds"),
    ).toBe(false);
    expect(
      await hasFeatureAccess(freeDb, "user_1", "canExportGardenPlan"),
    ).toBe(false);
    await expect(
      requireFeature(freeDb, "user_1", "canExportGardenPlan"),
    ).rejects.toBeInstanceOf(EntitlementError);

    const proDb = createMockDb({ plan_id: "pro", status: "trialing" });
    expect(
      await hasFeatureAccess(proDb, "user_1", "canDuplicateGardenBeds"),
    ).toBe(true);
    expect(await hasFeatureAccess(proDb, "user_1", "canExportGardenPlan")).toBe(
      true,
    );
    const resolved = await requireFeature(
      proDb,
      "user_1",
      "canDuplicateGardenBeds",
    );
    expect(resolved.isPro).toBe(true);
  });
});
