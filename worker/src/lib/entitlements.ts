import {
  type BillingInterval,
  isBillingInterval,
  isPlanId,
  PLANS,
  type PlanEntitlements,
  type PlanId,
} from "../config/plans";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete";

export type FeatureKey = "canDuplicateGardenBeds" | "canExportGardenPlan";
export type UsageResource = "savedPlants" | "savedGardenBeds";

export type SubscriptionRow = {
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

export type UserEntitlements = {
  planId: PlanId;
  effectivePlanId: PlanId;
  isPro: boolean;
  status: SubscriptionStatus | null;
  interval: BillingInterval | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  inGracePeriod: boolean;
  gracePeriodEndsAt: string | null;
  hasStripeCustomer: boolean;
  entitlements: PlanEntitlements;
};

export type UsageLimitResult = {
  allowed: boolean;
  resource: UsageResource;
  currentCount: number;
  limit: number;
  remaining: number;
  effectivePlanId: PlanId;
};

export class EntitlementError extends Error {
  readonly status = 403;
  readonly code = "PRO_REQUIRED";
  readonly featureKey: FeatureKey;

  constructor(featureKey: FeatureKey, message?: string) {
    super(
      message ??
        `Plant Project Pro is required to use this feature (${featureKey}).`,
    );
    this.name = "EntitlementError";
    this.featureKey = featureKey;
  }
}

const PAST_DUE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

function parseIsoMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function normalizeStatus(
  value: string | null | undefined,
): SubscriptionStatus | null {
  switch (value) {
    case "active":
    case "trialing":
    case "past_due":
    case "canceled":
    case "unpaid":
    case "incomplete":
      return value;
    default:
      return null;
  }
}

export async function getUserEntitlements(
  db: D1Database,
  userId: string,
  now: Date = new Date(),
): Promise<UserEntitlements> {
  const row = await db
    .prepare(
      `SELECT id, user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id,
              plan_id, status, interval, current_period_start, current_period_end,
              cancel_at_period_end, created_at, updated_at
       FROM subscriptions
       WHERE user_id = ?
       LIMIT 1`,
    )
    .bind(userId)
    .first<SubscriptionRow>();

  if (!row) {
    return {
      planId: "free",
      effectivePlanId: "free",
      isPro: false,
      status: null,
      interval: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      inGracePeriod: false,
      gracePeriodEndsAt: null,
      hasStripeCustomer: false,
      entitlements: PLANS.free.entitlements,
    };
  }

  const planId: PlanId = isPlanId(row.plan_id) ? row.plan_id : "free";
  const status = normalizeStatus(row.status);
  const interval: BillingInterval | null = isBillingInterval(row.interval)
    ? row.interval
    : null;
  const cancelAtPeriodEnd = Boolean(row.cancel_at_period_end);
  const nowMs = now.getTime();
  const periodEndMs = parseIsoMs(row.current_period_end);

  let isPro = false;
  let inGracePeriod = false;
  let gracePeriodEndsAt: string | null = null;

  if (planId === "pro") {
    if (status === "active" || status === "trialing") {
      isPro = true;
    } else if (status === "past_due") {
      const anchorMs = periodEndMs ?? parseIsoMs(row.updated_at);
      if (anchorMs !== null) {
        const graceEndMs = anchorMs + PAST_DUE_GRACE_MS;
        if (nowMs <= graceEndMs) {
          isPro = true;
          inGracePeriod = true;
          gracePeriodEndsAt = new Date(graceEndMs).toISOString();
        }
      }
    } else if (status === "canceled") {
      if (periodEndMs !== null && nowMs < periodEndMs) {
        isPro = true;
      }
    }
  }

  const effectivePlanId: PlanId = isPro ? "pro" : "free";

  return {
    planId,
    effectivePlanId,
    isPro,
    status,
    interval,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd,
    inGracePeriod,
    gracePeriodEndsAt,
    hasStripeCustomer: Boolean(row.stripe_customer_id),
    entitlements: PLANS[effectivePlanId].entitlements,
  };
}

export async function hasFeatureAccess(
  db: D1Database,
  userId: string,
  featureKey: FeatureKey,
  now: Date = new Date(),
): Promise<boolean> {
  const result = await getUserEntitlements(db, userId, now);
  return Boolean(result.entitlements[featureKey]);
}

export async function checkUsageLimit(
  db: D1Database,
  userId: string,
  resource: UsageResource,
  currentCount: number,
  now: Date = new Date(),
): Promise<UsageLimitResult> {
  const result = await getUserEntitlements(db, userId, now);
  const limit =
    resource === "savedPlants"
      ? result.entitlements.maxSavedPlants
      : result.entitlements.maxSavedGardenBeds;
  const safeCount = Math.max(0, currentCount);
  const allowed = safeCount < limit;
  const remaining = Number.isFinite(limit)
    ? Math.max(0, limit - safeCount)
    : Number.POSITIVE_INFINITY;

  return {
    allowed,
    resource,
    currentCount: safeCount,
    limit,
    remaining,
    effectivePlanId: result.effectivePlanId,
  };
}

export async function requireFeature(
  db: D1Database,
  userId: string,
  featureKey: FeatureKey,
  now: Date = new Date(),
): Promise<UserEntitlements> {
  const result = await getUserEntitlements(db, userId, now);
  if (!result.entitlements[featureKey]) {
    throw new EntitlementError(featureKey);
  }
  return result;
}

async function safeCountForUser(
  db: D1Database,
  tableName: "saved_plants" | "garden_bed_designs",
  userId: string,
): Promise<number> {
  try {
    const row = await db
      .prepare(`SELECT COUNT(*) AS count FROM ${tableName} WHERE user_id = ?`)
      .bind(userId)
      .first<{ count: number | string }>();
    const parsed = Number(row?.count ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function getUserUsageCounts(
  db: D1Database,
  userId: string,
): Promise<{ savedPlants: number; savedGardenBeds: number }> {
  const [savedPlants, savedGardenBeds] = await Promise.all([
    safeCountForUser(db, "saved_plants", userId),
    safeCountForUser(db, "garden_bed_designs", userId),
  ]);
  return { savedPlants, savedGardenBeds };
}
