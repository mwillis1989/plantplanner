import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { getGreenhouseAccess, getEffectiveFeatures, startGreenhousePreview } from "../lib/entitlements";

const greenhouseRoutes = new Hono<AppEnv>();

greenhouseRoutes.use("/api/greenhouse/*", async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (
    (c.req.path === "/api/greenhouse/telemetry" && method === "POST") ||
    (c.req.path.startsWith("/api/greenhouse/shared/") && method === "GET")
  ) {
    await next();
    return;
  }
  const user = c.get("user");
  if (!user) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Authentication required" }, 401);
  }
  if (user.suspendedAt) {
    c.header("Cache-Control", "no-store");
    return c.json({ error: "Account suspended" }, 403);
  }
  await next();
});

function makeId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return prefix + "_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function makeSlug(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

greenhouseRoutes.post("/api/greenhouse/start-preview", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }

  const greenhouseAccess = await startGreenhousePreview(c.env, user);
  return c.json({ ok: true, greenhouseAccess }, 200);
});

// List signed-in user's saved greenhouse projects
greenhouseRoutes.get("/api/greenhouse/projects", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const access = await getGreenhouseAccess(c.env, user);
  if (!access?.allowed) return c.json({ error: "Greenhouse Designer access required" }, 403);

  const res = await c.env.DB.prepare(
    "SELECT id, name, share_slug AS shareSlug, is_public AS isPublic, created_at AS createdAt, updated_at AS updatedAt FROM greenhouse_projects WHERE user_id = ?1 ORDER BY updated_at DESC LIMIT 50"
  ).bind(user.id).all();

  return c.json({ ok: true, projects: res.results || [] }, 200);
});

// Fetch one project owned by signed-in user
greenhouseRoutes.get("/api/greenhouse/projects/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    "SELECT id, name, share_slug AS shareSlug, is_public AS isPublic, state_json AS stateJson, created_at AS createdAt, updated_at AS updatedAt FROM greenhouse_projects WHERE id = ?1 AND user_id = ?2 LIMIT 1"
  ).bind(id, user.id).first<{
    id: string;
    name: string;
    shareSlug: string | null;
    isPublic: number;
    stateJson: string;
    createdAt: number;
    updatedAt: number;
  }>();

  if (!row) return c.json({ error: "Project not found" }, 404);
  let state: unknown = null;
  try { state = JSON.parse(row.stateJson); } catch { state = null; }
  return c.json({
    ok: true,
    project: {
      id: row.id,
      name: row.name,
      shareSlug: row.shareSlug,
      isPublic: Boolean(row.isPublic),
      state,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }, 200);
});

// Create or update a greenhouse project
greenhouseRoutes.post("/api/greenhouse/projects", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const access = await getGreenhouseAccess(c.env, user);
  if (!access?.allowed) return c.json({ error: "Greenhouse Designer access required" }, 403);

  let body: { id?: string; name?: string; state?: unknown; isPublic?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const name = String(body.name || "Untitled Greenhouse").trim().slice(0, 80) || "Untitled Greenhouse";
  if (!body.state || typeof body.state !== "object") {
    return c.json({ error: "Missing greenhouse state" }, 400);
  }
  const stateJson = JSON.stringify(body.state);
  if (stateJson.length > 200_000) {
    return c.json({ error: "Project payload too large" }, 413);
  }

  const now = Math.floor(Date.now() / 1000);
  const wantPublic = Boolean(body.isPublic);

  if (body.id) {
    const existing = await c.env.DB.prepare(
      "SELECT id, share_slug AS shareSlug FROM greenhouse_projects WHERE id = ?1 AND user_id = ?2 LIMIT 1"
    ).bind(body.id, user.id).first<{ id: string; shareSlug: string | null }>();

    if (existing) {
      const slug = existing.shareSlug || (wantPublic ? makeSlug() : null);
      await c.env.DB.prepare(
        "UPDATE greenhouse_projects SET name = ?1, share_slug = ?2, is_public = ?3, state_json = ?4, updated_at = ?5 WHERE id = ?6 AND user_id = ?7"
      ).bind(name, slug, wantPublic ? 1 : 0, stateJson, now, existing.id, user.id).run();

      return c.json({
        ok: true,
        project: { id: existing.id, name, shareSlug: slug, isPublic: wantPublic, updatedAt: now },
      }, 200);
    }
  }

  const newId = makeId("ghp");
  const slug = wantPublic ? makeSlug() : null;
  await c.env.DB.prepare(
    "INSERT INTO greenhouse_projects (id, user_id, name, share_slug, is_public, state_json, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)"
  ).bind(newId, user.id, name, slug, wantPublic ? 1 : 0, stateJson, now, now).run();

  return c.json({
    ok: true,
    project: { id: newId, name, shareSlug: slug, isPublic: wantPublic, createdAt: now, updatedAt: now },
  }, 201);
});

// Rename or toggle public sharing for a greenhouse project
greenhouseRoutes.patch("/api/greenhouse/projects/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const id = c.req.param("id");
  const existing = await c.env.DB.prepare(
    "SELECT id, name, share_slug AS shareSlug, is_public AS isPublic FROM greenhouse_projects WHERE id = ?1 AND user_id = ?2 LIMIT 1"
  ).bind(id, user.id).first<{
    id: string;
    name: string;
    shareSlug: string | null;
    isPublic: number;
  }>();

  if (!existing) return c.json({ error: "Project not found" }, 404);

  let body: { name?: unknown; isPublic?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const nextName =
    typeof body.name === "string"
      ? body.name.trim().slice(0, 80) || existing.name
      : existing.name;
  const nextPublic =
    typeof body.isPublic === "boolean" ? body.isPublic : Boolean(existing.isPublic);
  const nextSlug = existing.shareSlug || (nextPublic ? makeSlug() : null);
  const now = Math.floor(Date.now() / 1000);

  await c.env.DB.prepare(
    "UPDATE greenhouse_projects SET name = ?1, share_slug = ?2, is_public = ?3, updated_at = ?4 WHERE id = ?5 AND user_id = ?6"
  ).bind(nextName, nextSlug, nextPublic ? 1 : 0, now, existing.id, user.id).run();

  return c.json({
    ok: true,
    project: {
      id: existing.id,
      name: nextName,
      shareSlug: nextSlug,
      isPublic: nextPublic,
      updatedAt: now,
    },
  }, 200);
});

// Delete a greenhouse project
greenhouseRoutes.delete("/api/greenhouse/projects/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const id = c.req.param("id");
  await c.env.DB.prepare(
    "DELETE FROM greenhouse_projects WHERE id = ?1 AND user_id = ?2"
  ).bind(id, user.id).run();

  return c.json({ ok: true, id }, 200);
});

// Public read-only shared greenhouse project
greenhouseRoutes.get("/api/greenhouse/shared/:slug", async (c) => {
  c.header("Cache-Control", "public, max-age=60");
  const slug = c.req.param("slug");
  const row = await c.env.DB.prepare(
    "SELECT name, state_json AS stateJson, updated_at AS updatedAt FROM greenhouse_projects WHERE share_slug = ?1 AND is_public = 1 LIMIT 1"
  ).bind(slug).first<{ name: string; stateJson: string; updatedAt: number }>();

  if (!row) return c.json({ error: "Shared greenhouse design not found" }, 404);
  let state: unknown = null;
  try { state = JSON.parse(row.stateJson); } catch { state = null; }
  return c.json({
    ok: true,
    project: { name: row.name, state, updatedAt: row.updatedAt },
  }, 200);
});

// ---------------------------------------------------------------------------
// Live Sensors, Govee Cloud API Sync & Universal Telemetry Webhook
// ---------------------------------------------------------------------------

function makeWebhookToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return "wcpp_gh_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function maskKey(key: string | null): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (trimmed.length <= 4) return "••••";
  return "••••" + trimmed.slice(-4);
}

function toFiniteOrNull(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

async function ensureSensorConfig(
  db: D1Database,
  userId: string
): Promise<{ goveeApiKey: string | null; webhookToken: string }> {
  const existing = await db.prepare(
    "SELECT govee_api_key AS goveeApiKey, webhook_token AS webhookToken FROM greenhouse_sensor_configs WHERE user_id = ?1 LIMIT 1"
  ).bind(userId).first<{ goveeApiKey: string | null; webhookToken: string }>();

  if (existing) return existing;

  const token = makeWebhookToken();
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(
    "INSERT INTO greenhouse_sensor_configs (user_id, govee_api_key, webhook_token, updated_at) VALUES (?1, NULL, ?2, ?3)"
  ).bind(userId, token, now).run();
  return { goveeApiKey: null, webhookToken: token };
}

async function listRecentTelemetry(db: D1Database, userId: string, limit = 25) {
  const res = await db.prepare(
    "SELECT id, source, device_name AS deviceName, device_model AS deviceModel, temp_c AS tempC, rh_pct AS rhPct, co2_ppm AS co2Ppm, par_ppfd AS parPpfd, ec_ms AS ecMs, ph, power_state AS powerState, recorded_at AS recordedAt FROM greenhouse_telemetry WHERE user_id = ?1 ORDER BY recorded_at DESC LIMIT ?2"
  ).bind(userId, limit).all();
  return res.results || [];
}

async function pruneOldTelemetry(db: D1Database, userId: string, historyDays?: number) {
  if (historyDays && historyDays > 0) {
    const cutoff = Math.floor(Date.now() / 1000) - Math.floor(historyDays) * 86400;
    await db.prepare("DELETE FROM greenhouse_telemetry WHERE user_id = ?1 AND recorded_at < ?2").bind(userId, cutoff).run();
  }
  await db.prepare(
    "DELETE FROM greenhouse_telemetry WHERE user_id = ?1 AND id NOT IN (SELECT id FROM greenhouse_telemetry WHERE user_id = ?1 ORDER BY recorded_at DESC LIMIT 200)"
  ).bind(userId).run();
}

// Get user's sensor config + recent telemetry readings
greenhouseRoutes.get("/api/greenhouse/sensors/config", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const cfg = await ensureSensorConfig(c.env.DB, user.id);
  const readings = await listRecentTelemetry(c.env.DB, user.id, 25);

  return c.json({
    ok: true,
    hasGoveeKey: Boolean(cfg.goveeApiKey),
    goveeKeyHint: maskKey(cfg.goveeApiKey),
    webhookToken: cfg.webhookToken,
    webhookUrl: `https://www.plantproject.ca/api/greenhouse/telemetry?token=${cfg.webhookToken}`,
    readings,
  }, 200);
});

// Save/clear Govee API key or rotate webhook token
greenhouseRoutes.post("/api/greenhouse/sensors/config", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  let body: { goveeApiKey?: string | null; rotateWebhookToken?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const cfg = await ensureSensorConfig(c.env.DB, user.id);
  let nextKey = cfg.goveeApiKey;
  if (body.goveeApiKey !== undefined) {
    if (body.goveeApiKey === null || String(body.goveeApiKey).trim() === "") {
      nextKey = null;
    } else {
      const cleaned = String(body.goveeApiKey).trim();
      if (cleaned.length < 8 || cleaned.length > 128) {
        return c.json({ error: "Invalid Govee API key length" }, 400);
      }
      nextKey = cleaned;
    }
  }
  const nextToken = body.rotateWebhookToken ? makeWebhookToken() : cfg.webhookToken;
  const now = Math.floor(Date.now() / 1000);

  await c.env.DB.prepare(
    "UPDATE greenhouse_sensor_configs SET govee_api_key = ?1, webhook_token = ?2, updated_at = ?3 WHERE user_id = ?4"
  ).bind(nextKey, nextToken, now, user.id).run();

  return c.json({
    ok: true,
    hasGoveeKey: Boolean(nextKey),
    goveeKeyHint: maskKey(nextKey),
    webhookToken: nextToken,
    webhookUrl: `https://www.plantproject.ca/api/greenhouse/telemetry?token=${nextToken}`,
  }, 200);
});

// Parse Govee Open API v1 device state capabilities
function extractGoveeState(capabilities: Array<{ type?: string; instance?: string; state?: { value?: unknown } }>) {
  let tempC: number | null = null;
  let rhPct: number | null = null;
  let co2Ppm: number | null = null;
  let powerState: string | null = null;

  for (const cap of capabilities || []) {
    const inst = String(cap.instance || "");
    const instLower = inst.toLowerCase();
    const typeLower = String(cap.type || "").toLowerCase();
    const val = cap.state?.value;

    if ((inst === "sensorTemperature" || inst === "currentTemperature" || (instLower.includes("temperature") && !instLower.includes("target"))) && val !== undefined && val !== null) {
      let raw: number | null = null;
      if (typeof val === "number") raw = val;
      else if (typeof val === "object" && val) {
        const obj = val as Record<string, unknown>;
        if ("currentTemperature" in obj) raw = Number(obj.currentTemperature);
        else if ("temperature" in obj) raw = Number(obj.temperature);
        else if ("value" in obj) raw = Number(obj.value);
      }
      if (raw !== null && Number.isFinite(raw)) {
        // Govee sometimes reports °F (e.g. 72.5 or 7250) or °C (e.g. 22.5)
        if (Math.abs(raw) > 200) raw = raw / 100;
        // Convert Fahrenheit to Celsius if value looks like °F (> 45°F for greenhouse air)
        if (raw > 45) raw = ((raw - 32) * 5) / 9;
        tempC = toFiniteOrNull(raw, -40, 65);
      }
    }

    if ((inst === "sensorHumidity" || inst === "currentHumidity" || (instLower.includes("humidity") && !instLower.includes("target"))) && val !== undefined && val !== null) {
      let raw: number | null = null;
      if (typeof val === "number") raw = val;
      else if (typeof val === "object" && val) {
        const obj = val as Record<string, unknown>;
        if ("currentHumidity" in obj) raw = Number(obj.currentHumidity);
        else if ("humidity" in obj) raw = Number(obj.humidity);
        else if ("value" in obj) raw = Number(obj.value);
      }
      if (raw !== null && Number.isFinite(raw)) {
        if (raw > 100) raw = raw / 100;
        rhPct = toFiniteOrNull(raw, 0, 100);
      }
    }

    if ((/co2|carbondioxide|carbon_dioxide/.test(instLower) || typeLower.includes("co2")) && val !== undefined && val !== null) {
      let raw: number | null = null;
      if (typeof val === "number") raw = val;
      else if (typeof val === "string" && val.trim() !== "") raw = Number(val);
      else if (typeof val === "object" && val) {
        const obj = val as Record<string, unknown>;
        if ("currentCO2" in obj) raw = Number(obj.currentCO2);
        else if ("carbonDioxideConcentration" in obj) raw = Number(obj.carbonDioxideConcentration);
        else if ("co2" in obj) raw = Number(obj.co2);
        else if ("co2Ppm" in obj) raw = Number(obj.co2Ppm);
        else if ("value" in obj) raw = Number(obj.value);
      }
      if (raw !== null && Number.isFinite(raw)) {
        co2Ppm = toFiniteOrNull(raw, 200, 10000);
      }
    }

    if (inst === "powerSwitch" && (val === 0 || val === 1 || val === "0" || val === "1")) {
      powerState = Number(val) === 1 ? "on" : "off";
    }
  }

  return { tempC, rhPct, co2Ppm, powerState };
}

export type GoveeSyncResult = { ok: boolean; status?: number; error?: string; totalDevices: number; syncedCount: number };

// Core Govee sync (shared by the API route and the scheduled Cron trigger)
export async function runGoveeSync(
  env: AppEnv["Bindings"],
  userId: string,
  apiKey: string,
  onlyDevices: Set<string> | null = null,
  limits: { maxDevicesPerSync?: number; telemetryHistoryDays?: number } = {}
): Promise<GoveeSyncResult> {
  let devicesPayload: { data?: Array<{ sku: string; device: string; deviceName?: string; type?: string; capabilities?: Array<{ instance?: string }> }> };
  try {
    const res = await fetch("https://openapi.api.govee.com/router/api/v1/user/devices", {
      method: "GET",
      headers: { "Govee-API-Key": apiKey, "Content-Type": "application/json" },
    });
    if (!res.ok) return { ok: false, status: 502, error: `Govee API returned HTTP ${res.status}. Check your API key.`, totalDevices: 0, syncedCount: 0 };
    devicesPayload = await res.json();
  } catch {
    return { ok: false, status: 502, error: "Could not reach Govee Cloud API.", totalDevices: 0, syncedCount: 0 };
  }
  const rawDevices = Array.isArray(devicesPayload.data) ? devicesPayload.data : [];
  if (!rawDevices.length) return { ok: true, totalDevices: 0, syncedCount: 0 };

  // Prioritize climate/CO2/temp/humidity sensors first
  const isClimateDevice = (dev: { type?: string; capabilities?: Array<{ instance?: string }> }) => {
    const t = String(dev.type || "").toLowerCase();
    if (t.includes("thermometer") || t.includes("hygrometer") || t.includes("sensor") || t.includes("air") || t.includes("humidifier") || t.includes("heater")) return 1;
    const caps = Array.isArray(dev.capabilities) ? dev.capabilities : [];
    return caps.some((cp) => /temp|humid|co2|airquality/i.test(String(cp.instance || ""))) ? 1 : 0;
  };
  const pool = onlyDevices
    ? rawDevices.filter((d) => onlyDevices.has(String(d.deviceName || d.sku || "Govee Device").slice(0, 64)))
    : rawDevices;
  const candidates = [...pool].sort((a, b) => isClimateDevice(b) - isClimateDevice(a)).slice(0, Math.max(1, Math.min(24, Number(limits.maxDevicesPerSync) || 12)));
  const now = Math.floor(Date.now() / 1000);
  let syncedCount = 0;

  for (const dev of candidates) {
    try {
      const stateRes = await fetch("https://openapi.api.govee.com/router/api/v1/device/state", {
        method: "POST",
        headers: { "Govee-API-Key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: makeId("gv"), payload: { sku: dev.sku, device: dev.device } }),
      });
      if (!stateRes.ok) continue;
      const stateData = (await stateRes.json()) as {
        payload?: { capabilities?: Array<{ type?: string; instance?: string; state?: { value?: unknown } }> };
      };
      const parsed = extractGoveeState(stateData.payload?.capabilities || []);
      if (parsed.tempC === null && parsed.rhPct === null && parsed.co2Ppm === null && parsed.powerState === null) continue;
      await env.DB.prepare(
        "INSERT INTO greenhouse_telemetry (id, user_id, source, device_name, device_model, temp_c, rh_pct, co2_ppm, power_state, recorded_at, created_at) VALUES (?1, ?2, 'govee', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)"
      ).bind(
        makeId("tel"),
        userId,
        String(dev.deviceName || dev.sku || "Govee Device").slice(0, 64),
        String(dev.sku || "").slice(0, 32) || null,
        parsed.tempC,
        parsed.rhPct,
        parsed.co2Ppm,
        parsed.powerState,
        now,
        now
      ).run();
      syncedCount++;
    } catch {
      // Skip unreachable individual device
    }
  }
  if (syncedCount > 0) await pruneOldTelemetry(env.DB, userId, limits.telemetryHistoryDays);
  return { ok: true, totalDevices: rawDevices.length, syncedCount };
}

// Sync live devices & readings from Govee Open API v1
greenhouseRoutes.post("/api/greenhouse/sensors/govee/sync", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  const cfg = await ensureSensorConfig(c.env.DB, user.id);
  if (!cfg.goveeApiKey) {
    return c.json({ error: "Save your Govee API key first (Govee Home app → Settings → Apply for API Key)." }, 400);
  }
  // Optional targeted refresh: { devices: ["Raw Device Name", ...] } syncs only those (saves Govee quota)
  let onlyDevices: Set<string> | null = null;
  try {
    const body = (await c.req.json().catch(() => ({}))) as { devices?: unknown };
    if (Array.isArray(body.devices) && body.devices.length) {
      onlyDevices = new Set(body.devices.slice(0, 24).map((d) => String(d).slice(0, 64)));
    }
  } catch { /* no body */ }

  const feats = await getEffectiveFeatures(c.env, user);
  const result = await runGoveeSync(c.env, user.id, cfg.goveeApiKey, onlyDevices, { maxDevicesPerSync: Number(feats.maxDevicesPerSync), telemetryHistoryDays: Number(feats.telemetryHistoryDays) });
  if (!result.ok) return c.json({ error: result.error }, 502);
  const readings = await listRecentTelemetry(c.env.DB, user.id, 25);
  return c.json({
    ok: true,
    totalDevices: result.totalDevices,
    syncedCount: result.syncedCount,
    ...(result.totalDevices === 0 ? { message: "No Wi-Fi devices found on this Govee account." } : {}),
    readings,
  }, 200);
});

// Scheduled background sync (Cron every 15 min). Respects each paid user's chosen
// server interval (ui prefs `serverMin`: 0 = off, 15, 30, 60; default 30).
export async function runScheduledGoveeSync(env: AppEnv["Bindings"]): Promise<{ users: number; synced: number }> {
  const rows = await env.DB.prepare(
    "SELECT c.user_id AS userId, c.govee_api_key AS apiKey, c.ui_prefs_json AS prefs, u.role AS role, " +
    "(SELECT MAX(recorded_at) FROM greenhouse_telemetry t WHERE t.user_id = c.user_id AND t.source = 'govee') AS lastAt " +
    "FROM greenhouse_sensor_configs c JOIN users u ON u.id = c.user_id WHERE c.govee_api_key IS NOT NULL AND c.govee_api_key != '' LIMIT 200"
  ).all<{ userId: string; apiKey: string; prefs: string | null; role: string; lastAt: number | null }>();
  const now = Math.floor(Date.now() / 1000);
  let users = 0, synced = 0;
  for (const r of rows.results || []) {
    let serverMin = 30;
    try {
      const p = JSON.parse(r.prefs || "{}") as { serverMin?: unknown };
      if ([0, 15, 30, 60].includes(Number(p.serverMin))) serverMin = Number(p.serverMin);
    } catch { /* default */ }
    if (serverMin === 0) continue;
    const feats = await getEffectiveFeatures(env, { id: r.userId, role: r.role });
    if (!feats.backgroundSync) continue;
    serverMin = Math.max(serverMin, Number(feats.backgroundMinInterval) || 30);
    // 60s slack so a 15-min cron reliably fires a 15-min interval
    if (r.lastAt && now - r.lastAt < serverMin * 60 - 60) continue;
    const res = await runGoveeSync(env, r.userId, r.apiKey, null, { maxDevicesPerSync: Number(feats.maxDevicesPerSync), telemetryHistoryDays: Number(feats.telemetryHistoryDays) });
    users++;
    synced += res.syncedCount;
  }
  return { users, synced };
}

// Universal Telemetry Webhook (Home Assistant, IFTTT for DEWENWILS/Tuya/Dreo/Alexa, ESPHome, Shortcuts)
greenhouseRoutes.post("/api/greenhouse/telemetry", async (c) => {
  c.header("Cache-Control", "no-store");
  const authHeader = c.req.header("Authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const token = bearer || (c.req.header("X-Webhook-Token") || "").trim() || (c.req.query("token") || "").trim();

  if (!token) {
    return c.json({ error: "Missing webhook token (?token=..., X-Webhook-Token, or Authorization: Bearer)" }, 401);
  }

  const owner = await c.env.DB.prepare(
    "SELECT user_id AS userId FROM greenhouse_sensor_configs WHERE webhook_token = ?1 LIMIT 1"
  ).bind(token).first<{ userId: string }>();

  if (!owner) {
    return c.json({ error: "Invalid webhook token" }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const rawSource = String(body.source || "webhook").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "webhook";
  const deviceName = String(body.device || body.deviceName || body.name || "Smart Sensor").trim().slice(0, 64) || "Smart Sensor";
  const deviceModel = body.model ? String(body.model).trim().slice(0, 32) : null;

  let tempC = toFiniteOrNull(body.tempC ?? body.temp_c ?? body.temperature, -40, 65);
  if (tempC === null && body.tempF !== undefined) {
    const tf = toFiniteOrNull(body.tempF, -40, 150);
    if (tf !== null) tempC = Math.round((((tf - 32) * 5) / 9) * 100) / 100;
  }
  const rhPct = toFiniteOrNull(body.rh ?? body.rhPct ?? body.rh_pct ?? body.humidity, 0, 100);
  const co2Ppm = toFiniteOrNull(body.co2 ?? body.co2Ppm ?? body.co2_ppm, 200, 5000);
  const parPpfd = toFiniteOrNull(body.ppfd ?? body.par ?? body.parPpfd, 0, 3000);
  const ecMs = toFiniteOrNull(body.ec ?? body.ecMs, 0, 15);
  const ph = toFiniteOrNull(body.ph ?? body.pH, 0, 14);

  let powerState: string | null = null;
  const rawState = body.state ?? body.power ?? body.powerState;
  if (rawState !== undefined && rawState !== null && String(rawState).trim() !== "") {
    const s = String(rawState).trim().toLowerCase();
    if (s === "on" || s === "1" || s === "true") powerState = "on";
    else if (s === "off" || s === "0" || s === "false") powerState = "off";
    else powerState = s.slice(0, 16);
  }

  if (tempC === null && rhPct === null && co2Ppm === null && parPpfd === null && ecMs === null && ph === null && powerState === null) {
    return c.json({ error: "Provide at least one measurement (tempC, tempF, rh, co2, ppfd, ec, ph, or state)" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const id = makeId("tel");

  await c.env.DB.prepare(
    "INSERT INTO greenhouse_telemetry (id, user_id, source, device_name, device_model, temp_c, rh_pct, co2_ppm, par_ppfd, ec_ms, ph, power_state, recorded_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)"
  ).bind(
    id,
    owner.userId,
    rawSource,
    deviceName,
    deviceModel,
    tempC,
    rhPct,
    co2Ppm,
    parPpfd,
    ecMs,
    ph,
    powerState,
    now,
    now
  ).run();

  await pruneOldTelemetry(c.env.DB, owner.userId);

  return c.json({
    ok: true,
    reading: { id, source: rawSource, deviceName, deviceModel, tempC, rhPct, co2Ppm, parPpfd, ecMs, ph, powerState, recordedAt: now },
  }, 201);
});

// Delete a single telemetry reading or clear all
greenhouseRoutes.delete("/api/greenhouse/telemetry/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM greenhouse_telemetry WHERE id = ?1 AND user_id = ?2").bind(id, user.id).run();
  return c.json({ ok: true, id }, 200);
});

greenhouseRoutes.delete("/api/greenhouse/telemetry", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);
  await c.env.DB.prepare("DELETE FROM greenhouse_telemetry WHERE user_id = ?1").bind(user.id).run();
  return c.json({ ok: true }, 200);
});

// Toggle power on a Govee Wi-Fi smart plug / humidifier / heater / fan
greenhouseRoutes.post("/api/greenhouse/sensors/govee/control", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Authentication required" }, 401);

  let body: { sku?: string; deviceName?: string; on?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const sku = String(body.sku || "").trim();
  const deviceName = String(body.deviceName || "").trim();
  const turnOn = Boolean(body.on);
  if (!sku && !deviceName) {
    return c.json({ error: "Missing device sku or deviceName" }, 400);
  }

  const cfg = await ensureSensorConfig(c.env.DB, user.id);
  if (!cfg.goveeApiKey) {
    return c.json({ error: "Save your Govee API key first." }, 400);
  }

  let devicesPayload: { data?: Array<{ sku: string; device: string; deviceName?: string }> };
  try {
    const res = await fetch("https://openapi.api.govee.com/router/api/v1/user/devices", {
      method: "GET",
      headers: { "Govee-API-Key": cfg.goveeApiKey, "Content-Type": "application/json" },
    });
    if (!res.ok) return c.json({ error: `Govee API HTTP ${res.status}` }, 502);
    devicesPayload = await res.json();
  } catch {
    return c.json({ error: "Could not reach Govee Cloud API." }, 502);
  }

  const list = Array.isArray(devicesPayload.data) ? devicesPayload.data : [];
  const target = list.find(
    (d) => (sku && d.sku === sku && (!deviceName || d.deviceName === deviceName)) || (deviceName && d.deviceName === deviceName)
  );
  if (!target) {
    return c.json({ error: "Matching Govee device not found on your account." }, 404);
  }

  try {
    const ctrlRes = await fetch("https://openapi.api.govee.com/router/api/v1/device/control", {
      method: "POST",
      headers: { "Govee-API-Key": cfg.goveeApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: makeId("gvc"),
        payload: {
          sku: target.sku,
          device: target.device,
          capability: {
            type: "devices.capabilities.on_off",
            instance: "powerSwitch",
            value: turnOn ? 1 : 0,
          },
        },
      }),
    });
    if (!ctrlRes.ok) {
      return c.json({ error: `Govee control returned HTTP ${ctrlRes.status}` }, 502);
    }
  } catch {
    return c.json({ error: "Failed to send command to Govee Cloud API." }, 502);
  }

  const now = Math.floor(Date.now() / 1000);
  const powerState = turnOn ? "on" : "off";
  await c.env.DB.prepare(
    "INSERT INTO greenhouse_telemetry (id, user_id, source, device_name, device_model, power_state, recorded_at, created_at) VALUES (?1, ?2, 'govee', ?3, ?4, ?5, ?6, ?7)"
  ).bind(
    makeId("tel"),
    user.id,
    String(target.deviceName || target.sku).slice(0, 64),
    String(target.sku).slice(0, 32),
    powerState,
    now,
    now
  ).run();
  await pruneOldTelemetry(c.env.DB, user.id);

  return c.json({
    ok: true,
    deviceName: target.deviceName || target.sku,
    powerState,
    readings: await listRecentTelemetry(c.env.DB, user.id, 25),
  }, 200);
});

// ─── Device groups + floating Climate Zone (ADMIN / Pro / Lifetime) ──────────
const CLIMATE_SORTS = ["az", "za", "num", "new", "old", "custom"];
const RANGE_LIMITS: Record<string, [number, number]> = {
  tempMin: [-40, 60], tempMax: [-40, 60], rhMin: [0, 100], rhMax: [0, 100],
  co2Min: [0, 10000], co2Max: [0, 10000], vpdMin: [0, 5], vpdMax: [0, 5],
};

export type ClimateLimits = { maxGroups: number; deviceGroups: boolean; backgroundSync: boolean; backgroundMinInterval: number; liveAutoRefresh: boolean };

export function climateLimits(f: Record<string, unknown>): ClimateLimits {
  return {
    deviceGroups: Boolean(f.deviceGroups),
    maxGroups: f.deviceGroups ? Math.max(0, Number(f.maxDeviceGroups) || 0) : 0,
    backgroundSync: Boolean(f.backgroundSync),
    backgroundMinInterval: [15, 30, 60].includes(Number(f.backgroundMinInterval)) ? Number(f.backgroundMinInterval) : 30,
    liveAutoRefresh: Boolean(f.liveAutoRefresh),
  };
}

/** Floating Climate Zone panel access (plan feature `climatePanel`). */
export async function hasClimateAccess(env: AppEnv["Bindings"], user: { id: string; role: string }): Promise<boolean> {
  try {
    return Boolean((await getEffectiveFeatures(env, user)).climatePanel);
  } catch {
    return false;
  }
}

function cleanRanges(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, [lo, hi]] of Object.entries(RANGE_LIMITS)) {
    const v = (raw as Record<string, unknown>)[k];
    if (v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, Math.round(n * 100) / 100));
  }
  return out;
}

function cleanUiPrefs(raw: unknown, lim?: ClimateLimits): Record<string, unknown> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {
    unit: r.unit === "F" ? "F" : "C",
    sort: CLIMATE_SORTS.includes(String(r.sort)) ? String(r.sort) : "custom",
    chime: r.chime === true,
    snoozeUntil: Number.isFinite(Number(r.snoozeUntil)) ? Math.max(0, Math.floor(Number(r.snoozeUntil))) : 0,
    autoMin: [0, 5, 15, 30, 60].includes(Number(r.autoMin)) ? Number(r.autoMin) : 15,
    serverMin: [0, 15, 30, 60].includes(Number(r.serverMin)) ? Number(r.serverMin) : 30,
  };
  if (lim) {
    if (!lim.backgroundSync) out.serverMin = 0;
    else if (Number(out.serverMin) > 0) out.serverMin = Math.max(Number(out.serverMin), lim.backgroundMinInterval);
  }
  if (r.defaultRanges) out.defaultRanges = cleanRanges(r.defaultRanges);
  const pill = r.pill as Record<string, unknown> | undefined;
  if (pill && Number.isFinite(Number(pill.x)) && Number.isFinite(Number(pill.y))) {
    out.pill = { x: Math.max(0, Math.min(4000, Math.round(Number(pill.x)))), y: Math.max(0, Math.min(4000, Math.round(Number(pill.y)))) };
  }
  return out;
}

async function requireClimateUser(c: any) {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return { error: c.json({ error: "Authentication required" }, 401) };
  const features = await getEffectiveFeatures(c.env, user);
  if (!features.climatePanel && !features.deviceGroups) {
    return { error: c.json({ error: "The Climate Zone isn't included in your plan.", upgrade: true }, 403) };
  }
  return { user, features, limits: climateLimits(features) };
}

async function readJson(c: any): Promise<any> {
  try { return await c.req.json(); } catch { return null; }
}

greenhouseRoutes.get("/api/greenhouse/climate", async (c) => {
  const gate = await requireClimateUser(c);
  if (gate.error) return gate.error;
  const user = gate.user;
  const db = c.env.DB;
  await ensureSensorConfig(db, user.id);
  const now = Math.floor(Date.now() / 1000);

  const latestRes = await db.prepare(
    "SELECT t.source, t.device_name AS deviceName, t.device_model AS deviceModel, t.temp_c AS tempC, t.rh_pct AS rhPct, t.co2_ppm AS co2Ppm, t.power_state AS powerState, t.recorded_at AS recordedAt FROM greenhouse_telemetry t JOIN (SELECT device_name, MAX(recorded_at) AS m FROM greenhouse_telemetry WHERE user_id = ?1 GROUP BY device_name) x ON x.device_name = t.device_name AND x.m = t.recorded_at WHERE t.user_id = ?1 LIMIT 200"
  ).bind(user.id).all();
  const latest = (latestRes.results || []) as Array<Record<string, unknown>>;

  // Record first-seen timestamps for new devices (powers Newest / Oldest sorts)
  const keys = Array.from(new Set(latest.map((r) => String(r.deviceName || "Sensor").trim()))).slice(0, 200);
  if (keys.length) {
    await db.batch(keys.map((k) => db.prepare(
      "INSERT OR IGNORE INTO greenhouse_device_prefs (user_id, device_key, first_seen_at) VALUES (?1, ?2, ?3)"
    ).bind(user.id, k, now)));
  }

  const [groupsRes, devRes, cfgRow] = await Promise.all([
    db.prepare("SELECT id, name, sort_index AS sortIndex, collapsed, ranges_json AS rangesJson, created_at AS createdAt FROM greenhouse_device_groups WHERE user_id = ?1 ORDER BY sort_index ASC, created_at ASC LIMIT 20").bind(user.id).all(),
    db.prepare("SELECT device_key AS deviceKey, group_id AS groupId, alias, hidden, sort_index AS sortIndex, first_seen_at AS firstSeenAt FROM greenhouse_device_prefs WHERE user_id = ?1 LIMIT 500").bind(user.id).all(),
    db.prepare("SELECT ui_prefs_json AS uiPrefsJson FROM greenhouse_sensor_configs WHERE user_id = ?1 LIMIT 1").bind(user.id).first<{ uiPrefsJson: string }>(),
  ]);

  const groups = ((groupsRes.results || []) as Array<Record<string, unknown>>).map((g) => {
    let ranges = {};
    try { ranges = cleanRanges(JSON.parse(String(g.rangesJson || "{}"))); } catch { /* ignore */ }
    return { id: g.id, name: g.name, sortIndex: g.sortIndex, collapsed: Boolean(g.collapsed), ranges, createdAt: g.createdAt };
  });
  const devices = ((devRes.results || []) as Array<Record<string, unknown>>).map((d) => ({ ...d, hidden: Boolean(d.hidden) }));
  let prefs: Record<string, unknown> = cleanUiPrefs({});
  try { prefs = cleanUiPrefs(JSON.parse(cfgRow?.uiPrefsJson || "{}"), gate.limits); } catch { /* ignore */ }

  return c.json({ ok: true, maxGroups: gate.limits!.maxGroups, limits: gate.limits, groups, devices, prefs, latest, serverTime: now }, 200);
});

greenhouseRoutes.put("/api/greenhouse/climate/groups", async (c) => {
  const gate = await requireClimateUser(c);
  if (gate.error) return gate.error;
  const user = gate.user;
  const body = await readJson(c);
  if (!body || !Array.isArray(body.groups)) return c.json({ error: "groups array required" }, 400);
  const maxGroups = gate.limits!.maxGroups;
  if (!gate.limits!.deviceGroups) return c.json({ error: "Device groups aren't included in your plan.", upgrade: true, maxGroups }, 403);
  if (body.groups.length > maxGroups) return c.json({ error: `Maximum ${maxGroups} groups`, maxGroups }, 400);
  const now = Math.floor(Date.now() / 1000);
  const db = c.env.DB;
  const seen = new Set<string>();
  const clean = [] as Array<{ id: string; name: string; collapsed: number; ranges: string; createdAt: number }>;
  for (const g of body.groups) {
    const name = String(g?.name || "").trim().slice(0, 40);
    if (!name) continue;
    let id = String(g?.id || "").trim();
    if (!/^grp_[a-f0-9]{16}$/.test(id) || seen.has(id)) id = makeId("grp");
    seen.add(id);
    const createdAt = Number.isFinite(Number(g?.createdAt)) && Number(g.createdAt) > 0 ? Math.floor(Number(g.createdAt)) : now;
    clean.push({ id, name, collapsed: g?.collapsed ? 1 : 0, ranges: JSON.stringify(cleanRanges(g?.ranges)), createdAt });
  }
  const stmts = [db.prepare("DELETE FROM greenhouse_device_groups WHERE user_id = ?1").bind(user.id)];
  clean.forEach((g, i) => stmts.push(db.prepare(
    "INSERT INTO greenhouse_device_groups (id, user_id, name, sort_index, collapsed, ranges_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
  ).bind(g.id, user.id, g.name, i, g.collapsed, g.ranges, g.createdAt)));
  // Detach devices from groups that no longer exist
  const ids = clean.map((g) => g.id);
  stmts.push(ids.length
    ? db.prepare(`UPDATE greenhouse_device_prefs SET group_id = NULL WHERE user_id = ?1 AND group_id IS NOT NULL AND group_id NOT IN (${ids.map((_, i) => "?" + (i + 2)).join(",")})`).bind(user.id, ...ids)
    : db.prepare("UPDATE greenhouse_device_prefs SET group_id = NULL WHERE user_id = ?1").bind(user.id));
  await db.batch(stmts);
  return c.json({ ok: true, maxGroups, groups: clean.map((g, i) => ({ id: g.id, name: g.name, sortIndex: i, collapsed: Boolean(g.collapsed), ranges: JSON.parse(g.ranges), createdAt: g.createdAt })) }, 200);
});

async function upsertDevicePrefs(db: D1Database, userId: string, list: any[]) {
  const now = Math.floor(Date.now() / 1000);
  const stmts = [] as D1PreparedStatement[];
  for (const d of list.slice(0, 200)) {
    const key = String(d?.deviceKey || "").trim().slice(0, 120);
    if (!key) continue;
    const groupId = d?.groupId ? String(d.groupId).slice(0, 40) : null;
    const alias = d?.alias ? String(d.alias).trim().slice(0, 60) : null;
    const hidden = d?.hidden ? 1 : 0;
    const sortIndex = Number.isFinite(Number(d?.sortIndex)) ? Math.floor(Number(d.sortIndex)) : 0;
    stmts.push(db.prepare(
      "INSERT INTO greenhouse_device_prefs (user_id, device_key, group_id, alias, hidden, sort_index, first_seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(user_id, device_key) DO UPDATE SET group_id = excluded.group_id, alias = excluded.alias, hidden = excluded.hidden, sort_index = excluded.sort_index"
    ).bind(userId, key, groupId, alias, hidden, sortIndex, now));
  }
  if (stmts.length) await db.batch(stmts);
  return stmts.length;
}

greenhouseRoutes.put("/api/greenhouse/climate/devices", async (c) => {
  const gate = await requireClimateUser(c);
  if (gate.error) return gate.error;
  const body = await readJson(c);
  if (!body || !Array.isArray(body.devices)) return c.json({ error: "devices array required" }, 400);
  const updated = await upsertDevicePrefs(c.env.DB, gate.user.id, body.devices);
  return c.json({ ok: true, updated }, 200);
});

greenhouseRoutes.put("/api/greenhouse/climate/prefs", async (c) => {
  const gate = await requireClimateUser(c);
  if (gate.error) return gate.error;
  const body = await readJson(c);
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);
  await ensureSensorConfig(c.env.DB, gate.user.id);
  const row = await c.env.DB.prepare("SELECT ui_prefs_json AS j FROM greenhouse_sensor_configs WHERE user_id = ?1").bind(gate.user.id).first<{ j: string }>();
  let prev = {};
  try { prev = JSON.parse(row?.j || "{}"); } catch { /* ignore */ }
  const prefs = cleanUiPrefs({ ...prev, ...(body.prefs || body) }, gate.limits);
  await c.env.DB.prepare("UPDATE greenhouse_sensor_configs SET ui_prefs_json = ?1 WHERE user_id = ?2").bind(JSON.stringify(prefs), gate.user.id).run();
  return c.json({ ok: true, prefs }, 200);
});

greenhouseRoutes.post("/api/greenhouse/climate/import", async (c) => {
  const gate = await requireClimateUser(c);
  if (gate.error) return gate.error;
  const body = await readJson(c);
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);
  const db = c.env.DB;
  const existing = await db.prepare("SELECT COUNT(*) AS n FROM greenhouse_device_prefs WHERE user_id = ?1 AND (alias IS NOT NULL OR hidden = 1 OR group_id IS NOT NULL)").bind(gate.user.id).first<{ n: number }>();
  if (existing && existing.n > 0) return c.json({ ok: true, imported: 0, skipped: true }, 200);
  const aliases = (body.aliases && typeof body.aliases === "object") ? body.aliases : {};
  const hidden = (body.hidden && typeof body.hidden === "object") ? body.hidden : {};
  const keys = Array.from(new Set([...Object.keys(aliases), ...Object.keys(hidden)])).slice(0, 200);
  const imported = await upsertDevicePrefs(db, gate.user.id, keys.map((k) => ({ deviceKey: k, alias: aliases[k] || null, hidden: Boolean(hidden[k]) })));
  // Seed a default group range set from legacy thresholds, kept in ui prefs for new groups
  const t = body.thresholds && typeof body.thresholds === "object" ? body.thresholds : null;
  if (t) {
    const defaults = cleanRanges({ tempMin: t.frostC, tempMax: t.heatC, rhMax: t.rhMax });
    await ensureSensorConfig(db, gate.user.id);
    const row = await db.prepare("SELECT ui_prefs_json AS j FROM greenhouse_sensor_configs WHERE user_id = ?1").bind(gate.user.id).first<{ j: string }>();
    let prev: Record<string, unknown> = {};
    try { prev = JSON.parse(row?.j || "{}"); } catch { /* ignore */ }
    const merged = { ...cleanUiPrefs(prev), defaultRanges: defaults };
    await db.prepare("UPDATE greenhouse_sensor_configs SET ui_prefs_json = ?1 WHERE user_id = ?2").bind(JSON.stringify(merged), gate.user.id).run();
  }
  return c.json({ ok: true, imported }, 200);
});

export { greenhouseRoutes };

