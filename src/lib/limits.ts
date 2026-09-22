import type { Env } from "../env";
import limitsJson from "../../limits.json";
import { ApiError } from "./errors";
import { nowIso, ulid } from "./ids";
import { getSetting } from "./settings";
import { secondsToLocalMidnight } from "./dates";

export type Metric = "scan" | "chat" | "voice" | "plan_regen" | "recipe";

export const METRICS: Metric[] = ["scan", "chat", "voice", "plan_regen", "recipe"];

/** Every limit: limits.json, overridden per metric by the D1 `settings.limits` JSON (admin, §4.15). Read fresh. */
export async function allLimits(env: Env): Promise<{ limits: Record<Metric, number>; overrides: Partial<Record<Metric, number>> }> {
  const base = limitsJson as Record<string, number>;
  const raw = await getSetting(env, "limits", true);
  let o: Record<string, unknown> = {};
  try {
    o = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    o = {};
  }
  const limits = {} as Record<Metric, number>;
  const overrides: Partial<Record<Metric, number>> = {};
  for (const m of METRICS) {
    const v = o[m];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) {
      limits[m] = v;
      overrides[m] = v;
    } else limits[m] = base[m] ?? 0;
  }
  return { limits, overrides };
}

export async function limitFor(env: Env, metric: Metric): Promise<number> {
  return (await allLimits(env)).limits[metric];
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
