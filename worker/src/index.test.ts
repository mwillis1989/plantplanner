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
});
