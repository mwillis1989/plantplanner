import {
  type BillingInterval,
  isBillingInterval,
  isPlanId,
  PLANS,
  type PlanEntitlements,
  type PlanId,
} from "../config/plans";
import { FEATURE_REGISTRY, FEATURE_BY_KEY, featureDefault, type FeatureValue } from "../config/features";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete";

export type FeatureKey =
  | "canDuplicateGardenBeds"
  | "canExportGardenPlan"
  | "canUseSolarShadeMap";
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

export type BillingProvider = "stripe" | "google_play" | "lifetime" | null;

export type PlaySubscriptionRow = {
  id: string;
  user_id: string;
  package_name: string;
  product_id: string;
  purchase_token: string;
  order_id: string | null;
  plan_id: string;
  status: string;
  interval: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  acknowledged: number;
  last_verified_at: string;
  created_at: string;
  updated_at: string;
};

export type UserEntitlements = {
  planId: PlanId;
  effectivePlanId: PlanId;
  isPro: boolean;
  billingProvider: BillingProvider;
  playProductId: string | null;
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

function evaluateSubscriptionState(options: {
  planId: PlanId;
  status: SubscriptionStatus | null;
  currentPeriodEnd: string | null;
  updatedAt: string | null;
  nowMs: number;
}): {
  isPro: boolean;
  inGracePeriod: boolean;
  gracePeriodEndsAt: string | null;
} {
  const { planId, status, currentPeriodEnd, updatedAt, nowMs } = options;
  const periodEndMs = parseIsoMs(currentPeriodEnd);

  if (planId === "lifetime") {
    if (!status || status === "active" || status === "trialing") {
      return { isPro: true, inGracePeriod: false, gracePeriodEndsAt: null };
    }
    return { isPro: false, inGracePeriod: false, gracePeriodEndsAt: null };
  }

  if (planId === "pro") {
    if (status === "active" || status === "trialing") {
      // If a Play or Stripe expiry is present and well past due only on canceled we check expiry;
      // for active/trialing we trust the provider status (webhook/verify keeps it fresh)
      return { isPro: true, inGracePeriod: false, gracePeriodEndsAt: null };
    }
    if (status === "past_due") {
      const anchorMs = periodEndMs ?? parseIsoMs(updatedAt);
      if (anchorMs !== null) {
        const graceEndMs = anchorMs + PAST_DUE_GRACE_MS;
        if (nowMs <= graceEndMs) {
          return {
            isPro: true,
            inGracePeriod: true,
            gracePeriodEndsAt: new Date(graceEndMs).toISOString(),
          };
        }
      }
    } else if (status === "canceled") {
      if (periodEndMs !== null && nowMs < periodEndMs) {
        return { isPro: true, inGracePeriod: false, gracePeriodEndsAt: null };
      }
    }
  }

  return { isPro: false, inGracePeriod: false, gracePeriodEndsAt: null };
}

export async function getUserEntitlements(
  db: D1Database,
  userId: string,
  now: Date = new Date(),
): Promise<UserEntitlements> {
  const base = await getBaseEntitlements(db, userId, now);
  const m = await loadFeatureMatrix(db);
  const f = resolvePlanFeatures(m, base.effectivePlanId);
  const num = (v: unknown) => (Number(v) === -1 ? Number.POSITIVE_INFINITY : Number(v));
  return {
    ...base,
    entitlements: {
      maxSavedPlants: num(f.maxSavedPlants),
      maxSavedGardenBeds: num(f.maxSavedGardenBeds),
      canDuplicateGardenBeds: Boolean(f.canDuplicateGardenBeds),
      canExportGardenPlan: Boolean(f.canExportGardenPlan),
      canUseSolarShadeMap: Boolean(f.canUseSolarShadeMap),
      dailyIdentifyLimit: base.entitlements.dailyIdentifyLimit,
      canSaveIdentifyHistory: base.entitlements.canSaveIdentifyHistory,
    },
  };
}

async function getBaseEntitlements(
  db: D1Database,
  userId: string,
  now: Date = new Date(),
): Promise<UserEntitlements> {
  const [stripeRow, playRow] = await Promise.all([
    db
      .prepare(
        `SELECT id, user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id,
                plan_id, status, interval, current_period_start, current_period_end,
                cancel_at_period_end, created_at, updated_at
         FROM subscriptions
         WHERE user_id = ?
         LIMIT 1`,
      )
      .bind(userId)
      .first<SubscriptionRow>(),
    db
      .prepare(
        `SELECT id, user_id, package_name, product_id, purchase_token, order_id,
                plan_id, status, interval, current_period_start, current_period_end,
                cancel_at_period_end, acknowledged, last_verified_at, created_at, updated_at
         FROM play_subscriptions
         WHERE user_id = ?
         ORDER BY
           CASE status
             WHEN 'active' THEN 0
             WHEN 'trialing' THEN 1
             WHEN 'past_due' THEN 2
             WHEN 'canceled' THEN 3
             ELSE 4
           END,
           updated_at DESC
         LIMIT 1`,
      )
      .bind(userId)
      .first<PlaySubscriptionRow>()
      .catch(() => null),
  ]);

  const nowMs = now.getTime();
  const hasStripeCustomer = Boolean(stripeRow?.stripe_customer_id);

  const stripePlanId: PlanId =
    stripeRow && isPlanId(stripeRow.plan_id) ? stripeRow.plan_id : "free";
  const stripeStatus = stripeRow ? normalizeStatus(stripeRow.status) : null;
  const stripeEval = stripeRow
    ? evaluateSubscriptionState({
        planId: stripePlanId,
        status: stripeStatus,
        currentPeriodEnd: stripeRow.current_period_end,
        updatedAt: stripeRow.updated_at,
        nowMs,
      })
    : { isPro: false, inGracePeriod: false, gracePeriodEndsAt: null };

  const playPlanId: PlanId =
    playRow && isPlanId(playRow.plan_id) ? playRow.plan_id : "free";
  const playStatus = playRow ? normalizeStatus(playRow.status) : null;
  const playEval = playRow
    ? evaluateSubscriptionState({
        planId: playPlanId,
        status: playStatus,
        currentPeriodEnd: playRow.current_period_end,
        updatedAt: playRow.updated_at,
        nowMs,
      })
    : { isPro: false, inGracePeriod: false, gracePeriodEndsAt: null };

  // Priority 1: Active Lifetime or Stripe Pro subscription
  if (stripeRow && stripeEval.isPro) {
    const effectivePlanId: PlanId =
      stripePlanId === "lifetime" ? "lifetime" : "pro";
    return {
      planId: stripePlanId,
      effectivePlanId,
      isPro: true,
      billingProvider: stripePlanId === "lifetime" ? "lifetime" : "stripe",
      playProductId: null,
      status: stripeStatus,
      interval: isBillingInterval(stripeRow.interval)
        ? stripeRow.interval
        : null,
      currentPeriodEnd: stripeRow.current_period_end,
      cancelAtPeriodEnd: Boolean(stripeRow.cancel_at_period_end),
      inGracePeriod: stripeEval.inGracePeriod,
      gracePeriodEndsAt: stripeEval.gracePeriodEndsAt,
      hasStripeCustomer,
      entitlements: PLANS[effectivePlanId].entitlements,
    };
  }

  // Priority 2: Active Google Play Pro subscription (travels seamlessly to web + Android!)
  if (playRow && playEval.isPro) {
    return {
      planId: "pro",
      effectivePlanId: "pro",
      isPro: true,
      billingProvider: "google_play",
      playProductId: playRow.product_id,
      status: playStatus,
      interval: isBillingInterval(playRow.interval) ? playRow.interval : null,
      currentPeriodEnd: playRow.current_period_end,
      cancelAtPeriodEnd: Boolean(playRow.cancel_at_period_end),
      inGracePeriod: playEval.inGracePeriod,
      gracePeriodEndsAt: playEval.gracePeriodEndsAt,
      hasStripeCustomer,
      entitlements: PLANS.pro.entitlements,
    };
  }

  // Fallback: Inactive/canceled record (prefer most recently updated)
  if (playRow && (!stripeRow || playRow.updated_at >= stripeRow.updated_at)) {
    return {
      planId: playPlanId,
      effectivePlanId: "free",
      isPro: false,
      billingProvider: "google_play",
      playProductId: playRow.product_id,
      status: playStatus,
      interval: isBillingInterval(playRow.interval) ? playRow.interval : null,
      currentPeriodEnd: playRow.current_period_end,
      cancelAtPeriodEnd: Boolean(playRow.cancel_at_period_end),
      inGracePeriod: false,
      gracePeriodEndsAt: null,
      hasStripeCustomer,
      entitlements: PLANS.free.entitlements,
    };
  }

  if (stripeRow) {
    return {
      planId: stripePlanId,
      effectivePlanId: "free",
      isPro: false,
      billingProvider: stripePlanId === "lifetime" ? "lifetime" : "stripe",
      playProductId: null,
      status: stripeStatus,
      interval: isBillingInterval(stripeRow.interval)
        ? stripeRow.interval
        : null,
      currentPeriodEnd: stripeRow.current_period_end,
      cancelAtPeriodEnd: Boolean(stripeRow.cancel_at_period_end),
      inGracePeriod: false,
      gracePeriodEndsAt: null,
      hasStripeCustomer,
      entitlements: PLANS.free.entitlements,
    };
  }

  return {
    planId: "free",
    effectivePlanId: "free",
    isPro: false,
    billingProvider: null,
    playProductId: null,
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

export const GREENHOUSE_PREVIEW_FEATURE_KEY = "greenhouse";
export const GREENHOUSE_PREVIEW_DURATION_MS = 5 * 86_400_000;

export type GreenhouseAccess =
  | { allowed: true; mode: "pro" }
  | {
      allowed: true;
      mode: "preview";
      daysRemaining: number;
      expiresAt: number;
    }
  | { allowed: false; mode: "preview_available" }
  | { allowed: false; mode: "preview_expired"; expiresAt: number };

export async function getGreenhouseAccess(
  env: { DB: D1Database },
  user: { id: string; role?: string } | null,
  entitlement?: UserEntitlements | null,
  nowMs: number = Date.now(),
): Promise<GreenhouseAccess | null> {
  if (!user) return null;
  if (user.role === "ADMIN") {
    return { allowed: true, mode: "pro" };
  }

  const resolvedEntitlement =
    entitlement ?? (await getUserEntitlements(env.DB, user.id, new Date(nowMs)));
  if (resolvedEntitlement.isPro) {
    return { allowed: true, mode: "pro" };
  }

  let row: { started_at: number | string } | null = null;
  try {
    row = await env.DB.prepare(
      `SELECT started_at
       FROM feature_previews
       WHERE user_id = ? AND feature_key = ?
       LIMIT 1`,
    )
      .bind(user.id, GREENHOUSE_PREVIEW_FEATURE_KEY)
      .first<{ started_at: number | string }>();
  } catch {
    return { allowed: false, mode: "preview_available" };
  }

  if (!row) {
    return { allowed: false, mode: "preview_available" };
  }

  const startedAt = Number(row.started_at);
  if (!Number.isFinite(startedAt)) {
    return { allowed: false, mode: "preview_available" };
  }

  const expiresAt = startedAt + GREENHOUSE_PREVIEW_DURATION_MS;
  if (nowMs < expiresAt) {
    const daysRemaining = Math.max(
      1,
      Math.ceil((expiresAt - nowMs) / 86_400_000),
    );
    return {
      allowed: true,
      mode: "preview",
      daysRemaining,
      expiresAt,
    };
  }

  return {
    allowed: false,
    mode: "preview_expired",
    expiresAt,
  };
}

export async function startGreenhousePreview(
  env: { DB: D1Database },
  user: { id: string; role?: string },
  nowMs: number = Date.now(),
): Promise<GreenhouseAccess> {
  if (user.role === "ADMIN") {
    return { allowed: true, mode: "pro" };
  }

  const entitlement = await getUserEntitlements(
    env.DB,
    user.id,
    new Date(nowMs),
  );
  if (entitlement.isPro) {
    return { allowed: true, mode: "pro" };
  }

  await env.DB.prepare(
    `INSERT OR IGNORE INTO feature_previews (id, user_id, feature_key, started_at)
     VALUES (?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      user.id,
      GREENHOUSE_PREVIEW_FEATURE_KEY,
      nowMs,
    )
    .run();

  const access = await getGreenhouseAccess(env, user, entitlement, nowMs);
  return access ?? { allowed: false, mode: "preview_available" };
}

// ─── Plan feature matrix (registry defaults + D1 overrides, cached ~60s per isolate) ───
export type FeatureMatrix = Record<string, Record<string, FeatureValue>>; // plan -> key -> value
let matrixCache: { at: number; overrides: FeatureMatrix } | null = null;
const MATRIX_TTL_MS = 60_000;

export function invalidateFeatureMatrix() { matrixCache = null; }

export async function loadFeatureMatrix(db: D1Database, force = false): Promise<FeatureMatrix> {
  if (!force && matrixCache && Date.now() - matrixCache.at < MATRIX_TTL_MS) return matrixCache.overrides;
  try {
    const res = await db.prepare("SELECT plan_id, feature_key, value_json FROM plan_feature_overrides").all<{ plan_id: string; feature_key: string; value_json: string }>();
    const out: FeatureMatrix = {};
    for (const r of res.results || []) {
      if (!FEATURE_BY_KEY[r.feature_key]) continue;
      try { (out[r.plan_id] ||= {})[r.feature_key] = JSON.parse(r.value_json); } catch { /* skip */ }
    }
    matrixCache = { at: Date.now(), overrides: out };
    return out;
  } catch {
    return {};
  }
}

export function resolvePlanFeatures(overrides: FeatureMatrix, planId: string): Record<string, FeatureValue> {
  const out: Record<string, FeatureValue> = {};
  for (const def of FEATURE_REGISTRY) {
    const o = overrides[planId]?.[def.key];
    out[def.key] = o !== undefined && typeof o === typeof featureDefault(def, planId) ? o : featureDefault(def, planId);
  }
  return out;
}

export async function getEffectiveFeatures(
  env: { DB: D1Database },
  user: { id: string; role?: string },
): Promise<Record<string, FeatureValue>> {
  if (user.role === "ADMIN") return Object.fromEntries(FEATURE_REGISTRY.map((d) => [d.key, d.adminValue]));
  let planId = "free";
  try { planId = (await getBaseEntitlements(env.DB, user.id)).effectivePlanId; } catch { /* free */ }
  return resolvePlanFeatures(await loadFeatureMatrix(env.DB), planId);
}

export async function resolveFeature(
  env: { DB: D1Database },
  user: { id: string; role?: string },
  key: string,
): Promise<FeatureValue> {
  return (await getEffectiveFeatures(env, user))[key];
}
