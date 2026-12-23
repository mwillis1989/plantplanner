import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { createStripeClient } from "../lib/stripe";
import { requireAdminApi } from "../middleware/session";
import type { D1Database } from "@cloudflare/workers-types";
import {
  commitOrderStock,
  getInventoryByIds,
  isPaidStatus,
  type ShopInventoryRow,
} from "../lib/shop-inventory";

export const shopOrdersRoutes = new Hono<AppEnv>();

const GST_RATE = 0.05;
const PST_RATE = 0.07;

const ORDER_RATE_WINDOW_MS = 10 * 60 * 1000;
const ORDER_RATE_MAX = 10;
const orderIpWindowMap = new Map<string, { count: number; resetAt: number }>();

function checkOrderRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = orderIpWindowMap.get(ip);
  if (!entry || now >= entry.resetAt) {
    orderIpWindowMap.set(ip, { count: 1, resetAt: now + ORDER_RATE_WINDOW_MS });
    if (orderIpWindowMap.size > 500) {
      for (const [k, v] of orderIpWindowMap) {
        if (now >= v.resetAt) orderIpWindowMap.delete(k);
      }
    }
    return true;
  }
  if (entry.count >= ORDER_RATE_MAX) return false;
  entry.count += 1;
  return true;
}

async function verifyTurnstileToken(
  secret: string,
  token: string,
  ip: string,
): Promise<boolean> {
  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token);
  if (ip && ip !== "unknown") form.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data?.success);
  } catch {
    return false;
  }
}

interface IncomingShopItem {
  id?: string;
  name?: string;
  qty?: number;
  price?: number;
  orderMode?: string;
  readyWindow?: string;
}

interface NormalizedShopItem {
  id: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  lineTotalCents: number;
  orderMode: "Pre-Order" | "In-Stock";
  readyWindow: string;
}

interface PlantOrderRow {
  id: number;
  order_id: string;
  user_id: string | null;
  customer_name: string;
  customer_contact: string;
  customer_email: string | null;
  fulfillment_type: string;
  payment_method: string;
  status: string;
  items_json: string;
  subtotal_cents: number;
  gst_cents: number;
  pst_cents: number;
  total_cents: number;
  notes: string | null;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  created_at: string;
  updated_at: string;
}

function generateOrderId(): string {
  const tail = String(Date.now()).slice(-5);
  const rand = Math.floor(10 + Math.random() * 90);
  return `WCPP-${tail}${rand}`;
}

/**
 * Validate cart lines against D1 `shop_inventory`. Prices for known SKUs always come from the server
 * (a tampered client price is ignored). Unknown IDs are treated as $0 custom/quote requests.
 */
async function normalizeItems(
  db: D1Database,
  raw: unknown,
): Promise<{ items: NormalizedShopItem[]; error?: string }> {
  if (!Array.isArray(raw)) return { items: [] };
  const entries = raw
    .slice(0, 50)
    .filter((e): e is IncomingShopItem => Boolean(e) && typeof e === "object");
  const stock = await getInventoryByIds(
    db,
    entries.map((e) => String(e.id || "").trim().slice(0, 80)),
  ).catch(() => new Map<string, ShopInventoryRow>());
  const out: NormalizedShopItem[] = [];
  for (const item of entries) {
    const clientName = String(item.name || "").trim().slice(0, 140);
    const qty = Math.max(1, Math.min(999, Math.floor(Number(item.qty) || 1)));
    const id = String(item.id || "ITEM").trim().slice(0, 80);
    const readyWindowRaw = String(item.readyWindow || "").trim().slice(0, 80);
    const row = stock.get(id);

    if (row) {
      const label = row.pot_size ? `${row.plant_name} (${row.pot_size})` : row.plant_name;
      if (!row.is_active) {
        return { items: [], error: `${label} is no longer available. Please remove it from your order.` };
      }
      const wantsPreOrder = item.orderMode === "Pre-Order";
      let orderMode: "Pre-Order" | "In-Stock";
      if (!wantsPreOrder && row.available_qty >= qty) {
        orderMode = "In-Stock";
      } else if (row.allow_preorder) {
        orderMode = "Pre-Order";
      } else if (row.available_qty > 0) {
        return {
          items: [],
          error: `Only ${row.available_qty} ${label} left in stock. Please lower the quantity.`,
        };
      } else {
        return { items: [], error: `${label} just sold out. Please remove it from your order.` };
      }
      out.push({
        id,
        name: label,
        qty,
        unitPriceCents: row.price_cents,
        lineTotalCents: row.price_cents * qty,
        orderMode,
        readyWindow: row.ready_window || readyWindowRaw,
      });
      continue;
    }

    if (!clientName) continue;
    out.push({
      id,
      name: clientName,
      qty,
      unitPriceCents: 0,
      lineTotalCents: 0,
      orderMode: item.orderMode === "Pre-Order" ? "Pre-Order" : "In-Stock",
      readyWindow: readyWindowRaw,
    });
  }
  return { items: out };
}

function computeTotals(items: NormalizedShopItem[]): {
  subtotalCents: number;
  gstCents: number;
  pstCents: number;
  totalCents: number;
} {
  const subtotalCents = items.reduce((sum, it) => sum + it.lineTotalCents, 0);
  const gstCents = Math.round(subtotalCents * GST_RATE);
  const pstCents = Math.round(subtotalCents * PST_RATE);
  const totalCents = subtotalCents + gstCents + pstCents;
  return { subtotalCents, gstCents, pstCents, totalCents };
}

function parseItemsJson(raw: string): NormalizedShopItem[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NormalizedShopItem[]) : [];
  } catch {
    return [];
  }
}

// Public: create a Plant Shop order (Stripe Checkout or Interac e-Transfer)
shopOrdersRoutes.post("/api/shop/orders", async (c) => {
  c.header("Cache-Control", "no-store");

  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  if (!checkOrderRateLimit(ip)) {
    return c.json(
      { error: "Too many order requests. Please wait a few minutes and try again." },
      429,
    );
  }

  let body: {
    customerName?: string;
    customerContact?: string;
    fulfillmentType?: string;
    notes?: string;
    paymentMethod?: string;
    turnstileToken?: string;
    items?: IncomingShopItem[];
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const turnstileSecret = (c.env.TURNSTILE_SECRET_KEY ?? "").trim();
  if (turnstileSecret) {
    const token = String(body.turnstileToken || "").trim();
    if (!token || !(await verifyTurnstileToken(turnstileSecret, token, ip))) {
      return c.json(
        { error: "Bot verification failed. Please refresh and try again." },
        400,
      );
    }
  }

  const customerName = String(body.customerName || "").trim().slice(0, 120);
  const customerContact = String(body.customerContact || "").trim().slice(0, 160);
  if (!customerName || !customerContact) {
    return c.json(
      { error: "Full name and email or phone are required." },
      400,
    );
  }

  const normalized = await normalizeItems(c.env.DB, body.items);
  if (normalized.error) {
    return c.json({ error: normalized.error }, 409);
  }
  const items = normalized.items;
  if (!items.length) {
    return c.json({ error: "Please add at least one plant to your order." }, 400);
  }

  const paymentMethod = body.paymentMethod === "stripe" ? "stripe" : "etransfer";
  const hasCustomQuote = items.some((it) => it.unitPriceCents <= 0);
  if (paymentMethod === "stripe" && hasCustomQuote) {
    return c.json(
      {
        error:
          "Carts with $0 custom plant requests require Interac e-Transfer / Quote Request so we can confirm pricing first.",
      },
      400,
    );
  }

  const totals = computeTotals(items);
  if (paymentMethod === "stripe" && totals.totalCents < 50) {
    return c.json(
      { error: "Stripe checkout requires an order total of at least $0.50 CAD." },
      400,
    );
  }

  const fulfillmentType = String(body.fulfillmentType || "Standard Pickup")
    .trim()
    .slice(0, 80);
  const notes = String(body.notes || "").trim().slice(0, 500);
  const customerEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerContact)
    ? customerContact
    : null;
  const user = c.get("user");
  const userId = user?.id ?? null;

  const allPreOrders = items.every((it) => it.orderMode === "Pre-Order");
  const initialStatus =
    paymentMethod === "stripe"
      ? "Pending Stripe Payment"
      : allPreOrders
        ? "Pre-Order — Reserved"
        : "Pending e-Transfer";

  const orderId = generateOrderId();
  const itemsJson = JSON.stringify(items);

  await c.env.DB.prepare(
    `INSERT INTO shop_orders (
      order_id, user_id, customer_name, customer_contact, customer_email,
      fulfillment_type, payment_method, status, items_json,
      subtotal_cents, gst_cents, pst_cents, total_cents, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      orderId,
      userId,
      customerName,
      customerContact,
      customerEmail,
      fulfillmentType,
      paymentMethod,
      initialStatus,
      itemsJson,
      totals.subtotalCents,
      totals.gstCents,
      totals.pstCents,
      totals.totalCents,
      notes || null,
    )
    .run();

  if (paymentMethod === "etransfer") {
    return c.json(
      {
        ok: true,
        orderId,
        paymentMethod,
        status: initialStatus,
        totals,
      },
      201,
    );
  }

  // Stripe one-time checkout session
  try {
    const stripe = createStripeClient(c.env);
    const origin = new URL(c.req.url).origin;

    const lineItems: Array<{
      price_data: {
        currency: string;
        product_data: { name: string; description?: string };
        unit_amount: number;
      };
      quantity: number;
    }> = items.map((it) => ({
      price_data: {
        currency: "cad",
        product_data: {
          name:
            it.orderMode === "Pre-Order" ? `[Pre-Order] ${it.name}` : it.name,
          description: it.readyWindow
            ? `Target window: ${it.readyWindow}`
            : "Surrey, BC Local Pickup",
        },
        unit_amount: it.unitPriceCents,
      },
      quantity: it.qty,
    }));

    if (totals.gstCents > 0) {
      lineItems.push({
        price_data: {
          currency: "cad",
          product_data: { name: "BC GST (5%)" },
          unit_amount: totals.gstCents,
        },
        quantity: 1,
      });
    }
    if (totals.pstCents > 0) {
      lineItems.push({
        price_data: {
          currency: "cad",
          product_data: { name: "BC PST (7%)" },
          unit_amount: totals.pstCents,
        },
        quantity: 1,
      });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: lineItems,
      customer_email: customerEmail || undefined,
      client_reference_id: orderId,
      metadata: {
        orderType: "plant_shop",
        orderId,
        allPreOrders: allPreOrders ? "true" : "false",
        fulfillmentType,
      },
      success_url: `${origin}/orders.html?checkout=success&order_id=${encodeURIComponent(orderId)}`,
      cancel_url: `${origin}/orders.html?checkout=canceled&order_id=${encodeURIComponent(orderId)}`,
    });

    if (!session.url) {
      return c.json(
        { error: "Stripe did not return a checkout URL." },
        502,
      );
    }

    await c.env.DB.prepare(
      `UPDATE shop_orders SET stripe_session_id = ?, updated_at = datetime('now') WHERE order_id = ?`,
    )
      .bind(session.id, orderId)
      .run();

    return c.json(
      {
        ok: true,
        orderId,
        paymentMethod,
        status: initialStatus,
        totals,
        checkoutUrl: session.url,
      },
      201,
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create Stripe checkout.";
    return c.json({ error: message }, 502);
  }
});

// Public: check order confirmation summary after Stripe redirect (no PII exposed)
shopOrdersRoutes.get("/api/shop/orders/:orderId", async (c) => {
  c.header("Cache-Control", "no-store");
  const orderId = (c.req.param("orderId") || "").trim();
  if (!orderId) {
    return c.json({ error: "Missing orderId." }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT order_id, fulfillment_type, payment_method, status, items_json,
            subtotal_cents, gst_cents, pst_cents, total_cents, created_at
     FROM shop_orders
     WHERE order_id = ?
     LIMIT 1`,
  )
    .bind(orderId)
    .first<
      Pick<
        PlantOrderRow,
        | "order_id"
        | "fulfillment_type"
        | "payment_method"
        | "status"
        | "items_json"
        | "subtotal_cents"
        | "gst_cents"
        | "pst_cents"
        | "total_cents"
        | "created_at"
      >
    >();

  if (!row) {
    return c.json({ error: "Order not found." }, 404);
  }

  return c.json({
    ok: true,
    order: {
      orderId: row.order_id,
      fulfillmentType: row.fulfillment_type,
      paymentMethod: row.payment_method,
      status: row.status,
      items: parseItemsJson(row.items_json),
      subtotalCents: row.subtotal_cents,
      gstCents: row.gst_cents,
      pstCents: row.pst_cents,
      totalCents: row.total_cents,
      createdAt: row.created_at,
    },
  });
});

// Admin/Curator: list all plant shop orders
shopOrdersRoutes.get("/api/shop/orders", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM shop_orders ORDER BY created_at DESC LIMIT 200`,
  ).all<PlantOrderRow>();

  const orders = (results || []).map((row) => ({
    orderId: row.order_id,
    orderDate: row.created_at,
    customerName: row.customer_name,
    customerContact: row.customer_contact,
    fulfillmentType: row.fulfillment_type,
    paymentMethod:
      row.payment_method === "stripe"
        ? "Stripe (Card / Wallet)"
        : "Interac e-Transfer",
    paymentMethodKey: row.payment_method,
    status: row.status,
    items: parseItemsJson(row.items_json),
    subtotalCents: row.subtotal_cents,
    gstCents: row.gst_cents,
    pstCents: row.pst_cents,
    totalCents: row.total_cents,
    notes: row.notes || "",
  }));

  return c.json({ ok: true, orders });
});

// Admin/Curator: update an order's status
shopOrdersRoutes.patch("/api/shop/orders/:orderId", requireAdminApi, async (c) => {
  c.header("Cache-Control", "no-store");
  const orderId = (c.req.param("orderId") || "").trim();
  if (!orderId) {
    return c.json({ error: "Missing orderId." }, 400);
  }

  let body: { status?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const nextStatus = String(body.status || "").trim().slice(0, 80);
  if (!nextStatus) {
    return c.json({ error: "status is required." }, 400);
  }

  const result = await c.env.DB.prepare(
    `UPDATE shop_orders SET status = ?, updated_at = datetime('now') WHERE order_id = ?`,
  )
    .bind(nextStatus, orderId)
    .run();

  if (!result.meta.changes) {
    return c.json({ error: "Order not found." }, 404);
  }

  let stockCommitted = false;
  if (isPaidStatus(nextStatus)) {
    stockCommitted = await commitOrderStock(
      c.env.DB,
      orderId,
      c.get("user")?.email ?? "admin",
    ).catch((err) => {
      console.error("commitOrderStock failed", err);
      return false;
    });
  }

  return c.json({ ok: true, orderId, status: nextStatus, stockCommitted });
});
