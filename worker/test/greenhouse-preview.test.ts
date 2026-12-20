import { describe, expect, it, vi } from "vitest";
import app, { type Bindings } from "../src/index";
import {
  getGreenhouseAccess,
  GREENHOUSE_PREVIEW_DURATION_MS,
  startGreenhousePreview,
} from "../src/lib/entitlements";

type PreviewRecord = {
  id: string;
  user_id: string;
  feature_key: string;
  started_at: number;
};

function createPreviewMockDb(options?: {
  isPro?: boolean;
  previews?: PreviewRecord[];
}): { db: D1Database; previews: PreviewRecord[] } {
  const previews: PreviewRecord[] = [...(options?.previews ?? [])];
  const subRow = options?.isPro
    ? {
        id: "sub_1",
        user_id: "user_1",
        stripe_customer_id: "cus_1",
        stripe_subscription_id: "sub_stripe_1",
        stripe_price_id: "price_pro_monthly",
        plan_id: "pro",
        status: "active",
        interval: "month",
        current_period_start: "2026-11-01T00:00:00.000Z",
        current_period_end: "2026-12-31T00:00:00.000Z",
        cancel_at_period_end: 0,
        created_at: "2026-11-01T00:00:00.000Z",
        updated_at: "2026-11-01T00:00:00.000Z",
      }
    : null;

  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async first() {
              if (sql.includes("FROM subscriptions")) {
                return subRow;
              }
              if (sql.includes("FROM feature_previews")) {
                const [userId, featureKey] = args as [string, string];
                const found = previews.find(
                  (p) => p.user_id === userId && p.feature_key === featureKey,
                );
                return found ? { started_at: found.started_at } : null;
              }
              return null;
            },
            async run() {
              if (sql.includes("INSERT OR IGNORE INTO feature_previews")) {
                const [id, userId, featureKey, startedAt] = args as [
                  string,
                  string,
                  string,
                  number,
                ];
                const exists = previews.some(
                  (p) => p.user_id === userId && p.feature_key === featureKey,
                );
                if (!exists) {
                  previews.push({
                    id,
                    user_id: userId,
                    feature_key: featureKey,
                    started_at: startedAt,
                  });
                }
              }
              return { success: true };
            },
          };
        },
      };
    },
  } as unknown as D1Database;

  return { db, previews };
}

describe("getGreenhouseAccess & startGreenhousePreview", () => {
  const BASE_NOW = Date.parse("2026-12-04T12:00:00.000Z");

  it("grants pro access to ADMIN without querying D1", async () => {
    const prepare = vi.fn();
    const access = await getGreenhouseAccess(
      { DB: { prepare } as unknown as D1Database },
      { id: "admin_1", role: "ADMIN" },
      null,
      BASE_NOW,
    );
    expect(access).toEqual({ allowed: true, mode: "pro" });
    expect(prepare).not.toHaveBeenCalled();
  });

  it("grants pro access to Pro subscribers", async () => {
    const { db } = createPreviewMockDb({ isPro: true });
    const access = await getGreenhouseAccess(
      { DB: db },
      { id: "user_1", role: "USER" },
      null,
      BASE_NOW,
    );
    expect(access).toEqual({ allowed: true, mode: "pro" });
  });

  it("returns preview_available for Free user with no preview row", async () => {
    const { db } = createPreviewMockDb({ isPro: false });
    const access = await getGreenhouseAccess(
      { DB: db },
      { id: "user_free", role: "USER" },
      null,
      BASE_NOW,
    );
    expect(access).toEqual({ allowed: false, mode: "preview_available" });
  });

  it("starts a 5-day preview idempotently and never resets an expired preview", async () => {
    const { db, previews } = createPreviewMockDb({ isPro: false });
    const user = { id: "user_free", role: "USER" };

    // Start preview
    const started = await startGreenhousePreview({ DB: db }, user, BASE_NOW);
    expect(started).toEqual({
      allowed: true,
      mode: "preview",
      daysRemaining: 5,
      expiresAt: BASE_NOW + GREENHOUSE_PREVIEW_DURATION_MS,
    });
    expect(previews).toHaveLength(1);

    // 2 days later -> 3 days remaining, calling start again does NOT reset started_at
    const twoDaysLater = BASE_NOW + 2 * 86_400_000;
    const secondCall = await startGreenhousePreview(
      { DB: db },
      user,
      twoDaysLater,
    );
    expect(secondCall).toEqual({
      allowed: true,
      mode: "preview",
      daysRemaining: 3,
      expiresAt: BASE_NOW + GREENHOUSE_PREVIEW_DURATION_MS,
    });
    expect(previews[0]?.started_at).toBe(BASE_NOW);

    // 6 days later -> expired, calling start again does NOT reset!
    const sixDaysLater = BASE_NOW + 6 * 86_400_000;
    const expired = await startGreenhousePreview(
      { DB: db },
      user,
      sixDaysLater,
    );
    expect(expired).toEqual({
      allowed: false,
      mode: "preview_expired",
      expiresAt: BASE_NOW + GREENHOUSE_PREVIEW_DURATION_MS,
    });
    expect(previews[0]?.started_at).toBe(BASE_NOW);
  });

  it("returns 401 on POST /api/greenhouse/start-preview when signed out", async () => {
    const { db } = createPreviewMockDb({ isPro: false });
    const env: Bindings = {
      DB: db,
      ASSETS: {
        fetch: vi.fn().mockResolvedValue(new Response("ok", { status: 200 })),
      } as unknown as Fetcher,
    };

    const res = await app.request(
      "https://www.plantproject.ca/api/greenhouse/start-preview",
      {
        method: "POST",
        headers: { Origin: "https://www.plantproject.ca" },
      },
      env,
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Authentication required" });
  });

  it("returns greenhouseAccess: null on GET /api/auth/me when signed out", async () => {
    const { db } = createPreviewMockDb({ isPro: false });
    const env: Bindings = {
      DB: db,
      ASSETS: {
        fetch: vi.fn().mockResolvedValue(new Response("ok", { status: 200 })),
      } as unknown as Fetcher,
    };

    const res = await app.request("/api/auth/me", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: null, greenhouseAccess: null });
  });
});
