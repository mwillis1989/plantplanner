import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Context } from "hono";
import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { getUserEntitlements } from "../lib/entitlements";

export const solarRoutes = new Hono<AppEnv>();

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const DATA_LAYERS_CACHE_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const GEOTIFF_CACHE_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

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

function getDefaultCache(): Cache | null {
  try {
    const c = (globalThis as unknown as { caches?: { default?: Cache } })
      .caches;
    return c && c.default ? c.default : null;
  } catch {
    return null;
  }
}

async function requireProOrAdmin(c: Context<AppEnv>): Promise<Response | null> {
  const user = c.get("user");
  if (!user) {
    return c.json(
      {
        ok: false,
        code: "PRO_REQUIRED",
        error:
          "Sign in with Plant Project Pro to unlock Solar Shade Mapping.",
      },
      403,
    );
  }
  if (user.role === "admin") {
    return null;
  }
  const ent = await getUserEntitlements(c.env.DB, user.id);
  if (!ent.isPro && !ent.entitlements.canUseSolarShadeMap) {
    return c.json(
      {
        ok: false,
        code: "PRO_REQUIRED",
        error:
          "Plant Project Pro is required to use Solar Shade Mapping.",
      },
      403,
    );
  }
  return null;
}

function rewriteSolarGeoTiffUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) return null;
  try {
    const parsed = new URL(rawUrl);
    const id = parsed.searchParams.get("id");
    if (!id) return null;
    return `/api/solar/geotiff?id=${encodeURIComponent(id)}`;
  } catch {
    return null;
  }
}

solarRoutes.get("/api/solar/data-layers", async (c) => {
  const denied = await requireProOrAdmin(c);
  if (denied) return denied;

  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  if (!checkRateLimit(ip)) {
    return c.json(
      {
        ok: false,
        error: "Too many solar requests. Please wait a minute.",
      },
      429,
    );
  }

  const lat = Number(c.req.query("lat"));
  const lon = Number(c.req.query("lon"));
  const rawRadius = Number(c.req.query("radiusMeters") ?? "50");
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return c.json(
      { ok: false, error: "Provide valid lat and lon query parameters." },
      400,
    );
  }
  const radiusMeters = Math.max(
    25,
    Math.min(100, Number.isFinite(rawRadius) ? Math.round(rawRadius) : 50),
  );

  const serverKey = (c.env.GOOGLE_MAPS_SERVER_KEY ?? "").trim();
  if (!serverKey || serverKey.startsWith("UNCONFIGURED_")) {
    return c.json(
      {
        ok: false,
        code: "SOLAR_KEY_MISSING",
        error:
          "Google Maps server key is not configured for Solar API.",
      },
      503,
    );
  }

  const rLat = Number(lat.toFixed(4));
  const rLon = Number(lon.toFixed(4));
  const cacheKeyUrl = `https://plantproject.ca/_cache/solar/layers?lat=${rLat}&lon=${rLon}&r=${radiusMeters}`;
  const cacheReq = new Request(cacheKeyUrl, { method: "GET" });
  const cache = getDefaultCache();

  if (cache) {
    try {
      const hit = await cache.match(cacheReq);
      if (hit) {
        const cachedPayload = (await hit.json()) as Record<string, unknown>;
        c.header("Cache-Control", "private, max-age=3600");
        return c.json({ ...cachedPayload, cached: true }, 200);
      }
    } catch {
      // Ignore cache read errors
    }
  }

  const googleUrl =
    `https://solar.googleapis.com/v1/dataLayers:get` +
    `?location.latitude=${encodeURIComponent(String(rLat))}` +
    `&location.longitude=${encodeURIComponent(String(rLon))}` +
    `&radiusMeters=${encodeURIComponent(String(radiusMeters))}` +
    `&view=FULL_LAYERS` +
    `&requiredQuality=LOW` +
    `&key=${encodeURIComponent(serverKey)}`;

  let resp: Response;
  try {
    resp = await fetch(googleUrl);
  } catch {
    return c.json(
      { ok: false, error: "Unable to reach Google Solar API." },
      502,
    );
  }

  if (resp.status === 404) {
    return c.json(
      {
        ok: false,
        code: "NO_COVERAGE",
        error:
          "Solar aerial imagery is not yet available for this location. Try a nearby urban area or use the geometric shadow simulator.",
      },
      404,
    );
  }

  if (!resp.ok) {
    return c.json(
      {
        ok: false,
        error: `Google Solar API returned HTTP ${resp.status}. Ensure the Solar API is enabled in Google Cloud Console.`,
      },
      resp.status >= 500 ? 502 : (resp.status as ContentfulStatusCode),
    );
  }

  const raw = (await resp.json()) as {
    imageryDate?: { year?: number; month?: number; day?: number };
    imageryQuality?: string;
    annualFluxUrl?: string;
    monthlyFluxUrl?: string;
    hourlyShadeUrls?: string[];
    rgbUrl?: string;
    maskUrl?: string;
  };

  const payload = {
    ok: true,
    imageryDate: raw.imageryDate ?? null,
    imageryQuality: raw.imageryQuality ?? "BASE",
    radiusMeters,
    annualFluxUrl: rewriteSolarGeoTiffUrl(raw.annualFluxUrl),
    monthlyFluxUrl: rewriteSolarGeoTiffUrl(raw.monthlyFluxUrl),
    hourlyShadeUrls: Array.isArray(raw.hourlyShadeUrls)
      ? raw.hourlyShadeUrls.map(rewriteSolarGeoTiffUrl)
      : [],
    rgbUrl: rewriteSolarGeoTiffUrl(raw.rgbUrl),
    maskUrl: rewriteSolarGeoTiffUrl(raw.maskUrl),
  };

  if (cache) {
    try {
      await cache.put(
        cacheReq,
        new Response(JSON.stringify(payload), {
          headers: {
            "content-type": "application/json",
            "cache-control": `public, max-age=${DATA_LAYERS_CACHE_TTL_SECONDS}`,
          },
        }),
      );
    } catch {
      // Ignore cache write errors
    }
  }

  c.header("Cache-Control", "private, max-age=3600");
  return c.json({ ...payload, cached: false }, 200);
});

solarRoutes.get("/api/solar/geotiff", async (c) => {
  const denied = await requireProOrAdmin(c);
  if (denied) return denied;

  const id = (c.req.query("id") ?? "").trim();
  if (!id || id.length > 256 || !/^[A-Za-z0-9_.:/-]+$/.test(id)) {
    return c.json({ ok: false, error: "Invalid GeoTIFF id." }, 400);
  }

  const serverKey = (c.env.GOOGLE_MAPS_SERVER_KEY ?? "").trim();
  if (!serverKey || serverKey.startsWith("UNCONFIGURED_")) {
    return c.json(
      { ok: false, error: "Google Maps server key is not configured." },
      503,
    );
  }

  const cacheKeyUrl = `https://plantproject.ca/_cache/solar/geotiff?id=${encodeURIComponent(id)}`;
  const cacheReq = new Request(cacheKeyUrl, { method: "GET" });
  const cache = getDefaultCache();

  if (cache) {
    try {
      const hit = await cache.match(cacheReq);
      if (hit) {
        return new Response(hit.body, {
          status: 200,
          headers: {
            "content-type": "image/tiff",
            "cache-control": "private, max-age=86400",
            "x-solar-cache": "HIT",
          },
        });
      }
    } catch {
      // Ignore cache read errors
    }
  }

  const googleUrl = `https://solar.googleapis.com/v1/geoTiff:get?id=${encodeURIComponent(id)}&key=${encodeURIComponent(serverKey)}`;
  let resp: Response;
  try {
    resp = await fetch(googleUrl);
  } catch {
    return c.json(
      { ok: false, error: "Unable to fetch GeoTIFF from Google Solar API." },
      502,
    );
  }

  if (!resp.ok) {
    return c.json(
      { ok: false, error: `Google GeoTIFF fetch failed (HTTP ${resp.status}).` },
      resp.status >= 500 ? 502 : (resp.status as ContentfulStatusCode),
    );
  }

  const buf = await resp.arrayBuffer();
  if (cache) {
    try {
      await cache.put(
        cacheReq,
        new Response(buf, {
          headers: {
            "content-type": "image/tiff",
            "cache-control": `public, max-age=${GEOTIFF_CACHE_TTL_SECONDS}`,
          },
        }),
      );
    } catch {
      // Ignore cache write errors
    }
  }

  return new Response(buf, {
    status: 200,
    headers: {
      "content-type": "image/tiff",
      "cache-control": "private, max-age=86400",
      "x-solar-cache": "MISS",
    },
  });
});
