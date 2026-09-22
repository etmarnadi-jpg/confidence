import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { addDays, isDate, isoWeekday, mondayOf, weekDates } from "../lib/dates";
import { body } from "../lib/validate";
import {
  donePct,
  ensurePlan,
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
import { isEveningReview, recurrenceDates, RECURRENCES, SLOTS, type PlanRow } from "../lib/plan-shape";
import { advanceQuests, awardXp, checkBadges, ensureQuests, loadStreak, markActiveDay, xpTotal } from "../lib/progress";
import { currentStreak, rankFor, TASK_XP_MAX, TASK_XP_MIN } from "../lib/xp";
import { refundQuota, takeQuota } from "../lib/limits";
import { currentProgram } from "./programs";

export const plans = new Hono<AppEnv>();
gate(plans, "/api/plan", "/api/tasks", "/api/journal");

const dateStr = z.string().refine(isDate, "Use a date like 2026-09-21.");
const rankOut = (total: number) => {
  const r = rankFor(total);
  return { level: r.level, rank_name: r.rank_name, motto: r.motto, xp_total: r.total, next_rank: r.next_rank, xp_to_next: r.xp_to_next, pct: r.pct };
};

// ------------------------------------------------------------------ plan views

async function weekView(c: { env: AppEnv["Bindings"] }, u: UserCtx, weekStart: string, create: boolean) {
  const plan = create ? await ensurePlan(c.env, u, weekStart) : await getPlan(c.env, u.id, weekStart);
  const tasks = plan ? await tasksBetween(c.env, u.id, weekStart, addDays(weekStart, 6)) : [];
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

// GET /api/plan/today
plans.get("/api/plan/today", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const weekStart = mondayOf(today);
  const { plan, tasks, days } = await weekView(c, u, weekStart, true);
  const todays = tasks.filter((t) => t.date === today);
  const [total, streak] = await Promise.all([xpTotal(c.env, u.id), loadStreak(c.env, u.id)]);
  return c.json({
    date: today,
    week_start: weekStart,
    plan_id: plan!.id,
    source: plan!.source,
    focus_label: plan!.focus_label,
    focus_pct: plan!.focus_pct,
    completion_pct: donePct(todays),
    week: days.map((d) => ({ date: d.date, done_pct: d.done_pct })),
    slots: groupSlots(todays),
    program: currentProgram(u),
    rank: rankOut(total),
    streak: currentStreak(streak, today),
  });
});

// GET /api/plan/week?week_start=YYYY-MM-DD (a Monday; default this week)
plans.get("/api/plan/week", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const thisWeek = mondayOf(todayFor(u));
  const q = c.req.query("week_start");
  if (q !== undefined && (!isDate(q) || isoWeekday(q) !== 1)) {
    return fail(c, "validation_failed", "week_start must be a Monday, like 2026-09-21.");
  }
  const weekStart = q ?? thisWeek;
  const { plan, days } = await weekView(c, u, weekStart, weekStart === thisWeek);
  return c.json({ week_start: weekStart, plan: plan ? planOut(plan) : null, days });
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

async function loadTask(c: { env: AppEnv["Bindings"] }, userId: string, id: string): Promise<TaskRow> {
  const t = await c.env.DB.prepare(
    `SELECT pt.id, pt.plan_id, pt.date, pt.slot, pt.position, pt.title, pt.one_line, pt.why, pt.minutes, pt.xp, pt.icon, pt.kind,
            pt.goal, pt.task_key, pt.custom, pt.recurrence, pt.series_id, tc.status, j.body AS journal
       FROM plan_tasks pt
       LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
       LEFT JOIN journal_entries j ON j.plan_task_id = pt.id AND j.date = pt.date
      WHERE pt.id = ? AND pt.user_id = ?`,
  )
    .bind(id, userId)
    .first<TaskRow>();
  if (!t) throw new ApiError("not_found", "No such task.");
  return t;
}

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
  const scope = c.req.query("scope") === "series" ? "series" : "one";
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

function checkDate(t: TaskRow, date: string | undefined, today: string) {
  if (date !== undefined && date !== t.date) throw new ApiError("validation_failed", `This task is for ${t.date}.`, { fields: ["date"] });
  if (t.date > today) throw new ApiError("validation_failed", "That task is for a day that has not come yet.", { fields: ["date"] });
  if (t.date < addDays(today, -7)) throw new ApiError("validation_failed", "Tasks older than a week are closed.", { fields: ["date"] });
}

/** Quest metrics a done task moves (§6.3). */
function metricsFor(t: TaskRow): string[] {
  const m = ["tasks"];
  if (t.kind === "social") m.push("conversations");
  if (isEveningReview(t)) m.push("evening_reviews");
  if (t.kind === "breathing") m.push("breathing");
  return m;
}

plans.post("/api/tasks/:id/complete", async (c) => {
  const input = await body(c, completeBody);
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const t = await loadTask(c, u.id, c.req.param("id"));
  const today = todayFor(u);
  checkDate(t, input.date, today);
  const now = nowIso();

  const before = await xpTotal(env, u.id);
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'done', ?, ?, ?)
       ON CONFLICT(plan_task_id, date) DO UPDATE SET status = 'done', completed_at = COALESCE(task_completions.completed_at, excluded.completed_at), updated_at = excluded.updated_at
       RETURNING id`,
    ).bind(ulid(), t.id, u.id, t.date, now, now, now),
  ];
  if (input.journal) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO journal_entries (id, user_id, plan_task_id, date, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(plan_task_id, date) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
      ).bind(ulid(), u.id, t.id, t.date, input.journal, now, now),
    );
  }
  const res = await env.DB.batch(stmts);
  const completionId = (res[0]?.results?.[0] as { id: string } | undefined)?.id;
  if (!completionId) throw new ApiError("server_error", "Could not save the completion.");

  // XP once per completion (UNIQUE key); streak, quests and badges only on that first award.
  const taskXp = await awardXp(env, u.id, "task", completionId, t.xp);
  let streakXp = 0;
  let quests: Awaited<ReturnType<typeof advanceQuests>> = [];
  let badges: Awaited<ReturnType<typeof checkBadges>> = [];
  let streak = await loadStreak(env, u.id);
  if (taskXp > 0) {
    const s = await markActiveDay(env, u.id, t.date);
    streakXp = s.xp;
    streak = s.streak;
    const week = mondayOf(t.date);
    await ensureQuests(env, u.id, week, u.goals);
    quests = await advanceQuests(env, u.id, week, metricsFor(t));
    badges = await checkBadges(env, u.id);
  }
  const awarded = taskXp + streakXp + quests.reduce((s, q) => s + q.xp_awarded, 0) + badges.reduce((s, b) => s + b.xp_awarded, 0);
  const after = before + awarded;
  return c.json({
    task: taskOut({ ...t, status: "done", journal: input.journal ?? t.journal }),
    xp_awarded: awarded,
    xp_breakdown: { task: taskXp, streak: streakXp, quests: quests.reduce((s, q) => s + q.xp_awarded, 0), badges: badges.reduce((s, b) => s + b.xp_awarded, 0) },
    xp_total: after,
    rank: rankOut(after),
    streak: currentStreak(streak, today),
    quests_advanced: quests,
    badges_earned: badges,
    level_up: rankFor(after).level > rankFor(before).level,
  });
});

// POST /api/tasks/:id/uncomplete → back to todo; the XP event stays (XP is never removed)
plans.post("/api/tasks/:id/uncomplete", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const t = await loadTask(c, u.id, c.req.param("id"));
  checkDate(t, undefined, todayFor(u));
  await c.env.DB.prepare("UPDATE task_completions SET status = 'removed', updated_at = ? WHERE plan_task_id = ? AND date = ? AND user_id = ?")
    .bind(nowIso(), t.id, t.date, u.id)
    .run();
  return c.json({ task: taskOut({ ...t, status: null }), xp_total: await xpTotal(c.env, u.id) });
});

// POST /api/tasks/:id/skip → skipped (no XP)
plans.post("/api/tasks/:id/skip", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const t = await loadTask(c, u.id, c.req.param("id"));
  checkDate(t, undefined, todayFor(u));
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
  const from = c.req.query("from") ?? addDays(today, -30);
  const to = c.req.query("to") ?? today;
  if (!isDate(from) || !isDate(to) || from > to) return fail(c, "validation_failed", "from and to must be dates, from ≤ to.");
  const r = await c.env.DB.prepare(
    `SELECT j.id, j.date, j.body, j.plan_task_id, pt.title, j.created_at, j.updated_at
       FROM journal_entries j LEFT JOIN plan_tasks pt ON pt.id = j.plan_task_id
      WHERE j.user_id = ? AND j.date BETWEEN ? AND ? ORDER BY j.date DESC, j.created_at DESC LIMIT 500`,
  )
    .bind(u.id, from, to)
    .all();
  return c.json({ from, to, items: r.results });
});
