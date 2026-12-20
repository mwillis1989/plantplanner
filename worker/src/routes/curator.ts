import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { requireAdminApi } from "../middleware/session";

export const curatorRoutes = new Hono<AppEnv>();

interface CuratorBucket {
  patches: Record<string, Record<string, unknown>>;
  added: Record<string, unknown>[];
  deleted: string[];
  addedColumns: string[];
  fullReplace: Record<string, unknown>[] | null;
}

interface CuratorLogEntry {
  datasetKey: string;
  recordId?: string;
  label?: string;
  fields?: string[];
  action?: "update" | "add" | "delete" | "column" | "replace";
  page?: string;
}

function emptyBucket(): CuratorBucket {
  return { patches: {}, added: [], deleted: [], addedColumns: [], fullReplace: null };
}

function normalizeBucket(raw: unknown): CuratorBucket {
  if (!raw || typeof raw !== "object") return emptyBucket();
  const obj = raw as Record<string, unknown>;
  return {
    patches: obj.patches && typeof obj.patches === "object" && !Array.isArray(obj.patches)
      ? (obj.patches as Record<string, Record<string, unknown>>)
      : {},
    added: Array.isArray(obj.added) ? (obj.added as Record<string, unknown>[]) : [],
    deleted: Array.isArray(obj.deleted) ? obj.deleted.map(String) : [],
    addedColumns: Array.isArray(obj.addedColumns) ? obj.addedColumns.map(String) : [],
    fullReplace: Array.isArray(obj.fullReplace) ? (obj.fullReplace as Record<string, unknown>[]) : null,
  };
}

function mergeBuckets(base: CuratorBucket, incoming: CuratorBucket): CuratorBucket {
  if (incoming.fullReplace !== null) {
    return {
      patches: {},
      added: [],
      deleted: [],
      addedColumns: Array.from(new Set([...base.addedColumns, ...incoming.addedColumns])),
      fullReplace: incoming.fullReplace,
    };
  }
  const merged: CuratorBucket = {
    patches: { ...base.patches },
    added: [...base.added],
    deleted: Array.from(new Set([...base.deleted, ...incoming.deleted])),
    addedColumns: Array.from(new Set([...base.addedColumns, ...incoming.addedColumns])),
    fullReplace: base.fullReplace,
  };
  for (const [recId, fields] of Object.entries(incoming.patches)) {
    if (!fields || typeof fields !== "object") continue;
    const nextPatch: Record<string, unknown> = { ...(merged.patches[recId] || {}) };
    for (const [fk, fv] of Object.entries(fields)) {
      if (fv === null) {
        delete nextPatch[fk];
      } else if (
        (fk === "headings" || fk === "blocks") &&
        fv &&
        typeof fv === "object" &&
        !Array.isArray(fv)
      ) {
        const curMap =
          nextPatch[fk] &&
          typeof nextPatch[fk] === "object" &&
          !Array.isArray(nextPatch[fk])
            ? { ...(nextPatch[fk] as Record<string, unknown>) }
            : {};
        for (const [hk, hv] of Object.entries(fv as Record<string, unknown>)) {
          if (hv === null || hv === "") delete curMap[hk];
          else curMap[hk] = hv;
        }
        if (Object.keys(curMap).length > 0) nextPatch[fk] = curMap;
        else delete nextPatch[fk];
      } else {
        nextPatch[fk] = fv;
      }
    }
    if (Object.keys(nextPatch).length > 0) {
      merged.patches[recId] = nextPatch;
    } else {
      delete merged.patches[recId];
    }
  }
  for (const rec of incoming.added) {
    const key = String(rec.URL_Slug || rec.id || rec.name || "");
    if (key) {
      const idx = merged.added.findIndex(
        (r) => String(r.URL_Slug || r.id || r.name || "") === key
      );
      if (idx >= 0) merged.added[idx] = { ...merged.added[idx], ...rec };
      else merged.added.push(rec);
    } else {
      merged.added.push(rec);
    }
  }
  if (incoming.deleted.length) {
    const delSet = new Set(incoming.deleted);
    merged.added = merged.added.filter(
      (r) => !delSet.has(String(r.URL_Slug || r.id || r.name || ""))
    );
    for (const delId of delSet) {
      delete merged.patches[delId];
    }
  }
  return merged;
}

function getPacificDateTime(): { date: string; time: string } {
  const now = new Date();
  const fmtDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const fmtTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Vancouver",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return { date: fmtDate, time: fmtTime };
}

function datasetToPage(datasetKey: string): string {
  const map: Record<string, string> = {
    plants_212: "plants.html",
    plants_master: "plants.html",
    bios_base: "bios.html",
    garden_crops: "garden.html",
    site_updates: "updates.html",
    site_copy: "site-wide",
  };
  return map[datasetKey] || "plants.html";
}

const HIDDEN_PUBLIC_FIELDS = new Set([
  "url_slug",
  "id",
  "row_id",
  "source_sheet",
  "curator_notes",
  "internal_notes",
  "admin_notes",
  "status",
  "sort_order",
]);

const FIELD_FRIENDLY_MAP: Record<string, string> = {
  root_formation: "root profile",
  companion_plants: "companion planting",
  propagation_methods_cultivars: "propagation",
  pest_susceptibility: "pest & disease notes",
  nursery_availability: "nursery availability",
  height_display: "mature size",
  stems_bark_morphology: "bark & stems",
  bark_twig_id: "bark & twigs",
  description_botanical: "botanical description",
  fire_ecology: "fire ecology",
  foliage_persistence: "foliage & seasonal notes",
  flower_anatomy_details: "flower details",
  flower_colour: "flower colour",
  leaf_morphology_details: "leaf details",
  soil_preferences_narrative: "soil preferences",
  scent_profile: "fragrance",
  sun_light: "sunlight needs",
  water_moisture: "watering & moisture",
  key_id_features: "identification notes",
  warnings_toxicity_pests: "safety notes",
  common_bee_visitors: "pollinator notes",
  host_bees_insects_damage: "wildlife & host notes",
};

function humanizeField(f: string): string {
  const key = String(f || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (!key || HIDDEN_PUBLIC_FIELDS.has(key)) return "";
  if (FIELD_FRIENDLY_MAP[key]) return FIELD_FRIENDLY_MAP[key];
  if (
    key.includes("salishan") ||
    key.includes("hulquminum") ||
    key.includes("halqemeylem") ||
    key.includes("sencoten") ||
    key.includes("indigenous") ||
    key.includes("first_nations")
  ) {
    return "Indigenous plant names";
  }
  return key.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

function formatSpeciesLabel(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) return "plant profile";
  if (/^[a-z0-9]+-[a-z0-9-]+$/.test(s)) {
    const words = s.split("-").filter(Boolean);
    return words
      .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(" ");
  }
  return s;
}

function buildConsolidatedSummary(entries: CuratorLogEntry[]): { page: string; summary: string } {
  const pages = new Set<string>();
  const parts: string[] = [];

  for (const e of entries) {
    const p = (e.page || datasetToPage(e.datasetKey)).trim();
    if (p && !p.startsWith("admin")) pages.add(p);
  }

  const maxListed = 4;
  const listed = entries.slice(0, maxListed);
  for (const e of listed) {
    const name = formatSpeciesLabel(e.label || e.recordId || e.datasetKey || "plant profile");
    const fields = Array.from(
      new Set((Array.isArray(e.fields) ? e.fields : []).map(humanizeField).filter(Boolean))
    );
    if (e.action === "add") {
      parts.push(`added ${name}`);
    } else if (e.action === "delete") {
      parts.push(`retired ${name}`);
    } else if (e.action === "column") {
      parts.push(`expanded plant profile details`);
    } else if (fields.length > 0) {
      const shownFields = fields.slice(0, 3).join(", ");
      parts.push(`${name} (${shownFields})`);
    } else {
      parts.push(name);
    }
  }

  const extraCount = entries.length - maxListed;
  const lead = entries.length === 1 ? "Updated" : "Updated plant profiles for";
  let body = parts.join(", ");
  if (extraCount > 0) {
    body += `, and ${extraCount} more ${extraCount === 1 ? "species" : "species"}`;
  }
  const summary = `${lead} ${body}.`;
  const page = Array.from(pages).join(", ") || "plants.html";
  return { page, summary };
}

curatorRoutes.get("/api/curator/overrides", async (c) => {
  try {
    const res = await c.env.DB.prepare(
      "SELECT dataset_key, bucket_json FROM curator_overrides"
    ).all<{ dataset_key: string; bucket_json: string }>();
    const overrides: Record<string, CuratorBucket> = {};
    for (const row of res.results || []) {
      try {
        overrides[row.dataset_key] = normalizeBucket(JSON.parse(row.bucket_json));
      } catch {
        // skip malformed row
      }
    }
    return c.json(
      { overrides },
      200,
      { "Cache-Control": "no-store" }
    );
  } catch (err) {
    return c.json({ overrides: {}, error: String(err) }, 200, { "Cache-Control": "no-store" });
  }
});

curatorRoutes.post("/api/curator/save", requireAdminApi, async (c) => {
  const user = c.get("user");
  let body: { changes?: Record<string, unknown>; logEntries?: CuratorLogEntry[] };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const changes = body.changes && typeof body.changes === "object" ? body.changes : {};
  const logEntries = Array.isArray(body.logEntries) ? body.logEntries : [];
  const nowIso = new Date().toISOString();
  const updatedBy = user?.email || user?.id || "curator";

  let savedDatasets = 0;
  for (const [datasetKey, rawBucket] of Object.entries(changes)) {
    if (!datasetKey || typeof datasetKey !== "string" || datasetKey.length > 80) continue;
    const incoming = normalizeBucket(rawBucket);
    const hasData =
      Object.keys(incoming.patches).length > 0 ||
      incoming.added.length > 0 ||
      incoming.deleted.length > 0 ||
      incoming.addedColumns.length > 0 ||
      incoming.fullReplace !== null;
    if (!hasData) continue;

    const existingRow = await c.env.DB.prepare(
      "SELECT bucket_json FROM curator_overrides WHERE dataset_key = ?"
    )
      .bind(datasetKey)
      .first<{ bucket_json: string }>();

    const base = existingRow
      ? normalizeBucket(JSON.parse(existingRow.bucket_json))
      : emptyBucket();
    const merged = mergeBuckets(base, incoming);

    await c.env.DB.prepare(
      `INSERT INTO curator_overrides (dataset_key, bucket_json, updated_at, updated_by)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(dataset_key) DO UPDATE SET
         bucket_json = excluded.bucket_json,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by`
    )
      .bind(datasetKey, JSON.stringify(merged), nowIso, updatedBy)
      .run();
    savedDatasets++;
  }

  // Consolidate into today's "What's New" entry in site_updates
  const { date, time } = getPacificDateTime();
  const updateId = `curator-${date}`;

  // Build log entries from changes if none were explicitly provided
  const effectiveEntries: CuratorLogEntry[] = logEntries.length > 0 ? logEntries : [];
  if (effectiveEntries.length === 0) {
    for (const [datasetKey, rawBucket] of Object.entries(changes)) {
      if (datasetKey === "site_updates") continue;
      const b = normalizeBucket(rawBucket);
      for (const [recId, fieldsObj] of Object.entries(b.patches)) {
        effectiveEntries.push({
          datasetKey,
          recordId: recId,
          label: recId,
          fields: Object.keys(fieldsObj || {}),
          action: "update",
          page: datasetToPage(datasetKey),
        });
      }
      for (const rec of b.added) {
        const recId = String(rec.URL_Slug || rec.id || rec.name || "new-entry");
        effectiveEntries.push({
          datasetKey,
          recordId: recId,
          label: String(rec.Common_Name || rec.Botanical_Name || recId),
          action: "add",
          page: datasetToPage(datasetKey),
        });
      }
      for (const recId of b.deleted) {
        effectiveEntries.push({
          datasetKey,
          recordId: recId,
          label: recId,
          action: "delete",
          page: datasetToPage(datasetKey),
        });
      }
    }
  }

  const nonMetaEntries = effectiveEntries.filter((e) => e.datasetKey !== "site_updates");
  let consolidatedSummary: string | null = null;

  if (nonMetaEntries.length > 0) {
    const existingUpdate = await c.env.DB.prepare(
      "SELECT details_json FROM site_updates WHERE id = ?"
    )
      .bind(updateId)
      .first<{ details_json: string | null }>();

    let details: CuratorLogEntry[] = [];
    if (existingUpdate?.details_json) {
      try {
        const parsed = JSON.parse(existingUpdate.details_json);
        if (Array.isArray(parsed)) details = parsed;
      } catch {
        details = [];
      }
    }

    for (const item of nonMetaEntries) {
      const idx = details.findIndex(
        (d) => d.datasetKey === item.datasetKey && d.recordId === item.recordId
      );
      if (idx >= 0) {
        const prev = details[idx];
        const mergedFields = Array.from(
          new Set([...(prev.fields || []), ...(item.fields || [])])
        );
        details[idx] = {
          ...prev,
          label: item.label || prev.label,
          fields: mergedFields,
          action: item.action || prev.action,
          page: item.page || prev.page,
        };
      } else {
        details.push(item);
      }
    }

    const built = buildConsolidatedSummary(details);
    consolidatedSummary = built.summary;

    await c.env.DB.prepare(
      `INSERT INTO site_updates (id, date, time, page, summary, details_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         time = excluded.time,
         page = excluded.page,
         summary = excluded.summary,
         details_json = excluded.details_json,
         updated_at = excluded.updated_at`
    )
      .bind(
        updateId,
        date,
        time,
        built.page,
        built.summary,
        JSON.stringify(details),
        nowIso,
        nowIso
      )
      .run();
  }

  return c.json({
    ok: true,
    savedDatasets,
    date,
    time,
    summary: consolidatedSummary,
  });
});

curatorRoutes.get("/api/updates", async (c) => {
  try {
    const res = await c.env.DB.prepare(
      "SELECT id, date, time, page, summary FROM site_updates ORDER BY date DESC, time DESC LIMIT 200"
    ).all<{ id: string; date: string; time: string; page: string; summary: string }>();

    const updates = (res.results || []).map((r) => ({
      id: r.id,
      Date: r.date,
      Time: r.time,
      Page: r.page,
      Summary: r.summary,
    }));

    return c.json({ updates }, 200, { "Cache-Control": "no-store" });
  } catch (err) {
    return c.json({ updates: [], error: String(err) }, 200, { "Cache-Control": "no-store" });
  }
});

curatorRoutes.delete("/api/updates/:id", requireAdminApi, async (c) => {
  const id = c.req.param("id");
  if (!id) return c.json({ error: "Missing id" }, 400);
  await c.env.DB.prepare("DELETE FROM site_updates WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});
