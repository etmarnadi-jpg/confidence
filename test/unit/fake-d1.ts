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
  });
  const d1 = {
    prepare: (sql: string) => stmt(sql),
    batch: async (s: Array<{ run(): Promise<unknown> }>) => {
      const out = [];
      for (const x of s) out.push(await x.run());
      return out;
    },
    exec: async (q: string) => db.exec(q),
  };
  return { db, d1 };
}
