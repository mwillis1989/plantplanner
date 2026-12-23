import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";

export const VALID_TAXON_GROUPS = [
  "fungi",
  "algae",
  "bryophytes",
  "slime_molds",
  "fauna",
] as const;

export type TaxonGroup = (typeof VALID_TAXON_GROUPS)[number];

const GROUP_SET = new Set<string>(VALID_TAXON_GROUPS);

function isTaxonGroup(val: string): val is TaxonGroup {
  return GROUP_SET.has(val);
}

/**
 * Turn a raw user query into a safe FTS5 prefix-match query.
 * Strips FTS5 special operators/quotes and matches each token as a prefix.
 */
function buildFtsQuery(raw: string): string {
  const cleaned = raw
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/-/g, " ")
    .trim();
  if (!cleaned) return "";
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t.length >= 1)
    .slice(0, 6);
  if (!tokens.length) return "";
  return tokens.map((t) => `"${t}"*`).join(" AND ");
}

function splitTags(rawList: Array<string | null | undefined>): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const raw of rawList) {
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const tag = part.trim();
      if (
        !tag ||
        tag.startsWith("#") ||
        tag.toLowerCase() === "unknown" ||
        tag.toLowerCase() === "unlisted"
      ) {
        continue;
      }
      const key = tag.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
        // Prefer Title-Case / capitalized form over all-lowercase
        if (prev.label === prev.label.toLowerCase() && tag !== tag.toLowerCase()) {
          prev.label = tag;
        }
      } else {
        counts.set(key, { label: tag, count: 1 });
      }
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 150)
    .map((x) => x.label);
}

function safeJsonParse(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore malformed JSON
  }
  return {};
}

interface TaxonListRow {
  id: number;
  slug: string;
  taxon_group: string;
  scientific_name: string;
  common_name: string;
  family: string;
  species_group: string;
  origin_status: string;
  provincial_status: string;
  bc_list: string;
  cosewic: string;
  edibility_tag: string;
  morphology_tags: string;
  habitat_tags: string;
  summary: string;
  is_hidden?: number;
}

function isCuratorOrAdmin(c: { get: (k: "user") => { role?: string } | null | undefined }): boolean {
  const user = c.get("user");
  const role = String(user?.role || "").toUpperCase();
  return Boolean(user && (role === "ADMIN" || role === "CURATOR"));
}

function resolveVisibility(
  c: { get: (k: "user") => { role?: string } | null | undefined; req: { query: (k: string) => string | undefined } },
  alias = "",
): { mode: "visible" | "hidden" | "all"; sql: string; isCurator: boolean } {
  const isCurator = isCuratorOrAdmin(c);
  const raw = (c.req.query("visibility") || "visible").trim().toLowerCase();
  const mode: "visible" | "hidden" | "all" =
    isCurator && (raw === "hidden" || raw === "all") ? raw : "visible";
  const sql =
    mode === "visible"
      ? `${alias}is_hidden = 0`
      : mode === "hidden"
        ? `${alias}is_hidden = 1`
        : "";
  return { mode, sql, isCurator };
}

interface TaxonDetailRow extends TaxonListRow {
  synonyms: string;
  citation: string;
  details_json: string;
}

export const FAUNA_CATEGORIES: Array<{ key: string; label: string; groups: string[] }> = [
  {
    key: "insects",
    label: "Insects",
    groups: [
      "Coleoptera", "Lepidoptera", "Hemiptera", "Trichoptera", "Hymenoptera",
      "Diptera", "Orthoptera", "Grasshoppers, Katydids and Crickets", "Ephemeroptera", "Odonata",
      "Mosquitoes", "Neuroptera", "Raphidioptera", "Megaloptera", "Mecoptera",
      "Grylloblattodea", "Blattodea", "Plecoptera", "Dermaptera", "Isoptera",
      "Strepsiptera", "Protura", "Thysanura", "Zygentoma", "Mantodea", "Collembola",
      "Thysanoptera", "Phthiraptera", "Psocoptera", "Psocodea", "Phasmatodea",
      "Siphonaptera", "Archaeognatha", "Insecta",
    ],
  },
  {
    key: "fish",
    label: "Fish",
    groups: ["Fish"],
  },
  {
    key: "birds",
    label: "Birds",
    groups: ["Birds"],
  },
  {
    key: "mammals",
    label: "Mammals",
    groups: ["Mammals", "Bats", "Pinnipeds"],
  },
  {
    key: "herps",
    label: "Reptiles & Amphibians",
    groups: ["Reptiles", "Amphibians"],
  },
  {
    key: "spiders_myriapods",
    label: "Spiders & Ticks",
    groups: ["Spiders", "Ticks", "Millipedes", "Centipedes"],
  },
  {
    key: "crustaceans",
    label: "Crustaceans",
    groups: [
      "Amphipods", "Crabs, Shrimps and Crayfish", "Cladocerans",
      "Isopods", "Barnacles", "Copepods", "Ostracods",
    ],
  },
  {
    key: "molluscs",
    label: "Molluscs",
    groups: ["Gastropods", "Bivalves", "Land Snails", "Molluscs", "Chitons", "Cephalopoda"],
  },
  {
    key: "marine_worms",
    label: "Marine Inverts & Worms",
    groups: [
      "Polychaete Worms", "Echinoderms", "Glass Sponges", "Corals",
      "Sea Anemones", "Ribbon Worms", "Hydroids",
    ],
  },
  {
    key: "other",
    label: "Other",
    groups: [],
  },
];

const FAUNA_GROUP_TO_CAT = new Map<string, string>();
const ALL_NAMED_FAUNA_GROUPS: string[] = [];
for (const cat of FAUNA_CATEGORIES) {
  for (const g of cat.groups) {
    FAUNA_GROUP_TO_CAT.set(g, cat.key);
    ALL_NAMED_FAUNA_GROUPS.push(g);
  }
}

function buildFaunaCatFilter(
  faunaCat: string,
  col = "species_group",
): { sql: string; params: string[] } | null {
  const catDef = FAUNA_CATEGORIES.find((fc) => fc.key === faunaCat);
  if (!catDef) return null;
  if (catDef.key === "other") {
    if (!ALL_NAMED_FAUNA_GROUPS.length) {
      return { sql: `${col} = ''`, params: [] };
    }
    const placeholders = ALL_NAMED_FAUNA_GROUPS.map(() => "?").join(", ");
    return {
      sql: `(${col} = '' OR ${col} NOT IN (${placeholders}))`,
      params: [...ALL_NAMED_FAUNA_GROUPS],
    };
  }
  if (!catDef.groups.length) return null;
  const placeholders = catDef.groups.map(() => "?").join(", ");
  return {
    sql: `${col} IN (${placeholders})`,
    params: [...catDef.groups],
  };
}

export const taxaRoutes = new Hono<AppEnv>();

/**
 * GET /api/taxa/counts
 * Returns live row counts per taxon group plus total.
 */
taxaRoutes.get("/api/taxa/counts", async (c) => {
  const db = c.env.DB;
  const vis = resolveVisibility(c);
  const visWhere = vis.sql ? `WHERE ${vis.sql}` : "";
  const visAnd = vis.sql ? ` AND ${vis.sql}` : "";
  const [rows, faunaSpRows] = await Promise.all([
    db
      .prepare(
        `SELECT taxon_group, COUNT(*) AS cnt FROM bc_taxa ${visWhere} GROUP BY taxon_group`,
      )
      .all<{ taxon_group: string; cnt: number }>(),
    db
      .prepare(
        `SELECT species_group, COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = 'fauna'${visAnd} GROUP BY species_group`,
      )
      .all<{ species_group: string; cnt: number }>(),
  ]);

  const counts: Record<string, number> = {
    fungi: 0,
    algae: 0,
    bryophytes: 0,
    slime_molds: 0,
    fauna: 0,
  };
  for (const cat of FAUNA_CATEGORIES) {
    counts[cat.key] = 0;
  }
  let total = 0;
  for (const r of rows.results ?? []) {
    if (r.taxon_group in counts) {
      counts[r.taxon_group] = Number(r.cnt) || 0;
      total += counts[r.taxon_group];
    }
  }
  for (const r of faunaSpRows.results ?? []) {
    const catKey = FAUNA_GROUP_TO_CAT.get(r.species_group || "") || "other";
    counts[catKey] = (counts[catKey] ?? 0) + (Number(r.cnt) || 0);
  }

  c.header("Cache-Control", vis.isCurator ? "no-store" : "public, max-age=300");
  return c.json({ total, counts });
});

/**
 * GET /api/taxa/facets?group=<taxon_group>
 * Returns distinct filter options for the selected group.
 */
taxaRoutes.get("/api/taxa/facets", async (c) => {
  const group = (c.req.query("group") || "").trim().toLowerCase();
  if (!isTaxonGroup(group)) {
    return c.json({ error: "Invalid or missing taxon group." }, 400);
  }
  const faunaCat = (c.req.query("fauna_cat") || "").trim().toLowerCase();
  const vis = resolveVisibility(c);
  const faunaCatFilter =
    group === "fauna" && faunaCat ? buildFaunaCatFilter(faunaCat, "species_group") : null;
  const visWhere = vis.sql ? ` AND ${vis.sql}` : "";
  const extraWhere = (faunaCatFilter ? ` AND ${faunaCatFilter.sql}` : "") + visWhere;
  const extraParams = faunaCatFilter ? faunaCatFilter.params : [];

  const db = c.env.DB;
  const [familiesRes, originRes, bcListRes, spGroupRes, edibilityRes, morphRes, habRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT family AS val, COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = ? AND family != ''${extraWhere} GROUP BY family ORDER BY family ASC LIMIT 500`,
        )
        .bind(group, ...extraParams)
        .all<{ val: string; cnt: number }>(),
      db
        .prepare(
          `SELECT origin_status AS val, COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = ? AND origin_status != ''${extraWhere} GROUP BY origin_status ORDER BY cnt DESC`,
        )
        .bind(group, ...extraParams)
        .all<{ val: string; cnt: number }>(),
      db
        .prepare(
          `SELECT bc_list AS val, COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = ? AND bc_list != '' AND lower(bc_list) != 'unlisted'${extraWhere} GROUP BY bc_list ORDER BY bc_list ASC`,
        )
        .bind(group, ...extraParams)
        .all<{ val: string; cnt: number }>(),
      db
        .prepare(
          `SELECT species_group AS val, COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = ? AND species_group != ''${extraWhere} GROUP BY species_group ORDER BY cnt DESC LIMIT 100`,
        )
        .bind(group, ...extraParams)
        .all<{ val: string; cnt: number }>(),
      group === "fungi"
        ? db
            .prepare(
              `SELECT edibility_tag AS val, COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = ? AND edibility_tag != ''${visWhere} GROUP BY edibility_tag ORDER BY cnt DESC`,
            )
            .bind(group)
            .all<{ val: string; cnt: number }>()
        : Promise.resolve({ results: [] as Array<{ val: string; cnt: number }> }),
      db
        .prepare(
          `SELECT morphology_tags FROM bc_taxa WHERE taxon_group = ? AND morphology_tags != ''${visWhere}`,
        )
        .bind(group)
        .all<{ morphology_tags: string }>(),
      db
        .prepare(
          `SELECT habitat_tags FROM bc_taxa WHERE taxon_group = ? AND habitat_tags != ''${visWhere}`,
        )
        .bind(group)
        .all<{ habitat_tags: string }>(),
    ]);

  const morphologyTags = splitTags((morphRes.results ?? []).map((r) => r.morphology_tags));
  const habitatTags = splitTags((habRes.results ?? []).map((r) => r.habitat_tags));

  let faunaCategories: Array<{ key: string; label: string; count: number }> = [];
  if (group === "fauna") {
    const rawSp = spGroupRes.results ?? [];
    const catCounts = new Map<string, number>();
    for (const r of rawSp) {
      const catKey = FAUNA_GROUP_TO_CAT.get(r.val) || "other";
      catCounts.set(catKey, (catCounts.get(catKey) ?? 0) + (Number(r.cnt) || 0));
    }
    const blankRes = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM bc_taxa WHERE taxon_group = 'fauna' AND species_group = ''${visWhere}`)
      .first<{ cnt: number }>();
    const blankCnt = Number(blankRes?.cnt) || 0;
    if (blankCnt > 0) {
      catCounts.set("other", (catCounts.get("other") ?? 0) + blankCnt);
    }
    faunaCategories = FAUNA_CATEGORIES.map((cat) => ({
      key: cat.key,
      label: cat.label,
      count: catCounts.get(cat.key) ?? 0,
    })).filter((c) => c.count > 0);
  }

  c.header("Cache-Control", isCuratorOrAdmin(c) ? "no-store" : "public, max-age=300");
  return c.json({
    group,
    families: (familiesRes.results ?? []).map((r) => ({
      value: r.val,
      count: Number(r.cnt) || 0,
    })),
    originStatuses: (originRes.results ?? []).map((r) => ({
      value: r.val,
      count: Number(r.cnt) || 0,
    })),
    bcLists: (bcListRes.results ?? []).map((r) => ({
      value: r.val,
      count: Number(r.cnt) || 0,
    })),
    speciesGroups: (spGroupRes.results ?? []).map((r) => ({
      value: r.val,
      count: Number(r.cnt) || 0,
    })),
    faunaCategories,
    edibilityTags: (edibilityRes.results ?? []).map((r) => ({
      value: r.val,
      count: Number(r.cnt) || 0,
    })),
    morphologyTags,
    habitatTags,
  });
});

/**
 * GET /api/taxa
 * Paginated search and filtering across bc_taxa.
 */
taxaRoutes.get("/api/taxa", async (c) => {
  const group = (c.req.query("group") || "").trim().toLowerCase();
  if (!isTaxonGroup(group)) {
    return c.json({ error: "Invalid or missing taxon group." }, 400);
  }

  const qRaw = (c.req.query("q") || "").trim().slice(0, 120);
  const family = (c.req.query("family") || "").trim();
  const origin = (c.req.query("origin") || "").trim();
  const bcList = (c.req.query("bc_list") || "").trim();
  const speciesGroup = (c.req.query("species_group") || "").trim();
  const faunaCat = (c.req.query("fauna_cat") || "").trim().toLowerCase();
  const edibility = (c.req.query("edibility") || "").trim();
  const morphology = (c.req.query("morphology") || "").trim();
  const habitat = (c.req.query("habitat") || "").trim();
  const sort = (c.req.query("sort") || "common").trim().toLowerCase();
  const letter = (c.req.query("letter") || "").trim().toUpperCase();

  const page = Math.max(1, Number.parseInt(c.req.query("page") || "1", 10) || 1);
  const limit = Math.min(
    60,
    Math.max(1, Number.parseInt(c.req.query("limit") || "36", 10) || 36),
  );
  const offset = (page - 1) * limit;

  const ftsQuery = buildFtsQuery(qRaw);
  const useFts = Boolean(ftsQuery);

  const vis = resolveVisibility(c, "t.");
  const incompleteOnly =
    vis.isCurator && (c.req.query("incomplete") || "").trim() === "1";
  const where: string[] = ["t.taxon_group = ?"];
  const params: Array<string | number> = [group];
  if (vis.sql) {
    where.push(vis.sql);
  }
  if (incompleteOnly) {
    where.push(
      "(t.summary LIKE '% is a .' OR t.summary LIKE '% is a.' OR trim(t.summary) = '' OR (trim(t.family) = '' AND trim(t.species_group) = ''))",
    );
  }

  let fromClause = "bc_taxa t";
  if (useFts) {
    fromClause = "bc_taxa_fts f JOIN bc_taxa t ON t.id = f.rowid";
    where.push("bc_taxa_fts MATCH ?");
    params.push(ftsQuery);
  } else if (qRaw) {
    const like = `%${qRaw.toLowerCase()}%`;
    where.push(
      "(lower(t.scientific_name) LIKE ? OR lower(t.common_name) LIKE ? OR lower(t.family) LIKE ?)",
    );
    params.push(like, like, like);
  }

  if (family) {
    where.push("t.family = ?");
    params.push(family);
  }
  if (origin) {
    where.push("t.origin_status = ?");
    params.push(origin);
  }
  if (bcList) {
    where.push("t.bc_list = ?");
    params.push(bcList);
  }
  if (speciesGroup) {
    where.push("t.species_group = ?");
    params.push(speciesGroup);
  } else if (faunaCat && group === "fauna") {
    const fcFilter = buildFaunaCatFilter(faunaCat, "t.species_group");
    if (fcFilter) {
      where.push(fcFilter.sql);
      params.push(...fcFilter.params);
    }
  }
  if (edibility) {
    where.push("t.edibility_tag = ?");
    params.push(edibility);
  }
  if (morphology) {
    where.push("lower(', ' || t.morphology_tags || ', ') LIKE ?");
    params.push(`%, ${morphology.toLowerCase()}, %`);
  }
  if (habitat) {
    where.push("lower(', ' || t.habitat_tags || ', ') LIKE ?");
    params.push(`%, ${habitat.toLowerCase()}, %`);
  }
  if (/^[A-Z]$/.test(letter)) {
    where.push(
      "(upper(substr(CASE WHEN t.common_name != '' THEN t.common_name ELSE t.scientific_name END, 1, 1)) = ? OR upper(substr(t.scientific_name, 1, 1)) = ?)",
    );
    params.push(letter, letter);
  }

  const whereSql = where.join(" AND ");

  let orderBy = "CASE WHEN t.common_name != '' THEN 0 ELSE 1 END, lower(CASE WHEN t.common_name != '' THEN t.common_name ELSE t.scientific_name END) ASC, lower(t.scientific_name) ASC";
  if (sort === "latin") {
    orderBy = "lower(t.scientific_name) ASC";
  } else if (sort === "family") {
    orderBy = "CASE WHEN t.family != '' THEN 0 ELSE 1 END, lower(t.family) ASC, lower(t.scientific_name) ASC";
  } else if (useFts && sort === "relevance") {
    orderBy = "bm25(bc_taxa_fts), lower(t.scientific_name) ASC";
  }

  const db = c.env.DB;
  const countSql = `SELECT COUNT(*) AS total FROM ${fromClause} WHERE ${whereSql}`;
  const dataSql = `
    SELECT
      t.id, t.slug, t.taxon_group, t.scientific_name, t.common_name,
      t.family, t.species_group, t.origin_status, t.provincial_status,
      t.bc_list, t.cosewic, t.edibility_tag, t.morphology_tags,
      t.habitat_tags, t.summary, t.is_hidden
    FROM ${fromClause}
    WHERE ${whereSql}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `;

  try {
    const [countRes, itemsRes] = await Promise.all([
      db.prepare(countSql).bind(...params).first<{ total: number }>(),
      db.prepare(dataSql).bind(...params, limit, offset).all<TaxonListRow>(),
    ]);

    const total = Number(countRes?.total) || 0;
    const items = itemsRes.results ?? [];

    c.header("Cache-Control", vis.isCurator ? "no-store" : "public, max-age=120");
    return c.json({
      group,
      items,
      total,
      page,
      limit,
      hasMore: offset + items.length < total,
    });
  } catch (err) {
    // Fallback to LIKE search if an FTS5 query fails unexpectedly
    if (useFts) {
      const like = `%${qRaw.toLowerCase()}%`;
      const fallbackWhere: string[] = ["t.taxon_group = ?"];
      const fallbackParams: Array<string | number> = [group];
      if (vis.sql) {
        fallbackWhere.push(vis.sql);
      }
      fallbackWhere.push(
        "(lower(t.scientific_name) LIKE ? OR lower(t.common_name) LIKE ? OR lower(t.family) LIKE ?)",
      );
      fallbackParams.push(like, like, like);
      if (family) {
        fallbackWhere.push("t.family = ?");
        fallbackParams.push(family);
      }
      if (origin) {
        fallbackWhere.push("t.origin_status = ?");
        fallbackParams.push(origin);
      }
      if (bcList) {
        fallbackWhere.push("t.bc_list = ?");
        fallbackParams.push(bcList);
      }
      if (speciesGroup) {
        fallbackWhere.push("t.species_group = ?");
        fallbackParams.push(speciesGroup);
      } else if (faunaCat && group === "fauna") {
        const catDef = FAUNA_CATEGORIES.find((fc) => fc.key === faunaCat);
        if (catDef) {
          if (catDef.key === "other") {
            fallbackWhere.push("t.species_group = ''");
          } else if (catDef.groups.length) {
            const placeholders = catDef.groups.map(() => "?").join(", ");
            fallbackWhere.push(`t.species_group IN (${placeholders})`);
            fallbackParams.push(...catDef.groups);
          }
        }
      }
      if (edibility) {
        fallbackWhere.push("t.edibility_tag = ?");
        fallbackParams.push(edibility);
      }
      if (morphology) {
        fallbackWhere.push("lower(', ' || t.morphology_tags || ', ') LIKE ?");
        fallbackParams.push(`%, ${morphology.toLowerCase()}, %`);
      }
      if (habitat) {
        fallbackWhere.push("lower(', ' || t.habitat_tags || ', ') LIKE ?");
        fallbackParams.push(`%, ${habitat.toLowerCase()}, %`);
      }
      const fw = fallbackWhere.join(" AND ");
      const [countRes, itemsRes] = await Promise.all([
        db.prepare(`SELECT COUNT(*) AS total FROM bc_taxa t WHERE ${fw}`).bind(...fallbackParams).first<{ total: number }>(),
        db
          .prepare(
            `SELECT t.id, t.slug, t.taxon_group, t.scientific_name, t.common_name,
              t.family, t.species_group, t.origin_status, t.provincial_status,
              t.bc_list, t.cosewic, t.edibility_tag, t.morphology_tags,
              t.habitat_tags, t.summary
            FROM bc_taxa t WHERE ${fw} ORDER BY lower(t.scientific_name) ASC LIMIT ? OFFSET ?`,
          )
          .bind(...fallbackParams, limit, offset)
          .all<TaxonListRow>(),
      ]);
      const total = Number(countRes?.total) || 0;
      const items = itemsRes.results ?? [];
      return c.json({
        group,
        items,
        total,
        page,
        limit,
        hasMore: offset + items.length < total,
      });
    }
    console.error("Error querying /api/taxa:", err);
    return c.json({ error: "Database query failed." }, 500);
  }
});

function csvEscape(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Minimal RFC-4180 CSV parser for published Google Sheets CSVs.
 */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const cleaned = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function slugifySci(group: string, sci: string): string {
  const base = sci
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${group}:${base || "unknown"}`;
}

/**
 * GET /api/taxa/export?group=<taxon_group>
 * Downloads a Google Sheets-ready CSV of the selected BC Taxa group.
 */
taxaRoutes.get("/api/taxa/export", async (c) => {
  const group = (c.req.query("group") || "").trim().toLowerCase();
  if (!isTaxonGroup(group)) {
    return c.json({ error: "Invalid or missing taxon group." }, 400);
  }

  const faunaCat = (c.req.query("fauna_cat") || "").trim().toLowerCase();
  const where: string[] = ["taxon_group = ?"];
  const params: Array<string | number> = [group];

  if (faunaCat && group === "fauna") {
    const catDef = FAUNA_CATEGORIES.find((fc) => fc.key === faunaCat);
    if (catDef) {
      if (catDef.key === "other") {
        where.push("species_group = ''");
      } else if (catDef.groups.length) {
        where.push(`species_group IN (${catDef.groups.map(() => "?").join(", ")})`);
        params.push(...catDef.groups);
      }
    }
  }

  const cols = [
    "slug",
    "taxon_group",
    "scientific_name",
    "common_name",
    "family",
    "species_group",
    "origin_status",
    "provincial_status",
    "bc_list",
    "cosewic",
    "edibility_tag",
    "morphology_tags",
    "habitat_tags",
    "summary",
    "synonyms",
    "citation",
    "details_json",
  ] as const;

  const res = await c.env.DB.prepare(
    `SELECT ${cols.join(", ")} FROM bc_taxa WHERE ${where.join(" AND ")} ORDER BY lower(scientific_name) ASC`,
  )
    .bind(...params)
    .all<Record<string, string>>();

  const lines: string[] = [cols.join(",")];
  for (const r of res.results ?? []) {
    lines.push(cols.map((col) => csvEscape(r[col])).join(","));
  }

  const suffix = faunaCat ? `_${faunaCat}` : "";
  const filename = `bc_${group}${suffix}.csv`;
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
});

/**
 * POST /api/taxa/sync-sheet
 * Admin/Curator-only: pulls a published Google Sheets CSV and upserts into bc_taxa.
 */
taxaRoutes.post("/api/taxa/sync-sheet", async (c) => {
  const user = c.get("user");
  const role = String(user?.role || "").toUpperCase();
  if (!user || (role !== "ADMIN" && role !== "CURATOR")) {
    return c.json({ error: "Curator or Admin sign-in required." }, 403);
  }

  let body: { group?: string; sheetCsvUrl?: string };
  try {
    body = (await c.req.json()) as { group?: string; sheetCsvUrl?: string };
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const group = String(body.group || "").trim().toLowerCase();
  if (!isTaxonGroup(group)) {
    return c.json({ error: "Invalid taxon group." }, 400);
  }

  const sheetUrl = String(body.sheetCsvUrl || "").trim();
  if (!/^https:\/\/docs\.google\.com\/spreadsheets\/.+/i.test(sheetUrl)) {
    return c.json({ error: "Please provide a published https://docs.google.com/spreadsheets/ CSV URL." }, 400);
  }

  const res = await fetch(sheetUrl);
  if (!res.ok) {
    return c.json({ error: `Failed to fetch Google Sheet CSV (HTTP ${res.status}).` }, 502);
  }
  const csvText = await res.text();
  if (csvText.trim().startsWith("<!DOCTYPE")) {
    return c.json({ error: "URL returned HTML instead of CSV. Use File → Share → Publish to web → CSV." }, 400);
  }

  const parsed = parseCsvRows(csvText);
  if (parsed.length < 2) {
    return c.json({ error: "CSV sheet has no data rows." }, 400);
  }

  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  const idxOf = (...names: string[]) => {
    for (const n of names) {
      const i = headers.indexOf(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const iSlug = idxOf("slug");
  const iSci = idxOf("scientific_name", "scientific name");
  const iCommon = idxOf("common_name", "common name");
  const iFamily = idxOf("family");
  const iSpGroup = idxOf("species_group", "species group");
  const iOrigin = idxOf("origin_status", "origin status");
  const iProv = idxOf("provincial_status", "provincial status");
  const iBcList = idxOf("bc_list", "bc list");
  const iCosewic = idxOf("cosewic");
  const iEdib = idxOf("edibility_tag", "edibility / toxicity tag");
  const iMorph = idxOf("morphology_tags", "morphology trait tags");
  const iHab = idxOf("habitat_tags", "habitat / host tags");
  const iSum = idxOf("summary", "description", "species description");
  const iSyn = idxOf("synonyms", "synonyms and alternate names");
  const iCit = idxOf("citation");
  const iDet = idxOf("details_json");

  if (iSci === -1) {
    return c.json({ error: "CSV must include a 'scientific_name' or 'Scientific Name' column." }, 400);
  }

  const db = c.env.DB;
  const stmtSql = `INSERT OR REPLACE INTO bc_taxa (
    slug, taxon_group, scientific_name, common_name, family, species_group,
    origin_status, provincial_status, bc_list, cosewic, edibility_tag,
    morphology_tags, habitat_tags, summary, synonyms, citation, details_json
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  let upserted = 0;
  const BATCH_SIZE = 100;
  let batch: D1PreparedStatement[] = [];

  for (let r = 1; r < parsed.length; r++) {
    const row = parsed[r];
    const get = (i: number) => (i >= 0 && i < row.length ? row[i].trim() : "");
    const sci = get(iSci);
    if (!sci) continue;
    const slug = get(iSlug) || slugifySci(group, sci);
    const detailsRaw = get(iDet);
    let detailsJson = "{}";
    if (detailsRaw) {
      try {
        JSON.parse(detailsRaw);
        detailsJson = detailsRaw;
      } catch {
        detailsJson = "{}";
      }
    }

    batch.push(
      db.prepare(stmtSql).bind(
        slug,
        group,
        sci,
        get(iCommon),
        get(iFamily),
        get(iSpGroup),
        get(iOrigin),
        get(iProv),
        get(iBcList),
        get(iCosewic),
        get(iEdib),
        get(iMorph),
        get(iHab),
        get(iSum),
        get(iSyn),
        get(iCit),
        detailsJson,
      ),
    );
    upserted++;
    if (batch.length >= BATCH_SIZE) {
      await db.batch(batch);
      batch = [];
    }
  }
  if (batch.length) {
    await db.batch(batch);
  }

  await db.prepare("INSERT INTO bc_taxa_fts(bc_taxa_fts) VALUES('rebuild')").run();
  return c.json({ ok: true, group, upserted });
});

/**
 * POST /api/taxa/visibility
 * Curator/Admin-only: bulk or single hide/unhide of bc_taxa profiles.
 */
taxaRoutes.post("/api/taxa/visibility", async (c) => {
  if (!isCuratorOrAdmin(c)) {
    return c.json({ error: "Curator or Admin sign-in required." }, 403);
  }

  let body: { ids?: unknown; hidden?: unknown };
  try {
    body = (await c.req.json()) as { ids?: unknown; hidden?: unknown };
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const rawIds = Array.isArray(body.ids) ? body.ids : [];
  const ids = Array.from(
    new Set(
      rawIds
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  );
  if (!ids.length) {
    return c.json({ error: "Provide at least one valid taxon id." }, 400);
  }
  if (ids.length > 500) {
    return c.json({ error: "Maximum 500 taxa per request." }, 400);
  }

  const hiddenVal = body.hidden ? 1 : 0;
  const db = c.env.DB;
  const CHUNK = 80;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const placeholders = slice.map(() => "?").join(", ");
    await db
      .prepare(`UPDATE bc_taxa SET is_hidden = ? WHERE id IN (${placeholders})`)
      .bind(hiddenVal, ...slice)
      .run();
  }

  return c.json({ ok: true, updated: ids.length, hidden: Boolean(hiddenVal) });
});

/**
 * POST /api/taxa/:id/tags
 * Curator/Admin-only: live inline tag creation, deletion, and section reordering for a taxon.
 */
taxaRoutes.post("/api/taxa/:id/tags", async (c) => {
  if (!isCuratorOrAdmin(c)) {
    return c.json({ error: "Curator or Admin sign-in required." }, 403);
  }

  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ error: "Invalid taxon id." }, 400);
  }

  let body: {
    traitGroups?: Record<string, unknown>;
    morphologyTags?: unknown;
    habitatTags?: unknown;
  };
  try {
    body = (await c.req.json()) as typeof body;
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const MAX_GROUPS = 40;
  const MAX_TAGS_PER_LIST = 250;
  const MAX_TAG_LEN = 80;

  if (body.traitGroups && typeof body.traitGroups === "object" && !Array.isArray(body.traitGroups)) {
    if (Object.keys(body.traitGroups).length > MAX_GROUPS) {
      return c.json({ error: `Too many trait groups (max ${MAX_GROUPS}).` }, 400);
    }
  }

  const db = c.env.DB;
  const row = await db
    .prepare("SELECT id, morphology_tags, habitat_tags, details_json FROM bc_taxa WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ id: number; morphology_tags: string; habitat_tags: string; details_json: string }>();

  if (!row) {
    return c.json({ error: "Taxon not found." }, 404);
  }

  let details: Record<string, unknown> = {};
  try {
    details = row.details_json ? JSON.parse(row.details_json) : {};
  } catch {
    details = {};
  }

  const cleanList = (arr: unknown): string[] => {
    if (!Array.isArray(arr)) return [];
    const seen = new Map<string, string>();
    for (const item of arr.slice(0, MAX_TAGS_PER_LIST)) {
      const s = String(item || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, MAX_TAG_LEN);
      if (!s) continue;
      const k = s.toLowerCase();
      if (!seen.has(k)) seen.set(k, s);
    }
    return Array.from(seen.values());
  };

  if (body.traitGroups && typeof body.traitGroups === "object" && !Array.isArray(body.traitGroups)) {
    const nextGroups: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(body.traitGroups)) {
      const key = String(k || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 60);
      if (!key) continue;
      const list = cleanList(v);
      if (list.length) nextGroups[key] = list;
    }
    details["Trait Groups"] = nextGroups;

    // Keep cached Sub Traits aligned with curator deletions from Trait Groups (preserving numeric size measurements)
    if (details["Sub Traits"] && typeof details["Sub Traits"] === "object" && !Array.isArray(details["Sub Traits"])) {
      const keptLower = new Set<string>();
      for (const arr of Object.values(nextGroups)) {
        for (const item of arr) keptLower.add(item.toLowerCase());
      }
      const nextSub: Record<string, Record<string, string[]>> = {};
      for (const [cardKey, cardVal] of Object.entries(details["Sub Traits"] as Record<string, unknown>)) {
        if (!cardVal || typeof cardVal !== "object" || Array.isArray(cardVal)) continue;
        const nextCard: Record<string, string[]> = {};
        for (const [subKey, subArr] of Object.entries(cardVal as Record<string, unknown>)) {
          if (!Array.isArray(subArr)) continue;
          const isMeasure = /size|dimensions|depth/i.test(subKey);
          const filtered = subArr
            .map((x) => String(x || "").trim())
            .filter((x) => x && (isMeasure || keptLower.has(x.toLowerCase())));
          if (filtered.length) nextCard[subKey] = filtered;
        }
        if (Object.keys(nextCard).length) nextSub[cardKey] = nextCard;
      }
      details["Sub Traits"] = nextSub;
    }
  }

  const nextMorph = Array.isArray(body.morphologyTags)
    ? cleanList(body.morphologyTags).join(", ")
    : row.morphology_tags || "";
  const nextHab = Array.isArray(body.habitatTags)
    ? cleanList(body.habitatTags).join(", ")
    : row.habitat_tags || "";

  await db
    .prepare("UPDATE bc_taxa SET morphology_tags = ?, habitat_tags = ?, details_json = ? WHERE id = ?")
    .bind(nextMorph, nextHab, JSON.stringify(details), id)
    .run();

  c.header("Cache-Control", "no-store");
  return c.json({
    ok: true,
    id,
    morphology_tags: nextMorph,
    habitat_tags: nextHab,
    traitGroups: details["Trait Groups"] || {},
  });
});

/**
 * GET /api/taxa/:id/related
 * Returns up to 8 lookalike, same-genus, or same-family taxa for Related Species cards & Compare mode.
 */
taxaRoutes.get("/api/taxa/:id/related", async (c) => {
  const idParam = (c.req.param("id") || "").trim();
  const numericId = /^\d+$/.test(idParam) ? Number.parseInt(idParam, 10) : null;
  if (numericId === null || numericId <= 0) {
    return c.json({ error: "Invalid taxon id." }, 400);
  }

  const db = c.env.DB;
  const vis = resolveVisibility(c);
  const visWhere = vis.sql ? ` AND ${vis.sql}` : "";

  const base = await db
    .prepare(
      "SELECT id, taxon_group, scientific_name, family, species_group, details_json, is_hidden FROM bc_taxa WHERE id = ? LIMIT 1",
    )
    .bind(numericId)
    .first<{
      id: number;
      taxon_group: string;
      scientific_name: string;
      family: string;
      species_group: string;
      details_json: string;
      is_hidden?: number;
    }>();

  if (!base || (base.is_hidden === 1 && !isCuratorOrAdmin(c))) {
    return c.json({ error: "Taxon not found." }, 404);
  }

  const parsedDet = safeJsonParse(base.details_json) as Record<string, unknown>;
  const lookalikeNames = Array.isArray(parsedDet["Lookalike Species"])
    ? (parsedDet["Lookalike Species"] as unknown[])
        .map((x) => String(x || "").trim())
        .filter((x) => x.length >= 4)
        .slice(0, 10)
    : [];
  const lookalikeLower = new Set(lookalikeNames.map((x) => x.toLowerCase()));
  const genus = (base.scientific_name || "").trim().split(/\s+/)[0] || "";

  type RelRow = {
    id: number;
    slug: string;
    taxon_group: string;
    scientific_name: string;
    common_name: string;
    family: string;
    species_group: string;
    edibility_tag: string;
  };

  const seen = new Set<number>([base.id]);
  const out: Array<RelRow & { relation: string }> = [];

  if (lookalikeNames.length) {
    const placeholders = lookalikeNames.map(() => "?").join(", ");
    const res = await db
      .prepare(
        `SELECT id, slug, taxon_group, scientific_name, common_name, family, species_group, edibility_tag
         FROM bc_taxa
         WHERE taxon_group = ? AND id != ?${visWhere} AND lower(scientific_name) IN (${placeholders})
         ORDER BY scientific_name ASC LIMIT 8`,
      )
      .bind(base.taxon_group, base.id, ...lookalikeNames.map((n) => n.toLowerCase()))
      .all<RelRow>();
    for (const r of res.results ?? []) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ ...r, relation: "Lookalike" });
    }
  }

  if (out.length < 8 && genus.length >= 3) {
    const res = await db
      .prepare(
        `SELECT id, slug, taxon_group, scientific_name, common_name, family, species_group, edibility_tag
         FROM bc_taxa
         WHERE taxon_group = ? AND id != ?${visWhere} AND scientific_name LIKE ?
         ORDER BY scientific_name ASC LIMIT 12`,
      )
      .bind(base.taxon_group, base.id, `${genus} %`)
      .all<RelRow>();
    for (const r of res.results ?? []) {
      if (out.length >= 8) break;
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const isLook = lookalikeLower.has(r.scientific_name.toLowerCase());
      out.push({ ...r, relation: isLook ? "Lookalike" : "Same Genus" });
    }
  }

  if (out.length < 6 && base.family) {
    const res = await db
      .prepare(
        `SELECT id, slug, taxon_group, scientific_name, common_name, family, species_group, edibility_tag
         FROM bc_taxa
         WHERE taxon_group = ? AND id != ?${visWhere} AND family = ?
         ORDER BY scientific_name ASC LIMIT 10`,
      )
      .bind(base.taxon_group, base.id, base.family)
      .all<RelRow>();
    for (const r of res.results ?? []) {
      if (out.length >= 8) break;
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ ...r, relation: "Same Family" });
    }
  }

  c.header("Cache-Control", isCuratorOrAdmin(c) ? "no-store" : "public, max-age=300");
  return c.json({ id: base.id, items: out });
});

/**
 * GET /api/taxa/:id
 * Returns the full record including parsed details_json for the detail modal.
 */
taxaRoutes.get("/api/taxa/:id", async (c) => {
  const idParam = (c.req.param("id") || "").trim();
  const numericId = /^\d+$/.test(idParam) ? Number.parseInt(idParam, 10) : null;
  if (numericId === null || numericId <= 0) {
    return c.json({ error: "Invalid taxon id." }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT
      id, slug, taxon_group, scientific_name, common_name,
      family, species_group, origin_status, provincial_status,
      bc_list, cosewic, edibility_tag, morphology_tags,
      habitat_tags, summary, synonyms, citation, details_json, is_hidden
    FROM bc_taxa WHERE id = ? LIMIT 1`,
  )
    .bind(numericId)
    .first<TaxonDetailRow>();

  if (!row || (row.is_hidden === 1 && !isCuratorOrAdmin(c))) {
    return c.json({ error: "Taxon not found." }, 404);
  }

  const { details_json, ...rest } = row;
  c.header("Cache-Control", isCuratorOrAdmin(c) ? "no-store" : "public, max-age=300");
  return c.json({
    ...rest,
    details: safeJsonParse(details_json),
  });
});
