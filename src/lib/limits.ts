import type { Env } from "../env";
import limitsJson from "../../limits.json";
import { ApiError } from "./errors";
import { nowIso, ulid } from "./ids";
import { getSetting } from "./settings";
import { secondsToLocalMidnight } from "./dates";

export type Metric = "scan" | "chat" | "voice" | "plan_regen" | "recipe";

/** limits.json, overridden by the D1 `settings.limits` JSON (admin, Phase 5). */
export async function limitFor(env: Env, metric: Metric): Promise<number> {
  const base = (limitsJson as Record<string, number>)[metric] ?? 0;
  const raw = await getSetting(env, "limits");
  if (!raw) return base;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const v = o[metric];
    return typeof v === "number" && v >= 0 ? v : base;
  } catch {
    return base;
  }
}

/**
 * Takes one use of `metric` for the user's local `date`. One statement: the
 * UPDATE only fires while the count is under the limit, so two requests at
 * once can never both squeeze past it. Throws 429 limit_reached when over.
 */
export async function takeQuota(env: Env, userId: string, metric: Metric, date: string, tz: string): Promise<number> {
  const limit = await limitFor(env, metric);
  const now = nowIso();
  const row =
    limit < 1
      ? null
      : await env.DB.prepare(
          `INSERT INTO usage_counters (id, user_id, date, metric, count, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)
           ON CONFLICT(user_id, date, metric) DO UPDATE SET count = usage_counters.count + 1, updated_at = excluded.updated_at
           WHERE usage_counters.count < ?
           RETURNING count`,
        )
          .bind(ulid(), userId, date, metric, now, now, limit)
          .first<{ count: number }>();
  if (!row) {
    throw new ApiError("limit_reached", "That is today's limit. Come back tomorrow.", {
      metric,
      limit,
      retry_after_seconds: secondsToLocalMidnight(tz),
    });
  }
  return row.count;
}

/** Gives a use back (the request failed before doing anything). */
export async function refundQuota(env: Env, userId: string, metric: Metric, date: string): Promise<void> {
  await env.DB.prepare(
    "UPDATE usage_counters SET count = MAX(0, count - 1), updated_at = ? WHERE user_id = ? AND date = ? AND metric = ?",
  )
    .bind(nowIso(), userId, date, metric)
    .run();
}
