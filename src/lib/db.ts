import { Buffer } from "node:buffer";

/**
 * Every table that holds a user's rows, for export (§4.3 GET /api/export) and
 * account delete (§4.3 DELETE /api/account). Later phases add their tables
 * here; a table that does not exist yet in D1 is skipped.
 *
 * Order matters for delete: children first, `users` last.
 */
export interface UserTable {
  table: string;
  /** Column holding the user's id (or email, for `magic_links`). */
  column: string;
  by: "user_id" | "email";
  /** Columns never exported (secrets). */
  omit?: string[];
  /** Column list for the export's SELECT (default `*`). */
  select?: string;
  /** The `photos` table: `bytes` is read separately as hex chunks and exported as base64. */
  photoBytes?: boolean;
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
  { table: "streaks", column: "user_id", by: "user_id" },
  { table: "user_badges", column: "user_id", by: "user_id" },
  { table: "quest_progress", column: "user_id", by: "user_id" },
  { table: "quiz_answers", column: "user_id", by: "user_id" },
  { table: "confidence_history", column: "user_id", by: "user_id" },
  { table: "usage_counters", column: "user_id", by: "user_id" },
  { table: "model_calls", column: "user_id", by: "user_id" },
  // Phase 1
  { table: "photos", column: "user_id", by: "user_id", select: "id, user_id, kind, mime, NULL AS bytes, created_at, updated_at", photoBytes: true, page: 2 },
  { table: "invite_codes", column: "owner_user_id", by: "user_id" },
  { table: "profiles", column: "user_id", by: "user_id" },
  { table: "sessions", column: "user_id", by: "user_id", omit: ["token_hash"] },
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

/** Native base64 (nodejs_compat Buffer): a JS loop costs ~200 ms CPU on a 1.5 MB photo. */
export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
}
