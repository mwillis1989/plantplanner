import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import {
  checkUsageLimit,
  EntitlementError,
  getUserEntitlements,
  requireFeature,
} from "../lib/entitlements";
import { requireApiAuth } from "../middleware/session";

export type GardenBedDbRow = {
  id: string;
  user_id: string;
  name: string;
  width: number;
  length: number;
  unit: string;
  layout_data: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type GardenBedApiItem = {
  id: string;
  name: string;
  width: number;
  length: number;
  unit: "ft" | "m" | "in";
  layoutData: Record<string, unknown>;
  plantCount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

function normalizeUnit(value: unknown): "ft" | "m" | "in" {
  if (value === "m" || value === "in" || value === "ft") return value;
  return "ft";
}

function parseLayoutJson(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  return {};
}

export function countPlantsInLayout(layout: Record<string, unknown>): number {
  let count = 0;
  const seasons = layout.seasons;
  if (seasons && typeof seasons === "object" && !Array.isArray(seasons)) {
    const activeSeason = String(layout.activeSeason ?? "");
    const seasonObj =
      (seasons as Record<string, unknown>)[activeSeason] ??
      Object.values(seasons as Record<string, unknown>)[0];
    if (seasonObj && typeof seasonObj === "object") {
      const plantings = (seasonObj as Record<string, unknown>).plantings;
      if (Array.isArray(plantings)) {
        count = plantings.length;
      }
    }
  }
  if (count === 0 && Array.isArray(layout.plantings)) {
    count = layout.plantings.length;
  }
  return count;
}

export function toGardenBedApi(row: GardenBedDbRow): GardenBedApiItem {
  const layoutData = parseLayoutJson(row.layout_data);
  return {
    id: row.id,
    name: row.name,
    width: Number(row.width) || 4,
    length: Number(row.length) || 8,
    unit: normalizeUnit(row.unit),
    layoutData,
    plantCount: countPlantsInLayout(layoutData),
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

function normalizePositiveNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > 500) return fallback;
  return Math.round(num * 100) / 100;
}

function serializeLayoutInput(value: unknown): string | null {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return JSON.stringify(parsed);
      }
      return null;
    } catch {
      return null;
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }
  return null;
}

export const gardenBedsRoutes = new Hono<AppEnv>();

gardenBedsRoutes.get("/api/garden-beds", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const [rowsResult, entitlements] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
       FROM garden_bed_designs
       WHERE user_id = ?
       ORDER BY updated_at DESC`,
    )
      .bind(user.id)
      .all<GardenBedDbRow>(),
    getUserEntitlements(c.env.DB, user.id),
  ]);

  const items = (rowsResult.results ?? []).map(toGardenBedApi);
  const limit = entitlements.entitlements.maxSavedGardenBeds;

  return c.json({
    items,
    usage: {
      currentCount: items.length,
      limit: Number.isFinite(limit) ? limit : null,
      effectivePlanId: entitlements.effectivePlanId,
    },
  });
});

gardenBedsRoutes.post("/api/garden-beds", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const name = cleanText(body.name, 140) ?? "Untitled Garden Bed";
  const layoutJson = serializeLayoutInput(
    body.layoutData ?? body.layout_data ?? body.state ?? {},
  );
  if (!layoutJson) {
    return c.json({ error: "layoutData must be a valid JSON object" }, 400);
  }
  if (layoutJson.length > 500_000) {
    return c.json({ error: "layoutData exceeds maximum size" }, 413);
  }

  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count FROM garden_bed_designs WHERE user_id = ?`,
  )
    .bind(user.id)
    .first<{ count: number | string }>();
  const currentCount = Number(countRow?.count ?? 0);
  const limitCheck = await checkUsageLimit(
    c.env.DB,
    user.id,
    "savedGardenBeds",
    currentCount,
  );

  if (!limitCheck.allowed) {
    return c.json(
      {
        code: "LIMIT_REACHED",
        resource: "savedGardenBeds",
        currentCount: limitCheck.currentCount,
        limit: limitCheck.limit,
        upgradeUrl: "/pricing",
        error: `Free plan limit reached (${limitCheck.limit} saved garden beds). Upgrade to Plant Project Pro for unlimited garden bed designs.`,
      },
      402,
    );
  }

  const width = normalizePositiveNumber(body.width, 4);
  const length = normalizePositiveNumber(body.length, 8);
  const unit = normalizeUnit(body.unit);
  const notes = cleanText(body.notes, 2000);
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO garden_bed_designs (
       id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      user.id,
      name,
      width,
      length,
      unit,
      layoutJson,
      notes,
      nowIso,
      nowIso,
    )
    .run();

  const created: GardenBedDbRow = {
    id,
    user_id: user.id,
    name,
    width,
    length,
    unit,
    layout_data: layoutJson,
    notes,
    created_at: nowIso,
    updated_at: nowIso,
  };

  return c.json({ item: toGardenBedApi(created) }, 201);
});

gardenBedsRoutes.get("/api/garden-beds/:id", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    `SELECT id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
     FROM garden_bed_designs
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(id, user.id)
    .first<GardenBedDbRow>();

  if (!row) {
    return c.json({ error: "Garden bed design not found" }, 404);
  }

  return c.json({ item: toGardenBedApi(row) }, 200);
});

gardenBedsRoutes.patch("/api/garden-beds/:id", requireApiAuth, async (c) => {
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
    `SELECT id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
     FROM garden_bed_designs
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
  )
    .bind(id, user.id)
    .first<GardenBedDbRow>();

  if (!existing) {
    return c.json({ error: "Garden bed design not found" }, 404);
  }

  const nextName =
    body.name !== undefined
      ? (cleanText(body.name, 140) ?? existing.name)
      : existing.name;
  const nextWidth =
    body.width !== undefined
      ? normalizePositiveNumber(body.width, existing.width)
      : existing.width;
  const nextLength =
    body.length !== undefined
      ? normalizePositiveNumber(body.length, existing.length)
      : existing.length;
  const nextUnit =
    body.unit !== undefined
      ? normalizeUnit(body.unit)
      : normalizeUnit(existing.unit);
  const nextNotes =
    body.notes !== undefined ? cleanText(body.notes, 2000) : existing.notes;

  let nextLayout = existing.layout_data;
  if (
    body.layoutData !== undefined ||
    body.layout_data !== undefined ||
    body.state !== undefined
  ) {
    const serialized = serializeLayoutInput(
      body.layoutData ?? body.layout_data ?? body.state,
    );
    if (!serialized) {
      return c.json({ error: "layoutData must be a valid JSON object" }, 400);
    }
    if (serialized.length > 500_000) {
      return c.json({ error: "layoutData exceeds maximum size" }, 413);
    }
    nextLayout = serialized;
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE garden_bed_designs
     SET name = ?, width = ?, length = ?, unit = ?, layout_data = ?, notes = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
  )
    .bind(
      nextName,
      nextWidth,
      nextLength,
      nextUnit,
      nextLayout,
      nextNotes,
      nowIso,
      existing.id,
      user.id,
    )
    .run();

  const updated: GardenBedDbRow = {
    ...existing,
    name: nextName,
    width: nextWidth,
    length: nextLength,
    unit: nextUnit,
    layout_data: nextLayout,
    notes: nextNotes,
    updated_at: nowIso,
  };

  return c.json({ item: toGardenBedApi(updated) }, 200);
});

gardenBedsRoutes.delete("/api/garden-beds/:id", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Unauthorized" }, 401);

  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    `SELECT id FROM garden_bed_designs WHERE id = ? AND user_id = ? LIMIT 1`,
  )
    .bind(id, user.id)
    .first<{ id: string }>();

  if (!existing) {
    return c.json({ error: "Garden bed design not found" }, 404);
  }

  await c.env.DB.prepare(
    `DELETE FROM garden_bed_designs WHERE id = ? AND user_id = ?`,
  )
    .bind(existing.id, user.id)
    .run();

  return c.json({ deleted: true, id: existing.id }, 200);
});

gardenBedsRoutes.post(
  "/api/garden-beds/:id/duplicate",
  requireApiAuth,
  async (c) => {
    c.header("Cache-Control", "no-store");
    const user = c.get("user");
    if (!user) return c.json({ error: "Unauthorized" }, 401);

    try {
      await requireFeature(c.env.DB, user.id, "canDuplicateGardenBeds");
    } catch (err) {
      if (err instanceof EntitlementError) {
        return c.json(
          {
            code: err.code,
            featureKey: err.featureKey,
            upgradeUrl: "/pricing",
            error:
              "Duplicating garden bed designs is a Plant Project Pro feature. Upgrade to duplicate and iterate on your layouts.",
          },
          403,
        );
      }
      throw err;
    }

    const id = c.req.param("id");
    const src = await c.env.DB.prepare(
      `SELECT id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
       FROM garden_bed_designs
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
      .bind(id, user.id)
      .first<GardenBedDbRow>();

    if (!src) {
      return c.json({ error: "Garden bed design not found" }, 404);
    }

    const countRow = await c.env.DB.prepare(
      `SELECT COUNT(*) AS count FROM garden_bed_designs WHERE user_id = ?`,
    )
      .bind(user.id)
      .first<{ count: number | string }>();
    const currentCount = Number(countRow?.count ?? 0);
    const limitCheck = await checkUsageLimit(
      c.env.DB,
      user.id,
      "savedGardenBeds",
      currentCount,
    );
    if (!limitCheck.allowed) {
      return c.json(
        {
          code: "LIMIT_REACHED",
          resource: "savedGardenBeds",
          currentCount: limitCheck.currentCount,
          limit: limitCheck.limit,
          upgradeUrl: "/pricing",
          error: `Saved garden bed limit reached (${limitCheck.limit}).`,
        },
        402,
      );
    }

    let body: Record<string, unknown> = {};
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      // optional body
    }

    const newId = crypto.randomUUID();
    const copyName = cleanText(body.name, 140) ?? `${src.name} (Copy)`;
    const parsedLayout = parseLayoutJson(src.layout_data);
    parsedLayout.planId = newId;
    parsedLayout.planName = copyName;
    const copyLayoutJson = JSON.stringify(parsedLayout);
    const nowIso = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO garden_bed_designs (
         id, user_id, name, width, length, unit, layout_data, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        newId,
        user.id,
        copyName,
        src.width,
        src.length,
        src.unit,
        copyLayoutJson,
        src.notes,
        nowIso,
        nowIso,
      )
      .run();

    const created: GardenBedDbRow = {
      id: newId,
      user_id: user.id,
      name: copyName,
      width: src.width,
      length: src.length,
      unit: src.unit,
      layout_data: copyLayoutJson,
      notes: src.notes,
      created_at: nowIso,
      updated_at: nowIso,
    };

    return c.json({ item: toGardenBedApi(created) }, 201);
  },
);

gardenBedsRoutes.post(
  "/api/garden-beds/:id/export-check",
  requireApiAuth,
  async (c) => {
    c.header("Cache-Control", "no-store");
    const user = c.get("user");
    if (!user) return c.json({ error: "Unauthorized" }, 401);

    try {
      await requireFeature(c.env.DB, user.id, "canExportGardenPlan");
    } catch (err) {
      if (err instanceof EntitlementError) {
        return c.json(
          {
            code: err.code,
            featureKey: err.featureKey,
            upgradeUrl: "/pricing",
            error:
              "Exporting garden plans (CSV, JSON, ICS, SVG) is a Plant Project Pro feature.",
          },
          403,
        );
      }
      throw err;
    }

    return c.json({ allowed: true }, 200);
  },
);
