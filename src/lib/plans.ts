// §4.6 / §5.2 plans on D1: load, generate (model or fallback), write, read back.
import type { Env } from "../env";
import { ApiError } from "./errors";
import { nowIso, ulid } from "./ids";
import { addDays, localDate, mondayOf, weekDates } from "./dates";
import { callText } from "./llm";
import {
  fallbackPlan,
  isEveningReview,
  normalizeModelPlan,
  recurrenceDates,
  SLOTS,
  type PlanRow,
  type Program,
  type Recurrence,
} from "./plan-shape";
import { LIBRARY, PROGRAM_BY_SLUG } from "./seed";
import { PREFILL } from "../prompts/common";
import { mergePlanParts, PLAN_MAX_TOKENS, PLAN_PARTS, PLAN_SYSTEM, planJsonSchema, planUserMessage, validatePlan, type PlanContext } from "../prompts/plan";
import { DEFAULT_TIMEZONE } from "./users";
import { barForGoal, weeklyBars, weeklyLooks, scoreFromBars, type Bars } from "./score";
import { joinedOn } from "./calendar";

export interface UserCtx {
  id: string;
  timezone: string;
  goals: string[];
  minutes_per_day: number;
  program: Program | null;
  program_started_on: string | null;
  confidence_score: number | null;
  /** When the account was made (ISO UTC); calendar K: "Before you joined." */
  created_at: string | null;
}

export async function userCtx(env: Env, userId: string): Promise<UserCtx> {
  const r = await env.DB.prepare(
    `SELECT u.id, u.timezone, u.created_at, p.goals, p.minutes_per_day, p.current_program_id, p.program_started_on, p.confidence_score
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`,
  )
    .bind(userId)
    .first<{ id: string; timezone: string | null; created_at: string | null; goals: string | null; minutes_per_day: number | null; current_program_id: string | null; program_started_on: string | null; confidence_score: number | null }>();
  if (!r) throw new ApiError("not_found", "No such user.");
  let goals: string[] = [];
  try {
    const g = JSON.parse(r.goals ?? "[]");
    if (Array.isArray(g)) goals = g.filter((x): x is string => typeof x === "string");
  } catch {
    goals = [];
  }
  return {
    id: r.id,
    timezone: r.timezone || DEFAULT_TIMEZONE,
    goals,
    minutes_per_day: r.minutes_per_day ?? 30,
    program: r.current_program_id ? (PROGRAM_BY_SLUG.get(r.current_program_id) ?? null) : null,
    program_started_on: r.program_started_on,
    confidence_score: r.confidence_score,
    created_at: r.created_at,
  };
}

export const todayFor = (u: UserCtx) => localDate(u.timezone);

/**
 * Fix round 1, R1-1: the first day that counts for this person (the day the account was
 * made, in their time zone). Days before it are never planned, never scored and never
 * counted in Stats. null when unknown (then every day counts, as before).
 */
export const firstDayFor = (u: UserCtx): string | null => joinedOn(u.created_at, u.timezone);

export interface PlanRecord {
  id: string;
  week_start: string;
  source: "model" | "fallback" | "program";
  focus_label: string | null;
  focus_pct: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export async function getPlan(env: Env, userId: string, weekStart: string): Promise<PlanRecord | null> {
  return env.DB.prepare(
    "SELECT id, week_start, source, focus_label, focus_pct, note, created_at, updated_at FROM plans WHERE user_id = ? AND week_start = ?",
  )
    .bind(userId, weekStart)
    .first<PlanRecord>();
}

/** A plan for the week, made instantly from the program/library when none exists (no model call). */
export async function ensurePlan(env: Env, u: UserCtx, weekStart: string): Promise<PlanRecord> {
  const p = await getPlan(env, u.id, weekStart);
  if (p) return p;
  return (await generatePlan(env, u, weekStart, { mode: "program" })).plan;
}

interface ExistingTask {
  id: string;
  date: string;
  slot: string;
  position: number;
  title: string;
  minutes: number | null;
  task_key: string | null;
  custom: number;
  recurrence: string | null;
  series_id: string | null;
  done: number;
}

interface LastWeek {
  completion_pct: number | null;
  skipped: string[];
  byBar: Partial<Record<keyof Bars, number | null>>;
  /** Completion % of last week's tasks with goal "looks" (R1); null when there were none. */
  looksPct: number | null;
  note: string | null;
}

/**
 * Last week's completion, per bar. R1-1: only days on or after `firstDay` (the join day)
 * count, so a person who joined on a Sunday is scored on Sunday alone, not marked down for
 * the six days before the account existed (older plans may still hold rows for them).
 */
async function lastWeekStats(env: Env, userId: string, weekStart: string, firstDay: string | null): Promise<LastWeek> {
  const prev = addDays(weekStart, -7);
  const from = firstDay && firstDay > prev ? firstDay : prev;
  const [tasks, plan] = await env.DB.batch([
    env.DB.prepare(
      `SELECT pt.title, pt.goal, tc.status FROM plan_tasks pt
         LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
        WHERE pt.user_id = ? AND pt.date BETWEEN ? AND ?`,
    ).bind(userId, from, addDays(prev, 6)),
    env.DB.prepare("SELECT note FROM plans WHERE user_id = ? AND week_start = ?").bind(userId, prev),
  ]);
  const rows = (tasks?.results ?? []) as { title: string; goal: string | null; status: string | null }[];
  const note = ((plan?.results ?? [])[0] as { note: string | null } | undefined)?.note ?? null;
  if (!rows.length) return { completion_pct: null, skipped: [], byBar: {}, looksPct: null, note };
  const done = rows.filter((r) => r.status === "done").length;
  const skipped = [...new Set(rows.filter((r) => r.status !== "done").map((r) => r.title))].slice(0, 10);
  const byBar: Record<string, { n: number; d: number }> = {};
  for (const r of rows) {
    const b = barForGoal(r.goal ?? "mindset");
    byBar[b] ??= { n: 0, d: 0 };
    byBar[b]!.n++;
    if (r.status === "done") byBar[b]!.d++;
  }
  const looks = rows.filter((r) => r.goal === "looks");
  return {
    completion_pct: Math.round((done / rows.length) * 100),
    skipped,
    byBar: Object.fromEntries(Object.entries(byBar).map(([k, v]) => [k, Math.round((v.d / v.n) * 100)])),
    looksPct: looks.length ? Math.round((looks.filter((r) => r.status === "done").length / looks.length) * 100) : null,
    note,
  };
}

async function quizAnswers(env: Env, userId: string): Promise<Record<string, unknown>> {
  const r = await env.DB.prepare("SELECT question_key, answer FROM quiz_answers WHERE user_id = ?").bind(userId).all<{ question_key: string; answer: string }>();
  const out: Record<string, unknown> = {};
  for (const row of r.results) {
    try {
      out[row.question_key] = JSON.parse(row.answer);
    } catch {
      /* skip */
    }
  }
  return out;
}

/** Recurring custom tasks from earlier weeks, expanded into this week (only for a brand-new plan). */
async function carriedCustoms(env: Env, userId: string, weekStart: string): Promise<(PlanRow & { recurrence: Recurrence; series_id: string })[]> {
  const r = await env.DB.prepare(
    `SELECT * FROM (
       SELECT pt.*, ROW_NUMBER() OVER (PARTITION BY series_id ORDER BY date DESC) AS rn FROM plan_tasks pt
        WHERE user_id = ? AND custom = 1 AND recurrence IN ('daily', 'weekdays', 'weekly') AND series_id IS NOT NULL AND date < ?
     ) WHERE rn = 1`,
  )
    .bind(userId, weekStart)
    .all<PlanRow & { recurrence: Recurrence; series_id: string }>();
  const week = weekDates(weekStart);
  const out: (PlanRow & { recurrence: Recurrence; series_id: string })[] = [];
  for (const t of r.results) {
    const anchor = new Date(`${t.date}T00:00:00Z`).getUTCDay() || 7;
    for (const d of recurrenceDates(t.recurrence, weekStart, week, anchor)) out.push({ ...t, date: d });
  }
  return out;
}

export type PlanMode = "model" | "fallback" | "auto" | "program";

export interface GenerateResult {
  plan: PlanRecord;
  source: PlanRecord["source"];
  model_ms: number | null;
  repairs: string[];
  model_error: string | null;
}

/**
 * Generates (or regenerates) the week. mode:
 *   model    – the Spark only; throws coach_offline / coach_bad_output (route → 503)
 *   auto     – the Spark, then the fallback if it fails (quiz, cron)
 *   fallback – straight to the program/library fallback (source 'fallback')
 *   program  – instant plan from the program/library when none exists (source 'program')
 * On a regenerate, past days, tasks already done/skipped and custom tasks stay. R1-5: so do
 * tasks that were ticked and then unticked today (their completion row, status 'removed'):
 * a new copy with a new id would pay its XP a second time.
 */
export async function generatePlan(env: Env, u: UserCtx, weekStart: string, opts: { mode: PlanMode; note?: string | null }): Promise<GenerateResult> {
  const today = todayFor(u);
  // R1-1: no plan rows for days before the account was made (the join week starts on the join day).
  const firstDay = firstDayFor(u);
  const dates = weekDates(weekStart).filter((d) => !firstDay || d >= firstDay);
  const existing = await getPlan(env, u.id, weekStart);
  const kept: ExistingTask[] = existing
    ? (
        await env.DB.prepare(
          `SELECT pt.id, pt.date, pt.slot, pt.position, pt.title, pt.minutes, pt.task_key, pt.custom, pt.recurrence, pt.series_id,
                  CASE WHEN tc.id IS NULL THEN 0 ELSE 1 END AS done
             FROM plan_tasks pt LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
            WHERE pt.plan_id = ?`,
        )
          .bind(existing.id)
          .all<ExistingTask>()
      ).results.filter((t) => t.custom === 1 || t.done === 1 || t.date < today)
    : [];
  const carried = existing ? [] : (await carriedCustoms(env, u.id, weekStart)).filter((t) => dates.includes(t.date));

  const customs = [...kept.filter((t) => t.custom === 1), ...carried.map((t) => ({ ...t, custom: 1, done: 0, id: "" }))];
  const fixedMinutes: Record<string, number> = {};
  for (const t of customs) fixedMinutes[t.date] = (fixedMinutes[t.date] ?? 0) + (t.minutes ?? 0);

  const last = await lastWeekStats(env, u.id, weekStart, firstDayFor(u));
  const note = opts.note !== undefined ? opts.note : (existing?.note ?? last.note ?? null);

  let rows: PlanRow[] = [];
  let focus_label = "";
  let focus_pct = 0;
  let source: PlanRecord["source"] = opts.mode === "program" ? "program" : "fallback";
  let model_raw: string | null = null;
  let model_ms: number | null = null;
  let model_error: string | null = null;
  let repairs: string[] = [];

  // A week that lies wholly before the join day has no days to plan: no model call.
  if ((opts.mode === "model" || opts.mode === "auto") && dates.length > 0) {
    try {
      const quiz = await quizAnswers(env, u.id);
      const ctx: PlanContext = {
        dates,
        goals: u.goals,
        minutes_per_day: u.minutes_per_day,
        quiz: pick(quiz, ["confidence_now", "scary_situations", "speaking_confidence", "gym_days", "workout_experience", "sleep_hours", "posture", "phone_hours", "distraction", "chronotype", "stress_level", "confident_you_text"]),
        program: u.program && u.program_started_on ? programWeek(u.program, u.program_started_on, dates) : null,
        last_week: { completion_pct: last.completion_pct, skipped: last.skipped },
        note,
        custom_tasks: groupCustoms(customs),
        library: LIBRARY,
      };
      // Two calls at once (days 1-4, 5-7), each with the whole context: see PLAN_PARTS.
      const keys = LIBRARY.map((t) => t.key);
      const week = weekDates(weekStart);
      const partDates = PLAN_PARTS.map(([from, to]) => week.slice(from, to).filter((d) => dates.includes(d))).filter((ds) => ds.length > 0);
      const parts = await Promise.all(
        partDates.map((ds) => {
          const part: PlanContext = {
            ...ctx,
            dates: ds,
            program: ctx.program ? { ...ctx.program, days: ctx.program.days.filter((d) => ds.includes(d.date)) } : null,
            custom_tasks: ctx.custom_tasks.map((t) => ({ ...t, dates: t.dates.filter((d) => ds.includes(d)) })).filter((t) => t.dates.length > 0),
          };
          return callText(env, {
            purpose: "plan",
            userId: u.id,
            system: PLAN_SYSTEM,
            messages: [{ role: "user", content: planUserMessage(part) }],
            json_schema: { name: "weekly_plan", schema: planJsonSchema(keys, ds.length) },
            validate: (v) => validatePlan(v, ds.length),
            max_tokens: PLAN_MAX_TOKENS,
            prefill_reasoning: PREFILL,
          });
        }),
      );
      const res = { value: mergePlanParts(parts.map((p) => p.value)), content: parts.map((p) => p.content).join("\n"), ms: Math.max(...parts.map((p) => p.ms)) };
      const n = normalizeModelPlan(res.value, dates, LIBRARY, u.goals, u.minutes_per_day, fixedMinutes);
      rows = n.rows;
      focus_label = n.focus_label;
      focus_pct = n.focus_pct;
      repairs = n.repairs;
      source = "model";
      model_raw = res.content.slice(0, 20_000);
      model_ms = res.ms;
    } catch (err) {
      if (opts.mode === "model" || !(err instanceof ApiError)) throw err;
      model_error = err.code;
    }
  }
  if (source !== "model") {
    const f = fallbackPlan({ dates, library: LIBRARY, goals: u.goals, minutesPerDay: u.minutes_per_day, program: u.program, programStartedOn: u.program_started_on, fixedMinutes });
    rows = f.rows;
    focus_label = f.focus_label;
    focus_pct = f.focus_pct;
  }

  // Past days keep what they had; a day already done keeps its done tasks and gets no duplicates.
  const keptDates = new Set(kept.filter((t) => t.date < today).map((t) => t.date));
  const keptKeys = new Set(kept.map((t) => `${t.date}|${t.task_key ?? t.title.toLowerCase()}`));
  const keptReview = new Set(kept.filter((t) => isEveningReview(t)).map((t) => t.date));
  const nextPos: Record<string, number> = {};
  for (const t of kept) nextPos[`${t.date}|${t.slot}`] = Math.max(nextPos[`${t.date}|${t.slot}`] ?? 0, t.position + 1);
  const fresh = rows.filter(
    (r) => !keptDates.has(r.date) && !keptKeys.has(`${r.date}|${r.task_key ?? r.title.toLowerCase()}`) && !(isEveningReview(r) && keptReview.has(r.date)),
  );
  const insert = [
    ...fresh.map((r) => {
      const k = `${r.date}|${r.slot}`;
      const position = (nextPos[k] ?? 0) + r.position;
      return { ...r, id: ulid(), position, custom: 0, recurrence: "none", series_id: null as string | null };
    }),
    ...carried.map((r) => ({ ...r, id: ulid(), custom: 1 })),
  ];

  const now = nowIso();
  const planId = existing?.id ?? ulid();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO plans (id, user_id, week_start, source, focus_label, focus_pct, note, model_raw, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, week_start) DO UPDATE SET source = excluded.source, focus_label = excluded.focus_label,
         focus_pct = excluded.focus_pct, note = excluded.note, model_raw = excluded.model_raw, updated_at = excluded.updated_at`,
    ).bind(planId, u.id, weekStart, source, focus_label, focus_pct, note, model_raw, now, now),
  ];
  if (existing) {
    stmts.push(
      env.DB.prepare(
        `DELETE FROM plan_tasks WHERE plan_id = ? AND custom = 0 AND date >= ?
            AND id NOT IN (SELECT plan_task_id FROM task_completions WHERE user_id = ?)`,
      ).bind(existing.id, today, u.id),
    );
  }
  if (insert.length) stmts.push(insertTasksStmt(env, u.id, weekStart, insert));
  await env.DB.batch(stmts);
  const plan = (await getPlan(env, u.id, weekStart))!;
  return { plan, source, model_ms, repairs, model_error };
}

function pick(o: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = typeof o[k] === "string" ? String(o[k]).slice(0, 300) : o[k];
  return out;
}

function programWeek(p: Program, startedOn: string, dates: string[]) {
  const start = Date.parse(`${startedOn}T00:00:00Z`);
  const days = dates.map((date) => {
    const day = Math.round((Date.parse(`${date}T00:00:00Z`) - start) / 86_400_000) + 1;
    const phase = p.phases.find((ph) => day >= ph.from_day && day <= ph.to_day);
    return { date, day, task_keys: phase ? [...(phase.week[(day - 1) % phase.week.length] ?? [])] : [] };
  });
  return { name: p.name, days: days.filter((d) => d.task_keys.length) };
}

function groupCustoms(customs: { title: string; slot: string; minutes: number | null; date: string }[]) {
  const m = new Map<string, { title: string; slot: string; minutes: number; dates: string[] }>();
  for (const c of customs) {
    const k = `${c.title}|${c.slot}`;
    const e = m.get(k) ?? { title: c.title, slot: c.slot, minutes: c.minutes ?? 0, dates: [] };
    e.dates.push(c.date);
    m.set(k, e);
  }
  return [...m.values()];
}

type InsertRow = PlanRow & { id: string; custom: number; recurrence: string; series_id: string | null };

/** One statement for any number of rows (D1 caps bound parameters at 100, so rows go in as one JSON array). */
export function insertTasksStmt(env: Env, userId: string, weekStart: string, rows: InsertRow[]): D1PreparedStatement {
  const now = nowIso();
  return env.DB.prepare(
    `INSERT INTO plan_tasks (id, plan_id, user_id, date, slot, position, title, one_line, why, minutes, xp, icon, kind, goal,
                             task_key, custom, recurrence, series_id, created_at, updated_at)
     SELECT json_extract(value, '$.id'), (SELECT id FROM plans WHERE user_id = ?1 AND week_start = ?2), ?1,
            json_extract(value, '$.date'), json_extract(value, '$.slot'), json_extract(value, '$.position'),
            json_extract(value, '$.title'), json_extract(value, '$.one_line'), json_extract(value, '$.why'),
            json_extract(value, '$.minutes'), json_extract(value, '$.xp'), json_extract(value, '$.icon'),
            json_extract(value, '$.kind'), json_extract(value, '$.goal'), json_extract(value, '$.task_key'),
            json_extract(value, '$.custom'), json_extract(value, '$.recurrence'), json_extract(value, '$.series_id'), ?3, ?3
       FROM json_each(?4)`,
  ).bind(
    userId,
    weekStart,
    now,
    JSON.stringify(
      rows.map((r) => ({
        id: r.id,
        date: r.date,
        slot: r.slot,
        position: r.position,
        title: r.title,
        one_line: r.one_line,
        why: r.why,
        minutes: r.minutes,
        xp: r.xp,
        icon: r.icon,
        kind: r.kind,
        goal: r.goal,
        task_key: r.task_key,
        custom: r.custom,
        recurrence: r.recurrence,
        series_id: r.series_id,
      })),
    ),
  );
}

// ------------------------------------------------------------------ reading tasks back

export interface TaskRow {
  id: string;
  plan_id: string;
  date: string;
  slot: string;
  position: number;
  title: string;
  one_line: string | null;
  why: string | null;
  minutes: number | null;
  xp: number;
  icon: string | null;
  kind: string | null;
  goal: string | null;
  task_key: string | null;
  custom: number;
  recurrence: string | null;
  series_id: string | null;
  status: string | null;
  journal: string | null;
}

export function taskOut(t: TaskRow) {
  const status = t.status === "done" ? "done" : t.status === "skipped" ? "skipped" : "todo";
  return {
    id: t.id,
    date: t.date,
    slot: t.slot,
    title: t.title,
    one_line: t.one_line,
    why: t.why,
    minutes: t.minutes,
    xp: t.xp,
    icon: t.icon,
    kind: t.kind,
    goal: t.goal,
    position: t.position,
    task_key: t.task_key,
    custom: t.custom === 1,
    recurrence: t.recurrence ?? "none",
    status,
    ...(t.journal !== null ? { journal: t.journal } : {}),
  };
}

export async function tasksBetween(env: Env, userId: string, from: string, to: string): Promise<TaskRow[]> {
  const r = await env.DB.prepare(
    `SELECT pt.id, pt.plan_id, pt.date, pt.slot, pt.position, pt.title, pt.one_line, pt.why, pt.minutes, pt.xp, pt.icon, pt.kind,
            pt.goal, pt.task_key, pt.custom, pt.recurrence, pt.series_id, tc.status, j.body AS journal
       FROM plan_tasks pt
       LEFT JOIN task_completions tc ON tc.plan_task_id = pt.id AND tc.date = pt.date
       LEFT JOIN journal_entries j ON j.plan_task_id = pt.id AND j.date = pt.date
      WHERE pt.user_id = ? AND pt.date BETWEEN ? AND ?
      ORDER BY pt.date, CASE pt.slot WHEN 'morning' THEN 0 WHEN 'afternoon' THEN 1 ELSE 2 END, pt.position, pt.created_at`,
  )
    .bind(userId, from, to)
    .all<TaskRow>();
  return r.results;
}

export function donePct(tasks: TaskRow[]): number {
  if (!tasks.length) return 0;
  return Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100);
}

export function groupSlots(tasks: TaskRow[]) {
  const slots: Record<(typeof SLOTS)[number], ReturnType<typeof taskOut>[]> = { morning: [], afternoon: [], evening: [] };
  for (const t of tasks) (slots[t.slot as (typeof SLOTS)[number]] ?? slots.evening).push(taskOut(t));
  return slots;
}

// ------------------------------------------------------------------ weekly confidence (§6.1)

/**
 * score_week = 0.7*prev + 0.3*completion per bar, from last week's tasks. Written once per week.
 * Looks (R1) follows the same rule on "looks" tasks only; it is shown, not weighted in the score.
 */
export async function recomputeConfidence(env: Env, u: UserCtx, weekStart: string): Promise<{ score: number; bars: Bars; looks: number } | null> {
  const prevRow = await env.DB.prepare(
    "SELECT week_start, score, social, fitness, mindset, looks FROM confidence_history WHERE user_id = ? ORDER BY week_start DESC LIMIT 1",
  )
    .bind(u.id)
    .first<{ week_start: string; score: number; social: number; fitness: number; mindset: number; looks: number | null }>();
  if (!prevRow || prevRow.week_start >= weekStart) return null;
  const last = await lastWeekStats(env, u.id, weekStart, firstDayFor(u));
  const bars = weeklyBars({ social: prevRow.social, fitness: prevRow.fitness, mindset: prevRow.mindset }, last.byBar);
  const looks = weeklyLooks(prevRow.looks, last.looksPct, prevRow.looks === null ? await quizAnswers(env, u.id) : {});
  const score = scoreFromBars(bars);
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO confidence_history (id, user_id, week_start, score, social, fitness, mindset, looks, completion_pct, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, week_start) DO NOTHING`,
    ).bind(ulid(), u.id, weekStart, score, bars.social, bars.fitness, bars.mindset, looks, last.completion_pct, now, now),
    env.DB.prepare("UPDATE profiles SET confidence_score = ?, updated_at = ? WHERE user_id = ?").bind(score, now, u.id),
  ]);
  return { score, bars, looks };
}

export { mondayOf, weekDates };
