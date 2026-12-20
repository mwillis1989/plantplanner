import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import {
  type AppEnv,
  isSecureRequest,
  SESSION_COOKIE_NAME,
  TOAST_COOKIE_NAME,
  TOAST_COOKIE_TTL_SECONDS,
} from "../lib/auth";
import { getReferralSummary } from "../lib/referrals";
import { createStripeClient } from "../lib/stripe";
import { requireApiAuth } from "../middleware/session";

const accountRoutes = new Hono<AppEnv>();

accountRoutes.get("/api/account/referrals", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const summary = await getReferralSummary(c.env.DB, user.id);
  return c.json(summary, 200);
});

accountRoutes.patch("/api/account/profile", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let body: { name?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  if (rawName.length === 0 || rawName.length > 80) {
    return c.json(
      { error: "Display name must be between 1 and 80 characters." },
      400,
    );
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    "UPDATE users SET name = ?, updated_at = ? WHERE id = ?",
  )
    .bind(rawName, nowIso, user.id)
    .run();

  return c.json({ ok: true, name: rawName, updatedAt: nowIso }, 200);
});

accountRoutes.patch("/api/account/newsletter", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let body: { newsletterOptIn?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  if (typeof body.newsletterOptIn !== "boolean") {
    return c.json({ error: "newsletterOptIn must be a boolean." }, 400);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE users
     SET newsletter_opt_in = ?,
         newsletter_updated_at = ?,
         updated_at = ?
     WHERE id = ?`,
  )
    .bind(body.newsletterOptIn ? 1 : 0, nowIso, nowIso, user.id)
    .run();

  return c.json(
    {
      ok: true,
      newsletterOptIn: body.newsletterOptIn,
      newsletterUpdatedAt: nowIso,
    },
    200,
  );
});

accountRoutes.post("/api/account/logout-all", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?")
    .bind(user.id)
    .run();

  const secure = isSecureRequest(c.req.url);
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/", secure });
  setCookie(c, TOAST_COOKIE_NAME, "signed_out", {
    httpOnly: false,
    sameSite: "Lax",
    path: "/",
    secure,
    maxAge: TOAST_COOKIE_TTL_SECONDS,
  });

  const accept = c.req.header("accept") ?? "";
  if (accept.includes("application/json")) {
    return c.json({ ok: true }, 200);
  }
  return c.redirect("/", 302);
});

accountRoutes.post("/api/account/delete", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let confirmation = "";
  const contentType = c.req.header("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await c.req.json()) as { confirmation?: unknown };
      confirmation =
        typeof body.confirmation === "string" ? body.confirmation : "";
    } catch {
      return c.json({ error: "Invalid JSON body." }, 400);
    }
  } else {
    const body = await c.req.parseBody();
    confirmation =
      typeof body.confirmation === "string" ? body.confirmation : "";
  }

  if (confirmation !== "DELETE") {
    return c.json(
      { error: 'Please type "DELETE" to confirm account deletion.' },
      400,
    );
  }

  const sub = await c.env.DB.prepare(
    `SELECT stripe_subscription_id, status
     FROM subscriptions
     WHERE user_id = ?
     LIMIT 1`,
  )
    .bind(user.id)
    .first<{ stripe_subscription_id: string | null; status: string }>();

  if (
    sub?.stripe_subscription_id &&
    sub.status !== "canceled" &&
    sub.status !== "incomplete"
  ) {
    try {
      const stripe = createStripeClient(c.env);
      await stripe.subscriptions.cancel(sub.stripe_subscription_id);
    } catch {
      return c.json(
        {
          error:
            "Unable to cancel your active Stripe subscription. Your account was not deleted. Please try again or contact support.",
        },
        502,
      );
    }
  }

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM saved_plants WHERE user_id = ?").bind(
      user.id,
    ),
    c.env.DB.prepare("DELETE FROM garden_bed_designs WHERE user_id = ?").bind(
      user.id,
    ),
    c.env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(
      user.id,
    ),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    c.env.DB.prepare("DELETE FROM oauth_accounts WHERE user_id = ?").bind(
      user.id,
    ),
    c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);

  const secure = isSecureRequest(c.req.url);
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/", secure });

  const accept = c.req.header("accept") ?? "";
  if (accept.includes("application/json")) {
    return c.json({ ok: true, redirectTo: "/?deleted=1" }, 200);
  }
  return c.redirect("/?deleted=1", 302);
});

export { accountRoutes };
