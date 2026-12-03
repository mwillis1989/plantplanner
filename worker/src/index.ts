import { Hono } from "hono";

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
};

const app = new Hono<{ Bindings: Bindings }>();

app.get("/api/health", async (c) => {
  c.header("Cache-Control", "no-store");
  try {
    const row = await c.env.DB.prepare("SELECT 1 AS ok").first<{
      ok: number;
    }>();
    if (row?.ok === 1) {
      return c.json({ ok: true, db: "connected" }, 200);
    }
    return c.json({ ok: false, db: "unexpected" }, 503);
  } catch {
    return c.json({ ok: false, db: "error" }, 503);
  }
});

app.all("*", (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
