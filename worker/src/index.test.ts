import { describe, expect, it, vi } from "vitest";
import app, { type Bindings } from "./index";

function createMockEnv(dbResult: { ok: number } | Error = { ok: 1 }): Bindings {
  const first =
    dbResult instanceof Error
      ? vi.fn().mockRejectedValue(dbResult)
      : vi.fn().mockResolvedValue(dbResult);
  const prepare = vi.fn().mockReturnValue({ first });
  const fetchAsset = vi
    .fn()
    .mockResolvedValue(new Response("static ok", { status: 200 }));

  return {
    DB: { prepare } as unknown as D1Database,
    ASSETS: { fetch: fetchAsset } as unknown as Fetcher,
  };
}

describe("worker routes", () => {
  it("returns 200 and no-store on GET /api/health when D1 succeeds", async () => {
    const env = createMockEnv({ ok: 1 });
    const res = await app.request("/api/health", {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, db: "connected" });
  });

  it("returns 503 and no-store on GET /api/health when D1 fails", async () => {
    const env = createMockEnv(new Error("d1 down"));
    const res = await app.request("/api/health", {}, env);

    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: false, db: "error" });
  });

  it("passes non-API requests through to ASSETS.fetch", async () => {
    const env = createMockEnv();
    const res = await app.request("/garden.html", {}, env);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("static ok");
  });

  it("rewrites GET / to /index.html when fetching from ASSETS", async () => {
    const fetchAsset = vi.fn().mockResolvedValue(
      new Response("<html><head></head><body>home</body></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    );
    const env = createMockEnv();
    env.ASSETS = { fetch: fetchAsset } as unknown as Fetcher;

    const res = await app.request("/", {}, env);
    expect(res.status).toBe(200);
    const fetchedReq = fetchAsset.mock.calls[0]?.[0] as Request;
    expect(new URL(fetchedReq.url).pathname).toBe("/index.html");
  });

  it("redirects extensionless HTML routes like /articles to /articles.html when present", async () => {
    const fetchAsset = vi.fn().mockImplementation((req: Request) => {
      const path = new URL(req.url).pathname;
      if (path === "/articles.html") {
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });
    const env = createMockEnv();
    env.ASSETS = { fetch: fetchAsset } as unknown as Fetcher;

    const res = await app.request("/articles?tab=latest", {}, env);
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("/articles.html?tab=latest");
  });

  it("returns disabled config on GET /api/maps/config when browser key is empty", async () => {
    const env = createMockEnv();
    const res = await app.request("/api/maps/config", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, enabled: false, browserKey: "" });
  });

  it("returns enabled config on GET /api/maps/config when browser key is set", async () => {
    const env = createMockEnv();
    env.GOOGLE_MAPS_BROWSER_KEY = "AIzaSyTestBrowserKey";
    const res = await app.request("/api/maps/config", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      enabled: true,
      browserKey: "AIzaSyTestBrowserKey",
    });
  });

  it("validates points and falls back to Open-Meteo on POST /api/maps/elevation", async () => {
    const env = createMockEnv();
    const badRes = await app.request(
      "https://plantproject.ca/api/maps/elevation",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://plantproject.ca",
        },
        body: JSON.stringify({ points: [] }),
      },
      env,
    );
    expect(badRes.status).toBe(400);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ elevation: [42.5, 44.1] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const okRes = await app.request(
      "https://plantproject.ca/api/maps/elevation",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://plantproject.ca",
        },
        body: JSON.stringify({
          points: [
            { lat: 49.2827, lon: -123.1207 },
            { lat: 49.2829, lon: -123.1205 },
          ],
        }),
      },
      env,
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      ok: true,
      elevations: [42.5, 44.1],
      provider: "open-meteo",
      cached: false,
    });
    fetchSpy.mockRestore();
  });

  it("blocks unauthenticated users on GET /api/solar/data-layers with 403 PRO_REQUIRED", async () => {
    const env = createMockEnv();
    const res = await app.request(
      "/api/solar/data-layers?lat=49.2827&lon=-123.1207&radiusMeters=50",
      {},
      env,
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { ok: boolean; code: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("PRO_REQUIRED");
  });

  it("blocks unauthenticated users on GET /api/solar/geotiff with 403 PRO_REQUIRED", async () => {
    const env = createMockEnv();
    const res = await app.request("/api/solar/geotiff?id=test-id", {}, env);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { ok: boolean; code: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("PRO_REQUIRED");
  });

  it("sets baseline security headers on responses", async () => {
    const env = createMockEnv();
    const res = await app.request("https://www.plantproject.ca/garden.html", {}, env);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(res.headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=(self)");
    expect(res.headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
  });

  it("blocks cross-origin PUT requests via CSRF middleware", async () => {
    const env = createMockEnv();
    const res = await app.request(
      "https://www.plantproject.ca/api/greenhouse/climate/prefs",
      {
        method: "PUT",
        headers: {
          Origin: "https://evil.example.com",
          "Sec-Fetch-Site": "cross-site",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "a=1",
      },
      env,
    );
    expect(res.status).toBe(403);
  });

  it("requires authentication on /api/greenhouse/projects", async () => {
    const env = createMockEnv();
    const res = await app.request("https://www.plantproject.ca/api/greenhouse/projects", {}, env);
    expect(res.status).toBe(401);
  });

  it("permanently redirects legacy /nativeplants.html with query params preserved", async () => {
    const env = createMockEnv();
    const res = await app.request("/nativeplants.html?p1=acer-macrophyllum", {}, env);
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("/plant-planner.html?mode=compare&p1=acer-macrophyllum");
  });

  it("permanently redirects /plant-quiz.html and /home.html to canonical URLs", async () => {
    const env = createMockEnv();
    const rQuiz = await app.request("/plant-quiz.html", {}, env);
    expect(rQuiz.status).toBe(301);
    expect(rQuiz.headers.get("Location")).toBe("/plant-planner.html?mode=matchmaker");

    const rHome = await app.request("/home.html", {}, env);
    expect(rHome.status).toBe(301);
    expect(rHome.headers.get("Location")).toBe("/");
  });

  it("301-redirects the apex domain to www and noindexes workers.dev", async () => {
    const env = createMockEnv();
    const apex = await app.request("https://plantproject.ca/garden.html?x=1", {}, env);
    expect(apex.status).toBe(301);
    expect(apex.headers.get("Location")).toBe("https://www.plantproject.ca/garden.html?x=1");

    const dev = await app.request("https://plantproject.example.workers.dev/api/health", {}, env);
    expect(dev.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("301-redirects malformed quoted paths like /\"/plants.html?plant=slug\"", async () => {
    const env = createMockEnv();
    const res = await app.request("/%22/plants.html?plant=amelanchier-alnifolia%22", {}, env);
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("/plants.html?plant=amelanchier-alnifolia");
  });
});
