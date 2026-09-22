// §5.1 concurrency guard: at most 4 vision and 8 text calls in flight, counted
// in D1 (`inflight`), each row expiring after 90 s so a crashed call cannot
// hold a slot for ever. Over the limit → 429 busy, retry_after 10.
import type { Env } from "../env";
import type { ModelKind } from "./model-body";
import { ApiError } from "./errors";
import { ulid } from "./ids";

export const INFLIGHT_MAX: Record<ModelKind, number> = { vision: 4, text: 8 };
export const INFLIGHT_TTL_MS = 90_000;

/** Takes a slot (one statement, so two calls at once cannot both take the last one). */
export async function acquireSlot(env: Env, kind: ModelKind): Promise<string> {
  const id = ulid();
  const now = new Date();
  const nowIso = now.toISOString();
  try {
    const r = await env.DB.prepare(
      `INSERT INTO inflight (id, kind, expires_at, created_at)
       SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM inflight WHERE kind = ?2 AND expires_at > ?4) < ?5`,
    )
      .bind(id, kind, new Date(now.getTime() + INFLIGHT_TTL_MS).toISOString(), nowIso, INFLIGHT_MAX[kind])
      .run();
    if ((r.meta.changes ?? 0) > 0) return id;
  } catch (err) {
    // Fail open: a D1 hiccup must not take the coach down. Logged.
    console.log(JSON.stringify({ inflight_error: String(err instanceof Error ? err.message : err) }));
    return "";
  }
  throw new ApiError("busy", "The coach is busy right now. Try again in a few seconds.", { retry_after_seconds: 10 });
}

/** Gives the slot back and sweeps expired rows. */
export async function releaseSlot(env: Env, id: string): Promise<void> {
  try {
    await env.DB.prepare("DELETE FROM inflight WHERE id = ? OR expires_at <= ?").bind(id, new Date().toISOString()).run();
  } catch (err) {
    console.log(JSON.stringify({ inflight_error: String(err instanceof Error ? err.message : err) }));
  }
}
