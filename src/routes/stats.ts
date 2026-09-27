// §4.13 GET /api/stats/overview: 12 weeks of confidence, completion, XP and
// workouts, 30 days of calories, and the last 30 days of scans. Weeks are the
// user's local Mondays; the oldest comes first, this week is last.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { addDays, localMidnightUtc, mondayOf } from "../lib/dates";
import { firstDayFor, todayFor, userCtx } from "../lib/plans";
import { fourBars } from "../lib/score";

export const stats = new Hono<AppEnv>();
gate(stats, "/api/stats");

export const WEEKS = 12;
export const DAYS = 30;

stats.get("/api/stats/overview", async (c) => {
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const today = todayFor(u);
  const thisWeek = mondayOf(today);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(thisWeek, (i - (WEEKS - 1)) * 7));
  const first = weeks[0]!;
  const lastDay = addDays(thisWeek, 6);
  const dayFrom = addDays(today, -(DAYS - 1));
  // R1-1: task completion counts only days on or after the join day.
  const joined = firstDayFor(u);
  const taskFrom = joined && joined > first ? joined : first;
  // Each week's [start, end) as UTC instants of local midnight, for the XP rows (stored in UTC).
  const bounds = weeks.map((w) => [localMidnightUtc(u.timezone, w), localMidnightUtc(u.timezone, addDays(w, 7))]);
  const scanFrom = new Date(Date.parse(localMidnightUtc(u.timezone, dayFrom))).toISOString();

  const [conf, comp, xp, wk, cal, scans] = await env.DB.batch([
    env.DB.prepare("SELECT week_start, score, social, fitness, mindset, looks FROM confidence_history WHERE user_id = ? AND week_start BETWEEN ? AND ? ORDER BY week_start").bind(u.id, first, thisWeek),
    env.DB.prepare(
      `SELECT pt.date, COUNT(*) AS n, SUM(CASE WHEN tc.status = 'done' THEN 1 ELSE 0 END) AS done
         FROM plan_tasks pt LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
        WHERE pt.user_id = ? AND pt.date BETWEEN ? AND ? GROUP BY pt.date`,
    ).bind(u.id, taskFrom, today),
    env.DB.prepare(
      `SELECT CAST(b.key AS INTEGER) AS i, COALESCE(SUM(e.amount), 0) AS xp
         FROM json_each(?2) b JOIN xp_events e ON e.user_id = ?1 AND e.created_at >= json_extract(b.value, '$[0]') AND e.created_at < json_extract(b.value, '$[1]')
        GROUP BY b.key`,
    ).bind(u.id, JSON.stringify(bounds)),
    env.DB.prepare("SELECT date, COUNT(*) AS n FROM workouts WHERE user_id = ? AND ended_at IS NOT NULL AND date BETWEEN ? AND ? GROUP BY date").bind(u.id, first, lastDay),
    env.DB.prepare("SELECT date, COALESCE(SUM(calories), 0) AS calories FROM meals WHERE user_id = ? AND date BETWEEN ? AND ? GROUP BY date").bind(u.id, dayFrom, today),
    env.DB.prepare(
      `SELECT id, kind, created_at, summary, saved,
              CASE kind WHEN 'physique' THEN json_extract(result, '$.overall') WHEN 'outfit' THEN json_extract(result, '$.score') ELSE NULL END AS score,
              CASE kind WHEN 'food' THEN json_extract(result, '$.calories') ELSE NULL END AS calories
         FROM scans WHERE user_id = ? AND deleted_at IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 100`,
    ).bind(u.id, scanFrom),
  ]);

  const byWeek = <T,>(init: () => T) => new Map(weeks.map((w) => [w, init()]));
  const compW = byWeek(() => ({ n: 0, done: 0 }));
  for (const r of comp!.results as { date: string; n: number; done: number }[]) {
    const x = compW.get(mondayOf(r.date));
    if (x) (x.n += r.n), (x.done += r.done);
  }
  const xpW = new Map<number, number>((xp!.results as { i: number; xp: number }[]).map((r) => [r.i, r.xp]));
  const wkW = byWeek(() => 0);
  for (const r of wk!.results as { date: string; n: number }[]) {
    const w = mondayOf(r.date);
    if (wkW.has(w)) wkW.set(w, wkW.get(w)! + r.n);
  }
  const calD = new Map((cal!.results as { date: string; calories: number }[]).map((r) => [r.date, r.calories]));

  return c.json({
    today,
    weeks,
    // Four bars, fitness / mindset / social / looks (R1); looks is null on rows from before Phase A.
    confidence: (conf!.results as { week_start: string; score: number; social: number; fitness: number; mindset: number; looks: number | null }[]).map((r) => ({
      week_start: r.week_start,
      score: r.score,
      bars: fourBars(r, r.looks),
    })),
    // Tasks up to today only, from the join day on (R1-1); a week with no tasks is null (no plan), not 0.
    completion_pct: weeks.map((w) => {
      const x = compW.get(w)!;
      return { week_start: w, pct: x.n ? Math.round((x.done / x.n) * 100) : null, done: x.done, tasks: x.n };
    }),
    xp_per_week: weeks.map((w, i) => ({ week_start: w, xp: xpW.get(i) ?? 0 })),
    workouts_per_week: weeks.map((w) => ({ week_start: w, count: wkW.get(w) ?? 0 })),
    calories_per_day: Array.from({ length: DAYS }, (_, i) => {
      const date = addDays(dayFrom, i);
      return { date, calories: calD.get(date) ?? 0 };
    }),
    scans: (scans!.results as { id: string; kind: string; created_at: string; summary: string | null; saved: number; score: number | null; calories: number | null }[]).map((s) => ({
      id: s.id,
      kind: s.kind,
      created_at: s.created_at,
      score: s.score,
      calories: s.calories,
      summary: s.summary,
      saved: s.saved === 1,
    })),
  });
});
