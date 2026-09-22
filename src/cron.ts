// Weekly cron (§1: "0 12 * * 1"): every Monday, a new plan from the Spark for
// each user who has none yet this week (or only the instant 'program' one),
// last week's confidence recomputed (§6.1), this week's quests handed out.
//
// FREE PLAN LIMITS: one invocation may make 50 D1 queries and 50 subrequests
// and gets 10 ms CPU. A plan costs ~15 D1 queries + 2–4 model calls (Phase 6: the
// week is written in two parts at once), so one run handles at most WEEKLY_BATCH users. Users past that get an instant plan from
// their program the first time they open the app; the hourly cron (Phase 5)
// calls this same function to work through the rest.
import type { Env } from "./env";
import { localDate, mondayOf } from "./lib/dates";
import { generatePlan, recomputeConfidence, userCtx } from "./lib/plans";
import { ensureQuests } from "./lib/progress";

export const WEEKLY_BATCH = 2;

export interface WeeklyResult {
  week_start: string;
  users: { user_id: string; source: string; model_ms: number | null; score: number | null }[];
  remaining: boolean;
}

export async function runWeekly(env: Env, opts: { weekStart?: string; userId?: string; now?: Date; batch?: number } = {}): Promise<WeeklyResult> {
  const batch = Math.max(1, Math.min(WEEKLY_BATCH, opts.batch ?? WEEKLY_BATCH));
  const weekStart = opts.weekStart ?? mondayOf(localDate("UTC", opts.now ?? new Date()));
  const r = await env.DB.prepare(
    `SELECT u.id FROM users u
       LEFT JOIN plans p ON p.user_id = u.id AND p.week_start = ?1
      WHERE u.deleted_at IS NULL AND u.age_confirmed_at IS NOT NULL
        AND (p.id IS NULL OR p.source = 'program') ${opts.userId ? "AND u.id = ?3" : ""}
      ORDER BY u.last_seen_at DESC LIMIT ?2`,
  )
    .bind(...(opts.userId ? [weekStart, batch + 1, opts.userId] : [weekStart, batch + 1]))
    .all<{ id: string }>();
  const out: WeeklyResult = { week_start: weekStart, users: [], remaining: r.results.length > batch };
  for (const { id } of r.results.slice(0, batch)) {
    try {
      const u = await userCtx(env, id);
      const conf = await recomputeConfidence(env, u, weekStart);
      const g = await generatePlan(env, u, weekStart, { mode: "auto" });
      await ensureQuests(env, id, weekStart, u.goals);
      out.users.push({ user_id: id, source: g.source, model_ms: g.model_ms, score: conf?.score ?? null });
    } catch (err) {
      console.log(JSON.stringify({ cron: "weekly", user_id: id, error: String(err instanceof Error ? err.message : err) }));
    }
  }
  console.log(JSON.stringify({ cron: "weekly", week_start: weekStart, done: out.users.length, remaining: out.remaining }));
  return out;
}
