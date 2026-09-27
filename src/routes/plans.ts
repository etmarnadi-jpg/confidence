import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { addDays, isDate, isoWeekday, localMidnightUtc, mondayOf, weekDates } from "../lib/dates";
import { fourBars } from "../lib/score";
import { body, q, query } from "../lib/validate";
import {
  donePct,
  ensurePlan,
  firstDayFor,
  generatePlan,
  getPlan,
  groupSlots,
  insertTasksStmt,
  tasksBetween,
  taskOut,
  todayFor,
  userCtx,
  type TaskRow,
  type UserCtx,
} from "../lib/plans";
import { recurrenceDates, RECURRENCES, SLOTS, type PlanRow } from "../lib/plan-shape";
import { loadStreak, xpTotal } from "../lib/progress";
import { currentStreak, TASK_XP_MAX, TASK_XP_MIN } from "../lib/xp";
import { checkTaskDate, completeTask, loadTask as loadTaskRow, rankOut, untickTask } from "../lib/tasks";
import { refundQuota, takeQuota } from "../lib/limits";
import { currentProgram } from "./programs";
import { dayRange, dayStatus, earned, joinedOn, summarize, whenOf } from "../lib/calendar";

export const plans = new Hono<AppEnv>();
gate(plans, "/api/plan", "/api/tasks", "/api/journal");

const dateStr = z.string().refine(isDate, "Use a date like 2026-09-21.");
// ------------------------------------------------------------------ plan views

async function weekView(c: { env: AppEnv["Bindings"] }, u: UserCtx, weekStart: string, create: boolean) {
  const plan = create ? await ensurePlan(c.env, u, weekStart) : await getPlan(c.env, u.id, weekStart);
  // R1-1: days before the join day hold no tasks here (older plans may still have rows for
  // them; they are never shown in the week, scored or counted).
  const firstDay = firstDayFor(u);
  const tasks = plan ? (await tasksBetween(c.env, u.id, weekStart, addDays(weekStart, 6))).filter((t) => !firstDay || t.date >= firstDay) : [];
  const days = weekDates(weekStart).map((date) => {
    const t = tasks.filter((x) => x.date === date);
    return { date, done_pct: donePct(t), tasks: t.map(taskOut) };
  });
  return { plan, tasks, days };
}

const planOut = (p: NonNullable<Awaited<ReturnType<typeof getPlan>>>) => ({
  id: p.id,
  week_start: p.week_start,
  source: p.source,
  focus_label: p.focus_label,
  focus_pct: p.focus_pct,
  note: p.note,
  updated_at: p.updated_at,
});

// GET /api/plan/today → today's plan (makes this week's plan from the program if there is none). Calendar K added (26 Sep 2026): each `week` entry carries `tasks` and `done` (the day row's counts), and `joined_on` (the day the account was made, the user's time zone).
plans.get("/api/plan/today", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const weekStart = mondayOf(today);
  const { plan, tasks, days } = await weekView(c, u, weekStart, true);
  const todays = tasks.filter((t) => t.date === today);
  const [total, streak, extra] = await Promise.all([xpTotal(c.env, u.id), loadStreak(c.env, u.id), todayExtras(c.env, u, weekStart)]);
  const streakDays = currentStreak(streak, today);
  return c.json({
    date: today,
    week_start: weekStart,
    plan_id: plan!.id,
    source: plan!.source,
    focus_label: plan!.focus_label,
    focus_pct: plan!.focus_pct,
    completion_pct: donePct(todays),
    // Calendar K: each day's task count and tasks done (the day row's labels), and the day the
    // account was made in the user's time zone ("Before you joined."). Added; nothing above changed.
    week: days.map((d) => ({ date: d.date, done_pct: d.done_pct, tasks: d.tasks.length, done: d.tasks.filter((t) => t.status === "done").length })),
    joined_on: joinedOn(u.created_at, u.timezone),
    slots: groupSlots(todays),
    program: currentProgram(u),
    rank: rankOut(total),
    streak: streakDays,
    // Phase A (R2): the top row's score and the week panel. Nothing above changed.
    confidence: extra.confidence,
    week_totals: { streak_days: streakDays, ...extra.totals },
  });
});

/**
 * R2: the latest confidence row (this week or earlier) and the one before it, and this
 * week's totals since the user's local Monday midnight. Two D1 statements in one batch.
 */
async function todayExtras(env: AppEnv["Bindings"], u: UserCtx, weekStart: string) {
  const from = localMidnightUtc(u.timezone, weekStart);
  const [hist, tot] = await env.DB.batch([
    env.DB.prepare(
      "SELECT week_start, score, social, fitness, mindset, looks FROM confidence_history WHERE user_id = ? AND week_start <= ? ORDER BY week_start DESC LIMIT 2",
    ).bind(u.id, weekStart),
    env.DB.prepare(
      `SELECT (SELECT COALESCE(SUM(amount), 0) FROM xp_events WHERE user_id = ?1 AND created_at >= ?2) AS xp,
              (SELECT COUNT(*) FROM workouts WHERE user_id = ?1 AND ended_at IS NOT NULL AND date >= ?3) AS workouts,
              (SELECT COALESCE(SUM(MIN(length_min, (julianday(ended_at) - julianday(started_at)) * 1440.0)), 0)
                 FROM focus_sessions WHERE user_id = ?1 AND status IN ('done', 'broken') AND ended_at IS NOT NULL AND date >= ?3) AS focus,
              (SELECT answer FROM quiz_answers WHERE user_id = ?1 AND question_key = 'gym_days') AS gym`,
    ).bind(u.id, from, weekStart),
  ]);
  type Hist = { week_start: string; score: number; social: number; fitness: number; mindset: number; looks: number | null };
  const [last, prev] = (hist?.results ?? []) as Hist[];
  const t = ((tot?.results ?? [])[0] ?? {}) as { xp?: number; workouts?: number; focus?: number; gym?: string | null };
  let gym = 3;
  try {
    const g = t.gym ? Number(JSON.parse(t.gym)) : NaN;
    if (Number.isFinite(g)) gym = Math.min(7, Math.max(1, Math.round(g)));
  } catch {
    gym = 3;
  }
  return {
    confidence: {
      score: last?.score ?? null,
      delta_vs_last_week: last && prev ? last.score - prev.score : null,
      bars: fourBars(last ?? null, last?.looks ?? null),
    },
    totals: {
      xp_this_week: t.xp ?? 0,
      workouts_done: t.workouts ?? 0,
      workouts_goal: gym,
      focus_minutes: Math.round(t.focus ?? 0),
    },
  };
}

// GET /api/plan/week?week_start=YYYY-MM-DD (a Monday; default this week)
plans.get("/api/plan/week", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const thisWeek = mondayOf(todayFor(u));
  const { week_start } = query(
    c,
    z.object({ week_start: z.string().refine((s) => isDate(s) && isoWeekday(s) === 1, "week_start must be a Monday, like 2026-09-21.").optional() }),
  );
  const weekStart = week_start ?? thisWeek;
  const { plan, days } = await weekView(c, u, weekStart, weekStart === thisWeek);
  return c.json({ week_start: weekStart, plan: plan ? planOut(plan) : null, days });
});

// GET /api/plan/day?date=YYYY-MM-DD (default today, the user's time zone) → one day of the day row (calendar K), read only (never makes a plan): { date, today, when: past|today|future, week_start, joined_on, before_joined, range: { from, to }, plan: { id, source, focus_label, focus_pct } | null, week: 7 × { date, when, before_joined, tasks, done, skipped, missed, xp_planned, xp_earned, done_pct }, slots: { morning, afternoon, evening } of tasks with status (past: done|skipped|missed; today: done|skipped|todo; future: planned) and xp_earned (the task XP it actually paid), summary }. The user's own tasks only. date from 52 weeks before this week's Monday to the Sunday 4 weeks after this week, else 400 validation_failed.
plans.get("/api/plan/day", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const { date: asked } = query(c, z.object({ date: z.string().refine(isDate, "date: use a date like 2026-09-21.").optional() }));
  const date = asked ?? today;
  const range = dayRange(today);
  if (date < range.from || date > range.to) {
    return fail(c, "validation_failed", "date: pick a day from a year back to four weeks ahead.", { fields: ["date"], range });
  }
  const weekStart = mondayOf(date);
  const [plan, rows] = await Promise.all([
    getPlan(c.env, u.id, weekStart),
    c.env.DB.prepare(
      `SELECT pt.id, pt.plan_id, pt.date, pt.slot, pt.position, pt.title, pt.one_line, pt.why, pt.minutes, pt.xp, pt.icon, pt.kind,
              pt.goal, pt.task_key, pt.custom, pt.recurrence, pt.series_id, tc.status, j.body AS journal, xe.amount AS xp_event
         FROM plan_tasks pt
         LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
         LEFT JOIN journal_entries j ON j.plan_task_id = pt.id AND j.date = pt.date
         LEFT JOIN xp_events xe ON xe.user_id = pt.user_id AND xe.kind = 'task' AND xe.ref_id = tc.id
        WHERE pt.user_id = ? AND pt.date BETWEEN ? AND ?
        ORDER BY pt.date, CASE pt.slot WHEN 'morning' THEN 0 WHEN 'afternoon' THEN 1 ELSE 2 END, pt.position, pt.created_at`,
    )
      .bind(u.id, weekStart, addDays(weekStart, 6))
      .all<TaskRow & { xp_event: number | null }>(),
  ]);
  const joined = joinedOn(u.created_at, u.timezone);
  const shaped = rows.results.map((t) => {
    const status = dayStatus(t.status, whenOf(t.date, today));
    return { row: t, out: { ...taskOut(t), status, xp_earned: earned(status, t.xp_event) } };
  });
  const onDay = (d: string) => shaped.filter((x) => x.row.date === d).map((x) => x.out);
  const mine = onDay(date);
  const slots: Record<(typeof SLOTS)[number], typeof mine> = { morning: [], afternoon: [], evening: [] };
  for (const t of mine) (slots[t.slot as (typeof SLOTS)[number]] ?? slots.evening).push(t);
  return c.json({
    date,
    today,
    when: whenOf(date, today),
    week_start: weekStart,
    joined_on: joined,
    before_joined: joined !== null && date < joined,
    range,
    plan: plan ? { id: plan.id, source: plan.source, focus_label: plan.focus_label, focus_pct: plan.focus_pct } : null,
    week: weekDates(weekStart).map((d) => ({ date: d, when: whenOf(d, today), before_joined: joined !== null && d < joined, ...summarize(onDay(d)) })),
    slots,
    summary: summarize(mine),
  });
});

// POST /api/plan/generate { note?, fallback? } → regenerate this week (plan_regen: 1 a day)
plans.post("/api/plan/generate", async (c) => {
  const input = await body(c, z.object({ note: z.string().trim().max(1000).optional(), fallback: z.boolean().optional() }).strict());
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const today = todayFor(u);
  const weekStart = mondayOf(today);
  await takeQuota(env, u.id, "plan_regen", today, u.timezone);
  try {
    const g = await generatePlan(env, u, weekStart, { mode: input.fallback ? "fallback" : "model", note: input.note });
    const { days } = await weekView(c, u, weekStart, false);
    return c.json({ plan: planOut(g.plan), source: g.source, model_ms: g.model_ms, repairs: g.repairs.length, days });
  } catch (err) {
    // Nothing was changed: give the regeneration back.
    await refundQuota(env, u.id, "plan_regen", today);
    throw err;
  }
});

// PUT /api/plan/note { note } (added) → "what happened this week", read by Monday's plan
plans.put("/api/plan/note", async (c) => {
  const input = await body(c, z.object({ note: z.string().trim().max(1000).nullable() }).strict());
  const u = await userCtx(c.env, c.get("userId"));
  const plan = await ensurePlan(c.env, u, mondayOf(todayFor(u)));
  await c.env.DB.prepare("UPDATE plans SET note = ?, updated_at = ? WHERE id = ?").bind(input.note || null, nowIso(), plan.id).run();
  return c.json({ plan_id: plan.id, note: input.note || null });
});

// ------------------------------------------------------------------ custom tasks

const xpField = z.number().int().min(TASK_XP_MIN).max(TASK_XP_MAX);
const newTask = z
  .object({
    title: z.string().trim().min(1).max(80),
    one_line: z.string().trim().max(140).optional(),
    why: z.string().trim().max(240).optional(),
    minutes: z.number().int().min(1).max(240),
    slot: z.enum(SLOTS),
    xp: xpField,
    date: dateStr,
    recurrence: z.enum(RECURRENCES).default("none"),
    icon: z.string().trim().max(32).regex(/^[a-z0-9-]*$/).optional(),
    kind: z.enum(["do", "journal", "breathing", "social", "workout"]).optional(),
  })
  .strict();

const loadTask = (c: { env: AppEnv["Bindings"] }, userId: string, id: string) => loadTaskRow(c.env, userId, id);

// POST /api/tasks → a custom task, expanded for its recurrence within that week
plans.post("/api/tasks", async (c) => {
  const input = await body(c, newTask);
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const today = todayFor(u);
  if (input.date < addDays(today, -7) || input.date > addDays(today, 28)) {
    return fail(c, "validation_failed", "date: pick a day from a week ago to four weeks ahead.", { fields: ["date"] });
  }
  const weekStart = mondayOf(input.date);
  await ensurePlan(env, u, weekStart);
  const dates = recurrenceDates(input.recurrence, input.date, weekDates(weekStart));
  const pos = await env.DB.prepare(
    "SELECT date, COALESCE(MAX(position), -1) + 1 AS next FROM plan_tasks WHERE user_id = ? AND slot = ? AND date BETWEEN ? AND ? GROUP BY date",
  )
    .bind(u.id, input.slot, weekStart, addDays(weekStart, 6))
    .all<{ date: string; next: number }>();
  const next = new Map(pos.results.map((r) => [r.date, r.next]));
  const seriesId = ulid();
  const rows = dates.map((date) => ({
    id: ulid(),
    date,
    slot: input.slot,
    position: next.get(date) ?? 0,
    title: input.title,
    one_line: input.one_line ?? "",
    why: input.why ?? "",
    minutes: input.minutes,
    xp: input.xp,
    icon: input.icon || "star",
    kind: input.kind ?? "do",
    goal: null,
    task_key: null,
    custom: 1,
    recurrence: input.recurrence,
    series_id: seriesId,
  })) as (PlanRow & { id: string; custom: number; recurrence: string; series_id: string })[];
  await insertTasksStmt(env, u.id, weekStart, rows).run();
  const created = await tasksBetween(env, u.id, weekStart, addDays(weekStart, 6));
  const mine = created.filter((t) => rows.some((r) => r.id === t.id)).map(taskOut);
  return c.json({ series_id: seriesId, tasks: mine, task: mine[0] ?? null }, 201);
});

// PATCH /api/tasks/:id { title?, one_line?, minutes?, slot?, xp?, position? } — any task, not only custom
plans.patch("/api/tasks/:id", async (c) => {
  const input = await body(
    c,
    z
      .object({
        title: z.string().trim().min(1).max(80),
        one_line: z.string().trim().max(140),
        minutes: z.number().int().min(1).max(240),
        slot: z.enum(SLOTS),
        xp: xpField,
        position: z.number().int().min(0).max(100),
      })
      .partial()
      .strict()
      .refine((o) => Object.keys(o).length > 0, "Send at least one field."),
  );
  const userId = c.get("userId");
  await loadTask(c, userId, c.req.param("id"));
  const sets: string[] = [];
  const args: unknown[] = [];
  for (const [k, v] of Object.entries(input)) (sets.push(`${k} = ?`), args.push(v));
  await c.env.DB.prepare(`UPDATE plan_tasks SET ${sets.join(", ")}, updated_at = ? WHERE id = ? AND user_id = ?`)
    .bind(...args, nowIso(), c.req.param("id"), userId)
    .run();
  return c.json({ task: taskOut(await loadTask(c, userId, c.req.param("id"))) });
});

// DELETE /api/tasks/:id[?scope=series] — series: this and later copies, and the recurrence stops
plans.delete("/api/tasks/:id", async (c) => {
  const userId = c.get("userId");
  const t = await loadTask(c, userId, c.req.param("id"));
  const { scope } = query(c, z.object({ scope: z.enum(["one", "series"]).default("one") }));
  if (scope === "series" && t.series_id) {
    const r = await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM plan_tasks WHERE user_id = ? AND series_id = ? AND date >= ?").bind(userId, t.series_id, t.date),
      c.env.DB.prepare("UPDATE plan_tasks SET recurrence = 'none', updated_at = ? WHERE user_id = ? AND series_id = ?").bind(nowIso(), userId, t.series_id),
    ]);
    return c.json({ deleted: r[0]?.meta.changes ?? 0 });
  }
  const r = await c.env.DB.prepare("DELETE FROM plan_tasks WHERE id = ? AND user_id = ?").bind(t.id, userId).run();
  return c.json({ deleted: r.meta.changes ?? 0 });
});

// PUT /api/tasks/reorder { date, slot, ids } → positions 0..n in that order
plans.put("/api/tasks/reorder", async (c) => {
  const input = await body(c, z.object({ date: dateStr, slot: z.enum(SLOTS), ids: z.array(z.string().min(1).max(40)).min(1).max(30) }).strict());
  const userId = c.get("userId");
  if (new Set(input.ids).size !== input.ids.length) return fail(c, "validation_failed", "ids: no duplicates.");
  const have = await c.env.DB.prepare("SELECT id FROM plan_tasks WHERE user_id = ? AND date = ? AND slot = ?")
    .bind(userId, input.date, input.slot)
    .all<{ id: string }>();
  const set = new Set(have.results.map((r) => r.id));
  if (input.ids.some((id) => !set.has(id)) || input.ids.length !== set.size) {
    return fail(c, "validation_failed", "ids must be exactly the tasks in that slot on that day.", { expected: set.size });
  }
  await c.env.DB.prepare(
    `UPDATE plan_tasks SET position = (SELECT CAST(key AS INTEGER) FROM json_each(?1) WHERE value = plan_tasks.id), updated_at = ?2
      WHERE user_id = ?3 AND id IN (SELECT value FROM json_each(?1))`,
  )
    .bind(JSON.stringify(input.ids), nowIso(), userId)
    .run();
  const tasks = (await tasksBetween(c.env, userId, input.date, input.date)).filter((t) => t.slot === input.slot);
  return c.json({ date: input.date, slot: input.slot, tasks: tasks.map(taskOut) });
});

// ------------------------------------------------------------------ complete / uncomplete / skip

const completeBody = z.object({ date: dateStr.optional(), journal: z.string().trim().min(1).max(5000).optional() }).strict();

// POST /api/tasks/:id/complete { date?, journal? } → done, XP once, streak, quests, badges. 8.33: a user-made task (custom) pays XP only for the first 5 of its day; later ones complete with 0 XP. Calendar K (26 Sep 2026): only on the task's own day (the user's today); another day → 400 validation_failed ("That day is over." / "That day has not come yet."). Before, up to 7 days back (BH-13's streak rebuild for a late day stays in the code).
plans.post("/api/tasks/:id/complete", async (c) => {
  const input = await body(c, completeBody);
  const u = await userCtx(c.env, c.get("userId"));
  const t = await loadTask(c, u.id, c.req.param("id"));
  const today = todayFor(u);
  checkTaskDate(t, input.date, today);
  return c.json(await completeTask(c.env, u, t, today, { journal: input.journal }));
});

// POST /api/tasks/:id/uncomplete → back to todo. Only on the task's own day (calendar K), else 400. R2-7 (27 Sep 2026): the XP its tick paid is taken back (the task's, the badges and quest steps it earned, and the day's streak step with the day's last done task; src/lib/tasks.ts untickTask); `xp_taken_back` says how much.
plans.post("/api/tasks/:id/uncomplete", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const t = await loadTask(c, u.id, c.req.param("id"));
  checkTaskDate(t, undefined, todayFor(u));
  const taken = await untickTask(c.env, u, t);
  return c.json({ task: taskOut({ ...t, status: null }), xp_total: await xpTotal(c.env, u.id), xp_taken_back: taken });
});

// POST /api/tasks/:id/skip → skipped (no XP). Only on the task's own day (calendar K), else 400.
plans.post("/api/tasks/:id/skip", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const t = await loadTask(c, u.id, c.req.param("id"));
  checkTaskDate(t, undefined, todayFor(u));
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'skipped', NULL, ?, ?)
     ON CONFLICT(plan_task_id, date) DO UPDATE SET status = 'skipped', updated_at = excluded.updated_at`,
  )
    .bind(ulid(), t.id, u.id, t.date, now, now)
    .run();
  return c.json({ task: taskOut({ ...t, status: "skipped" }) });
});

// ------------------------------------------------------------------ journal

plans.get("/api/journal", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const qs = query(c, z.object({ from: q.date("from and to must be dates, from ≤ to."), to: q.date("from and to must be dates, from ≤ to.") }));
  const from = qs.from ?? addDays(today, -30);
  const to = qs.to ?? today;
  if (from > to) return fail(c, "validation_failed", "from and to must be dates, from ≤ to.");
  const r = await c.env.DB.prepare(
    `SELECT j.id, j.date, j.body, j.plan_task_id, pt.title, j.created_at, j.updated_at
       FROM journal_entries j LEFT JOIN plan_tasks pt ON pt.id = j.plan_task_id
      WHERE j.user_id = ? AND j.date BETWEEN ? AND ? ORDER BY j.date DESC, j.created_at DESC LIMIT 500`,
  )
    .bind(u.id, from, to)
    .all();
  return c.json({ from, to, items: r.results });
});
