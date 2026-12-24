import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { requireApiAuth } from "../middleware/session";
import { listInventory, speciesKey, toShopMatch, type ShopMatch } from "../lib/shop-inventory";
import { getCareIndex } from "../lib/identify-enrichment";
import { buildCareCalendarEvents, type CareSnapshot } from "../lib/care-calendar";

export const myPlantsRoutes = new Hono<AppEnv>();

interface SavedPlantExt {
  id: string;
  plant_id: string;
  common_name: string;
  latin_name: string | null;
  category: string;
  nickname: string | null;
  notes: string | null;
  site_name: string | null;
  site_type: string | null;
  light: string | null;
  planting: string | null;
  planted_at: string | null;
  last_watered_at: string | null;
  photo_r2_key: string | null;
  created_at: string;
  updated_at: string;
}

interface CustomTaskRow {
  id: string;
  spot_name: string | null;
  saved_plant_id: string | null;
  title: string;
  due_at: string;
  repeat_days: number;
  done_at: string | null;
}

function computeNextWaterDate(plant: SavedPlantExt, rainMm = 0, maxTempC = 18): {
  nextWaterDate: string;
  intervalDays: number;
  weatherNote: string | null;
} {
  let days = plant.planting === "pot" ? 5 : 10;
  if (plant.light === "full_sun") days = Math.max(3, days - 2);
  if (plant.light === "shade") days += 3;
  if (plant.planted_at) {
    const ageDays = (Date.now() - Date.parse(plant.planted_at)) / 86_400_000;
    if (Number.isFinite(ageDays) && ageDays < 120) {
      days = Math.min(days, 7); // newly planted: weekly first summer
    }
  }
  let weatherNote: string | null = null;
  if (plant.site_type !== "indoor") {
    if (rainMm >= 10) {
      days += 3;
      weatherNote = "Delayed 3 days for rain";
    } else if (maxTempC >= 28) {
      days = Math.max(2, days - 2);
      weatherNote = "Moved up for warm weather";
    }
  }
  const baseMs = plant.last_watered_at ? Date.parse(plant.last_watered_at) : Date.now();
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  const next = new Date(safeBase + days * 86_400_000);
  return {
    nextWaterDate: next.toISOString().slice(0, 10),
    intervalDays: days,
    weatherNote,
  };
}

function computeCompleteness(p: SavedPlantExt): number {
  const fields = [p.site_name, p.light, p.planting, p.planted_at, p.last_watered_at];
  const filled = fields.filter((f) => Boolean(f && String(f).trim())).length;
  return Math.round((filled / fields.length) * 100);
}

async function fetchSurreyWeather(): Promise<{ tempC: number; rainMm: number; label: string }> {
  try {
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=49.1913&longitude=-122.849&daily=temperature_2m_max,precipitation_sum&forecast_days=2&timezone=America%2FVancouver";
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error("weather");
    const j = (await res.json()) as {
      daily?: { temperature_2m_max?: number[]; precipitation_sum?: number[] };
    };
    const tempC = Number(j.daily?.temperature_2m_max?.[0] ?? 16);
    const rainMm = Number(j.daily?.precipitation_sum?.[0] ?? 0);
    return { tempC, rainMm, label: "Surrey, BC" };
  } catch {
    return { tempC: 16, rainMm: 0, label: "Surrey, BC" };
  }
}

// GET /api/my-plants — grouped spots, plants with weather-adjusted tasks, custom tasks, in-stock recommendations
myPlantsRoutes.get("/api/my-plants", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  const [plantsRes, tasksRes, userRow, weather, invRows, careIdx] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, plant_id, common_name, latin_name, category, nickname, notes,
              site_name, site_type, light, planting, planted_at, last_watered_at,
              photo_r2_key, created_at, updated_at
       FROM saved_plants WHERE user_id = ? ORDER BY updated_at DESC`,
    )
      .bind(user.id)
      .all<SavedPlantExt>(),
    c.env.DB.prepare(
      `SELECT id, spot_name, saved_plant_id, title, due_at, repeat_days, done_at
       FROM custom_care_tasks WHERE user_id = ? AND done_at IS NULL ORDER BY due_at ASC LIMIT 50`,
    )
      .bind(user.id)
      .all<CustomTaskRow>(),
    c.env.DB.prepare("SELECT weather_location FROM users WHERE id = ? LIMIT 1")
      .bind(user.id)
      .first<{ weather_location: string | null }>(),
    fetchSurreyWeather(),
    listInventory(c.env.DB).catch(() => []),
    getCareIndex(c.env, c.req.url).catch(() => ({} as Record<string, CareSnapshot>)),
  ]);

  const plants = (plantsRes.results ?? []).map((p) => {
    const sched = computeNextWaterDate(p, weather.rainMm, weather.tempC);
    const care = p.latin_name ? careIdx[speciesKey(p.latin_name)] ?? null : null;
    const cal = buildCareCalendarEvents({
      commonName: p.nickname || p.common_name,
      scientificName: p.latin_name || undefined,
      care,
    });
    return {
      ...p,
      spotName: p.site_name || "My Garden",
      completeness: computeCompleteness(p),
      nextWaterDate: sched.nextWaterDate,
      intervalDays: sched.intervalDays,
      weatherNote: sched.weatherNote,
      care: care
        ? {
            slug: care.slug,
            light: care.light,
            moisture: care.moisture,
            bloom: care.bloom,
            isBcNative: Boolean(care.isBcNative),
          }
        : null,
      profileUrl: care?.slug
        ? `/plants.html?plant=${encodeURIComponent(care.slug)}`
        : `/plants.html?q=${encodeURIComponent(p.latin_name || p.common_name)}`,
      googleWaterUrl: cal[0]?.googleUrl || null,
    };
  });

  const spotsMap = new Map<string, { name: string; siteType: string; light: string; plantCount: number }>();
  for (const p of plants) {
    const key = p.spotName;
    const prev = spotsMap.get(key);
    if (prev) {
      prev.plantCount += 1;
    } else {
      spotsMap.set(key, {
        name: key,
        siteType: p.site_type || "outdoor",
        light: p.light || "part_sun",
        plantCount: 1,
      });
    }
  }

  const inStockShop: ShopMatch[] = invRows
    .filter((r) => r.available_qty > 0)
    .slice(0, 6)
    .map(toShopMatch);

  return c.json({
    ok: true,
    weather: { ...weather, label: userRow?.weather_location || weather.label },
    spots: Array.from(spotsMap.values()),
    plants,
    customTasks: tasksRes.results ?? [],
    recommendedShop: inStockShop,
  });
});

// PATCH /api/saved-plants/:id — update setup details (spot, light, pot/ground, dates, nickname)
myPlantsRoutes.patch("/api/saved-plants/:id", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  const id = c.req.param("id");
  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const s = (k: string, max = 80) =>
    body[k] !== undefined ? String(body[k] ?? "").trim().slice(0, max) || null : undefined;

  const updates: string[] = [];
  const binds: unknown[] = [];
  const map: Array<[string, string | null | undefined]> = [
    ["site_name", s("siteName", 80)],
    ["site_type", s("siteType", 20)],
    ["light", s("light", 30)],
    ["planting", s("planting", 20)],
    ["planted_at", s("plantedAt", 30)],
    ["last_watered_at", s("lastWateredAt", 30)],
    ["nickname", s("nickname", 80)],
    ["notes", s("notes", 500)],
  ];
  for (const [col, val] of map) {
    if (val !== undefined) {
      updates.push(`${col} = ?`);
      binds.push(val);
    }
  }
  if (!updates.length) return c.json({ error: "No fields to update." }, 400);
  updates.push("updated_at = datetime('now')");
  binds.push(id, user.id);

  const res = await c.env.DB.prepare(
    `UPDATE saved_plants SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`,
  )
    .bind(...binds)
    .run();
  if (!res.meta.changes) return c.json({ error: "Plant not found." }, 404);
  return c.json({ ok: true, id });
});

// POST /api/saved-plants/:id/care — mark watered / snoozed / pruned
myPlantsRoutes.post("/api/saved-plants/:id/care", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  const id = c.req.param("id");
  let body: { task?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const task = String(body.task || "water").trim().slice(0, 30);
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    "INSERT INTO plant_care_log (id, user_id, saved_plant_id, task, done_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), user.id, id, task, nowIso)
    .run();

  if (task === "water") {
    await c.env.DB.prepare(
      "UPDATE saved_plants SET last_watered_at = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    )
      .bind(nowIso.slice(0, 10), nowIso, id, user.id)
      .run();
  }
  return c.json({ ok: true, id, task, doneAt: nowIso });
});

// POST /api/my-plants/tasks — create a custom care task
myPlantsRoutes.post("/api/my-plants/tasks", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  let body: { title?: string; dueAt?: string; spotName?: string; savedPlantId?: string; repeatDays?: number };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const title = String(body.title || "").trim().slice(0, 140);
  const dueAt = String(body.dueAt || new Date().toISOString().slice(0, 10)).trim().slice(0, 30);
  if (!title) return c.json({ error: "Task title is required." }, 400);
  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO custom_care_tasks (id, user_id, spot_name, saved_plant_id, title, due_at, repeat_days)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      user.id,
      body.spotName ? String(body.spotName).trim().slice(0, 80) : null,
      body.savedPlantId ? String(body.savedPlantId).trim().slice(0, 80) : null,
      title,
      dueAt,
      Math.max(0, Math.min(365, Math.floor(Number(body.repeatDays) || 0))),
    )
    .run();
  return c.json({ ok: true, id, title, dueAt }, 201);
});

// PATCH /api/my-plants/tasks/:id — mark custom task done
myPlantsRoutes.patch("/api/my-plants/tasks/:id", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  const id = c.req.param("id");
  await c.env.DB.prepare(
    "UPDATE custom_care_tasks SET done_at = datetime('now') WHERE id = ? AND user_id = ?",
  )
    .bind(id, user.id)
    .run();
  return c.json({ ok: true, id });
});

// PATCH /api/my-plants/location — update user's town/postal code for weather
myPlantsRoutes.patch("/api/my-plants/location", requireApiAuth, async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user")!;
  let body: { location?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const loc = String(body.location || "").trim().slice(0, 80) || null;
  await c.env.DB.prepare("UPDATE users SET weather_location = ? WHERE id = ?")
    .bind(loc, user.id)
    .run();
  return c.json({ ok: true, location: loc || "Surrey, BC" });
});
