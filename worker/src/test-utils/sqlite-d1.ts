// @ts-nocheck
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Minimal Cloudflare D1 shim backed by Node's built-in SQLite (node:sqlite), for tests that should
 * run real SQL (constraints, ON CONFLICT, MAX(), batches) instead of hand-rolled mocks.
 */
type Row = Record<string, unknown>;
interface SqliteStatement {
  all(...p: unknown[]): Row[];
  get(...p: unknown[]): Row | undefined;
  run(...p: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

const req = createRequire(import.meta.url);

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));
}

class ShimStatement {
  constructor(
    private db: SqliteDb,
    private sql: string,
    private params: unknown[] = [],
  ) {}
  bind(...params: unknown[]) {
    return new ShimStatement(this.db, this.sql, normalizeParams(params));
  }
  async first<T = Row>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params);
    if (!row) return null;
    return (col ? (row[col] as T) : ({ ...row } as T)) ?? null;
  }
  async all<T = Row>(): Promise<{ results: T[]; success: true; meta: Record<string, unknown> }> {
    const rows = this.db.prepare(this.sql).all(...this.params).map((r) => ({ ...r })) as T[];
    return { results: rows, success: true, meta: {} };
  }
  async run(): Promise<{ success: true; meta: { changes: number; last_row_id: number } }> {
    const res = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(res.changes), last_row_id: Number(res.lastInsertRowid) } };
  }
  /** Synchronous execution used by batch(). */
  _exec() {
    const trimmed = this.sql.trim().toUpperCase();
    if (trimmed.startsWith("SELECT") || trimmed.includes(" RETURNING ")) {
      return { results: this.db.prepare(this.sql).all(...this.params), success: true, meta: {} };
    }
    const res = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(res.changes) }, results: [] };
  }
}

export function createSqliteD1(migrationFiles: string[], extraSql = "") {
  const { DatabaseSync } = req("node:sqlite") as { DatabaseSync: new (p: string) => SqliteDb };
  const raw = new DatabaseSync(":memory:");
  const root = resolve(__dirname, "../../..");
  for (const f of migrationFiles) {
    raw.exec(readFileSync(resolve(root, "migrations", f), "utf8"));
  }
  if (extraSql) raw.exec(extraSql);
  const d1 = {
    prepare: (sql: string) => new ShimStatement(raw, sql),
    async batch(stmts: ShimStatement[]) {
      raw.exec("BEGIN");
      try {
        const out = stmts.map((s) => s._exec());
        raw.exec("COMMIT");
        return out;
      } catch (err) {
        raw.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(sql: string) {
      raw.exec(sql);
      return { count: 1, duration: 0 };
    },
    raw,
  };
  return d1;
}
