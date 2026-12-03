import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { checkUsageLimit, getUserEntitlements } from "../lib/entitlements";
import { requireApiAuth } from "../middleware/session";

export type SavedPlantDbRow = {
  id: string;
  user_id: string;
  plant_id: string;
  common_name: string;
  latin_name: string | null;
  category: string;
  nickname: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SavedPlantApiItem = {
  id: string;
  plantId: string;
  commonName: string;
  latinName: string | null;
  category: "native" | "garden";
  nickname: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toSavedPlantApi(row: SavedPlantDbRow): SavedPlantApiItem {
  return {
    id: row.id,
    plantId: row.plant_id,
    commonName: row.common_name,
    latinName: row.latin_name,
    category: row.category === "native" ? "native" : "garden",
    nickname: row.nickname,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function cleanText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function normalizePlantKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
}

export const savedPlantsRoutes = new Hono<AppEnv>();

savedPlantsRoutes.get("/api/saved-plants", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const [rowsResult, entitlements] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, user_id, plant_id, common_name, latin_name, category, nickname, notes, created_at, updated_at
       FROM saved_plants
       WHERE user_id = ?
       ORDER BY updated_at DESC`,
    )
      .bind(user.id)
      .all<SavedPlantDbRow>(),
    getUserEntitlements(c.env.DB, user.id),
  ]);

  const items = (rowsResult.results ?? []).map(toSavedPlantApi);
  const limit = entitlements.entitlements.maxSavedPlants;

  return c.json({
    items,
    usage: {
      currentCount: items.length,
      limit: Number.isFinite(limit) ? limit : null,
      effectivePlanId: entitlements.effectivePlanId,
    },
  });
});

savedPlantsRoutes.post("/api/saved-plants", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const commonName = cleanText(body.commonName ?? body.common_name, 160);
  const latinName = cleanText(body.latinName ?? body.latin_name, 160);
  const rawPlantId = cleanText(
    body.plantId ?? body.plant_id ?? body.slug ?? commonName ?? latinName,
    160,
  );
  if (!rawPlantId || !commonName) {
    return c.json({ error: "plantId and commonName are required" }, 400);
  }

  const plantId = normalizePlantKey(rawPlantId);
  if (!plantId) {
    return c.json({ error: "Invalid plantId" }, 400);
  }

  const rawCategory = cleanText(body.category, 24)?.toLowerCase();
  const category: "native" | "garden" =
    rawCategory === "native" ? "native" : "garden";
  const nickname = cleanText(body.nickname, 120);
  const notes = cleanText(body.notes, 2000);
  const nowIso = new Date().toISOString();

  // Check if already saved for this user (idempotent upsert does not consume extra quota)
  const existing = await c.env.DB.prepare(
    `SELECT id, user_id, plant_id, common_name, latin_name, category, nickname, notes, created_at, updated_at
     FROM saved_plants
     WHERE user_id = ? AND plant_id = ?
     LIMIT 1`,
  )
    .bind(user.id, plantId)
    .first<SavedPlantDbRow>();

  if (existing) {
    const nextLatin = latinName ?? existing.latin_name;
    const nextNickname =
      body.nickname !== undefined ? nickname : existing.nickname;
    const nextNotes = body.notes !== undefined ? notes : existing.notes;
    await c.env.DB.prepare(
      `UPDATE saved_plants
       SET common_name = ?, latin_name = ?, category = ?, nickname = ?, notes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    )
      .bind(
        commonName,
        nextLatin,
        category,
        nextNickname,
        nextNotes,
        nowIso,
        existing.id,
        user.id,
      )
      .run();

    const updated: SavedPlantDbRow = {
      ...existing,
      common_name: commonName,
      latin_name: nextLatin,
      category,
      nickname: nextNickname,
      notes: nextNotes,
      updated_at: nowIso,
    };
    return c.json({ item: toSavedPlantApi(updated), existed: true }, 200);
  }

  // Enforce usage limit before inserting a new saved plant
  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count FROM saved_plants WHERE user_id = ?`,
  )
    .bind(user.id)
    .first<{ count: number | string }>();
  const currentCount = Number(countRow?.count ?? 0);
  const limitCheck = await checkUsageLimit(
    c.env.DB,
    user.id,
    "savedPlants",
    currentCount,
  );

  if (!limitCheck.allowed) {
    return c.json(
      {
        code: "LIMIT_REACHED",
        resource: "savedPlants",
        currentCount: limitCheck.currentCount,
        limit: limitCheck.limit,
        upgradeUrl: "/pricing",
        error: `Free plan limit reached (${limitCheck.limit} saved plants). Upgrade to Plant Project Pro for unlimited saved plants.`,
      },
      402,
    );
  }

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO saved_plants (
       id, user_id, plant_id, common_name, latin_name, category, nickname, notes, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      user.id,
      plantId,
      commonName,
      latinName,
      category,
      nickname,
      notes,
      nowIso,
      nowIso,
    )
    .run();

  const created: SavedPlantDbRow = {
    id,
    user_id: user.id,
    plant_id: plantId,
    common_name: commonName,
    latin_name: latinName,
    category,
    nickname,
    notes,
    created_at: nowIso,
    updated_at: nowIso,
  };

  return c.json({ item: toSavedPlantApi(created), existed: false }, 201);
});

savedPlantsRoutes.patch("/api/saved-plants/:id", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const id = c.req.param("id");
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const existing = await c.env.DB.prepare(
    `SELECT id, user_id, plant_id, common_name, latin_name, category, nickname, notes, created_at, updated_at
     FROM saved_plants
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(id, user.id)
    .first<SavedPlantDbRow>();

  if (!existing) {
    return c.json({ error: "Saved plant not found" }, 404);
  }

  const nextNickname =
    body.nickname !== undefined
      ? cleanText(body.nickname, 120)
      : existing.nickname;
  const nextNotes =
    body.notes !== undefined ? cleanText(body.notes, 2000) : existing.notes;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE saved_plants
     SET nickname = ?, notes = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
  )
    .bind(nextNickname, nextNotes, nowIso, existing.id, user.id)
    .run();

  const updated: SavedPlantDbRow = {
    ...existing,
    nickname: nextNickname,
    notes: nextNotes,
    updated_at: nowIso,
  };

  return c.json({ item: toSavedPlantApi(updated) }, 200);
});

savedPlantsRoutes.delete("/api/saved-plants/:id", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const idOrPlantId = c.req.param("id");
  const existing = await c.env.DB.prepare(
    `SELECT id FROM saved_plants WHERE user_id = ? AND (id = ? OR plant_id = ?) LIMIT 1`,
  )
    .bind(user.id, idOrPlantId, normalizePlantKey(idOrPlantId))
    .first<{ id: string }>();

  if (!existing) {
    return c.json({ error: "Saved plant not found" }, 404);
  }

  await c.env.DB.prepare(
    `DELETE FROM saved_plants WHERE id = ? AND user_id = ?`,
  )
    .bind(existing.id, user.id)
    .run();

  return c.json({ deleted: true, id: existing.id }, 200);
});
