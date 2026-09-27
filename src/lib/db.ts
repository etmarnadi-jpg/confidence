/**
 * Every table that holds a user's rows, for export (§4.3 GET /api/export) and
 * account delete (§4.3 DELETE /api/account). Later phases add their tables
 * here; a table that does not exist yet in D1 is skipped.
 *
 * Order matters for delete: children first, `users` last.
 */
export interface UserTable {
  table: string;
  /** Column holding the user's id (or email, for `sign_in_codes` and the old `magic_links`). */
  column: string;
  by: "user_id" | "email";
  /** Columns never exported (secrets). */
  omit?: string[];
  /** Column list for the export's SELECT (default `*`). */
  select?: string;
  /** The `photos` table (R12): listed by id and URL, the bytes are never embedded in the export. */
  photoUrls?: boolean;
  /** Rows per page when streaming the export. */
  page?: number;
  /** More columns that also hold the user's id (a row about two people). */
  or?: string[];
  /** Match `or` on delete only; the export keeps to `column` (the user's own side). */
  orDeleteOnly?: boolean;
}

/** WHERE clause for one table: `column = ?1` (OR each `or` column = ?1). */
export function userWhere(t: UserTable, forDelete: boolean): string {
  const cols = [t.column, ...(t.or && (forDelete || !t.orDeleteOnly) ? t.or : [])];
  return cols.map((c) => `${c} = ?1`).join(" OR ");
}

export const USER_TABLES: UserTable[] = [
  // Phase A (R3): the days a streak freeze covered.
  { table: "streak_freezes", column: "user_id", by: "user_id" },
  // Phase 5. Friendships and challenges involve two people: a delete removes
  // both sides; the export shows the user's own friendship rows and every
  // challenge they are in.
  { table: "friendships", column: "user_id", by: "user_id", or: ["friend_id"], orDeleteOnly: true },
  { table: "challenges", column: "creator_id", by: "user_id", or: ["opponent_id"] },
  { table: "push_subscriptions", column: "user_id", by: "user_id" },
  { table: "notifications", column: "user_id", by: "user_id" },
  // Phase 4 (children before parents; progress_photos before photos)
  { table: "workout_sets", column: "user_id", by: "user_id" },
  { table: "workouts", column: "user_id", by: "user_id" },
  { table: "routine_exercises", column: "user_id", by: "user_id" },
  { table: "routines", column: "user_id", by: "user_id" },
  { table: "bodyweight_log", column: "user_id", by: "user_id" },
  { table: "progress_photos", column: "user_id", by: "user_id" },
  { table: "focus_breaks", column: "user_id", by: "user_id" },
  { table: "focus_sessions", column: "user_id", by: "user_id" },
  { table: "focus_settings", column: "user_id", by: "user_id" },
  { table: "breathing_sessions", column: "user_id", by: "user_id" },
  // Phase 3 (messages before threads)
  { table: "coach_messages", column: "user_id", by: "user_id" },
  { table: "coach_threads", column: "user_id", by: "user_id" },
  { table: "voice_sessions", column: "user_id", by: "user_id" },
  { table: "recipes", column: "user_id", by: "user_id" },
  { table: "meals", column: "user_id", by: "user_id" },
  { table: "scans", column: "user_id", by: "user_id" },
  // Phase 2 (children before parents)
  { table: "journal_entries", column: "user_id", by: "user_id" },
  { table: "task_completions", column: "user_id", by: "user_id" },
  { table: "plan_tasks", column: "user_id", by: "user_id" },
  { table: "plans", column: "user_id", by: "user_id" },
  { table: "xp_events", column: "user_id", by: "user_id" },
  // Fix round (8.33): the daily XP-cap ledger.
  { table: "xp_caps", column: "user_id", by: "user_id" },
  // Final fixes part 1 (R2-7): what each task tick paid, so an untick takes it back.
  { table: "tick_awards", column: "user_id", by: "user_id" },
  { table: "streaks", column: "user_id", by: "user_id" },
  { table: "user_badges", column: "user_id", by: "user_id" },
  { table: "quest_progress", column: "user_id", by: "user_id" },
  { table: "quiz_answers", column: "user_id", by: "user_id" },
  { table: "confidence_history", column: "user_id", by: "user_id" },
  { table: "usage_counters", column: "user_id", by: "user_id" },
  { table: "model_calls", column: "user_id", by: "user_id" },
  // Phase 1
  {
    table: "photos",
    column: "user_id",
    by: "user_id",
    select:
      "id, user_id, kind, mime, length(bytes) AS size_bytes, created_at, updated_at, " +
      "(SELECT s.id FROM scans s, json_each(s.photo_keys) j WHERE s.user_id = photos.user_id AND j.value = photos.id LIMIT 1) AS scan_id, " +
      "(SELECT pp.id FROM progress_photos pp WHERE pp.user_id = photos.user_id AND pp.photo_id = photos.id LIMIT 1) AS progress_photo_id",
    photoUrls: true,
  },
  { table: "invite_codes", column: "owner_user_id", by: "user_id" },
  { table: "profiles", column: "user_id", by: "user_id" },
  { table: "sessions", column: "user_id", by: "user_id", omit: ["token_hash"] },
  // Part A: the sign-in code waiting for this address (the code itself is never stored).
  { table: "sign_in_codes", column: "email", by: "email", omit: ["code_hash"] },
  // Retired with the magic link (Part A); rows from before it are still exported and deleted.
  { table: "magic_links", column: "email", by: "email", omit: ["token_hash"] },
  { table: "users", column: "id", by: "user_id", omit: ["password_hash"] },
];

export async function existingTables(db: D1Database): Promise<Set<string>> {
  const rows = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
  return new Set(rows.results.map((r) => r.name));
}

export function blobToBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (Array.isArray(v)) return Uint8Array.from(v as number[]);
  return new Uint8Array(0);
}

// ---------------------------------------------------------------- D1 statement counter (Phase A, R2)
// The free plan allows 50 D1 statements per Worker invocation. The app calls
// `c.env.DB` everywhere, so the first middleware swaps in this wrapper once per
// request; it counts every executed first/run/all/raw, every statement inside a
// batch, and exec, and the request log line prints the count as `d1`.

export interface D1Counter {
  n: number;
}

// Fix round (24 Sep): D1 now and then answers "D1_ERROR: internal error" for a second
// or two (seen in the Workers logs of the test Worker: the first query of a request
// fails, the request answers 500). A READ-ONLY statement (SELECT / WITH, nothing that
// writes) is tried again, up to twice, 150 ms then 500 ms later; writes are never
// repeated. Each try counts as a statement.
const TRANSIENT = /D1_ERROR: internal error|Network connection lost|storage caused object to be reset|D1_ERROR: .*timed? ?out/i;
const WRITES = /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i;

export function isReadOnly(sql: string): boolean {
  return /^\s*(SELECT|WITH)\b/i.test(sql) && !WRITES.test(sql);
}

export async function withReadRetry<T>(readOnly: boolean, ctr: D1Counter, run: () => Promise<T>, waits: number[] = [150, 500]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      if (!readOnly || i >= waits.length || !TRANSIENT.test(msg)) throw err;
      console.log(JSON.stringify({ d1_retry: i + 1, error: msg.slice(0, 120) }));
      await new Promise((r) => setTimeout(r, waits[i]));
      ctr.n++;
    }
  }
}

class CountingStatement {
  constructor(
    readonly real: D1PreparedStatement,
    private readonly ctr: D1Counter,
    private readonly readOnly: boolean = false,
  ) {}
  bind(...values: unknown[]): CountingStatement {
    return new CountingStatement(this.real.bind(...values), this.ctr, this.readOnly);
  }
  first<T = unknown>(col?: string): Promise<T | null> {
    this.ctr.n++;
    return withReadRetry(this.readOnly, this.ctr, () => (col === undefined ? this.real.first<T>() : this.real.first<T>(col)));
  }
  run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    this.ctr.n++;
    return withReadRetry(this.readOnly, this.ctr, () => this.real.run<T>());
  }
  all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    this.ctr.n++;
    return withReadRetry(this.readOnly, this.ctr, () => this.real.all<T>());
  }
  raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
    this.ctr.n++;
    return withReadRetry(this.readOnly, this.ctr, () => (this.real.raw as (o?: { columnNames?: boolean }) => Promise<T[]>)(options));
  }
}

class CountingDatabase {
  constructor(
    private readonly real: D1Database,
    private readonly ctr: D1Counter,
  ) {}
  prepare(query: string): CountingStatement {
    return new CountingStatement(this.real.prepare(query), this.ctr, isReadOnly(query));
  }
  batch<T = unknown>(statements: (D1PreparedStatement | CountingStatement)[]): Promise<D1Result<T>[]> {
    this.ctr.n += statements.length;
    return this.real.batch<T>(statements.map((s) => (s instanceof CountingStatement ? s.real : s)));
  }
  exec(query: string): Promise<D1ExecResult> {
    this.ctr.n++;
    return this.real.exec(query);
  }
  dump(): Promise<ArrayBuffer> {
    return this.real.dump();
  }
}

/** A D1Database that counts statements into `ctr`. Typed as D1Database so every helper takes it unchanged. */
export function countingDb(real: D1Database, ctr: D1Counter): D1Database {
  return new CountingDatabase(real, ctr) as unknown as D1Database;
}
