import { Hono } from "hono";
import type Stripe from "stripe";
import {
  getStripePriceIdForPlan,
  isBillingInterval,
  isPlanId,
} from "../config/plans";
import type { AppEnv, AuthBindings } from "../lib/auth";
import {
  createStripeClient,
  extractStripeId,
  getOrCreateStripeCustomer,
  normalizeStripeSubscription,
  verifyStripeWebhookEvent,
} from "../lib/stripe";
import { requireApiAuth } from "../middleware/session";

const HANDLED_WEBHOOK_EVENTS = new Set<string>([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
]);

function extractSubscriptionContextFromEvent(event: Stripe.Event): {
  subscriptionId: string | null;
  customerId: string | null;
  userIdHint: string | null;
} {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        subscriptionId: extractStripeId(session.subscription),
        customerId: extractStripeId(session.customer),
        userIdHint:
          session.client_reference_id ?? session.metadata?.userId ?? null,
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      return {
        subscriptionId: sub.id,
        customerId: extractStripeId(sub.customer),
        userIdHint: sub.metadata?.userId ?? null,
      };
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const invoiceRecord = invoice as unknown as Record<string, unknown>;
      const parentRecord = invoiceRecord.parent as
        | { subscription_details?: { subscription?: string | { id: string } } }
        | undefined;
      const subscriptionId =
        extractStripeId(
          invoiceRecord.subscription as string | { id: string } | null,
        ) ??
        extractStripeId(parentRecord?.subscription_details?.subscription) ??
        null;
      return {
        subscriptionId,
        customerId: extractStripeId(invoice.customer),
        userIdHint: null,
      };
    }
    default:
      return { subscriptionId: null, customerId: null, userIdHint: null };
  }
}

async function resolveUserIdForSubscription(
  env: AuthBindings,
  stripeCustomerId: string,
  candidates: Array<string | null | undefined>,
): Promise<string | null> {
  for (const candidate of candidates) {
    if (candidate && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  const existing = await env.DB.prepare(
    "SELECT user_id FROM subscriptions WHERE stripe_customer_id = ? LIMIT 1",
  )
    .bind(stripeCustomerId)
    .first<{ user_id: string }>();
  return existing?.user_id ?? null;
}

export const billingRoutes = new Hono<AppEnv>();

billingRoutes.post("/api/billing/checkout", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let body: { planId?: unknown; interval?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  if (!isPlanId(body.planId) || body.planId !== "pro") {
    return c.json({ error: "Invalid planId. Expected 'pro'." }, 400);
  }

  if (!isBillingInterval(body.interval)) {
    return c.json(
      { error: "Invalid interval. Expected 'month' or 'year'." },
      400,
    );
  }

  const priceId = getStripePriceIdForPlan(c.env, body.planId, body.interval);
  if (!priceId) {
    return c.json({ error: "Billing plan price is not configured." }, 503);
  }

  try {
    const stripe = createStripeClient(c.env);
    const customerId = await getOrCreateStripeCustomer(c.env, stripe, user);
    const origin = new URL(c.req.url).origin;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        metadata: {
          userId: user.id,
        },
      },
      metadata: {
        userId: user.id,
        planId: body.planId,
        interval: body.interval,
      },
      success_url: `${origin}/settings/billing?checkout=success`,
      cancel_url: `${origin}/pricing?checkout=canceled`,
    });

    if (!session.url) {
      return c.json({ error: "Failed to create checkout session URL." }, 502);
    }

    return c.json({ url: session.url }, 200);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create checkout session";
    return c.json({ error: message }, 500);
  }
});

billingRoutes.post("/api/billing/portal", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  try {
    const stripe = createStripeClient(c.env);
    const customerId = await getOrCreateStripeCustomer(c.env, stripe, user);
    const origin = new URL(c.req.url).origin;

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/settings/billing`,
    });

    return c.json({ url: portalSession.url }, 200);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create portal session";
    return c.json({ error: message }, 500);
  }
});

billingRoutes.post("/api/webhooks/stripe", async (c) => {
  c.header("Cache-Control", "no-store");

  const signature = c.req.header("stripe-signature");
  const webhookSecret = c.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!signature || !webhookSecret) {
    return c.json({ error: "Missing Stripe webhook signature or secret" }, 400);
  }

  const rawBody = await c.req.text();
  let event: Stripe.Event;
  try {
    event = await verifyStripeWebhookEvent(rawBody, signature, webhookSecret);
  } catch {
    return c.json({ error: "Invalid Stripe webhook signature" }, 400);
  }

  const alreadyProcessed = await c.env.DB.prepare(
    "SELECT event_id FROM processed_webhook_events WHERE event_id = ? LIMIT 1",
  )
    .bind(event.id)
    .first<{ event_id: string }>();

  if (alreadyProcessed) {
    return c.json({ received: true, duplicate: true }, 200);
  }

  const nowIso = new Date().toISOString();
  const markProcessedStmt = c.env.DB.prepare(
    `INSERT OR IGNORE INTO processed_webhook_events (event_id, event_type, processed_at)
     VALUES (?, ?, ?)`,
  ).bind(event.id, event.type, nowIso);

  if (!HANDLED_WEBHOOK_EVENTS.has(event.type)) {
    await markProcessedStmt.run();
    return c.json({ received: true, ignored: true }, 200);
  }

  const { subscriptionId, userIdHint } =
    extractSubscriptionContextFromEvent(event);

  if (!subscriptionId) {
    await markProcessedStmt.run();
    return c.json({ received: true }, 200);
  }

  const stripe = createStripeClient(c.env);
  const canonicalSubscription =
    await stripe.subscriptions.retrieve(subscriptionId);
  const normalized = normalizeStripeSubscription(c.env, canonicalSubscription);

  if (!normalized) {
    await markProcessedStmt.run();
    return c.json({ received: true }, 200);
  }

  const userId = await resolveUserIdForSubscription(
    c.env,
    normalized.stripeCustomerId,
    [canonicalSubscription.metadata?.userId, userIdHint],
  );

  if (!userId) {
    await markProcessedStmt.run();
    return c.json({ received: true, unlinked: true }, 200);
  }

  const upsertSubscriptionStmt = c.env.DB.prepare(
    `INSERT INTO subscriptions (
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
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id,
      stripe_price_id = excluded.stripe_price_id,
      plan_id = excluded.plan_id,
      status = excluded.status,
      interval = excluded.interval,
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      updated_at = excluded.updated_at`,
  ).bind(
    crypto.randomUUID(),
    userId,
    normalized.stripeCustomerId,
    normalized.stripeSubscriptionId,
    normalized.stripePriceId,
    normalized.planId,
    normalized.status,
    normalized.interval,
    normalized.currentPeriodStart,
    normalized.currentPeriodEnd,
    normalized.cancelAtPeriodEnd,
    nowIso,
    nowIso,
  );

  await c.env.DB.batch([upsertSubscriptionStmt, markProcessedStmt]);

  return c.json({ received: true }, 200);
});
