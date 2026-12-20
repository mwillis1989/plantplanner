import { importPKCS8, SignJWT } from "jose";
import type { BillingInterval } from "../config/plans";
import type { AuthBindings } from "./auth";
import type { SubscriptionStatus } from "./entitlements";

export const DEFAULT_PLAY_PACKAGE_NAME = "ca.plantproject.app";
export const DEFAULT_PLAY_PRODUCT_PRO_MONTHLY = "pro_monthly";
export const DEFAULT_PLAY_PRODUCT_PRO_YEARLY = "pro_yearly";
const PLAY_SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const PLAY_API_BASE =
  "https://androidpublisher.googleapis.com/androidpublisher/v3";

type ServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

type PlaySubscriptionV2LineItem = {
  productId?: string;
  expiryTime?: string;
  autoRenewingPlan?: {
    autoRenewEnabled?: boolean;
  };
};

type PlaySubscriptionV2Response = {
  kind?: string;
  startTime?: string;
  subscriptionState?: string;
  latestOrderId?: string;
  linkedPurchaseToken?: string;
  acknowledgementState?: string;
  lineItems?: PlaySubscriptionV2LineItem[];
};

export type VerifiedPlaySubscription = {
  packageName: string;
  productId: string;
  purchaseToken: string;
  orderId: string | null;
  linkedPurchaseToken: string | null;
  planId: "pro";
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  acknowledged: boolean;
};

export type PlayCatalogConfig = {
  packageName: string;
  products: {
    month: string;
    year: string;
  };
  manageUrl: string;
  configured: boolean;
};

let cachedToken: { key: string; token: string; expiresAtMs: number } | null =
  null;

export function getPlayCatalogConfig(env: AuthBindings): PlayCatalogConfig {
  const packageName =
    (env.PLAY_PACKAGE_NAME || "").trim() || DEFAULT_PLAY_PACKAGE_NAME;
  const month =
    (env.PLAY_PRODUCT_PRO_MONTHLY || "").trim() ||
    DEFAULT_PLAY_PRODUCT_PRO_MONTHLY;
  const year =
    (env.PLAY_PRODUCT_PRO_YEARLY || "").trim() ||
    DEFAULT_PLAY_PRODUCT_PRO_YEARLY;
  return {
    packageName,
    products: { month, year },
    manageUrl: `https://play.google.com/store/account/subscriptions?package=${encodeURIComponent(packageName)}`,
    configured: Boolean((env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || "").trim()),
  };
}

export function resolvePlayInterval(
  env: AuthBindings,
  productId: string | null | undefined,
): BillingInterval | null {
  const clean = (productId || "").trim();
  if (!clean) return null;
  const cfg = getPlayCatalogConfig(env);
  if (clean === cfg.products.month || /month/i.test(clean)) return "month";
  if (clean === cfg.products.year || /year|annual/i.test(clean)) return "year";
  return null;
}

export function mapPlayStateToStatus(
  subscriptionState: string | undefined,
): SubscriptionStatus {
  switch (subscriptionState) {
    case "SUBSCRIPTION_STATE_ACTIVE":
      return "active";
    case "SUBSCRIPTION_STATE_IN_GRACE_PERIOD":
      return "past_due";
    case "SUBSCRIPTION_STATE_CANCELED":
      return "canceled";
    case "SUBSCRIPTION_STATE_ON_HOLD":
    case "SUBSCRIPTION_STATE_PAUSED":
      return "unpaid";
    case "SUBSCRIPTION_STATE_EXPIRED":
      return "canceled";
    default:
      return "incomplete";
  }
}

export function normalizePlaySubscriptionV2(
  env: AuthBindings,
  purchaseToken: string,
  payload: PlaySubscriptionV2Response,
  productIdHint?: string | null,
): VerifiedPlaySubscription {
  const cfg = getPlayCatalogConfig(env);
  const firstItem =
    Array.isArray(payload.lineItems) && payload.lineItems.length > 0
      ? payload.lineItems[0]
      : undefined;
  const productId =
    (firstItem?.productId || "").trim() ||
    (productIdHint || "").trim() ||
    cfg.products.month;
  const status = mapPlayStateToStatus(payload.subscriptionState);
  const autoRenewEnabled = firstItem?.autoRenewingPlan?.autoRenewEnabled;
  const cancelAtPeriodEnd =
    status === "canceled" || autoRenewEnabled === false;

  return {
    packageName: cfg.packageName,
    productId,
    purchaseToken,
    orderId: payload.latestOrderId ?? null,
    linkedPurchaseToken: payload.linkedPurchaseToken ?? null,
    planId: "pro",
    status,
    interval: resolvePlayInterval(env, productId),
    currentPeriodStart: payload.startTime ?? null,
    currentPeriodEnd: firstItem?.expiryTime ?? null,
    cancelAtPeriodEnd,
    acknowledged:
      payload.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
  };
}

function parseServiceAccount(raw: string | undefined): ServiceAccountCredentials {
  if (!raw || !raw.trim()) {
    throw new Error(
      "Google Play billing verification is not configured on the server yet (missing GOOGLE_PLAY_SERVICE_ACCOUNT_JSON).",
    );
  }
  let parsed: Partial<ServiceAccountCredentials>;
  try {
    parsed = JSON.parse(raw) as Partial<ServiceAccountCredentials>;
  } catch {
    throw new Error("Invalid GOOGLE_PLAY_SERVICE_ACCOUNT_JSON secret format.");
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error(
      "GOOGLE_PLAY_SERVICE_ACCOUNT_JSON must contain client_email and private_key.",
    );
  }
  return {
    client_email: parsed.client_email,
    private_key: parsed.private_key,
    token_uri: parsed.token_uri || GOOGLE_TOKEN_URL,
  };
}

export async function getGooglePlayAccessToken(
  env: AuthBindings,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const creds = parseServiceAccount(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  const nowMs = Date.now();
  if (
    cachedToken &&
    cachedToken.key === creds.client_email &&
    cachedToken.expiresAtMs - 60_000 > nowMs
  ) {
    return cachedToken.token;
  }

  const key = await importPKCS8(creds.private_key, "RS256");
  const tokenUri = creds.token_uri || GOOGLE_TOKEN_URL;
  const assertion = await new SignJWT({ scope: PLAY_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(creds.client_email)
    .setSubject(creds.client_email)
    .setAudience(tokenUri)
    .setIssuedAt()
    .setExpirationTime("55m")
    .sign(key);

  const res = await fetchImpl(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Google OAuth token exchange failed (${res.status}): ${errText.slice(0, 180)}`,
    );
  }

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("Google OAuth token response missing access_token.");
  }

  cachedToken = {
    key: creds.client_email,
    token: data.access_token,
    expiresAtMs: nowMs + (Number(data.expires_in) || 3600) * 1000,
  };
  return data.access_token;
}

export async function verifyAndAcknowledgePlaySubscription(options: {
  env: AuthBindings;
  purchaseToken: string;
  productIdHint?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<VerifiedPlaySubscription> {
  const { env, purchaseToken, productIdHint } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const cfg = getPlayCatalogConfig(env);
  const accessToken = await getGooglePlayAccessToken(env, fetchImpl);

  const getUrl = `${PLAY_API_BASE}/applications/${encodeURIComponent(cfg.packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`;
  const getRes = await fetchImpl(getUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });

  if (!getRes.ok) {
    const detail = await getRes.text().catch(() => "");
    throw new Error(
      `Google Play verification failed (${getRes.status}): ${detail.slice(0, 180)}`,
    );
  }

  const payload = (await getRes.json()) as PlaySubscriptionV2Response;
  const verified = normalizePlaySubscriptionV2(
    env,
    purchaseToken,
    payload,
    productIdHint,
  );

  // Google Play auto-refunds unacknowledged subscriptions after 3 days — acknowledge immediately when active/grace
  if (
    !verified.acknowledged &&
    (verified.status === "active" || verified.status === "past_due")
  ) {
    const ackUrl = `${PLAY_API_BASE}/applications/${encodeURIComponent(cfg.packageName)}/purchases/subscriptions/${encodeURIComponent(verified.productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
    const ackRes = await fetchImpl(ackUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    if (ackRes.ok || ackRes.status === 204) {
      verified.acknowledged = true;
    }
  }

  return verified;
}

export async function upsertPlaySubscription(
  db: D1Database,
  userId: string,
  verified: VerifiedPlaySubscription,
  nowIso: string = new Date().toISOString(),
): Promise<void> {
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO play_subscriptions (
          id,
          user_id,
          package_name,
          product_id,
          purchase_token,
          order_id,
          plan_id,
          status,
          interval,
          current_period_start,
          current_period_end,
          cancel_at_period_end,
          acknowledged,
          last_verified_at,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(purchase_token) DO UPDATE SET
          user_id = excluded.user_id,
          package_name = excluded.package_name,
          product_id = excluded.product_id,
          order_id = excluded.order_id,
          plan_id = excluded.plan_id,
          status = excluded.status,
          interval = excluded.interval,
          current_period_start = excluded.current_period_start,
          current_period_end = excluded.current_period_end,
          cancel_at_period_end = excluded.cancel_at_period_end,
          acknowledged = excluded.acknowledged,
          last_verified_at = excluded.last_verified_at,
          updated_at = excluded.updated_at`,
      )
      .bind(
        crypto.randomUUID(),
        userId,
        verified.packageName,
        verified.productId,
        verified.purchaseToken,
        verified.orderId,
        verified.planId,
        verified.status,
        verified.interval,
        verified.currentPeriodStart,
        verified.currentPeriodEnd,
        verified.cancelAtPeriodEnd ? 1 : 0,
        verified.acknowledged ? 1 : 0,
        nowIso,
        nowIso,
        nowIso,
      ),
  ];

  // If the user switched plans (e.g., monthly <-> yearly), supersede the previous token cleanly
  if (
    verified.linkedPurchaseToken &&
    verified.linkedPurchaseToken !== verified.purchaseToken
  ) {
    statements.push(
      db
        .prepare(
          `UPDATE play_subscriptions
           SET status = 'canceled', cancel_at_period_end = 1, updated_at = ?
           WHERE purchase_token = ?`,
        )
        .bind(nowIso, verified.linkedPurchaseToken),
    );
  }

  await db.batch(statements);
}
