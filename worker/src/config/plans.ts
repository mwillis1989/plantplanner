export type PlanId = "free" | "pro" | "lifetime";
export type BillingInterval = "month" | "year";

export type StripePriceEnv = {
  STRIPE_PRICE_PRO_MONTHLY?: string;
  STRIPE_PRICE_PRO_YEARLY?: string;
};

export type PlanEntitlements = {
  maxSavedPlants: number;
  maxSavedGardenBeds: number;
  canDuplicateGardenBeds: boolean;
  canExportGardenPlan: boolean;
  canUseSolarShadeMap: boolean;
  dailyIdentifyLimit: number;
  canSaveIdentifyHistory: boolean;
};

export type PlanDefinition = {
  id: PlanId;
  name: string;
  currency: "CAD";
  monthlyPriceDisplay: string;
  yearlyPriceDisplay: string;
  yearlySavingsPercent: number;
  stripePriceEnvKeys: {
    month: keyof StripePriceEnv | null;
    year: keyof StripePriceEnv | null;
  };
  entitlements: PlanEntitlements;
};

export const PLANS: Readonly<Record<PlanId, PlanDefinition>> = {
  free: {
    id: "free",
    name: "Free",
    currency: "CAD",
    monthlyPriceDisplay: "$0",
    yearlyPriceDisplay: "$0",
    yearlySavingsPercent: 0,
    stripePriceEnvKeys: {
      month: null,
      year: null,
    },
    entitlements: {
      maxSavedPlants: 25,
      maxSavedGardenBeds: 2,
      canDuplicateGardenBeds: false,
      canExportGardenPlan: false,
      canUseSolarShadeMap: false,
      dailyIdentifyLimit: 5,
      canSaveIdentifyHistory: false,
    },
  },
  pro: {
    id: "pro",
    name: "Plant Project Pro",
    currency: "CAD",
    monthlyPriceDisplay: "$6 CAD",
    yearlyPriceDisplay: "$49 CAD",
    yearlySavingsPercent: 32,
    stripePriceEnvKeys: {
      month: "STRIPE_PRICE_PRO_MONTHLY",
      year: "STRIPE_PRICE_PRO_YEARLY",
    },
    entitlements: {
      maxSavedPlants: Number.POSITIVE_INFINITY,
      maxSavedGardenBeds: Number.POSITIVE_INFINITY,
      canDuplicateGardenBeds: true,
      canExportGardenPlan: true,
      canUseSolarShadeMap: true,
      dailyIdentifyLimit: 25,
      canSaveIdentifyHistory: true,
    },
  },
  lifetime: {
    id: "lifetime",
    name: "Lifetime",
    currency: "CAD",
    monthlyPriceDisplay: "Lifetime",
    yearlyPriceDisplay: "Lifetime",
    yearlySavingsPercent: 0,
    stripePriceEnvKeys: {
      month: null,
      year: null,
    },
    entitlements: {
      maxSavedPlants: Number.POSITIVE_INFINITY,
      maxSavedGardenBeds: Number.POSITIVE_INFINITY,
      canDuplicateGardenBeds: true,
      canExportGardenPlan: true,
      canUseSolarShadeMap: true,
      dailyIdentifyLimit: 25,
      canSaveIdentifyHistory: true,
    },
  },
} as const;

export function isPlanId(value: unknown): value is PlanId {
  return value === "free" || value === "pro" || value === "lifetime";
}

export function isBillingInterval(value: unknown): value is BillingInterval {
  return value === "month" || value === "year";
}

export function getStripePriceIdForPlan(
  env: StripePriceEnv,
  planId: PlanId,
  interval: BillingInterval,
): string | null {
  const plan = PLANS[planId];
  const envKey = plan.stripePriceEnvKeys[interval];
  if (!envKey) {
    return null;
  }
  const priceId = env[envKey]?.trim();
  return priceId && priceId.length > 0 ? priceId : null;
}

export function resolvePlanFromStripePriceId(
  env: StripePriceEnv,
  priceId: string | null | undefined,
): { planId: PlanId; interval: BillingInterval | null } {
  const normalized = priceId?.trim();
  if (!normalized) {
    return { planId: "free", interval: null };
  }
  if (
    env.STRIPE_PRICE_PRO_MONTHLY &&
    normalized === env.STRIPE_PRICE_PRO_MONTHLY.trim()
  ) {
    return { planId: "pro", interval: "month" };
  }
  if (
    env.STRIPE_PRICE_PRO_YEARLY &&
    normalized === env.STRIPE_PRICE_PRO_YEARLY.trim()
  ) {
    return { planId: "pro", interval: "year" };
  }
  return { planId: "pro", interval: null };
}
