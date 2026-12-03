import { Hono } from "hono";
import { csrf } from "hono/csrf";
import type { AppEnv, AuthBindings } from "./lib/auth";
import { sessionMiddleware } from "./middleware/session";
import { authRoutes } from "./routes/auth";

export type Bindings = AuthBindings;

const CSRF_EXEMPT_PATHS = new Set<string>(["/api/webhooks/stripe"]);
const csrfProtection = csrf();

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  if (CSRF_EXEMPT_PATHS.has(c.req.path)) {
    await next();
    return;
  }
  const method = c.req.method.toUpperCase();
  if (method === "POST" || method === "PATCH" || method === "DELETE") {
    return csrfProtection(c, next);
  }
  await next();
});

app.use("*", sessionMiddleware);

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

app.route("/", authRoutes);

app.all("*", (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
