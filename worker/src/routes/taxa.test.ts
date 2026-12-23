import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../lib/auth";
import { taxaRoutes } from "./taxa";

function createTestApp(db: unknown, userRole?: string) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.env = { DB: db } as AppEnv["Bindings"];
    if (userRole) {
      c.set("user", { id: "u1", email: "admin@plantproject.ca", role: userRole } as AppEnv["Variables"]["user"]);
    }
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
            if (sql.includes("species_group AS val")) {
              return { results: [{ val: "Gilled Mushroom", cnt: 1114 }, { val: "Flask / Ascomycete", cnt: 50 }] };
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
      speciesGroups: Array<{ value: string; count: number }>;
    };
    expect(body.morphologyTags[0]).toBe("gills");
    expect(body.morphologyTags).toContain("ring/annulus");
    expect(body.morphologyTags).not.toContain("unknown");
    expect(Array.isArray(body.habitatTags)).toBe(true);
    expect(body.families).toEqual([{ value: "Amanitaceae", count: 15 }]);
    expect(body.edibilityTags).toEqual([{ value: "Poisonous", count: 113 }]);
    expect(body.speciesGroups).toEqual([
      { value: "Gilled Mushroom", count: 1114 },
      { value: "Flask / Ascomycete", count: 50 },
    ]);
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

  it("returns speciesGroups and case-insensitive deduped morphologyTags for algae", async () => {
    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: () => ({
          all: vi.fn(async () => {
            if (sql.includes("species_group AS val")) {
              return { results: [{ val: "Red Algae (Rhodophyta)", cnt: 280 }, { val: "Brown Algae & Kelp", cnt: 140 }] };
            }
            if (sql.includes("morphology_tags")) {
              return { results: [{ morphology_tags: "filamentous, Blade / Leaf-Like" }, { morphology_tags: "Filamentous, Holdfast" }] };
            }
            return { results: [] };
          }),
        }),
      })),
    };
    const app = createTestApp(db);
    const res = await app.request("/api/taxa/facets?group=algae");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      speciesGroups: Array<{ value: string; count: number }>;
      morphologyTags: string[];
    };
    expect(body.speciesGroups).toEqual([
      { value: "Red Algae (Rhodophyta)", count: 280 },
      { value: "Brown Algae & Kelp", count: 140 },
    ]);
    expect(body.morphologyTags[0]).toBe("Filamentous");
    expect(body.morphologyTags.filter((t) => t.toLowerCase() === "filamentous")).toHaveLength(1);
  });

  it("enforces auth, validates bounds, and preserves details_json keys on POST /api/taxa/:id/tags", async () => {
    const updates: Array<{ sql: string; params: unknown[] }> = [];
    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: (...params: unknown[]) => ({
          first: vi.fn(async () =>
            params[0] === 84
              ? {
                  id: 84,
                  morphology_tags: "Amyloid Spores",
                  habitat_tags: "Conifer",
                  details_json: JSON.stringify({
                    Summary: "Blue crust fungus.",
                    "Associated Plant Links": [{ name: "Douglas-Fir", slug: "pseudotsuga-menziesii" }],
                  }),
                }
              : null,
          ),
          run: vi.fn(async () => {
            updates.push({ sql, params });
            return { success: true };
          }),
        }),
      })),
    };

    const unauthApp = createTestApp(db);
    const r403 = await unauthApp.request("/api/taxa/84/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ traitGroups: {} }),
    });
    expect(r403.status).toBe(403);

    const adminApp = createTestApp(db, "ADMIN");
    const r404 = await adminApp.request("/api/taxa/99999/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ traitGroups: {} }),
    });
    expect(r404.status).toBe(404);

    const tooManyGroups: Record<string, string[]> = {};
    for (let i = 0; i < 45; i++) tooManyGroups[`G${i}`] = ["X"];
    const r400 = await adminApp.request("/api/taxa/84/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ traitGroups: tooManyGroups }),
    });
    expect(r400.status).toBe(400);

    const r200 = await adminApp.request("/api/taxa/84/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        traitGroups: { "Fruit Bodies": ["Dark Blue", "Grayish-Blue", "dark blue"] },
        morphologyTags: ["Dark Blue", "Grayish-Blue"],
        habitatTags: ["Conifer"],
      }),
    });
    expect(r200.status).toBe(200);
    const saved = (await r200.json()) as { ok: boolean; traitGroups: Record<string, string[]> };
    expect(saved.ok).toBe(true);
    expect(saved.traitGroups["Fruit Bodies"]).toEqual(["Dark Blue", "Grayish-Blue"]);
    const savedDetails = JSON.parse(String(updates[0].params[2])) as Record<string, unknown>;
    expect(savedDetails["Associated Plant Links"]).toEqual([{ name: "Douglas-Fir", slug: "pseudotsuga-menziesii" }]);
    expect(savedDetails.Summary).toBe("Blue crust fungus.");
  });

  it("returns lookalikes, same-genus, and same-family items on /api/taxa/:id/related", async () => {
    const db = {
      prepare: vi.fn((sql: string) => ({
        bind: () => ({
          first: vi.fn(async () => ({
            id: 98,
            taxon_group: "fungi",
            scientific_name: "Agaricus hondensis",
            family: "Agaricaceae",
            species_group: "Gilled Mushroom",
            details_json: JSON.stringify({ "Lookalike Species": ["Agaricus bisporus"] }),
            is_hidden: 0,
          })),
          all: vi.fn(async () => {
            if (sql.includes("lower(scientific_name) IN")) {
              return {
                results: [
                  {
                    id: 95,
                    slug: "fungi:agaricus-bisporus",
                    taxon_group: "fungi",
                    scientific_name: "Agaricus bisporus",
                    common_name: "Cultivated Button Mushroom",
                    family: "Agaricaceae",
                    species_group: "Gilled Mushroom",
                    edibility_tag: "Edible",
                  },
                ],
              };
            }
            if (sql.includes("scientific_name LIKE")) {
              return {
                results: [
                  {
                    id: 99,
                    slug: "fungi:agaricus-augustus",
                    taxon_group: "fungi",
                    scientific_name: "Agaricus augustus",
                    common_name: "The Prince",
                    family: "Agaricaceae",
                    species_group: "Gilled Mushroom",
                    edibility_tag: "Edible",
                  },
                ],
              };
            }
            return { results: [] };
          }),
        }),
      })),
    };
    const app = createTestApp(db);
    const res = await app.request("/api/taxa/98/related");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: number; items: Array<{ scientific_name: string; relation: string }> };
    expect(body.id).toBe(98);
    expect(body.items).toEqual([
      expect.objectContaining({ scientific_name: "Agaricus bisporus", relation: "Lookalike" }),
      expect.objectContaining({ scientific_name: "Agaricus augustus", relation: "Same Genus" }),
    ]);
  });
});
