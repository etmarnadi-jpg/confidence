// Loads what the coach chat's system prompt (§5.4) needs about the user.
import type { Env } from "../env";
import { getPlan, tasksBetween, todayFor, userCtx, donePct } from "./plans";
import { addDays, mondayOf } from "./dates";
import { loadStreak, xpTotal } from "./progress";
import { currentStreak, rankFor } from "./xp";
import { existingTables } from "./db";
import { currentProgram } from "../routes/programs";
import type { CoachContext } from "../prompts/coach";

let tablesAt = 0;
let tables = new Set<string>();

export async function coachContext(env: Env, userId: string): Promise<CoachContext> {
  const u = await userCtx(env, userId);
  const today = todayFor(u);
  const week = mondayOf(today);
  if (Date.now() - tablesAt > 300_000) {
    tables = await existingTables(env.DB);
    tablesAt = Date.now();
  }
  const [prof, plan, tasks, streak, xp, scans] = await Promise.all([
    env.DB.prepare("SELECT name FROM profiles WHERE user_id = ?").bind(userId).first<{ name: string | null }>(),
    getPlan(env, userId, week),
    tasksBetween(env, userId, week, addDays(week, 6)),
    loadStreak(env, userId),
    xpTotal(env, userId),
    env.DB.prepare("SELECT summary FROM scans WHERE user_id = ? AND deleted_at IS NULL AND summary IS NOT NULL ORDER BY created_at DESC LIMIT 10")
      .bind(userId)
      .all<{ summary: string }>(),
  ]);
  let workouts: string[] = [];
  if (tables.has("workouts")) {
    const w = await env.DB.prepare(
      "SELECT started_at, total_sets, total_volume_kg FROM workouts WHERE user_id = ? AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 5",
    )
      .bind(userId)
      .all<{ started_at: string; total_sets: number | null; total_volume_kg: number | null }>();
    workouts = w.results.map((x) => `${x.started_at.slice(0, 10)}: ${x.total_sets ?? 0} sets, ${Math.round(x.total_volume_kg ?? 0)} kg volume`);
  }
  const cp = currentProgram(u);
  const upToToday = tasks.filter((t) => t.date <= today);
  return {
    name: prof?.name ?? null,
    goals: u.goals,
    program: cp.program ? { name: cp.program.name, day: cp.day, days: cp.days } : null,
    focus_label: plan?.focus_label ?? null,
    week_completion_pct: upToToday.length ? donePct(upToToday) : null,
    today,
    today_tasks: tasks.filter((t) => t.date === today).map((t) => ({ title: t.title, status: t.status === "done" ? "done" : t.status === "skipped" ? "skipped" : "todo" })),
    streak: currentStreak(streak, today),
    rank: rankFor(xp).rank_name,
    xp,
    scans: scans.results.map((s) => s.summary),
    workouts,
  };
}
