import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";

export const mapsRoutes = new Hono<AppEnv>();

const MAX_POINTS = 9;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const CACHE_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const ipWindowMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipWindowMap.get(ip);
  if (!entry || now >= entry.resetAt) {
    ipWindowMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    if (ipWindowMap.size > 1000) {
      for (const [k, v] of ipWindowMap) {
        if (now >= v.resetAt) ipWindowMap.delete(k);
      }
    }
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

type LatLonPoint = { lat: number; lon: number };

function parsePoints(raw: unknown): LatLonPoint[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_POINTS) {
    return null;
  }
  const out: LatLonPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const rec = item as Record<string, unknown>;
    const lat = Number(rec.lat);
    const lon = Number(rec.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      return null;
    }
    out.push({
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
    });
  }
  return out;
}

function getDefaultCache(): Cache | null {
  try {
    const c = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
    return c && c.default ? c.default : null;
  } catch {
    return null;
  }
}

async function fetchGoogleElevation(
  points: LatLonPoint[],
  apiKey: string,
): Promise<number[] | null> {
  const locations = points.map((p) => `${p.lat},${p.lon}`).join("|");
  const url = `https://maps.googleapis.com/maps/api/elevation/json?locations=${encodeURIComponent(locations)}&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    status?: string;
    results?: Array<{ elevation?: number }>;
  };
  if (
    data.status !== "OK" ||
    !Array.isArray(data.results) ||
    data.results.length !== points.length
  ) {
    return null;
  }
  const elevations = data.results.map((r) => Number(r.elevation));
  if (elevations.some((e) => !Number.isFinite(e))) return null;
  return elevations.map((e) => Number(e.toFixed(2)));
}

async function fetchOpenMeteoElevation(
  points: LatLonPoint[],
): Promise<number[] | null> {
  const lats = points.map((p) => p.lat).join(",");
  const lons = points.map((p) => p.lon).join(",");
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${encodeURIComponent(lats)}&longitude=${encodeURIComponent(lons)}`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const data = (await resp.json()) as { elevation?: number[] };
  if (
    !Array.isArray(data.elevation) ||
    data.elevation.length !== points.length
  ) {
    return null;
  }
  const elevations = data.elevation.map((e) => Number(e));
  if (elevations.some((e) => !Number.isFinite(e))) return null;
  return elevations.map((e) => Number(e.toFixed(2)));
}

mapsRoutes.get("/api/maps/config", (c) => {
  const browserKey = (c.env.GOOGLE_MAPS_BROWSER_KEY ?? "").trim();
  const enabled = browserKey.length > 0 && !browserKey.startsWith("UNCONFIGURED_");
  c.header("Cache-Control", "public, max-age=300");
  return c.json({
    ok: true,
    enabled,
    browserKey: enabled ? browserKey : "",
  });
});

mapsRoutes.post("/api/maps/elevation", async (c) => {
  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  if (!checkRateLimit(ip)) {
    return c.json(
      { ok: false, error: "Too many elevation requests. Please wait a minute." },
      429,
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const points = parsePoints((body as Record<string, unknown> | null)?.points);
  if (!points) {
    return c.json(
      { ok: false, error: "Provide 1 to 9 valid { lat, lon } points." },
      400,
    );
  }

  const cacheKeyUrl = `https://plantproject.ca/_cache/elevation?p=${encodeURIComponent(
    points.map((p) => `${p.lat},${p.lon}`).join("|"),
  )}`;
  const cacheReq = new Request(cacheKeyUrl, { method: "GET" });
  const cache = getDefaultCache();

  if (cache) {
    try {
      const hit = await cache.match(cacheReq);
      if (hit) {
        const cachedData = (await hit.json()) as {
          elevations: number[];
          provider: string;
        };
        c.header("Cache-Control", "public, max-age=86400");
        return c.json({
          ok: true,
          elevations: cachedData.elevations,
          provider: cachedData.provider,
          cached: true,
        });
      }
    } catch {
      // Ignore cache read failures
    }
  }

  const serverKey = (c.env.GOOGLE_MAPS_SERVER_KEY ?? "").trim();
  let elevations: number[] | null = null;
  let provider: "google" | "open-meteo" = "open-meteo";

  if (serverKey.length > 0 && !serverKey.startsWith("UNCONFIGURED_")) {
    try {
      elevations = await fetchGoogleElevation(points, serverKey);
      if (elevations) {
        provider = "google";
      }
    } catch {
      elevations = null;
    }
  }

  if (!elevations) {
    try {
      elevations = await fetchOpenMeteoElevation(points);
      provider = "open-meteo";
    } catch {
      elevations = null;
    }
  }

  if (!elevations) {
    return c.json(
      { ok: false, error: "Elevation lookup temporarily unavailable." },
      502,
    );
  }

  if (cache) {
    try {
      const cacheResp = new Response(
        JSON.stringify({ elevations, provider }),
        {
          headers: {
            "content-type": "application/json",
            "cache-control": `public, max-age=${CACHE_TTL_SECONDS}`,
          },
        },
      );
      await cache.put(cacheReq, cacheResp);
    } catch {
      // Ignore cache write failures
    }
  }

  c.header("Cache-Control", "public, max-age=86400");
  return c.json({
    ok: true,
    elevations,
    provider,
    cached: false,
  });
});
