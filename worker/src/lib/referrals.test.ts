import { describe, expect, it } from "vitest";
import {
  attributeReferralOnSignup,
  getReferralSummary,
  normalizeReferralCode,
} from "./referrals";

interface MockUser {
  id: string;
  referral_code: string | null;
}

interface MockReferral {
  id: string;
  referrer_user_id: string;
  referred_user_id: string;
  status: string;
  credit_amount_cents: number | null;
  created_at: string;
}

function createInMemoryD1(initialUsers: MockUser[] = []) {
  const users = new Map<string, MockUser>(
    initialUsers.map((u) => [u.id, { ...u }]),
  );
  const referrals = new Map<string, MockReferral>(); // keyed by referred_user_id (UNIQUE)

  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...params: unknown[]) {
          args = params;
          return stmt;
        },
        async first<T>() {
          if (sql.includes("SELECT id FROM users WHERE referral_code = ?")) {
            const code = String(args[0]);
            for (const u of users.values()) {
              if (u.referral_code === code) return { id: u.id } as T;
            }
            return null;
          }
          if (sql.includes("SELECT referral_code FROM users WHERE id = ?")) {
            const u = users.get(String(args[0]));
            return (u ? { referral_code: u.referral_code } : null) as T;
          }
          if (sql.includes("FROM referrals")) {
            const referrerId = String(args[0]);
            let signedUpCount = 0;
            let creditedCount = 0;
            let totalCreditedCents = 0;
            for (const r of referrals.values()) {
              if (r.referrer_user_id !== referrerId || r.status === "voided") {
                continue;
              }
              signedUpCount += 1;
              if (r.status === "credited") {
                creditedCount += 1;
                totalCreditedCents += r.credit_amount_cents ?? 0;
              }
            }
            return {
              signed_up_count: signedUpCount,
              credited_count: creditedCount,
              total_credited_cents: totalCreditedCents,
            } as T;
          }
          return null;
        },
        async run() {
          if (sql.includes("UPDATE users SET referral_code = ?")) {
            const [code, userId] = args as [string, string];
            const u = users.get(userId);
            if (!u || u.referral_code !== null) {
              return { success: true, meta: { changes: 0 } };
            }
            for (const other of users.values()) {
              if (other.referral_code === code) {
                throw new Error(
                  "UNIQUE constraint failed: users.referral_code",
                );
              }
            }
            u.referral_code = code;
            return { success: true, meta: { changes: 1 } };
          }
          if (sql.includes("INSERT OR IGNORE INTO referrals")) {
            const [id, referrerUserId, referredUserId, createdAt] = args as [
              string,
              string,
              string,
              string,
            ];
            if (referrals.has(referredUserId)) {
              return { success: true, meta: { changes: 0 } };
            }
            referrals.set(referredUserId, {
              id,
              referrer_user_id: referrerUserId,
              referred_user_id: referredUserId,
              status: "signed_up",
              credit_amount_cents: null,
              created_at: createdAt,
            });
            return { success: true, meta: { changes: 1 } };
          }
          return { success: true, meta: { changes: 0 } };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;

  return { db, users, referrals };
}

describe("referral attribution & summary", () => {
  it("attributes a valid referral code on new signup and summarizes without PII", async () => {
    const { db, referrals } = createInMemoryD1([
      { id: "user-referrer", referral_code: "K7M9P2XQ" },
      { id: "user-new", referral_code: "A2B3C4D5" },
    ]);

    const res = await attributeReferralOnSignup(db, {
      referredUserId: "user-new",
      referralCode: "k7m9p2xq",
      nowIso: "2026-12-11T00:00:00.000Z",
      isNewUser: true,
    });

    expect(res.attributed).toBe(true);
    expect(res.reason).toBe("attributed");
    expect(res.referrerUserId).toBe("user-referrer");
    expect(referrals.get("user-new")?.status).toBe("signed_up");

    const summary = await getReferralSummary(db, "user-referrer");
    expect(summary).toEqual({
      referralCode: "K7M9P2XQ",
      signedUpCount: 1,
      creditedCount: 0,
      totalCreditedCents: 0,
    });
    expect(Object.keys(summary).sort()).toEqual([
      "creditedCount",
      "referralCode",
      "signedUpCount",
      "totalCreditedCents",
    ]);
  });

  it("rejects invalid, nonexistent, and self-referral codes", async () => {
    const { db, referrals } = createInMemoryD1([
      { id: "user-1", referral_code: "SELF1234" },
    ]);

    expect(normalizeReferralCode("bad code!")).toBeNull();

    const invalidRes = await attributeReferralOnSignup(db, {
      referredUserId: "user-1",
      referralCode: "!!!",
      nowIso: "2026-12-11T00:00:00.000Z",
      isNewUser: true,
    });
    expect(invalidRes).toEqual({ attributed: false, reason: "invalid_code" });

    const missingRes = await attributeReferralOnSignup(db, {
      referredUserId: "user-1",
      referralCode: "NOPE9999",
      nowIso: "2026-12-11T00:00:00.000Z",
      isNewUser: true,
    });
    expect(missingRes).toEqual({ attributed: false, reason: "not_found" });

    const selfRes = await attributeReferralOnSignup(db, {
      referredUserId: "user-1",
      referralCode: "SELF1234",
      nowIso: "2026-12-11T00:00:00.000Z",
      isNewUser: true,
    });
    expect(selfRes).toEqual({ attributed: false, reason: "self_referral" });
    expect(referrals.size).toBe(0);
  });

  it("is idempotent on duplicate signup callbacks / OAuth retries and never overwrites", async () => {
    const { db, referrals } = createInMemoryD1([
      { id: "referrer-a", referral_code: "AAAA1111" },
      { id: "referrer-b", referral_code: "BBBB2222" },
      { id: "new-user", referral_code: "CCCC3333" },
    ]);

    const first = await attributeReferralOnSignup(db, {
      referredUserId: "new-user",
      referralCode: "AAAA1111",
      nowIso: "2026-12-11T00:00:00.000Z",
      isNewUser: true,
    });
    expect(first.attributed).toBe(true);

    const retry = await attributeReferralOnSignup(db, {
      referredUserId: "new-user",
      referralCode: "BBBB2222",
      nowIso: "2026-12-11T00:01:00.000Z",
      isNewUser: true,
    });
    expect(retry).toEqual({
      attributed: false,
      reason: "already_attributed",
    });
    expect(referrals.get("new-user")?.referrer_user_id).toBe("referrer-a");
  });

  it("ignores existing user logins even when a valid referral code is present", async () => {
    const { db, referrals } = createInMemoryD1([
      { id: "referrer-a", referral_code: "AAAA1111" },
      { id: "existing-user", referral_code: null },
    ]);

    const res = await attributeReferralOnSignup(db, {
      referredUserId: "existing-user",
      referralCode: "AAAA1111",
      nowIso: "2026-12-11T00:00:00.000Z",
      isNewUser: false,
    });
    expect(res).toEqual({ attributed: false, reason: "existing_user" });
    expect(referrals.size).toBe(0);

    // Lazy referralCode generation for existing user without a code
    const summary = await getReferralSummary(db, "existing-user");
    expect(summary.referralCode).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
  });
});
