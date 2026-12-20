import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../lib/auth";
import { taxaRoutes } from "./taxa";

function createTestApp(db: unknown) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.env = { DB: db } as AppEnv["Bindings"];
    await next();
  });
  app.route("/", taxaRoutes);
  return app;
}

describe("taxaRoutes", () => {
  it("returns grouped counts and total on /api/taxa/counts", async () => {
    const db = {
      prepare: vi.fn(() => ({
        all: vi.fn(async () => ({
          results: [
            { taxon_group: "fungi", cnt: 2348 },
            { taxon_group: "algae", cnt: 573 },
            { taxon_group: "fauna", cnt: 15559 },
          ],
        })),
      })),
    };
    const app = createTestApp(db);
    const res = await app.request("/api/taxa/counts");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { total: number; counts: Record<string, number> };
    expect(body.total).toBe(18480);
    expect(body.counts.fungi).toBe(2348);
    expect(body.counts.bryophytes).toBe(0);
    expect(body.counts.slime_molds).toBe(0);
    expect(body.counts.fauna).toBe(15559);
  });

  it("rejects invalid group on /api/taxa/facets and /api/taxa", async () => {
    const app = createTestApp({ prepare: vi.fn() });
    const r1 = await app.request("/api/taxa/facets?group=invalid");
    expect(r1.status).toBe(400);
    const r2 = await app.request("/api/taxa?group=plants");
    expect(r2.status).toBe(400);
  });

  it("splits comma-separated morphology tags on /api/taxa/facets?group=fungi", async () => {
    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: () => ({
          all: vi.fn(async () => {
            if (sql.includes("morphology_tags")) {
              return {
                results: [
                  { morphology_tags: "gills, ring/annulus" },
                  { morphology_tags: "gills, cup/disc" },
                  { morphology_tags: "pores, unknown" },
                ],
              };
            }
            if (sql.includes("family AS val")) {
              return { results: [{ val: "Amanitaceae", cnt: 15 }] };
            }
            if (sql.includes("edibility_tag AS val")) {
              return { results: [{ val: "Poisonous", cnt: 113 }] };
            }
            return { results: [] };
          }),
        }),
      })),
    };
    const app = createTestApp(db);
    const res = await app.request("/api/taxa/facets?group=fungi");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      morphologyTags: string[];
      habitatTags: string[];
      families: Array<{ value: string; count: number }>;
      edibilityTags: Array<{ value: string; count: number }>;
    };
    expect(body.morphologyTags[0]).toBe("gills");
    expect(body.morphologyTags).toContain("ring/annulus");
    expect(body.morphologyTags).not.toContain("unknown");
    expect(Array.isArray(body.habitatTags)).toBe(true);
    expect(body.families).toEqual([{ value: "Amanitaceae", count: 15 }]);
    expect(body.edibilityTags).toEqual([{ value: "Poisonous", count: 113 }]);
  });

  it("queries FTS5 safely and paginates /api/taxa", async () => {
    const captured: Array<{ sql: string; params: unknown[] }> = [];
    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: (...params: unknown[]) => {
          captured.push({ sql, params });
          return {
            first: vi.fn(async () => ({ total: 42 })),
            all: vi.fn(async () => ({
              results: [
                {
                  id: 7,
                  slug: "fungi:amanita-muscaria",
                  taxon_group: "fungi",
                  scientific_name: "Amanita muscaria",
                  common_name: "Fly Agaric",
                  family: "Amanitaceae",
                  species_group: "",
                  origin_status: "Native",
                  provincial_status: "",
                  bc_list: "",
                  cosewic: "",
                  edibility_tag: "Poisonous",
                  morphology_tags: "gills, ring/annulus",
                  habitat_tags: "conifer",
                  summary: "Iconic red-capped agaric.",
                },
              ],
            })),
          };
        },
      })),
    };
    const app = createTestApp(db);
    const res = await app.request(
      "/api/taxa?group=fungi&q=amanita%20(red)&edibility=Poisonous&morphology=gills&page=1&limit=10",
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      total: number;
      hasMore: boolean;
      items: Array<{ scientific_name: string }>;
    };
    expect(body.total).toBe(42);
    expect(body.hasMore).toBe(true);
    expect(body.items[0].scientific_name).toBe("Amanita muscaria");
    expect(captured[0].sql).toContain("bc_taxa_fts MATCH ?");
    expect(captured[0].params).toContain('"amanita"* AND "red"*');
  });

  it("returns parsed details_json on /api/taxa/:id and 400 on bad id", async () => {
    const db = {
      prepare: vi.fn(() => ({
        bind: () => ({
          first: vi.fn(async () => ({
            id: 7,
            slug: "fungi:amanita-muscaria",
            taxon_group: "fungi",
            scientific_name: "Amanita muscaria",
            common_name: "Fly Agaric",
            family: "Amanitaceae",
            species_group: "",
            origin_status: "Native",
            provincial_status: "",
            bc_list: "",
            cosewic: "",
            edibility_tag: "Poisonous",
            morphology_tags: "gills",
            habitat_tags: "",
            summary: "Iconic.",
            synonyms: "Agaricus muscarius",
            citation: "E-Flora BC",
            details_json: JSON.stringify({ Cap: "Red with white warts", Gills: "White, free" }),
          })),
        }),
      })),
    };
    const app = createTestApp(db);
    const bad = await app.request("/api/taxa/abc");
    expect(bad.status).toBe(400);
    const ok = await app.request("/api/taxa/7");
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { details: Record<string, string> };
    expect(body.details.Cap).toBe("Red with white warts");
  });

  it("supports fauna_cat filtering on /api/taxa?group=fauna", async () => {
    const captured: Array<{ sql: string; params: unknown[] }> = [];
    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: (...params: unknown[]) => {
          captured.push({ sql, params });
          return {
            first: vi.fn(async () => ({ total: 551 })),
            all: vi.fn(async () => ({ results: [] })),
          };
        },
      })),
    };
    const app = createTestApp(db);
    const res = await app.request("/api/taxa?group=fauna&fauna_cat=fish&page=2&limit=36");
    expect(res.status).toBe(200);
    expect(captured[0].sql).toContain("t.species_group IN (?)");
    expect(captured[0].params).toContain("Fish");
  });
});
