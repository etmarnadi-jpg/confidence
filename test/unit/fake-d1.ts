// A D1-shaped in-memory SQLite with every migration applied (the same shape as the one in
// dashboard.test.ts), for unit tests that run the whole Worker app. Not a test file itself.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function fakeD1(appDir: string) {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  const dir = join(appDir, "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, f), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() {
      return { results: db.prepare(sql).all(...(args as never[])), success: true, meta: {} };
    },
    async first(col?: string) {
      const row = db.prepare(sql).get(...(args as never[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      return col === undefined ? row : row[col];
    },
    async run() {
      const r = db.prepare(sql).run(...(args as never[]));
      return { success: true, meta: { changes: Number(r.changes) } };
    },
    async raw() {
      return db.prepare(sql).all(...(args as never[])).map((r) => Object.values(r as object));
    },
    /** One statement of a batch: D1 gives each one its rows (a SELECT or RETURNING) and its changes. */
    async batchItem() {
      if (/^\s*(SELECT|WITH)\b|\bRETURNING\b/i.test(sql)) {
        const results = db.prepare(sql).all(...(args as never[]));
        return { results, success: true, meta: { changes: /^\s*(SELECT|WITH)\b/i.test(sql) ? 0 : results.length } };
      }
      const r = db.prepare(sql).run(...(args as never[]));
      return { results: [], success: true, meta: { changes: Number(r.changes) } };
    },
  });
  const d1 = {
    prepare: (sql: string) => stmt(sql),
    batch: async (s: Array<{ batchItem(): Promise<unknown> }>) => {
      const out = [];
      for (const x of s) out.push(await x.batchItem());
      return out;
    },
    exec: async (q: string) => db.exec(q),
  };
  return { db, d1 };
}
