import { Hono } from "hono";
import { commitOrderStock } from "../lib/shop-inventory";
import type Stripe from "stripe";
import {
  getStripePriceIdForPlan,
  isBillingInterval,
  isPlanId,
} from "../config/plans";
import type { AppEnv, AuthBindings } from "../lib/auth";
import { getUserEntitlements } from "../lib/entitlements";
import {
  getPlayCatalogConfig,
  upsertPlaySubscription,
  verifyAndAcknowledgePlaySubscription,
} from "../lib/google-play";
import {
  handleReferralRefundOrDispute,
  processReferralOnInvoicePaid,
} from "../lib/referrals";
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
  "charge.refunded",
  "charge.dispute.created",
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

  const activePlaySub = await c.env.DB.prepare(
    `SELECT status, current_period_end FROM play_subscriptions
     WHERE user_id = ? AND status IN ('active', 'trialing', 'past_due')
     LIMIT 1`,
  )
    .bind(user.id)
    .first<{ status: string; current_period_end: string | null }>()
    .catch(() => null);

  if (activePlaySub) {
    return c.json(
      {
        error:
          "You already have an active Plant Project Pro subscription through Google Play. Manage it in Google Play before starting a web subscription.",
      },
      409,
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

    // 7-day free Pro trial for first-time subscribers only
    const [priorSub, userTrial] = await Promise.all([
      c.env.DB.prepare("SELECT id FROM subscriptions WHERE user_id = ? LIMIT 1")
        .bind(user.id)
        .first<{ id: string }>(),
      c.env.DB.prepare("SELECT trial_used_at FROM users WHERE id = ? LIMIT 1")
        .bind(user.id)
        .first<{ trial_used_at: string | null }>(),
    ]);
    const eligibleForTrial = !priorSub && !userTrial?.trial_used_at;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      payment_method_collection: "always",
      subscription_data: {
        ...(eligibleForTrial ? { trial_period_days: 7 } : {}),
        metadata: {
          userId: user.id,
        },
      },
      metadata: {
        userId: user.id,
        planId: body.planId,
        interval: body.interval,
        trialApplied: eligibleForTrial ? "true" : "false",
      },
      success_url: `${origin}/settings/billing?checkout=success`,
      cancel_url: `${origin}/pricing?checkout=canceled`,
    });

    if (eligibleForTrial) {
      await c.env.DB.prepare("UPDATE users SET trial_used_at = COALESCE(trial_used_at, datetime('now')) WHERE id = ?")
        .bind(user.id)
        .run()
        .catch(() => {});
    }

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

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.orderType === "plant_shop" && session.metadata?.orderId) {
      const orderId = session.metadata.orderId;
      const paymentIntentId = extractStripeId(session.payment_intent);
      const paidStatus =
        session.metadata.allPreOrders === "true"
          ? "Pre-Order — Paid (Stripe)"
          : "Paid (Stripe) — Ready for Pickup";
      await c.env.DB.prepare(
        `UPDATE shop_orders
         SET status = ?,
             stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id),
             updated_at = datetime('now')
         WHERE order_id = ?`,
      )
        .bind(paidStatus, paymentIntentId, orderId)
        .run();
      await commitOrderStock(c.env.DB, orderId, "stripe-webhook").catch((err) =>
        console.error("commitOrderStock failed", err),
      );
      await markProcessedStmt.run();
      return c.json({ received: true, plantOrderId: orderId }, 200);
    }
  }

  if (
    event.type === "charge.refunded" ||
    event.type === "charge.dispute.created"
  ) {
    let customerId: string | null = null;
    if (event.type === "charge.refunded") {
      const charge = event.data.object as Stripe.Charge;
      customerId = extractStripeId(charge.customer);
    } else {
      const dispute = event.data.object as Stripe.Dispute;
      if (typeof dispute.charge === "object" && dispute.charge !== null) {
        customerId = extractStripeId(dispute.charge.customer);
      } else if (typeof dispute.charge === "string") {
        const stripe = createStripeClient(c.env);
        const charge = await stripe.charges.retrieve(dispute.charge);
        customerId = extractStripeId(charge.customer);
      }
    }

    if (customerId) {
      const userId = await resolveUserIdForSubscription(c.env, customerId, []);
      if (userId) {
        await handleReferralRefundOrDispute(c.env.DB, {
          userId,
          eventType: event.type,
          eventId: event.id,
        });
      }
    }

    await markProcessedStmt.run();
    return c.json({ received: true }, 200);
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

  if (event.type === "invoice.paid") {
    await upsertSubscriptionStmt.run();
    await processReferralOnInvoicePaid(c.env, stripe, {
      payingUserId: userId,
      payerStripeCustomerId: normalized.stripeCustomerId,
      invoice: event.data.object as Stripe.Invoice,
      nowIso,
    });
    await markProcessedStmt.run();
  } else {
    await c.env.DB.batch([upsertSubscriptionStmt, markProcessedStmt]);
  }

  return c.json({ received: true }, 200);
});

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

billingRoutes.get("/api/billing/status", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const entitlements = await getUserEntitlements(c.env.DB, user.id);
  const play = getPlayCatalogConfig(c.env);
  return c.json({ entitlements, play }, 200);
});

billingRoutes.post(
  "/api/billing/google-play/verify",
  requireApiAuth,
  async (c) => {
    c.header("Cache-Control", "no-store");
    const user = c.get("user");
    if (!user) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    let body: { purchaseToken?: unknown; productId?: unknown };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const purchaseToken =
      typeof body.purchaseToken === "string" ? body.purchaseToken.trim() : "";
    const productIdHint =
      typeof body.productId === "string" ? body.productId.trim() : null;
    if (!purchaseToken || purchaseToken.length > 512) {
      return c.json({ error: "Valid purchaseToken is required." }, 400);
    }

    // Guard against linking another user's active Google Play subscription token
    const existingOwner = await c.env.DB.prepare(
      `SELECT user_id, status FROM play_subscriptions WHERE purchase_token = ? LIMIT 1`,
    )
      .bind(purchaseToken)
      .first<{ user_id: string; status: string }>()
      .catch(() => null);

    if (
      existingOwner &&
      existingOwner.user_id !== user.id &&
      (existingOwner.status === "active" ||
        existingOwner.status === "trialing" ||
        existingOwner.status === "past_due")
    ) {
      return c.json(
        {
          error:
            "This Google Play subscription is already linked to a different West Coast Plant Project account. Sign in with that account to access Pro.",
        },
        409,
      );
    }

    try {
      const verified = await verifyAndAcknowledgePlaySubscription({
        env: c.env,
        purchaseToken,
        productIdHint,
      });

      await upsertPlaySubscription(c.env.DB, user.id, verified);
      const entitlements = await getUserEntitlements(c.env.DB, user.id);

      return c.json(
        {
          ok: true,
          subscription: {
            productId: verified.productId,
            status: verified.status,
            interval: verified.interval,
            currentPeriodEnd: verified.currentPeriodEnd,
            cancelAtPeriodEnd: verified.cancelAtPeriodEnd,
            acknowledged: verified.acknowledged,
          },
          entitlements,
        },
        200,
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Google Play purchase verification failed.";
      const statusCode = /not configured/i.test(message) ? 503 : 502;
      return c.json({ error: message }, statusCode);
    }
  },
);

billingRoutes.post(
  "/api/billing/google-play/restore",
  requireApiAuth,
  async (c) => {
    c.header("Cache-Control", "no-store");
    const user = c.get("user");
    if (!user) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    let body: {
      purchases?: Array<{ purchaseToken?: unknown; itemId?: unknown }>;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const items = Array.isArray(body.purchases)
      ? body.purchases.slice(0, 10)
      : [];
    let syncedCount = 0;
    let lastError: string | null = null;

    for (const item of items) {
      const token =
        typeof item?.purchaseToken === "string"
          ? item.purchaseToken.trim()
          : "";
      if (!token) continue;
      const productIdHint =
        typeof item?.itemId === "string" ? item.itemId.trim() : null;

      const existingOwner = await c.env.DB.prepare(
        `SELECT user_id, status FROM play_subscriptions WHERE purchase_token = ? LIMIT 1`,
      )
        .bind(token)
        .first<{ user_id: string; status: string }>()
        .catch(() => null);

      if (
        existingOwner &&
        existingOwner.user_id !== user.id &&
        (existingOwner.status === "active" ||
          existingOwner.status === "trialing" ||
          existingOwner.status === "past_due")
      ) {
        continue;
      }

      try {
        const verified = await verifyAndAcknowledgePlaySubscription({
          env: c.env,
          purchaseToken: token,
          productIdHint,
        });
        await upsertPlaySubscription(c.env.DB, user.id, verified);
        syncedCount += 1;
      } catch (err) {
        lastError =
          err instanceof Error ? err.message : "Purchase verification failed.";
      }
    }

    const entitlements = await getUserEntitlements(c.env.DB, user.id);
    if (items.length > 0 && syncedCount === 0 && lastError) {
      const statusCode = /not configured/i.test(lastError) ? 503 : 502;
      return c.json({ error: lastError, entitlements }, statusCode);
    }

    return c.json({ ok: true, syncedCount, entitlements }, 200);
  },
);

billingRoutes.post("/api/webhooks/google-play", async (c) => {
  c.header("Cache-Control", "no-store");

  const expectedSecret = (c.env.GOOGLE_PLAY_WEBHOOK_SECRET || "").trim();
  if (!expectedSecret) {
    return c.json(
      { error: "GOOGLE_PLAY_WEBHOOK_SECRET is not configured." },
      503,
    );
  }

  const queryToken = c.req.query("token") || "";
  const authHeader = c.req.header("authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const providedToken = bearerToken || queryToken;

  if (!providedToken || !constantTimeEqual(providedToken, expectedSecret)) {
    return c.json({ error: "Unauthorized webhook request." }, 401);
  }

  let envelope: {
    message?: { data?: string; messageId?: string };
  };
  try {
    envelope = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const messageId = envelope?.message?.messageId || null;
  if (messageId) {
    const existing = await c.env.DB.prepare(
      `SELECT event_id FROM processed_webhook_events WHERE event_id = ? LIMIT 1`,
    )
      .bind(`gplay:${messageId}`)
      .first<{ event_id: string }>();
    if (existing) {
      return c.json({ received: true, duplicate: true }, 200);
    }
  }

  const encoded = envelope?.message?.data;
  if (!encoded || typeof encoded !== "string") {
    return c.json({ received: true, ignored: true }, 200);
  }

  let notification: {
    packageName?: string;
    subscriptionNotification?: {
      purchaseToken?: string;
      subscriptionId?: string;
      notificationType?: number;
    };
    testNotification?: { version?: string };
  };
  try {
    const decoded = atob(encoded);
    notification = JSON.parse(decoded);
  } catch {
    return c.json({ error: "Invalid base64 Pub/Sub message payload" }, 400);
  }

  const nowIso = new Date().toISOString();
  const markProcessed = messageId
    ? c.env.DB.prepare(
        `INSERT OR IGNORE INTO processed_webhook_events (event_id, event_type, processed_at)
         VALUES (?, ?, ?)`,
      ).bind(`gplay:${messageId}`, "google_play.rtdn", nowIso)
    : null;

  if (notification.testNotification) {
    if (markProcessed) await markProcessed.run();
    return c.json({ received: true, test: true }, 200);
  }

  const subNotif = notification.subscriptionNotification;
  const purchaseToken = subNotif?.purchaseToken?.trim();
  if (!purchaseToken) {
    if (markProcessed) await markProcessed.run();
    return c.json({ received: true, ignored: true }, 200);
  }

  const existingRow = await c.env.DB.prepare(
    `SELECT user_id, product_id FROM play_subscriptions WHERE purchase_token = ? LIMIT 1`,
  )
    .bind(purchaseToken)
    .first<{ user_id: string; product_id: string }>();

  if (!existingRow) {
    // Token has not yet been linked by the signed-in app client; acknowledge Pub/Sub so it doesn't loop forever
    if (markProcessed) await markProcessed.run();
    return c.json({ received: true, unlinked: true }, 200);
  }

  const verified = await verifyAndAcknowledgePlaySubscription({
    env: c.env,
    purchaseToken,
    productIdHint: subNotif?.subscriptionId || existingRow.product_id,
  });

  await upsertPlaySubscription(c.env.DB, existingRow.user_id, verified, nowIso);
  if (markProcessed) await markProcessed.run();

  return c.json({ received: true, status: verified.status }, 200);
});
