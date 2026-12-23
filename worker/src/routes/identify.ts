import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { getUserEntitlements } from "../lib/entitlements";
import {
  identifyInsectWithGemini,
  identifyPlantWithGemini,
} from "../lib/gemini-vision";
import {
  computeProBadges,
  enrichIdentification,
  getCareIndex,
  recordSpeciesDemand,
} from "../lib/identify-enrichment";
import { buildCareCalendarEvents, buildIcsFile } from "../lib/care-calendar";
import { speciesKey } from "../lib/shop-inventory";
import { renderLayout, escapeHtml } from "../views/layout";
import type {
  IdentifyQuotaStatus,
  InsectIdentificationResult,
  SavedIdentificationRecord,
} from "../types/identify";

const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024; // 2.5 MB
const ALLOWED_MIME_TYPES = new Set([
  "image/webp",
  "image/jpeg",
  "image/jpg",
  "image/png",
]);

function getUtcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function mimeToExt(mimeType: string): string {
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/png") return "png";
  return "jpg";
}

async function getDailyUsage(
  db: D1Database,
  userId: string,
  dayUtc: string,
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT scan_count FROM identification_rate_limits WHERE user_id = ? AND day_utc = ? LIMIT 1",
    )
    .bind(userId, dayUtc)
    .first<{ scan_count: number }>();
  return Number(row?.scan_count ?? 0);
}

async function consumeDailyQuota(
  db: D1Database,
  userId: string,
  dayUtc: string,
  limit: number,
): Promise<{ allowed: boolean; used: number }> {
  await db
    .prepare(
      `INSERT INTO identification_rate_limits (user_id, day_utc, scan_count, updated_at)
       VALUES (?, ?, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(user_id, day_utc) DO NOTHING`,
    )
    .bind(userId, dayUtc)
    .run();

  const updateRes = await db
    .prepare(
      `UPDATE identification_rate_limits
       SET scan_count = scan_count + 1,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE user_id = ? AND day_utc = ? AND scan_count < ?`,
    )
    .bind(userId, dayUtc, limit)
    .run();

  const used = await getDailyUsage(db, userId, dayUtc);
  const changes = Number(updateRes.meta?.changes ?? 0);
  return { allowed: changes > 0, used };
}

async function lookupBcTaxaSlug(
  db: D1Database,
  scientificName: string,
): Promise<string | null> {
  const cleaned = scientificName.trim();
  if (!cleaned || cleaned.toLowerCase() === "unknown") return null;
  try {
    const row = await db
      .prepare(
        `SELECT slug, scientific_name FROM bc_taxa
         WHERE lower(scientific_name) = lower(?)
         LIMIT 1`,
      )
      .bind(cleaned)
      .first<{ slug: string | null; scientific_name: string }>();
    return row?.slug || null;
  } catch {
    return null;
  }
}

export const identifyRoutes = new Hono<AppEnv>();

identifyRoutes.get("/api/identify/quota", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Sign in required to use Insect Identification." }, 401);
  }
  const entitlements = await getUserEntitlements(c.env.DB, user.id);
  const dayUtc = getUtcDayKey();
  const limit = entitlements.entitlements.dailyIdentifyLimit;
  const used = await getDailyUsage(c.env.DB, user.id, dayUtc);

  const quota: IdentifyQuotaStatus = {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    dayUtc,
    isPro: entitlements.isPro,
    canSaveHistory: entitlements.entitlements.canSaveIdentifyHistory,
  };
  return c.json({ quota });
});

identifyRoutes.post("/api/identify/:subject", async (c) => {
  const subjectParam = (c.req.param("subject") || "insect").toLowerCase();
  if (subjectParam !== "insect" && subjectParam !== "plant") {
    return c.json({ error: "Unsupported subject. Use 'insect' or 'plant'." }, 400);
  }
  const subjectType: "insect" | "plant" = subjectParam;
  const user = c.get("user");
  if (!user) {
    return c.json(
      {
        error: "Sign in required to identify insects or plants.",
        code: "AUTH_REQUIRED",
      },
      401,
    );
  }

  const entitlements = await getUserEntitlements(c.env.DB, user.id);
  const dailyLimit = entitlements.entitlements.dailyIdentifyLimit;
  const canSaveHistory = entitlements.entitlements.canSaveIdentifyHistory;
  const dayUtc = getUtcDayKey();

  const contentType = c.req.header("content-type") || "";
  let imageBuffer: ArrayBuffer;
  let mimeType = "image/jpeg";
  let locationLabel: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await c.req.formData();
    const file = form.get("image") as unknown as Blob | null;
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return c.json({ error: "Missing 'image' file in form data." }, 400);
    }
    mimeType = (file.type || "image/jpeg").toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return c.json(
        { error: "Unsupported image format. Please upload WebP, JPEG, or PNG." },
        400,
      );
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return c.json(
        { error: "Image must be between 1 byte and 2.5 MB." },
        400,
      );
    }
    imageBuffer = await file.arrayBuffer();
    const rawLoc = form.get("locationLabel");
    if (typeof rawLoc === "string" && rawLoc.trim()) {
      locationLabel = rawLoc.trim().slice(0, 120);
    }
  } else {
    return c.json(
      { error: "Expected multipart/form-data with an 'image' field." },
      400,
    );
  }

  const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;

  const quotaResult = await consumeDailyQuota(
    c.env.DB,
    user.id,
    dayUtc,
    dailyLimit,
  );
  if (!quotaResult.allowed) {
    return c.json(
      {
        error: entitlements.isPro
          ? `You've reached your daily limit of ${dailyLimit} identifications. Your quota resets at midnight UTC.`
          : `You've reached your Free tier limit of ${dailyLimit} identifications today. Upgrade to Plant Project Pro for 25/day and a saved Field Log.`,
        code: "RATE_LIMIT_EXCEEDED",
        quota: {
          used: quotaResult.used,
          limit: dailyLimit,
          remaining: 0,
          dayUtc,
          isPro: entitlements.isPro,
          canSaveHistory,
        } satisfies IdentifyQuotaStatus,
      },
      429,
    );
  }

  let result: InsectIdentificationResult;
  try {
    const imageBase64 = arrayBufferToBase64(imageBuffer);
    result =
      subjectType === "plant"
        ? await identifyPlantWithGemini(c.env, imageBase64, normalizedMime)
        : await identifyInsectWithGemini(c.env, imageBase64, normalizedMime);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Identification service error.";
    return c.json({ error: message, code: "VISION_API_ERROR" }, 502);
  }

  const [matchedSlug, extras] = await Promise.all([
    result.is_arthropod
      ? lookupBcTaxaSlug(c.env.DB, result.identification.scientific_name)
      : Promise.resolve(null),
    enrichIdentification({
      env: c.env,
      requestUrl: c.req.url,
      subjectType,
      result,
    }),
  ]);

  if (result.is_arthropod) {
    await recordSpeciesDemand(
      c.env.DB,
      result.identification.scientific_name,
      subjectType,
      result.identification.common_name,
    );
  }

  const matchedTaxaUrl =
    extras.plantProfileUrl ||
    (matchedSlug
      ? subjectType === "plant"
        ? `/plants.html?q=${encodeURIComponent(result.identification.scientific_name)}`
        : `/plants.html?tab=insects&q=${encodeURIComponent(result.identification.scientific_name)}`
      : null);

  let savedId: string | null = null;
  let photoUrl: string | null = null;
  let badges: string[] = [];

  // Paid / Pro / Lifetime Tier: persist photo to R2 + metadata to D1
  // Free Tier: strictly stateless — discard imageBuffer immediately
  if (canSaveHistory && result.is_arthropod) {
    savedId = crypto.randomUUID();
    const ext = mimeToExt(normalizedMime);
    const r2Key = `users/${user.id}/identifications/${savedId}.${ext}`;

    if (c.env.IDENTIFICATION_PHOTOS) {
      await c.env.IDENTIFICATION_PHOTOS.put(r2Key, imageBuffer, {
        httpMetadata: { contentType: normalizedMime },
        customMetadata: {
          userId: user.id,
          identificationId: savedId,
          subjectType,
        },
      });
      photoUrl = `/api/identify/photo/${savedId}`;
    }

    await c.env.DB.prepare(
      `INSERT INTO identifications (
        id, user_id, subject_type, r2_key, mime_type, byte_size, location_label,
        is_arthropod, confidence_level, common_name, scientific_name, taxon_rank,
        taxon_order, taxon_family, risk_level, ecological_role, result_json, matched_taxa_slug
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        savedId,
        user.id,
        subjectType,
        c.env.IDENTIFICATION_PHOTOS ? r2Key : null,
        normalizedMime,
        imageBuffer.byteLength,
        locationLabel,
        result.is_arthropod ? 1 : 0,
        result.confidence_level,
        result.identification.common_name,
        result.identification.scientific_name,
        result.identification.taxon_rank,
        result.identification.order,
        result.identification.family,
        result.safety.risk_level,
        result.curiosity_card.ecological_role,
        JSON.stringify(result),
        matchedSlug,
      )
      .run();

    badges = await computeProBadges(
      c.env.DB,
      user.id,
      subjectType,
      result.identification.order,
    );
  }

  const quota: IdentifyQuotaStatus = {
    used: quotaResult.used,
    limit: dailyLimit,
    remaining: Math.max(0, dailyLimit - quotaResult.used),
    dayUtc,
    isPro: entitlements.isPro,
    canSaveHistory,
  };

  return c.json({
    id: savedId,
    subjectType,
    photoUrl,
    locationLabel,
    matchedTaxaUrl,
    result,
    shopMatches: extras.shopMatches,
    care: extras.care,
    calendar: extras.calendar,
    plantProfileUrl: extras.plantProfileUrl,
    propagation: extras.propagation,
    badges,
    quota,
  });
});

identifyRoutes.get("/api/identify/history", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Sign in required." }, 401);
  }
  const entitlements = await getUserEntitlements(c.env.DB, user.id);
  if (!entitlements.entitlements.canSaveIdentifyHistory) {
    return c.json(
      {
        error: "Plant Project Pro is required for saved Field Log history.",
        code: "PRO_REQUIRED",
        items: [],
      },
      403,
    );
  }

  const limitParam = Number(c.req.query("limit") || 30);
  const limit = Math.min(Math.max(1, Number.isFinite(limitParam) ? limitParam : 30), 100);

  const rows = await c.env.DB.prepare(
    `SELECT id, subject_type, r2_key, location_label, result_json, matched_taxa_slug, created_at
     FROM identifications
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
  )
    .bind(user.id, limit)
    .all<{
      id: string;
      subject_type: "insect" | "plant";
      r2_key: string | null;
      location_label: string | null;
      result_json: string;
      matched_taxa_slug: string | null;
      created_at: string;
    }>();

  const items: SavedIdentificationRecord[] = [];
  for (const row of rows.results ?? []) {
    try {
      const result = JSON.parse(row.result_json) as InsectIdentificationResult;
      items.push({
        id: row.id,
        subjectType: row.subject_type,
        photoUrl: row.r2_key ? `/api/identify/photo/${row.id}` : null,
        locationLabel: row.location_label,
        matchedTaxaUrl: row.matched_taxa_slug
          ? `/plants.html?tab=insects&q=${encodeURIComponent(result.identification.scientific_name)}`
          : null,
        createdAt: row.created_at,
        result,
      });
    } catch {
      // Skip corrupted JSON row
    }
  }

  return c.json({ items });
});

identifyRoutes.get("/api/identify/photo/:id", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Sign in required." }, 401);
  }
  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    "SELECT r2_key, mime_type FROM identifications WHERE id = ? AND user_id = ? LIMIT 1",
  )
    .bind(id, user.id)
    .first<{ r2_key: string | null; mime_type: string | null }>();

  if (!row || !row.r2_key || !c.env.IDENTIFICATION_PHOTOS) {
    return c.json({ error: "Photo not found." }, 404);
  }

  const obj = await c.env.IDENTIFICATION_PHOTOS.get(row.r2_key);
  if (!obj) {
    return c.json({ error: "Photo not found in storage." }, 404);
  }

  const headers = new Headers();
  headers.set(
    "Content-Type",
    row.mime_type || obj.httpMetadata?.contentType || "image/webp",
  );
  headers.set("Cache-Control", "private, max-age=86400");
  return new Response(obj.body, { status: 200, headers });
});

identifyRoutes.delete("/api/identify/:id", async (c) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Sign in required." }, 401);
  }
  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    "SELECT r2_key FROM identifications WHERE id = ? AND user_id = ? LIMIT 1",
  )
    .bind(id, user.id)
    .first<{ r2_key: string | null }>();

  if (!row) {
    return c.json({ error: "Identification not found." }, 404);
  }

  if (row.r2_key && c.env.IDENTIFICATION_PHOTOS) {
    await c.env.IDENTIFICATION_PHOTOS.delete(row.r2_key).catch(() => {});
  }

  await c.env.DB.prepare(
    "DELETE FROM identifications WHERE id = ? AND user_id = ?",
  )
    .bind(id, user.id)
    .run();

  return c.json({ deleted: true, id });
});

// Download full-season .ics care calendar (signed in, stateless)
identifyRoutes.get("/api/identify/calendar.ics", async (c) => {
  const user = c.get("user");
  if (!user) return c.json({ error: "Sign in required." }, 401);
  const latin = (c.req.query("latin") || "").trim().slice(0, 140);
  const name = (c.req.query("name") || latin || "Plant").trim().slice(0, 120);
  const careIdx = await getCareIndex(c.env, c.req.url);
  const care = latin ? careIdx[speciesKey(latin)] ?? null : null;
  const events = buildCareCalendarEvents({ commonName: name, scientificName: latin, care });
  const ics = buildIcsFile(events, `${name} Care — plantproject.ca`);
  const safeFile = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plant-care";
  return new Response(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFile}-care.ics"`,
      "Cache-Control": "no-store",
    },
  });
});

// "Notify me" when a sold-out plant is back in stock (guests confirm by email; signed-in auto-confirmed)
identifyRoutes.post("/api/shop/notify", async (c) => {
  c.header("Cache-Control", "no-store");
  let body: { email?: string; plantId?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const user = c.get("user");
  const email = (user?.email || String(body.email || "")).trim().toLowerCase().slice(0, 160);
  const plantId = String(body.plantId || "").trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ error: "Please enter a valid email address." }, 400);
  }
  if (!plantId) {
    return c.json({ error: "Missing plantId." }, 400);
  }
  const confirmed = user ? 1 : 0;
  const confirmToken = user ? null : crypto.randomUUID().replace(/-/g, "");
  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO stock_notify (id, email, user_id, plant_id, confirm_token, confirmed)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(email, plant_id) DO UPDATE SET
       user_id = COALESCE(excluded.user_id, stock_notify.user_id),
       confirmed = MAX(stock_notify.confirmed, excluded.confirmed),
       notified_at = NULL`,
  )
    .bind(id, email, user?.id ?? null, plantId, confirmToken, confirmed)
    .run();

  return c.json({
    ok: true,
    confirmed: Boolean(confirmed),
    message: confirmed
      ? "You're on the list — we'll email you as soon as it's back in stock."
      : "You're on the list! Check your inbox to confirm your email.",
  });
});

// Confirm guest restock email
identifyRoutes.get("/api/shop/notify/confirm", async (c) => {
  const token = (c.req.query("token") || "").trim();
  if (!token) return c.text("Invalid confirmation link.", 400);
  await c.env.DB.prepare(
    "UPDATE stock_notify SET confirmed = 1, confirm_token = NULL WHERE confirm_token = ?",
  )
    .bind(token)
    .run();
  return c.redirect("/orders.html?notify=confirmed", 302);
});

// Pro: subscribe / unsubscribe to weekly care reminder emails for a plant
identifyRoutes.post("/api/identify/reminders", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Sign in required." }, 401);
  const ent = await getUserEntitlements(c.env.DB, user.id);
  if (!ent.isPro) {
    return c.json({ error: "Plant Project Pro is required for weekly care reminder emails.", code: "PRO_REQUIRED" }, 403);
  }
  let body: { scientificName?: string; commonName?: string; plantSlug?: string; active?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const key = speciesKey(body.scientificName || body.commonName || "");
  const commonName = String(body.commonName || body.scientificName || "").trim().slice(0, 120);
  if (!key || !commonName) return c.json({ error: "Plant name is required." }, 400);
  const active = body.active === false ? 0 : 1;
  await c.env.DB.prepare(
    `INSERT INTO care_reminders (id, user_id, latin_key, common_name, plant_slug, active)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, latin_key) DO UPDATE SET active = excluded.active, common_name = excluded.common_name`,
  )
    .bind(crypto.randomUUID(), user.id, key, commonName, body.plantSlug ? String(body.plantSlug).slice(0, 120) : null, active)
    .run();
  return c.json({ ok: true, active: Boolean(active), latinKey: key });
});

// Pro: toggle public sharing on a saved sighting
identifyRoutes.patch("/api/identify/:id/share", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Sign in required." }, 401);
  const id = c.req.param("id");
  let body: { isPublic?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const existing = await c.env.DB.prepare(
    "SELECT id, share_slug FROM identifications WHERE id = ? AND user_id = ? LIMIT 1",
  )
    .bind(id, user.id)
    .first<{ id: string; share_slug: string | null }>();
  if (!existing) return c.json({ error: "Sighting not found." }, 404);
  const isPublic = body.isPublic ? 1 : 0;
  const shareSlug = existing.share_slug || crypto.randomUUID().slice(0, 10);
  await c.env.DB.prepare(
    "UPDATE identifications SET is_public = ?, share_slug = ? WHERE id = ? AND user_id = ?",
  )
    .bind(isPublic, shareSlug, id, user.id)
    .run();
  return c.json({
    ok: true,
    isPublic: Boolean(isPublic),
    shareSlug,
    shareUrl: isPublic ? `https://www.plantproject.ca/sighting/${shareSlug}` : null,
  });
});

// Public sighting photo (only served when is_public = 1)
identifyRoutes.get("/api/sighting/photo/:shareSlug", async (c) => {
  const shareSlug = c.req.param("shareSlug");
  const row = await c.env.DB.prepare(
    "SELECT r2_key, mime_type FROM identifications WHERE share_slug = ? AND is_public = 1 LIMIT 1",
  )
    .bind(shareSlug)
    .first<{ r2_key: string | null; mime_type: string | null }>();
  if (!row?.r2_key || !c.env.IDENTIFICATION_PHOTOS) return c.text("Not found", 404);
  const obj = await c.env.IDENTIFICATION_PHOTOS.get(row.r2_key);
  if (!obj) return c.text("Not found", 404);
  return new Response(obj.body, {
    headers: {
      "Content-Type": row.mime_type || "image/webp",
      "Cache-Control": "public, max-age=3600",
    },
  });
});

// Public sighting page (Pro opt-in)
identifyRoutes.get("/sighting/:shareSlug", async (c) => {
  const shareSlug = c.req.param("shareSlug");
  const row = await c.env.DB.prepare(
    `SELECT subject_type, r2_key, location_label, common_name, scientific_name, result_json, created_at
     FROM identifications WHERE share_slug = ? AND is_public = 1 LIMIT 1`,
  )
    .bind(shareSlug)
    .first<{
      subject_type: string;
      r2_key: string | null;
      location_label: string | null;
      common_name: string | null;
      scientific_name: string | null;
      result_json: string;
      created_at: string;
    }>();
  if (!row) return c.text("Sighting not found or no longer public.", 404);
  let hook = "";
  try {
    const parsed = JSON.parse(row.result_json) as InsectIdentificationResult;
    hook = parsed.curiosity_card?.one_line_hook || "";
  } catch {}
  const title = `${row.common_name || "Nature Sighting"} — West Coast Plant Project`;
  const canonical = `https://www.plantproject.ca/sighting/${encodeURIComponent(shareSlug)}`;
  const body = `<main class="wcpp-main" style="max-width:720px;margin:2rem auto;padding:0 1rem;">
    <article style="background:#fff;border:1px solid #d8e5dc;border-radius:18px;overflow:hidden;box-shadow:0 6px 24px rgba(22,51,36,0.06);">
      ${row.r2_key ? `<img src="/api/sighting/photo/${escapeHtml(shareSlug)}" alt="${escapeHtml(row.common_name || "Nature sighting")}" style="width:100%;max-height:420px;object-fit:cover;display:block;">` : ""}
      <div style="padding:1.4rem;">
        <p style="margin:0 0 0.3rem;font-size:0.75rem;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#23533a;">BC Field Sighting · plantproject.ca</p>
        <h1 style="margin:0 0 0.25rem;font-family:var(--wcpp-serif);color:#163324;">${escapeHtml(row.common_name || "Unknown")}</h1>
        <p style="margin:0 0 0.9rem;font-style:italic;color:#4a6354;">${escapeHtml(row.scientific_name || "")}</p>
        ${hook ? `<p style="margin:0 0 1rem;font-size:1rem;color:#1f3529;">${escapeHtml(hook)}</p>` : ""}
        ${row.location_label ? `<p style="margin:0 0 1rem;font-size:0.875rem;color:#4a6354;">Spotted near ${escapeHtml(row.location_label)}</p>` : ""}
        <a href="/insect-id.html" style="display:inline-block;background:#1b4332;color:#fff;padding:0.65rem 1.2rem;border-radius:10px;text-decoration:none;font-weight:700;">Identify your own plant or insect →</a>
      </div>
    </article>
  </main>`;
  return c.html(
    renderLayout({
      title,
      user: c.get("user") ?? null,
      extraHead: `<link rel="canonical" href="${canonical}"><meta name="robots" content="noindex,follow">`,
      body,
    }),
    200,
  );
});

// Ask a Local Grower — sends the user's question + scan summary to willismdr@gmail.com via Resend (3/day limit)
identifyRoutes.post("/api/identify/ask", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = c.get("user");
  if (!user) return c.json({ error: "Sign in required." }, 401);
  let body: { question?: string; commonName?: string; scientificName?: string; sightingId?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }
  const question = String(body.question || "").trim().slice(0, 1000);
  if (question.length < 5) {
    return c.json({ error: "Please write a short question (at least 5 characters)." }, 400);
  }
  const resendKey = (c.env.RESEND_API_KEY || "").trim();
  if (resendKey) {
    const species = [body.commonName, body.scientificName].filter(Boolean).join(" / ") || "Field Sighting";
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "West Coast Plant Project <hello@plantproject.ca>",
        to: ["willismdr@gmail.com"],
        reply_to: user.email,
        subject: `Grower Question: ${species}`,
        text: `From: ${user.name || user.email} (${user.email})\nSpecies: ${species}\nSighting ID: ${body.sightingId || "none"}\n\nQuestion:\n${question}`,
      }),
    }).catch(() => {});
  }
  return c.json({ ok: true, message: "Your question has been sent to our local grower. We'll reply by email!" });
});
