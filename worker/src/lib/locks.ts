import type { AuthUser } from "./auth";
import { getUserEntitlements } from "./entitlements";

export type LockScope = "page" | "element";
export type LockDisplayMode = "overlay" | "hide";

export type ContentLockRow = {
  id: string;
  scope: LockScope;
  path: string;
  selector: string;
  label: string;
  message: string;
  display_mode: LockDisplayMode;
  enabled: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ClientLockPayload = {
  canBypass: boolean;
  isAdmin: boolean;
  path: string;
  locks: Array<{
    id: string;
    scope: LockScope;
    path: string;
    selector: string;
    label: string;
    message: string;
    displayMode: LockDisplayMode;
    enabled: boolean;
  }>;
};

const PROTECTED_EXACT_PATHS = new Set<string>([
  "/",
  "/index.html",
  "/login",
  "/signup",
  "/register",
  "/pricing",
  "/billing",
  "/unsubscribe",
  "/privacy",
  "/privacy.html",
  "/terms",
  "/contact",
  "/delete-account",
  "/app",
  "/app.html",
  "/offline.html",
  "/admin",
  "/admin.html",
  "/header.html",
  "/footer.html",
  "/sidebar.html",
  "/404.html",
]);

const PROTECTED_PREFIXES = ["/api/", "/auth/", "/admin/"];

export function normalizeLockPath(rawPath: string): string {
  const trimmed = (rawPath || "").trim();
  if (!trimmed) return "/";
  if (trimmed === "*") return "*";
  let clean = trimmed.split("?")[0]?.split("#")[0] ?? "/";
  if (!clean.startsWith("/")) {
    clean = `/${clean}`;
  }
  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

export function isProtectedLockPath(rawPath: string): boolean {
  const path = normalizeLockPath(rawPath);
  if (path === "*") return false;
  if (PROTECTED_EXACT_PATHS.has(path)) return true;
  return PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function isAdminRole(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  return String(user.role || "").toUpperCase() === "ADMIN";
}

export async function canUserBypassLocks(
  db: D1Database,
  user: AuthUser | null,
): Promise<boolean> {
  if (!user) return false;
  const role = String(user.role || "").toUpperCase();
  if (role === "ADMIN" || role === "CURATOR") {
    return true;
  }
  try {
    const entitlements = await getUserEntitlements(db, user.id);
    return Boolean(entitlements.isPro);
  } catch {
    return false;
  }
}

export async function getLocksForPath(
  db: D1Database,
  rawPath: string,
  includeDisabled = false,
): Promise<ContentLockRow[]> {
  const path = normalizeLockPath(rawPath);
  try {
    const sql = includeDisabled
      ? `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
         FROM content_locks
         WHERE path = ? OR path = '*'
         ORDER BY scope ASC, created_at DESC`
      : `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
         FROM content_locks
         WHERE (path = ? OR path = '*') AND enabled = 1
         ORDER BY scope ASC, created_at DESC`;
    const result = await db.prepare(sql).bind(path).all<ContentLockRow>();
    return result.results ?? [];
  } catch {
    // Gracefully degrade if migration hasn't been applied yet
    return [];
  }
}

export async function listAllLocks(
  db: D1Database,
  pathFilter?: string,
): Promise<ContentLockRow[]> {
  try {
    if (pathFilter && pathFilter.trim()) {
      const normalized = normalizeLockPath(pathFilter);
      const res = await db
        .prepare(
          `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
           FROM content_locks
           WHERE path = ?
           ORDER BY updated_at DESC, created_at DESC`,
        )
        .bind(normalized)
        .all<ContentLockRow>();
      return res.results ?? [];
    }
    const res = await db
      .prepare(
        `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
         FROM content_locks
         ORDER BY updated_at DESC, created_at DESC`,
      )
      .all<ContentLockRow>();
    return res.results ?? [];
  } catch {
    return [];
  }
}

export function serializeLocksForClient(payload: ClientLockPayload): string {
  return JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function toClientLockPayload(
  path: string,
  locks: ContentLockRow[],
  canBypass: boolean,
  isAdmin: boolean,
): ClientLockPayload {
  return {
    canBypass,
    isAdmin,
    path: normalizeLockPath(path),
    locks: locks.map((row) => ({
      id: row.id,
      scope: row.scope,
      path: row.path,
      selector: row.selector,
      label: row.label,
      message: row.message,
      displayMode: row.display_mode === "hide" ? "hide" : "overlay",
      enabled: Boolean(row.enabled),
    })),
  };
}

export async function upsertContentLock(
  db: D1Database,
  input: {
    scope: LockScope;
    path: string;
    selector?: string;
    label?: string;
    message?: string;
    displayMode?: LockDisplayMode;
    enabled?: boolean;
    createdBy?: string | null;
  },
): Promise<ContentLockRow> {
  const scope: LockScope = input.scope === "element" ? "element" : "page";
  const path = normalizeLockPath(input.path);
  const selector = scope === "element" ? (input.selector || "").trim() : "";
  const label = (input.label || "").trim().slice(0, 140);
  const message = (input.message || "").trim().slice(0, 400);
  const displayMode: LockDisplayMode =
    input.displayMode === "hide" ? "hide" : "overlay";
  const enabled = input.enabled === false ? 0 : 1;

  if (scope === "page" && isProtectedLockPath(path)) {
    throw new Error(`Protected system route cannot be locked: ${path}`);
  }
  if (scope === "element" && !selector) {
    throw new Error("A CSS selector is required for element locks.");
  }

  const existing = await db
    .prepare(
      `SELECT id FROM content_locks WHERE scope = ? AND path = ? AND selector = ? LIMIT 1`,
    )
    .bind(scope, path, selector)
    .first<{ id: string }>();

  const id = existing?.id ?? crypto.randomUUID();
  if (existing) {
    await db
      .prepare(
        `UPDATE content_locks
         SET label = ?, message = ?, display_mode = ?, enabled = ?, updated_at = datetime('now')
         WHERE id = ?`,
      )
      .bind(label, message, displayMode, enabled, id)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO content_locks (id, scope, path, selector, label, message, display_mode, enabled, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        scope,
        path,
        selector,
        label,
        message,
        displayMode,
        enabled,
        input.createdBy ?? null,
      )
      .run();
  }

  const saved = await db
    .prepare(
      `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
       FROM content_locks WHERE id = ? LIMIT 1`,
    )
    .bind(id)
    .first<ContentLockRow>();

  if (!saved) {
    throw new Error("Failed to save content lock.");
  }
  return saved;
}

export async function updateContentLock(
  db: D1Database,
  id: string,
  patch: {
    enabled?: boolean;
    displayMode?: LockDisplayMode;
    label?: string;
    message?: string;
    selector?: string;
  },
): Promise<ContentLockRow | null> {
  const existing = await db
    .prepare(
      `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
       FROM content_locks WHERE id = ? LIMIT 1`,
    )
    .bind(id)
    .first<ContentLockRow>();

  if (!existing) return null;

  const nextEnabled =
    patch.enabled === undefined ? existing.enabled : patch.enabled ? 1 : 0;
  const nextMode: LockDisplayMode =
    patch.displayMode === undefined
      ? existing.display_mode
      : patch.displayMode === "hide"
        ? "hide"
        : "overlay";
  const nextLabel =
    patch.label === undefined
      ? existing.label
      : patch.label.trim().slice(0, 140);
  const nextMessage =
    patch.message === undefined
      ? existing.message
      : patch.message.trim().slice(0, 400);
  const nextSelector =
    patch.selector === undefined || existing.scope === "page"
      ? existing.selector
      : patch.selector.trim();

  await db
    .prepare(
      `UPDATE content_locks
       SET enabled = ?, display_mode = ?, label = ?, message = ?, selector = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(nextEnabled, nextMode, nextLabel, nextMessage, nextSelector, id)
    .run();

  return db
    .prepare(
      `SELECT id, scope, path, selector, label, message, display_mode, enabled, created_by, created_at, updated_at
       FROM content_locks WHERE id = ? LIMIT 1`,
    )
    .bind(id)
    .first<ContentLockRow>();
}

export async function deleteContentLock(
  db: D1Database,
  id: string,
): Promise<boolean> {
  const res = await db
    .prepare(`DELETE FROM content_locks WHERE id = ?`)
    .bind(id)
    .run();
  return Boolean(res.meta?.changes && res.meta.changes > 0);
}
