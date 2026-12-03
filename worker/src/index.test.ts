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
});
