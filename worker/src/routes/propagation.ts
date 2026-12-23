import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";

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

function parseFields(raw: unknown): Record<string, string> {
  if (typeof raw !== "string" || !raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export const propagationRoutes = new Hono<AppEnv>();

// GET /api/propagation?q=&plant=&binomial=&family=&state=&method=&bcNative=&limit=&offset=
propagationRoutes.get("/api/propagation", async (c) => {
  const db = c.env.DB;
  const q = (c.req.query("q") || "").trim();
  const plant = (c.req.query("plant") || c.req.query("slug") || "").trim();
  const binomial = (c.req.query("binomial") || "").trim();
  const family = (c.req.query("family") || "").trim();
  const state = (c.req.query("state") || "").trim();
  const method = (c.req.query("method") || "").trim();
  const bcNative = c.req.query("bcNative") === "1" || c.req.query("bcNative") === "true";

  const limit = Math.min(Math.max(parseInt(c.req.query("limit") || "30", 10) || 30, 1), 100);
  const offset = Math.max(parseInt(c.req.query("offset") || "0", 10) || 0, 0);

  const fts = q ? buildFtsQuery(q) : "";
  const where: string[] = [];
  const binds: Array<string | number> = [];

  let fromSql = "FROM propagation_protocols p";
  if (fts) {
    fromSql += " JOIN propagation_protocols_fts fts ON fts.rowid = p.id";
    where.push("propagation_protocols_fts MATCH ?");
    binds.push(fts);
  }
  if (plant) {
    where.push("p.matched_plant_slug = ?");
    binds.push(plant);
  }
  if (binomial) {
    where.push("LOWER(p.binomial) = LOWER(?)");
    binds.push(binomial);
  }
  if (family) {
    where.push("LOWER(p.family_scientific) = LOWER(?)");
    binds.push(family);
  }
  if (state) {
    where.push("LOWER(p.state_province) = LOWER(?)");
    binds.push(state);
  }
  if (method) {
    where.push("LOWER(p.propagation_method) = LOWER(?)");
    binds.push(method);
  }
  if (bcNative) {
    where.push("p.is_bc_native = 1");
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`)
    .bind(...binds)
    .first<{ total: number }>();

  const rows = await db
    .prepare(
      `SELECT p.protocol_id, p.source_url, p.matched_plant_slug, p.is_bc_native,
              p.binomial, p.scientific_name, p.common_name, p.synonym,
              p.family_scientific, p.family_common, p.propagation_method,
              p.product_type, p.stock_type, p.state_province, p.year,
              p.ecotype, p.organization, p.citation
       ${fromSql} ${whereSql}
       ORDER BY p.is_bc_native DESC, p.year DESC, p.binomial ASC
       LIMIT ? OFFSET ?`
    )
    .bind(...binds, limit, offset)
    .all();

  return c.json({
    total: Number(countRow?.total || 0),
    limit,
    offset,
    items: rows.results || [],
  });
});

// GET /api/propagation/by-plant/:slug
propagationRoutes.get("/api/propagation/by-plant/:slug", async (c) => {
  const slug = (c.req.param("slug") || "").trim();
  if (!slug) return c.json({ error: "Missing plant slug" }, 400);

  const rows = await c.env.DB.prepare(
    `SELECT protocol_id, source_url, matched_plant_slug, is_bc_native,
            binomial, scientific_name, common_name, family_scientific,
            propagation_method, product_type, stock_type, state_province,
            year, ecotype, organization, citation, fields_json
     FROM propagation_protocols
     WHERE matched_plant_slug = ?
     ORDER BY
       CASE WHEN LOWER(state_province) IN ('british columbia', 'washington', 'oregon', 'idaho', 'alaska') THEN 0 ELSE 1 END,
       year DESC,
       protocol_id ASC
     LIMIT 50`
  )
    .bind(slug)
    .all();

  const items = (rows.results || []).map((r: Record<string, unknown>) => ({
    ...r,
    fields: parseFields(r.fields_json),
    fields_json: undefined,
  }));

  return c.json({ slug, count: items.length, items });
});

// GET /api/propagation/:protocolId
propagationRoutes.get("/api/propagation/:protocolId", async (c) => {
  const protocolId = (c.req.param("protocolId") || "").trim();
  if (!protocolId) return c.json({ error: "Missing protocolId" }, 400);

  const row = await c.env.DB.prepare(
    `SELECT protocol_id, source_url, matched_plant_slug, is_bc_native,
            binomial, scientific_name, common_name, synonym,
            family_scientific, family_common, propagation_method,
            product_type, stock_type, state_province, year,
            ecotype, organization, citation, fields_json
     FROM propagation_protocols
     WHERE protocol_id = ?`
  )
    .bind(protocolId)
    .first<Record<string, unknown>>();

  if (!row) return c.json({ error: "Protocol not found" }, 404);

  return c.json({
    ...row,
    fields: parseFields(row.fields_json),
    fields_json: undefined,
  });
});
