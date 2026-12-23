import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../index";
import { setGeminiVisionRunnerForTests } from "../lib/gemini-vision";
import type { InsectIdentificationResult } from "../types/identify";

const SAMPLE_RESULT: InsectIdentificationResult = {
  is_arthropod: true,
  confidence_level: "high",
  identification: {
    common_name: "Seven-spotted Ladybird Beetle",
    scientific_name: "Coccinella septempunctata",
    taxon_rank: "species",
    order: "Coleoptera",
    family: "Coccinellidae",
  },
  safety: {
    risk_level: "harmless",
    summary: "Completely harmless to people and a welcome garden ally.",
  },
  curiosity_card: {
    one_line_hook: "A voracious aphid hunter wearing bright warning colours.",
    ecological_role: "predator",
    habitat_and_diet: "Gardens, meadows, and shrubs; feeds primarily on aphids.",
    fun_facts: [
      "A single adult can eat up to 50 aphids per day.",
      "Its bright red shell warns birds that it tastes bitter.",
    ],
    look_alikes: ["Asian Lady Beetle (Harmonia axyridis)"],
  },
};

function makeEnv(overrides: Record<string, unknown> = {}) {
  const rateLimits = new Map<string, number>();
  const savedRows = new Map<string, Record<string, unknown>>();
  const r2Objects = new Map<string, ArrayBuffer>();

  const db = {
    prepare: (sql: string) => ({
      bind: (...args: unknown[]) => ({
        first: async () => {
          if (sql.includes("FROM sessions s")) {
            if (args[0]) {
              return {
                session_id: "sess-1",
                expires_at: "2099-01-01T00:00:00.000Z",
                user_id: overrides.userId || "user-free",
                email: "tester@plantproject.ca",
                name: "Field Tester",
                avatar_url: null,
                newsletter_opt_in: 0,
                newsletter_updated_at: null,
                onboarding_completed_at: "2026-01-01T00:00:00.000Z",
                role: "USER",
                suspended_at: null,
                last_sign_in_at: null,
                created_at: "2026-01-01T00:00:00.000Z",
              };
            }
            return null;
          }
          if (sql.includes("FROM subscriptions")) {
            if (overrides.isPro) {
              return {
                id: "sub-1",
                user_id: overrides.userId || "user-pro",
                stripe_customer_id: "cus_123",
                stripe_subscription_id: "sub_123",
                stripe_price_id: "price_pro",
                plan_id: "pro",
                status: "active",
                interval: "month",
                current_period_start: "2026-01-01T00:00:00.000Z",
                current_period_end: "2099-01-01T00:00:00.000Z",
                cancel_at_period_end: 0,
                created_at: "2026-01-01T00:00:00.000Z",
                updated_at: "2026-01-01T00:00:00.000Z",
              };
            }
            return null;
          }
          if (sql.includes("FROM identification_rate_limits")) {
            const key = `${args[0]}:${args[1]}`;
            return { scan_count: rateLimits.get(key) ?? 0 };
          }
          if (sql.includes("FROM identifications WHERE id = ?")) {
            const row = savedRows.get(String(args[0]));
            if (row && row.user_id === args[1]) return row;
            return null;
          }
          return null;
        },
        all: async () => {
          if (sql.includes("FROM identifications")) {
            const userId = String(args[0]);
            const results = [...savedRows.values()].filter(
              (r) => r.user_id === userId,
            );
            return { results };
          }
          return { results: [] };
        },
        run: async () => {
          if (sql.includes("INSERT INTO identification_rate_limits")) {
            const key = `${args[0]}:${args[1]}`;
            if (!rateLimits.has(key)) rateLimits.set(key, 0);
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE identification_rate_limits")) {
            const key = `${args[0]}:${args[1]}`;
            const limit = Number(args[2]);
            const cur = rateLimits.get(key) ?? 0;
            if (cur < limit) {
              rateLimits.set(key, cur + 1);
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.includes("INSERT INTO identifications")) {
            savedRows.set(String(args[0]), {
              id: args[0],
              user_id: args[1],
              subject_type: args[2],
              r2_key: args[3],
              mime_type: args[4],
              location_label: args[6],
              result_json: args[16],
              matched_taxa_slug: args[17],
              created_at: new Date().toISOString(),
            });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("DELETE FROM identifications")) {
            savedRows.delete(String(args[0]));
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      }),
    }),
  } as unknown as D1Database;

  const r2 = {
    put: vi.fn(async (key: string, val: ArrayBuffer) => {
      r2Objects.set(key, val);
    }),
    get: vi.fn(async (key: string) => {
      const buf = r2Objects.get(key);
      if (!buf) return null;
      return { body: buf, httpMetadata: { contentType: "image/webp" } };
    }),
    delete: vi.fn(async (key: string) => {
      r2Objects.delete(key);
    }),
  } as unknown as R2Bucket;

  return {
    env: {
      DB: db,
      ASSETS: { fetch: async () => new Response("ok") } as unknown as Fetcher,
      IDENTIFICATION_PHOTOS: r2,
      GEMINI_API_KEY: "test-key",
    },
    r2,
    savedRows,
  };
}

function makeImageForm() {
  const form = new FormData();
  const bytes = new Uint8Array([1, 2, 3, 4]);
  form.append("image", new File([bytes], "bug.webp", { type: "image/webp" }));
  form.append("locationLabel", "Burnaby Lake");
  return form;
}

describe("Insect Identification API (/api/identify/*)", () => {
  afterEach(() => {
    setGeminiVisionRunnerForTests(null);
  });

  it("rejects unauthenticated guests with 401", async () => {
    const { env } = makeEnv();
    const res = await app.request(
      "https://www.plantproject.ca/api/identify/insect",
      {
        method: "POST",
        headers: { Origin: "https://www.plantproject.ca" },
        body: makeImageForm(),
      },
      env,
    );
    expect(res.status).toBe(401);
  });

  it("processes Free tier statelessly (zero R2/D1 saves) and enforces 5/day limit", async () => {
    setGeminiVisionRunnerForTests(async () => SAMPLE_RESULT);
    const { env, r2, savedRows } = makeEnv({ userId: "user-free", isPro: false });

    for (let i = 0; i < 5; i++) {
      const res = await app.request(
        "https://www.plantproject.ca/api/identify/insect",
        {
          method: "POST",
          headers: {
            Cookie: "wcpp_session=free-token",
            Origin: "https://www.plantproject.ca",
          },
          body: makeImageForm(),
        },
        env,
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { id: string | null; quota: { remaining: number } };
      expect(data.id).toBeNull();
      expect(data.quota.remaining).toBe(4 - i);
    }

    expect(r2.put).not.toHaveBeenCalled();
    expect(savedRows.size).toBe(0);

    // 6th scan should be rate-limited (429)
    const blocked = await app.request(
      "https://www.plantproject.ca/api/identify/insect",
      {
        method: "POST",
        headers: {
          Cookie: "wcpp_session=free-token",
          Origin: "https://www.plantproject.ca",
        },
        body: makeImageForm(),
      },
      env,
    );
    expect(blocked.status).toBe(429);
  });

  it("persists Pro tier scans to R2 and D1 and serves history + photo", async () => {
    setGeminiVisionRunnerForTests(async () => SAMPLE_RESULT);
    const { env, r2, savedRows } = makeEnv({ userId: "user-pro", isPro: true });

    const res = await app.request(
      "https://www.plantproject.ca/api/identify/insect",
      {
        method: "POST",
        headers: {
          Cookie: "wcpp_session=pro-token",
          Origin: "https://www.plantproject.ca",
        },
        body: makeImageForm(),
      },
      env,
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { id: string; photoUrl: string; quota: { limit: number } };
    expect(data.id).toBeTruthy();
    expect(data.photoUrl).toBe(`/api/identify/photo/${data.id}`);
    expect(data.quota.limit).toBe(25);
    expect(r2.put).toHaveBeenCalledTimes(1);
    expect(savedRows.size).toBe(1);

    const histRes = await app.request(
      "https://www.plantproject.ca/api/identify/history",
      { headers: { Cookie: "wcpp_session=pro-token" } },
      env,
    );
    expect(histRes.status).toBe(200);
    const hist = (await histRes.json()) as { items: unknown[] };
    expect(hist.items.length).toBe(1);
  });
});
