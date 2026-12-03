import Stripe from "stripe";
import {
  type BillingInterval,
  type PlanId,
  resolvePlanFromStripePriceId,
} from "../config/plans";
import type { AuthBindings, AuthUser } from "./auth";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete";

export type StripeClientFactory = (env: AuthBindings) => Stripe;

let stripeClientFactoryOverride: StripeClientFactory | null = null;

export function setStripeClientFactoryForTests(
  factory: StripeClientFactory | null,
): void {
  stripeClientFactoryOverride = factory;
}

export function createStripeClient(env: AuthBindings): Stripe {
  if (stripeClientFactoryOverride) {
    return stripeClientFactoryOverride(env);
  }

  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }

  const isProduction = env.ENVIRONMENT === "production";
  if (!isProduction && !secretKey.startsWith("sk_test_")) {
    throw new Error(
      "Non-production environments must use a Stripe test secret key (sk_test_).",
    );
  }

  return new Stripe(secretKey, {
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export function normalizeSubscriptionStatus(
  status: string,
): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
    case "past_due":
    case "canceled":
    case "unpaid":
    case "incomplete":
      return status;
    case "incomplete_expired":
      return "canceled";
    case "paused":
      return "past_due";
    default:
      return "incomplete";
  }
}

function unixSecondsToIso(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(value * 1000).toISOString();
  }
  return null;
}

export function extractStripeId(
  value: string | { id: string } | null | undefined,
): string | null {
  if (!value) {
    return null;
  }
  if (typeof value === "string") {
    return value;
  }
  return typeof value.id === "string" ? value.id : null;
}

export type NormalizedSubscriptionData = {
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  stripePriceId: string | null;
  planId: PlanId;
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: number;
};

export function normalizeStripeSubscription(
  env: AuthBindings,
  sub: Stripe.Subscription,
): NormalizedSubscriptionData | null {
  const stripeCustomerId = extractStripeId(sub.customer);
  if (!stripeCustomerId) {
    return null;
  }

  const firstItem = sub.items?.data?.[0];
  const stripePriceId = firstItem?.price?.id ?? null;
  const rawInterval = firstItem?.price?.recurring?.interval;
  const resolved = resolvePlanFromStripePriceId(env, stripePriceId);
  const interval: BillingInterval | null =
    rawInterval === "month"
      ? "month"
      : rawInterval === "year"
        ? "year"
        : resolved.interval;

  const status = normalizeSubscriptionStatus(sub.status);
  const planId: PlanId = status === "canceled" ? "free" : resolved.planId;

  const subRecord = sub as unknown as Record<string, unknown>;
  const itemRecord = firstItem as unknown as
    | Record<string, unknown>
    | undefined;
  const currentPeriodStart = unixSecondsToIso(
    itemRecord?.current_period_start ?? subRecord.current_period_start,
  );
  const currentPeriodEnd = unixSecondsToIso(
    itemRecord?.current_period_end ?? subRecord.current_period_end,
  );

  return {
    stripeCustomerId,
    stripeSubscriptionId: sub.id,
    stripePriceId,
    planId,
    status,
    interval,
    currentPeriodStart,
    currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancel_at_period_end ? 1 : 0,
  };
}

export async function getOrCreateStripeCustomer(
  env: AuthBindings,
  stripe: Stripe,
  user: AuthUser,
): Promise<string> {
  const existing = await env.DB.prepare(
    "SELECT stripe_customer_id FROM subscriptions WHERE user_id = ? LIMIT 1",
  )
    .bind(user.id)
    .first<{ stripe_customer_id: string }>();

  if (existing?.stripe_customer_id) {
    return existing.stripe_customer_id;
  }

  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name ?? undefined,
    metadata: {
      userId: user.id,
    },
  });

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO subscriptions (
      id,
      user_id,
      stripe_customer_id,
      plan_id,
      status,
      cancel_at_period_end,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, 'free', 'incomplete', 0, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      stripe_customer_id = excluded.stripe_customer_id,
      updated_at = excluded.updated_at`,
  )
    .bind(crypto.randomUUID(), user.id, customer.id, nowIso, nowIso)
    .run();

  return customer.id;
}

export async function verifyStripeWebhookEvent(
  rawBody: string,
  signature: string,
  webhookSecret: string,
): Promise<Stripe.Event> {
  return Stripe.webhooks.constructEventAsync(
    rawBody,
    signature,
    webhookSecret,
    undefined,
    Stripe.createSubtleCryptoProvider(),
  );
}
