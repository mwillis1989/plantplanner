import { describe, expect, it } from "vitest";
import app from "../src/index";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";
import type { GardenBedDbRow } from "../src/routes/garden-beds";
import type { SavedPlantDbRow } from "../src/routes/saved-plants";

type MockUser = {
  id: string;
  email: string;
  name: string;
  token: string;
  isPro?: boolean;
};

function createWorkspaceDb(users: MockUser[]) {
  const savedPlants = new Map<string, SavedPlantDbRow>();
  const gardenBeds = new Map<string, GardenBedDbRow>();
  const tokenHashToUser = new Map<string, MockUser>();

  const ready = Promise.all(
    users.map(async (u) => {
      const h = await hashSessionToken(u.token);
      tokenHashToUser.set(h, u);
    }),
  );

  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          const s = sql.replace(/\s+/g, " ").trim();
          return {
            async first<T>() {
              await ready;
              if (s.includes("FROM sessions s INNER JOIN users u")) {
                const tokenHash = String(args[0]);
                const u = tokenHashToUser.get(tokenHash);
                if (!u) return null;
                return {
                  session_id: `sess_${u.id}`,
                  expires_at: "2099-01-01T00:00:00.000Z",
                  user_id: u.id,
                  email: u.email,
                  name: u.name,
                  avatar_url: null,
                  last_sign_in_at: "2026-12-01T00:00:00.000Z",
                  created_at: "2026-11-01T00:00:00.000Z",
                } as unknown as T;
              }
              if (s.includes("FROM subscriptions WHERE user_id = ?")) {
                const userId = String(args[0]);
                const u = users.find((x) => x.id === userId);
                if (!u?.isPro) return null;
                return {
                  id: `sub_${userId}`,
                  user_id: userId,
                  stripe_customer_id: `cus_${userId}`,
                  stripe_subscription_id: `sub_stripe_${userId}`,
                  stripe_price_id: "price_pro_monthly",
                  plan_id: "pro",
                  status: "active",
                  interval: "month",
                  current_period_start: "2026-11-01T00:00:00.000Z",
                  current_period_end: "2099-01-01T00:00:00.000Z",
                  cancel_at_period_end: 0,
                  created_at: "2026-11-01T00:00:00.000Z",
                  updated_at: "2026-11-01T00:00:00.000Z",
                } as unknown as T;
              }
              if (s.includes("SELECT COUNT(*) AS count FROM saved_plants")) {
                const userId = String(args[0]);
                const count = [...savedPlants.values()].filter(
                  (r) => r.user_id === userId,
                ).length;
                return { count } as unknown as T;
              }
              if (
                s.includes("SELECT COUNT(*) AS count FROM garden_bed_designs")
              ) {
                const userId = String(args[0]);
                const count = [...gardenBeds.values()].filter(
                  (r) => r.user_id === userId,
                ).length;
                return { count } as unknown as T;
              }
              if (
                s.includes(
                  "FROM saved_plants WHERE user_id = ? AND plant_id = ?",
                )
              ) {
                const [userId, plantId] = args.map(String);
                const hit = [...savedPlants.values()].find(
                  (r) => r.user_id === userId && r.plant_id === plantId,
                );
                return (hit ?? null) as unknown as T;
              }
              if (
                s.includes("FROM saved_plants WHERE id = ? AND user_id = ?")
              ) {
                const [id, userId] = args.map(String);
                const hit = savedPlants.get(id);
                return (hit && hit.user_id === userId
                  ? hit
                  : null) as unknown as T;
              }
              if (
                s.includes(
                  "FROM saved_plants WHERE user_id = ? AND (id = ? OR plant_id = ?)",
                )
              ) {
                const [userId, id, plantId] = args.map(String);
                const hit = [...savedPlants.values()].find(
                  (r) =>
                    r.user_id === userId &&
                    (r.id === id || r.plant_id === plantId),
                );
                return (hit ?? null) as unknown as T;
              }
              if (
                s.includes(
                  "FROM garden_bed_designs WHERE id = ? AND user_id = ?",
                )
              ) {
                const [id, userId] = args.map(String);
                const hit = gardenBeds.get(id);
                return (hit && hit.user_id === userId
                  ? hit
                  : null) as unknown as T;
              }
              return null;
            },
            async all<T>() {
              await ready;
              if (s.includes("FROM saved_plants WHERE user_id = ?")) {
                const userId = String(args[0]);
                const results = [...savedPlants.values()].filter(
                  (r) => r.user_id === userId,
                );
                return { results: results as unknown as T[] };
              }
              if (s.includes("FROM garden_bed_designs WHERE user_id = ?")) {
                const userId = String(args[0]);
                const results = [...gardenBeds.values()].filter(
                  (r) => r.user_id === userId,
                );
                return { results: results as unknown as T[] };
              }
              return { results: [] as T[] };
            },
            async run() {
              await ready;
              if (s.startsWith("INSERT INTO saved_plants")) {
                const [
                  id,
                  user_id,
                  plant_id,
                  common_name,
                  latin_name,
                  category,
                  nickname,
                  notes,
                  created_at,
                  updated_at,
                ] = args;
                savedPlants.set(String(id), {
                  id: String(id),
                  user_id: String(user_id),
                  plant_id: String(plant_id),
                  common_name: String(common_name),
                  latin_name: (latin_name as string | null) ?? null,
                  category: String(category),
                  nickname: (nickname as string | null) ?? null,
                  notes: (notes as string | null) ?? null,
                  created_at: String(created_at),
                  updated_at: String(updated_at),
                });
              } else if (s.startsWith("UPDATE saved_plants SET nickname")) {
                const [nickname, notes, updated_at, id, userId] = args;
                const row = savedPlants.get(String(id));
                if (row && row.user_id === String(userId)) {
                  row.nickname = (nickname as string | null) ?? null;
                  row.notes = (notes as string | null) ?? null;
                  row.updated_at = String(updated_at);
                }
              } else if (s.startsWith("DELETE FROM saved_plants")) {
                const [id, userId] = args.map(String);
                const row = savedPlants.get(id);
                if (row && row.user_id === userId) savedPlants.delete(id);
              } else if (s.startsWith("INSERT INTO garden_bed_designs")) {
                const [
                  id,
                  user_id,
                  name,
                  width,
                  length,
                  unit,
                  layout_data,
                  notes,
                  created_at,
                  updated_at,
                ] = args;
                gardenBeds.set(String(id), {
                  id: String(id),
                  user_id: String(user_id),
                  name: String(name),
                  width: Number(width),
                  length: Number(length),
                  unit: String(unit),
                  layout_data: String(layout_data),
                  notes: (notes as string | null) ?? null,
                  created_at: String(created_at),
                  updated_at: String(updated_at),
                });
              } else if (s.startsWith("UPDATE garden_bed_designs")) {
                const [
                  name,
                  width,
                  length,
                  unit,
                  layout_data,
                  notes,
                  updated_at,
                  id,
                  userId,
                ] = args;
                const row = gardenBeds.get(String(id));
                if (row && row.user_id === String(userId)) {
                  row.name = String(name);
                  row.width = Number(width);
                  row.length = Number(length);
                  row.unit = String(unit);
                  row.layout_data = String(layout_data);
                  row.notes = (notes as string | null) ?? null;
                  row.updated_at = String(updated_at);
                }
              } else if (s.startsWith("DELETE FROM garden_bed_designs")) {
                const [id, userId] = args.map(String);
                const row = gardenBeds.get(id);
                if (row && row.user_id === userId) gardenBeds.delete(id);
              }
              return { success: true };
            },
          };
        },
      };
    },
  } as unknown as D1Database;

  return { db, savedPlants, gardenBeds };
}

function makeEnv(db: D1Database) {
  return {
    DB: db,
    ASSETS: {
      fetch: async () => new Response("Not Found", { status: 404 }),
    },
    AUTH_SECRET: "test-secret",
  };
}

function authHeaders(token: string) {
  return {
    Cookie: `${SESSION_COOKIE_NAME}=${token}`,
    Origin: "http://localhost",
    "Content-Type": "application/json",
  };
}

describe("SavedPlant API & Free tier 25-plant limit", () => {
  it("supports CRUD and enforces 25-plant limit with 402 LIMIT_REACHED", async () => {
    const userA: MockUser = {
      id: "user_a",
      email: "a@example.com",
      name: "Alice",
      token: "tok_a",
      isPro: false,
    };
    const { db } = createWorkspaceDb([userA]);
    const env = makeEnv(db);

    // Create 25 plants
    let firstId = "";
    for (let i = 1; i <= 25; i++) {
      const res = await app.request(
        "http://localhost/api/saved-plants",
        {
          method: "POST",
          headers: authHeaders(userA.token),
          body: JSON.stringify({
            plantId: `plant-${i}`,
            commonName: `Plant ${i}`,
            category: i % 2 === 0 ? "native" : "garden",
          }),
        },
        env,
      );
      expect(res.status).toBe(201);
      const data = (await res.json()) as { item: { id: string } };
      if (i === 1) firstId = data.item.id;
    }

    // 26th plant returns 402 LIMIT_REACHED
    const limitRes = await app.request(
      "http://localhost/api/saved-plants",
      {
        method: "POST",
        headers: authHeaders(userA.token),
        body: JSON.stringify({
          plantId: "plant-26",
          commonName: "Plant 26",
        }),
      },
      env,
    );
    expect(limitRes.status).toBe(402);
    const limitBody = (await limitRes.json()) as {
      code: string;
      upgradeUrl: string;
    };
    expect(limitBody.code).toBe("LIMIT_REACHED");
    expect(limitBody.upgradeUrl).toBe("/pricing");

    // PATCH nickname & notes
    const patchRes = await app.request(
      `http://localhost/api/saved-plants/${firstId}`,
      {
        method: "PATCH",
        headers: authHeaders(userA.token),
        body: JSON.stringify({
          nickname: "Sunny corner",
          notes: "Bloom in May",
        }),
      },
      env,
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      item: { nickname: string; notes: string };
    };
    expect(patched.item.nickname).toBe("Sunny corner");
    expect(patched.item.notes).toBe("Bloom in May");

    // DELETE
    const delRes = await app.request(
      `http://localhost/api/saved-plants/${firstId}`,
      {
        method: "DELETE",
        headers: authHeaders(userA.token),
      },
      env,
    );
    expect(delRes.status).toBe(200);
  });
});

describe("GardenBedDesign API, Pro gating & cross-user isolation", () => {
  it("enforces Free 2-bed limit, Pro-only duplicate/export, and cross-user isolation", async () => {
    const userFree: MockUser = {
      id: "user_free",
      email: "free@example.com",
      name: "Free User",
      token: "tok_free",
      isPro: false,
    };
    const userPro: MockUser = {
      id: "user_pro",
      email: "pro@example.com",
      name: "Pro User",
      token: "tok_pro",
      isPro: true,
    };
    const { db } = createWorkspaceDb([userFree, userPro]);
    const env = makeEnv(db);

    const validLayout = {
      activeSeason: 2026,
      seasons: { 2026: { plantings: [{ id: "p1", crop: "tomato" }] } },
    };

    // Invalid JSON layout rejected
    const badRes = await app.request(
      "http://localhost/api/garden-beds",
      {
        method: "POST",
        headers: authHeaders(userFree.token),
        body: JSON.stringify({
          name: "Bad Bed",
          layoutData: "{not-json",
        }),
      },
      env,
    );
    expect(badRes.status).toBe(400);

    // Free user creates 2 beds
    const bed1Res = await app.request(
      "http://localhost/api/garden-beds",
      {
        method: "POST",
        headers: authHeaders(userFree.token),
        body: JSON.stringify({
          name: "South Raised Bed",
          width: 4,
          length: 8,
          unit: "ft",
          layoutData: validLayout,
        }),
      },
      env,
    );
    expect(bed1Res.status).toBe(201);
    const bed1 = (await bed1Res.json()) as {
      item: { id: string; plantCount: number };
    };
    expect(bed1.item.plantCount).toBe(1);

    const bed2Res = await app.request(
      "http://localhost/api/garden-beds",
      {
        method: "POST",
        headers: authHeaders(userFree.token),
        body: JSON.stringify({
          name: "Herb Box",
          width: 2,
          length: 6,
          unit: "ft",
          layoutData: validLayout,
        }),
      },
      env,
    );
    expect(bed2Res.status).toBe(201);

    // 3rd bed on Free -> 402 LIMIT_REACHED
    const bed3Res = await app.request(
      "http://localhost/api/garden-beds",
      {
        method: "POST",
        headers: authHeaders(userFree.token),
        body: JSON.stringify({
          name: "Third Bed",
          layoutData: validLayout,
        }),
      },
      env,
    );
    expect(bed3Res.status).toBe(402);

    // Duplicate on Free -> 403 PRO_REQUIRED
    const dupFreeRes = await app.request(
      `http://localhost/api/garden-beds/${bed1.item.id}/duplicate`,
      {
        method: "POST",
        headers: authHeaders(userFree.token),
        body: JSON.stringify({}),
      },
      env,
    );
    expect(dupFreeRes.status).toBe(403);

    // Export check on Free -> 403 PRO_REQUIRED
    const expFreeRes = await app.request(
      `http://localhost/api/garden-beds/${bed1.item.id}/export-check`,
      {
        method: "POST",
        headers: authHeaders(userFree.token),
        body: JSON.stringify({}),
      },
      env,
    );
    expect(expFreeRes.status).toBe(403);

    // Cross-user isolation: userPro cannot read, patch, or delete userFree's bed
    const crossGet = await app.request(
      `http://localhost/api/garden-beds/${bed1.item.id}`,
      { method: "GET", headers: authHeaders(userPro.token) },
      env,
    );
    expect(crossGet.status).toBe(404);

    const crossPatch = await app.request(
      `http://localhost/api/garden-beds/${bed1.item.id}`,
      {
        method: "PATCH",
        headers: authHeaders(userPro.token),
        body: JSON.stringify({ name: "Hijacked" }),
      },
      env,
    );
    expect(crossPatch.status).toBe(404);

    const crossDel = await app.request(
      `http://localhost/api/garden-beds/${bed1.item.id}`,
      { method: "DELETE", headers: authHeaders(userPro.token) },
      env,
    );
    expect(crossDel.status).toBe(404);

    // Pro user creates & duplicates bed -> 201
    const proBedRes = await app.request(
      "http://localhost/api/garden-beds",
      {
        method: "POST",
        headers: authHeaders(userPro.token),
        body: JSON.stringify({
          name: "Pro Bed",
          width: 4,
          length: 12,
          unit: "ft",
          layoutData: validLayout,
        }),
      },
      env,
    );
    expect(proBedRes.status).toBe(201);
    const proBed = (await proBedRes.json()) as { item: { id: string } };

    const dupProRes = await app.request(
      `http://localhost/api/garden-beds/${proBed.item.id}/duplicate`,
      {
        method: "POST",
        headers: authHeaders(userPro.token),
        body: JSON.stringify({}),
      },
      env,
    );
    expect(dupProRes.status).toBe(201);
    const dupPro = (await dupProRes.json()) as { item: { name: string } };
    expect(dupPro.item.name).toBe("Pro Bed (Copy)");

    // Export check on Pro -> 200
    const expProRes = await app.request(
      `http://localhost/api/garden-beds/${proBed.item.id}/export-check`,
      {
        method: "POST",
        headers: authHeaders(userPro.token),
        body: JSON.stringify({}),
      },
      env,
    );
    expect(expProRes.status).toBe(200);
  });
});
