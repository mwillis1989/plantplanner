import type Stripe from "stripe";
import type { AuthBindings } from "./auth";

export const REFERRAL_COOKIE_NAME = "wcpp_ref";
export const REFERRAL_CODE_REGEX = /^[A-Za-z0-9_-]{4,32}$/;
export const DEFAULT_REFERRAL_CREDIT_CENTS = 300;
export const DEFAULT_REFERRAL_CREDIT_CURRENCY = "cad";

export function getReferralCreditConfig(
  env: Pick<AuthBindings, "REFERRAL_CREDIT_CENTS" | "REFERRAL_CREDIT_CURRENCY">,
): { creditCents: number; currency: string } {
  const parsed = Number.parseInt(env.REFERRAL_CREDIT_CENTS?.trim() ?? "", 10);
  const creditCents =
    Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_REFERRAL_CREDIT_CENTS;
  const rawCurrency = env.REFERRAL_CREDIT_CURRENCY?.trim().toLowerCase();
  const currency =
    rawCurrency && /^[a-z]{3}$/.test(rawCurrency)
      ? rawCurrency
      : DEFAULT_REFERRAL_CREDIT_CURRENCY;
  return { creditCents, currency };
}

const REFERRAL_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 unambiguous chars
const REFERRAL_CODE_LENGTH = 8;

export type ReferralStatus =
  | "signed_up"
  | "pending_manual"
  | "credited"
  | "voided";

export interface ReferralSummary {
  referralCode: string;
  signedUpCount: number;
  creditedCount: number;
  totalCreditedCents: number;
}

export interface ReferralAttributionResult {
  attributed: boolean;
  reason:
    | "attributed"
    | "existing_user"
    | "invalid_code"
    | "not_found"
    | "self_referral"
    | "already_attributed";
  referralId?: string;
  referrerUserId?: string;
}

export function normalizeReferralCode(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!REFERRAL_CODE_REGEX.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

export function generateReferralCode(): string {
  const bytes = new Uint8Array(REFERRAL_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += REFERRAL_ALPHABET[bytes[i] & 31];
  }
  return out;
}

export async function generateUniqueReferralCode(
  db: D1Database,
  maxAttempts = 6,
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateReferralCode();
    const existing = await db
      .prepare("SELECT id FROM users WHERE referral_code = ? LIMIT 1")
      .bind(candidate)
      .first<{ id: string }>();
    if (!existing) {
      return candidate;
    }
  }
  throw new Error("Failed to generate unique referral code");
}

export async function ensureUserReferralCode(
  db: D1Database,
  userId: string,
  maxAttempts = 6,
): Promise<string> {
  const row = await db
    .prepare("SELECT referral_code FROM users WHERE id = ? LIMIT 1")
    .bind(userId)
    .first<{ referral_code: string | null }>();

  if (row?.referral_code) {
    return row.referral_code;
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateReferralCode();
    try {
      await db
        .prepare(
          "UPDATE users SET referral_code = ? WHERE id = ? AND referral_code IS NULL",
        )
        .bind(candidate, userId)
        .run();

      const updated = await db
        .prepare("SELECT referral_code FROM users WHERE id = ? LIMIT 1")
        .bind(userId)
        .first<{ referral_code: string | null }>();

      if (updated?.referral_code) {
        return updated.referral_code;
      }
    } catch {
      // Retry on UNIQUE constraint collision
    }
  }

  throw new Error("Failed to assign unique referral code");
}

export async function attributeReferralOnSignup(
  db: D1Database,
  params: {
    referredUserId: string;
    referralCode: string | null | undefined;
    nowIso: string;
    isNewUser: boolean;
  },
): Promise<ReferralAttributionResult> {
  if (!params.isNewUser) {
    return { attributed: false, reason: "existing_user" };
  }

  const normalized = normalizeReferralCode(params.referralCode);
  if (!normalized) {
    return { attributed: false, reason: "invalid_code" };
  }

  const referrer = await db
    .prepare("SELECT id FROM users WHERE referral_code = ? LIMIT 1")
    .bind(normalized)
    .first<{ id: string }>();

  if (!referrer?.id) {
    return { attributed: false, reason: "not_found" };
  }

  if (referrer.id === params.referredUserId) {
    return { attributed: false, reason: "self_referral" };
  }

  const referralId = crypto.randomUUID();
  try {
    const res = await db
      .prepare(
        `INSERT OR IGNORE INTO referrals (
          id, referrer_user_id, referred_user_id, status, created_at
        ) VALUES (?, ?, ?, 'signed_up', ?)`,
      )
      .bind(referralId, referrer.id, params.referredUserId, params.nowIso)
      .run();

    const changes = Number(res.meta?.changes ?? 0);
    if (changes === 0) {
      return { attributed: false, reason: "already_attributed" };
    }

    return {
      attributed: true,
      reason: "attributed",
      referralId,
      referrerUserId: referrer.id,
    };
  } catch {
    return { attributed: false, reason: "already_attributed" };
  }
}

export async function getReferralSummary(
  db: D1Database,
  userId: string,
): Promise<ReferralSummary> {
  const referralCode = await ensureUserReferralCode(db, userId);

  const stats = await db
    .prepare(
      `SELECT
        COUNT(*) AS signed_up_count,
        COALESCE(SUM(CASE WHEN status = 'credited' THEN 1 ELSE 0 END), 0) AS credited_count,
        COALESCE(SUM(CASE WHEN status = 'credited' THEN COALESCE(credit_amount_cents, 0) ELSE 0 END), 0) AS total_credited_cents
       FROM referrals
       WHERE referrer_user_id = ?
         AND status != 'voided'`,
    )
    .bind(userId)
    .first<{
      signed_up_count: number | null;
      credited_count: number | null;
      total_credited_cents: number | null;
    }>();

  return {
    referralCode,
    signedUpCount: Number(stats?.signed_up_count ?? 0),
    creditedCount: Number(stats?.credited_count ?? 0),
    totalCreditedCents: Number(stats?.total_credited_cents ?? 0),
  };
}

export type ReferralInvoiceResult =
  | { action: "noop"; reason: string }
  | { action: "pending_manual"; referralId: string }
  | { action: "credited"; referralId: string; balanceTxnId: string };

export async function processReferralOnInvoicePaid(
  env: AuthBindings,
  stripe: Stripe,
  params: {
    payingUserId: string;
    payerStripeCustomerId: string;
    invoice: Stripe.Invoice;
    nowIso: string;
  },
): Promise<ReferralInvoiceResult> {
  const { payingUserId, payerStripeCustomerId, invoice, nowIso } = params;
  const amountPaid = Number(invoice.amount_paid ?? 0);
  if (amountPaid <= 0) {
    return { action: "noop", reason: "zero_amount_invoice" };
  }

  const referral = await env.DB.prepare(
    `SELECT id, referrer_user_id, referred_user_id, status
     FROM referrals
     WHERE referred_user_id = ? AND status = 'signed_up'
     LIMIT 1`,
  )
    .bind(payingUserId)
    .first<{
      id: string;
      referrer_user_id: string;
      referred_user_id: string;
      status: string;
    }>();

  if (!referral) {
    return { action: "noop", reason: "no_eligible_referral" };
  }

  if (referral.referrer_user_id === payingUserId) {
    return { action: "noop", reason: "self_referral" };
  }

  const referrerSub = await env.DB.prepare(
    `SELECT stripe_customer_id
     FROM subscriptions
     WHERE user_id = ?
     LIMIT 1`,
  )
    .bind(referral.referrer_user_id)
    .first<{ stripe_customer_id: string | null }>();

  const referrerStripeCustomerId =
    referrerSub?.stripe_customer_id?.trim() || null;

  if (
    referrerStripeCustomerId &&
    referrerStripeCustomerId === payerStripeCustomerId
  ) {
    return { action: "noop", reason: "same_stripe_customer" };
  }

  const { creditCents, currency: defaultCurrency } =
    getReferralCreditConfig(env);
  const currency = (invoice.currency || defaultCurrency).toLowerCase();

  if (!referrerStripeCustomerId) {
    const res = await env.DB.prepare(
      `UPDATE referrals
       SET status = 'pending_manual',
           stripe_invoice_id = ?,
           credit_amount_cents = ?,
           qualified_at = ?
       WHERE id = ? AND status = 'signed_up'`,
    )
      .bind(invoice.id, creditCents, nowIso, referral.id)
      .run();

    const changes = Number(res.meta?.changes ?? 0);
    if (changes === 0) {
      return { action: "noop", reason: "already_claimed" };
    }

    console.info(
      `[referrals] Referral ${referral.id} qualified (invoice ${invoice.id}) for referrer ${referral.referrer_user_id}, but referrer has no Stripe customer ID; marked pending_manual for $${(creditCents / 100).toFixed(2)} ${currency.toUpperCase()}.`,
    );
    return { action: "pending_manual", referralId: referral.id };
  }

  // Atomically claim the referral row before calling Stripe so concurrent deliveries cannot double-credit.
  const claimRes = await env.DB.prepare(
    `UPDATE referrals
     SET status = 'credited',
         credit_amount_cents = ?,
         stripe_invoice_id = ?,
         qualified_at = ?,
         credited_at = ?
     WHERE id = ? AND status = 'signed_up'`,
  )
    .bind(creditCents, invoice.id, nowIso, nowIso, referral.id)
    .run();

  if (Number(claimRes.meta?.changes ?? 0) === 0) {
    return { action: "noop", reason: "already_claimed" };
  }

  let txn: Stripe.CustomerBalanceTransaction;
  try {
    txn = await stripe.customers.createBalanceTransaction(
      referrerStripeCustomerId,
      {
        amount: -creditCents,
        currency,
        description:
          "Plant Project Pro referral credit ($3 CAD — 50% off a month)",
      },
      {
        idempotencyKey: `referral_credit_${referral.id}`,
      },
    );
  } catch (err) {
    // Roll back claim so Stripe can retry delivery cleanly.
    await env.DB.prepare(
      `UPDATE referrals
       SET status = 'signed_up',
           credit_amount_cents = NULL,
           stripe_invoice_id = NULL,
           qualified_at = NULL,
           credited_at = NULL
       WHERE id = ? AND status = 'credited' AND stripe_balance_txn_id IS NULL`,
    )
      .bind(referral.id)
      .run();
    throw err;
  }

  await env.DB.prepare(
    `UPDATE referrals
     SET stripe_balance_txn_id = ?
     WHERE id = ?`,
  )
    .bind(txn.id, referral.id)
    .run();

  return {
    action: "credited",
    referralId: referral.id,
    balanceTxnId: txn.id,
  };
}

export async function handleReferralRefundOrDispute(
  db: D1Database,
  params: {
    userId: string;
    eventType: string;
    eventId: string;
  },
): Promise<{
  action: "noop" | "voided" | "logged_credited";
  referralId?: string;
}> {
  const referral = await db
    .prepare(
      `SELECT id, status
       FROM referrals
       WHERE referred_user_id = ?
       LIMIT 1`,
    )
    .bind(params.userId)
    .first<{ id: string; status: string }>();

  if (!referral) {
    return { action: "noop" };
  }

  if (referral.status === "signed_up" || referral.status === "pending_manual") {
    const res = await db
      .prepare(
        `UPDATE referrals
         SET status = 'voided'
         WHERE id = ? AND status IN ('signed_up', 'pending_manual')`,
      )
      .bind(referral.id)
      .run();

    if (Number(res.meta?.changes ?? 0) > 0) {
      return { action: "voided", referralId: referral.id };
    }
    return { action: "noop", referralId: referral.id };
  }

  if (referral.status === "credited") {
    console.warn(
      `[referrals] ${params.eventType} (${params.eventId}) received for already-credited referral ${referral.id}; manual review required (no auto-clawback).`,
    );
    return { action: "logged_credited", referralId: referral.id };
  }

  return { action: "noop", referralId: referral.id };
}
