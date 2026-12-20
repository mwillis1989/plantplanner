import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { AppEnv, AuthUser } from "../lib/auth";
import { adminRoutes } from "./admin";

function createTestApp(user: AuthUser | null, db: unknown, extraEnv: Record<string, string> = {}) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.env = { DB: db, ...extraEnv } as AppEnv["Bindings"];
    c.set("user", user);
    c.set("sessionId", user ? "sess-1" : null);
    await next();
  });
  app.route("/", adminRoutes);
  return app;
}

const makeUser = (role: string): AuthUser => ({
  id: "u1",
  email: "test@plantproject.ca",
  name: "Test User",
  firstName: "Test",
  avatarUrl: null,
  newsletterOptIn: false,
  newsletterUpdatedAt: null,
  onboardingCompletedAt: null,
  role,
  suspendedAt: null,
  lastSignInAt: null,
  createdAt: "2026-01-01T00:00:00Z",
});

describe("admin offline bundle routes", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const app = createTestApp(null, { prepare: vi.fn() });
    const r1 = await app.request("/api/admin/offline-bundle");
    expect(r1.status).toBe(401);
    const r2 = await app.request("/api/admin/offline-bundle/snapshot.json");
    expect(r2.status).toBe(401);
  });

  it("rejects non-admin users with 403", async () => {
    const app = createTestApp(makeUser("USER"), { prepare: vi.fn() });
    const r1 = await app.request("/api/admin/offline-bundle");
    expect(r1.status).toBe(403);
    const r2 = await app.request("/api/admin/offline-bundle/snapshot.json");
    expect(r2.status).toBe(403);
  });

  it("returns 503 for admin when OFFLINE_BUNDLE_URL is unset", async () => {
    const app = createTestApp(makeUser("ADMIN"), { prepare: vi.fn() });
    const res = await app.request("/api/admin/offline-bundle");
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("OFFLINE_BUNDLE_URL");
  });

  it("returns live D1 snapshot JSON for admin", async () => {
    const db = {
      prepare: vi.fn((sql: string) => ({
        all: vi.fn(async () => {
          if (sql.includes("FROM bc_taxa")) {
            return {
              results: [
                { taxon_group: "fauna", cnt: 15559 },
                { taxon_group: "fungi", cnt: 2348 },
              ],
            };
          }
          return { results: [] };
        }),
      })),
    };
    const app = createTestApp(makeUser("ADMIN"), db);
    const res = await app.request("/api/admin/offline-bundle/snapshot.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("plantproject-d1-snapshot.json");
    const body = (await res.json()) as {
      totalTaxa: number;
      taxaCounts: Record<string, number>;
      exportedAt: string;
    };
    expect(body.totalTaxa).toBe(17907);
    expect(body.taxaCounts.fauna).toBe(15559);
    expect(body.exportedAt).toBeTruthy();
  });
});
