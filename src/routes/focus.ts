// §4.10 Focus sessions, focus breaks, the focus journey, and breathing sessions.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, Env } from "../env";
import { gate } from "../lib/gate";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { addDays, mondayOf } from "../lib/dates";
import { body, q, query } from "../lib/validate";
import { todayFor, userCtx, type UserCtx } from "../lib/plans";
import { advanceQuests, awardXp, checkBadges, ensureQuests, takeXpSlot, xpTotal } from "../lib/progress";
import { rankFor, XP } from "../lib/xp";
import { checkTaskDate, completeTask, loadTask, rankOut, type CompleteResult } from "../lib/tasks";
import {
  addVisible,
  BREAK_WINDOW_MIN,
  FOCUS_LENGTHS,
  focusOutcome,
  heartbeatDelta,
  STALE_AFTER_S,
  visiblePct,
} from "../lib/focus-rule";

export const focus = new Hono<AppEnv>();
gate(focus, "/api/focus", "/api/breathing");

const length = z.union([z.literal(25), z.literal(50), z.literal(90)]);
/** 8.33: seconds of focus before a break pays and counts. */
export const BREAK_MIN_FOCUS_S = 5 * 60;
/** 8.33: breathing sessions a day that pay XP and count toward quests and challenges. */
export const BREATHING_PER_DAY = 3;
const DEFAULTS = { daily_goal: 6, default_length: 25 };

// ------------------------------------------------------------------ settings

async function loadSettings(env: Env, userId: string): Promise<{ daily_goal: number; default_length: number }> {
  const r = await env.DB.prepare("SELECT daily_goal, default_length FROM focus_settings WHERE user_id = ?").bind(userId).first<{ daily_goal: number; default_length: number }>();
  return r ?? { ...DEFAULTS };
}

focus.get("/api/focus/settings", async (c) => c.json({ settings: await loadSettings(c.env, c.get("userId")), lengths: FOCUS_LENGTHS }));

focus.patch("/api/focus/settings", async (c) => {
  const input = await body(
    c,
    z
      .object({ daily_goal: z.number().int().min(1).max(20).optional(), default_length: length.optional() })
      .strict()
      .refine((b) => Object.keys(b).length > 0, "Send daily_goal and/or default_length."),
  );
  const userId = c.get("userId");
  const cur = await loadSettings(c.env, userId);
  const next = { ...cur, ...input };
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO focus_settings (id, user_id, daily_goal, default_length, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET daily_goal = excluded.daily_goal, default_length = excluded.default_length, updated_at = excluded.updated_at`,
  )
    .bind(ulid(), userId, next.daily_goal, next.default_length, now, now)
    .run();
  return c.json({ settings: next, lengths: FOCUS_LENGTHS });
});

// ------------------------------------------------------------------ sessions

interface SessionRow {
  id: string;
  length_min: number;
  date: string;
  started_at: string;
  ended_at: string | null;
  visible_pct: number | null;
  visible_seconds: number;
  last_heartbeat_at: string | null;
  last_visible: number;
  status: "running" | "done" | "failed" | "broken";
  xp_awarded: number;
  exercises_done: number;
}
const COLS = "id, length_min, date, started_at, ended_at, visible_pct, visible_seconds, last_heartbeat_at, last_visible, status, xp_awarded, exercises_done";

function sessionOut(s: SessionRow, nowMs: number = Date.now()) {
  const endMs = s.ended_at ? Date.parse(s.ended_at) : nowMs;
  const elapsed = Math.max(0, Math.floor((endMs - Date.parse(s.started_at)) / 1000));
  return {
    id: s.id,
    length_min: s.length_min,
    date: s.date,
    started_at: s.started_at,
    ended_at: s.ended_at,
    status: s.status,
    elapsed_seconds: elapsed,
    visible_seconds: s.visible_seconds,
    visible_pct: s.visible_pct ?? visiblePct(s.length_min, elapsed, s.visible_seconds),
    ends_at: new Date(Date.parse(s.started_at) + s.length_min * 60_000).toISOString(),
    xp_awarded: s.xp_awarded,
    exercises_done: s.exercises_done,
  };
}

async function loadSession(env: Env, userId: string, id: string): Promise<SessionRow> {
  const s = await env.DB.prepare(`SELECT ${COLS} FROM focus_sessions WHERE id = ? AND user_id = ?`).bind(id, userId).first<SessionRow>();
  if (!s) throw new ApiError("not_found", "No such focus session.");
  return s;
}
function mustRun(s: SessionRow) {
  if (s.status !== "running") throw new ApiError("conflict", `This session is ${s.status}.`, { status: s.status });
}

/** Quests + badges after a done or broken session (§6.3: focus_sessions = done or broken). */
async function afterSession(env: Env, u: UserCtx, date: string) {
  const week = mondayOf(date);
  await ensureQuests(env, u.id, week, u.goals);
  const quests = await advanceQuests(env, u.id, week, ["focus_sessions"]);
  const badges = await checkBadges(env, u.id);
  return { quests, badges };
}

// POST /api/focus/sessions { length_min? } → one running session at a time
focus.post("/api/focus/sessions", async (c) => {
  const input = await body(c, z.object({ length_min: length.optional() }).strict());
  const u = await userCtx(c.env, c.get("userId"));
  const now = Date.now();
  const running = await c.env.DB.prepare(`SELECT ${COLS} FROM focus_sessions WHERE user_id = ? AND status = 'running' LIMIT 1`).bind(u.id).first<SessionRow>();
  if (running) {
    const staleAt = Date.parse(running.started_at) + running.length_min * 60_000 + STALE_AFTER_S * 1000;
    if (now < staleAt) return fail(c, "conflict", "A focus session is already running.", { session_id: running.id });
    // Left running long past its end (app closed): close it as failed, then start the new one.
    const elapsed = Math.floor((now - Date.parse(running.started_at)) / 1000);
    await c.env.DB.prepare("UPDATE focus_sessions SET status = 'failed', ended_at = ?, visible_pct = ?, updated_at = ? WHERE id = ? AND status = 'running'")
      .bind(nowIso(), visiblePct(running.length_min, elapsed, running.visible_seconds), nowIso(), running.id)
      .run();
  }
  const len = input.length_min ?? (await loadSettings(c.env, u.id)).default_length;
  const id = ulid();
  const at = nowIso();
  // R1-7: one statement that goes in only while no session of this user is running, so
  // several starts at once make one session (the others get the 409 below).
  const ins = await c.env.DB.prepare(
    `INSERT INTO focus_sessions (id, user_id, length_min, date, started_at, ended_at, visible_pct, visible_seconds, last_heartbeat_at, last_visible, status, xp_awarded, exercises_done, created_at, updated_at)
     SELECT ?1, ?2, ?3, ?4, ?5, NULL, NULL, 0, ?5, 1, 'running', 0, 0, ?5, ?5
      WHERE NOT EXISTS (SELECT 1 FROM focus_sessions WHERE user_id = ?2 AND status = 'running')`,
  )
    .bind(id, u.id, len, todayFor(u), at)
    .run();
  if ((ins.meta.changes ?? 0) === 0) {
    const other = await c.env.DB.prepare("SELECT id FROM focus_sessions WHERE user_id = ? AND status = 'running' LIMIT 1").bind(u.id).first<{ id: string }>();
    return fail(c, "conflict", "A focus session is already running.", { session_id: other?.id ?? null });
  }
  return c.json({ session: sessionOut(await loadSession(c.env, u.id, id)), closed_stale: running ? running.id : null }, 201);
});

// POST /api/focus/sessions/:id/heartbeat { visible } every 30 s → accumulates visible time
focus.post("/api/focus/sessions/:id/heartbeat", async (c) => {
  const input = await body(c, z.object({ visible: z.boolean() }).strict());
  const userId = c.get("userId");
  const s = await loadSession(c.env, userId, c.req.param("id"));
  mustRun(s);
  const now = Date.now();
  const delta = heartbeatDelta(Date.parse(s.last_heartbeat_at ?? s.started_at), now);
  const elapsed = Math.floor((now - Date.parse(s.started_at)) / 1000);
  const visible = addVisible(s.visible_seconds, delta, input.visible, elapsed);
  await c.env.DB.prepare("UPDATE focus_sessions SET visible_seconds = ?, last_heartbeat_at = ?, last_visible = ?, updated_at = ? WHERE id = ? AND status = 'running'")
    .bind(visible, new Date(now).toISOString(), input.visible ? 1 : 0, nowIso(), s.id)
    .run();
  return c.json({ session: sessionOut({ ...s, visible_seconds: visible, last_heartbeat_at: new Date(now).toISOString(), last_visible: input.visible ? 1 : 0 }, now), counted_seconds: input.visible ? delta : 0 });
});

// POST /api/focus/sessions/:id/finish → done (xp 30) if visible ≥ 90 % and elapsed ≥ length − 60 s, else failed (xp 0)
focus.post("/api/focus/sessions/:id/finish", async (c) => {
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const s = await loadSession(env, u.id, c.req.param("id"));
  const before = await xpTotal(env, u.id);
  if (s.status !== "running") {
    // Already over: same answer, nothing paid twice.
    return c.json({ session: sessionOut(s), result: s.status, reason: null, xp_awarded: 0, xp_total: before, rank: rankOut(before), quests_advanced: [], badges_earned: [], level_up: false });
  }
  const now = Date.now();
  const elapsed = Math.floor((now - Date.parse(s.started_at)) / 1000);
  // The time since the last heartbeat counts only if that heartbeat said "visible".
  const tail = s.last_visible ? heartbeatDelta(Date.parse(s.last_heartbeat_at ?? s.started_at), now) : 0;
  const visible = addVisible(s.visible_seconds, tail, true, elapsed);
  const out = focusOutcome(s.length_min, elapsed, visible);
  const endIso = new Date(now).toISOString();
  const r = await env.DB.prepare(
    "UPDATE focus_sessions SET status = ?, ended_at = ?, visible_seconds = ?, visible_pct = ?, last_heartbeat_at = ?, updated_at = ? WHERE id = ? AND status = 'running'",
  )
    .bind(out.status, endIso, visible, out.visible_pct, endIso, endIso, s.id)
    .run();
  let xp = 0;
  let quests: Awaited<ReturnType<typeof advanceQuests>> = [];
  let badges: Awaited<ReturnType<typeof checkBadges>> = [];
  if ((r.meta.changes ?? 0) > 0 && out.status === "done") {
    xp = await awardXp(env, u.id, "focus", s.id, XP.focus);
    if (xp > 0) {
      await env.DB.prepare("UPDATE focus_sessions SET xp_awarded = ? WHERE id = ?").bind(xp, s.id).run();
      ({ quests, badges } = await afterSession(env, u, s.date));
    }
  }
  const awarded = xp + quests.reduce((a, q) => a + q.xp_awarded, 0) + badges.reduce((a, b) => a + b.xp_awarded, 0);
  const after = before + awarded;
  return c.json({
    session: sessionOut(await loadSession(env, u.id, s.id)),
    result: out.status,
    reason: out.reason,
    xp_awarded: awarded,
    xp_breakdown: { focus: xp, quests: quests.reduce((a, q) => a + q.xp_awarded, 0), badges: badges.reduce((a, b) => a + b.xp_awarded, 0) },
    xp_total: after,
    rank: rankOut(after),
    quests_advanced: quests,
    badges_earned: badges,
    level_up: rankFor(after).level > rankFor(before).level,
  });
});

// POST /api/focus/sessions/:id/abandon → failed, no XP
focus.post("/api/focus/sessions/:id/abandon", async (c) => {
  const userId = c.get("userId");
  const s = await loadSession(c.env, userId, c.req.param("id"));
  mustRun(s);
  const now = nowIso();
  const elapsed = Math.floor((Date.now() - Date.parse(s.started_at)) / 1000);
  await c.env.DB.prepare("UPDATE focus_sessions SET status = 'failed', ended_at = ?, visible_pct = ?, updated_at = ? WHERE id = ? AND status = 'running'")
    .bind(now, visiblePct(s.length_min, elapsed, s.visible_seconds), now, s.id)
    .run();
  return c.json({ session: sessionOut(await loadSession(c.env, userId, s.id)) });
});

// POST /api/focus/sessions/:id/breaks { kind, reps?, seconds? } → break row, xp 10, exercises_done+1, session broken, break_until. 8.33: only after 5 minutes of focus does the break pay 10 XP and count as a session (quests, challenges); an earlier break ends the session with 0 XP and no count.
const breakBody = z
  .object({
    kind: z.enum(["pushups", "breathing"]),
    reps: z.number().int().min(1).max(500).optional(),
    seconds: z.number().int().min(5).max(3600).optional(),
  })
  .strict()
  .refine((b) => (b.kind === "pushups" ? b.reps !== undefined : b.seconds !== undefined), "Push-ups need reps; breathing needs seconds.");

focus.post("/api/focus/sessions/:id/breaks", async (c) => {
  const input = await body(c, breakBody);
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const s = await loadSession(env, u.id, c.req.param("id"));
  mustRun(s);
  const before = await xpTotal(env, u.id);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const elapsed = Math.floor((nowMs - Date.parse(s.started_at)) / 1000);
  const r = await env.DB.prepare(
    "UPDATE focus_sessions SET status = 'broken', ended_at = ?, visible_pct = ?, exercises_done = exercises_done + 1, updated_at = ? WHERE id = ? AND status = 'running'",
  )
    .bind(now, visiblePct(s.length_min, elapsed, s.visible_seconds), now, s.id)
    .run();
  if (!(r.meta.changes ?? 0)) return fail(c, "conflict", "This session is no longer running.");
  const id = ulid();
  const today = todayFor(u);
  const endedAt = input.seconds ? new Date(nowMs + input.seconds * 1000).toISOString() : null;
  await env.DB.prepare(
    `INSERT INTO focus_breaks (id, focus_session_id, user_id, kind, reps, seconds, date, started_at, ended_at, xp_awarded, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(id, s.id, u.id, input.kind, input.reps ?? null, input.seconds ?? null, today, now, endedAt, now, now)
    .run();
  // 8.33: the break pays 10 XP and counts as a session (quests, challenges) only after
  // 5 minutes of focus; an earlier break still ends the session, with 0 XP and no count.
  const counts = elapsed >= BREAK_MIN_FOCUS_S;
  const xp = counts ? await awardXp(env, u.id, "focus_break", id, XP.focus_break) : 0;
  if (xp > 0) {
    await env.DB.batch([
      env.DB.prepare("UPDATE focus_breaks SET xp_awarded = ? WHERE id = ?").bind(xp, id),
      env.DB.prepare("UPDATE focus_sessions SET xp_awarded = ? WHERE id = ?").bind(xp, s.id),
    ]);
  }
  const { quests, badges } = counts ? await afterSession(env, u, s.date) : { quests: [], badges: [] };
  const awarded = xp + quests.reduce((a, q) => a + q.xp_awarded, 0) + badges.reduce((a, b) => a + b.xp_awarded, 0);
  const after = before + awarded;
  return c.json(
    {
      break: { id, kind: input.kind, reps: input.reps ?? null, seconds: input.seconds ?? null, date: today, started_at: now, ended_at: endedAt, xp_awarded: xp },
      session: sessionOut(await loadSession(env, u.id, s.id)),
      break_until: new Date(nowMs + BREAK_WINDOW_MIN * 60_000).toISOString(),
      xp_awarded: awarded,
      xp_total: after,
      rank: rankOut(after),
      quests_advanced: quests,
      badges_earned: badges,
      level_up: rankFor(after).level > rankFor(before).level,
    },
    201,
  );
});

// GET /api/focus/sessions?limit= → newest first (added)
focus.get("/api/focus/sessions", async (c) => {
  const { limit } = query(c, z.object({ limit: q.limit(20, 100) }));
  const r = await c.env.DB.prepare(`SELECT ${COLS} FROM focus_sessions WHERE user_id = ? ORDER BY id DESC LIMIT ?`).bind(c.get("userId"), limit).all<SessionRow>();
  const now = Date.now();
  // Phase A (R4): `result` for the "Past sessions" table: Done, Left early, Break, Running.
  return c.json({ items: r.results.map((s) => ({ ...sessionOut(s, now), result: FOCUS_RESULT[s.status] ?? "left_early" })) });
});

const FOCUS_RESULT: Record<string, "done" | "left_early" | "break" | "running"> = { done: "done", failed: "left_early", broken: "break", running: "running" };

// ------------------------------------------------------------------ journey

const EXERCISE_DATES = `SELECT date FROM focus_breaks WHERE user_id = ?1 UNION SELECT date FROM breathing_sessions WHERE user_id = ?1`;

focus.get("/api/focus/journey", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const [counts, dates, settings] = await Promise.all([
    c.env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM focus_breaks WHERE user_id = ?1 AND date = ?2) + (SELECT COUNT(*) FROM breathing_sessions WHERE user_id = ?1 AND date = ?2) AS today,
              (SELECT COUNT(*) FROM focus_breaks WHERE user_id = ?1) + (SELECT COUNT(*) FROM breathing_sessions WHERE user_id = ?1) AS total,
              (SELECT MAX(x) FROM (SELECT MAX(started_at) AS x FROM focus_breaks WHERE user_id = ?1 UNION ALL SELECT MAX(ended_at) FROM breathing_sessions WHERE user_id = ?1)) AS last_at`,
    )
      .bind(u.id, today)
      .first<{ today: number; total: number; last_at: string | null }>(),
    c.env.DB.prepare(`SELECT date FROM (${EXERCISE_DATES}) WHERE date <= ?2 ORDER BY date DESC LIMIT 400`).bind(u.id, today).all<{ date: string }>(),
    loadSettings(c.env, u.id),
  ]);
  // Days in a row with ≥ 1 exercise, ending today (or yesterday, if today has none yet).
  const set = new Set(dates.results.map((d) => d.date));
  let day = set.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (set.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  const n = counts?.today ?? 0;
  const goal = settings.daily_goal;
  const encouragement =
    n === 0
      ? "Start with one: a set of push-ups or two minutes of breathing."
      : n < goal
        ? `${goal - n} more to hit today's goal of ${goal}.`
        : "Goal hit for today. Anything more is a bonus.";
  return c.json({ today_exercises: n, goal, total_exercises: counts?.total ?? 0, streak_days: streak, encouragement, last_exercise_at: counts?.last_at ?? null });
});

// ------------------------------------------------------------------ breathing

// POST /api/breathing/sessions { pattern, minutes, plan_task_id? } → the session (and the task it completes). 8.33: XP and the quest / challenge count only for the first 3 sessions of the user's day (later ones save with xp_awarded 0); `minutes` may not exceed the whole minutes (rounded up) since the previous session ended, else 409 conflict "That session is longer than the time since your last one."
focus.post("/api/breathing/sessions", async (c) => {
  const input = await body(
    c,
    z
      .object({
        pattern: z.enum(["box", "478", "coherence"]),
        minutes: z.number().int().min(1).max(60),
        plan_task_id: z.string().min(1).max(40).nullable().optional(),
      })
      .strict(),
  );
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const today = todayFor(u);
  let task: CompleteResult | null = null;
  const t = input.plan_task_id ? await loadTask(env, u.id, input.plan_task_id) : null;
  if (t) checkTaskDate(t, undefined, today);
  const nowMs = Date.now();
  // 8.33: a session cannot be longer than the time since the previous one ended
  // (whole minutes, rounded up: the client's rounds can end a few seconds short).
  const prev = await env.DB.prepare("SELECT MAX(ended_at) AS ended_at FROM breathing_sessions WHERE user_id = ?").bind(u.id).first<{ ended_at: string | null }>();
  if (prev?.ended_at && input.minutes > Math.ceil((nowMs - Date.parse(prev.ended_at)) / 60_000)) {
    return fail(c, "conflict", "That session is longer than the time since your last one.");
  }
  const before = await xpTotal(env, u.id);

  const id = ulid();
  const now = new Date(nowMs).toISOString();
  await env.DB.prepare(
    `INSERT INTO breathing_sessions (id, user_id, pattern, minutes, date, started_at, ended_at, plan_task_id, xp_awarded, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(id, u.id, input.pattern, input.minutes, today, new Date(nowMs - input.minutes * 60_000).toISOString(), now, t?.id ?? null, now, now)
    .run();

  // 8.33: only the day's first 3 sessions pay XP and count toward quests and challenges;
  // later ones are saved with xp_awarded 0 (a task they complete is still completed).
  const counts = await takeXpSlot(env, u.id, "breathing", today, id);
  // XP: the task's own XP when this session completes it; otherwise 10 (a focus exercise).
  if (t) task = await completeTask(env, u, t, today, { dropMetrics: ["breathing"] });
  const own = !counts || (task && task.xp_breakdown.task > 0) ? 0 : await awardXp(env, u.id, "focus_break", `breathing:${id}`, XP.focus_break);
  const sessionXp = (counts ? (task?.xp_breakdown.task ?? 0) : 0) + own;
  const week = mondayOf(today);
  await ensureQuests(env, u.id, week, u.goals);
  const quests = [...(task?.quests_advanced ?? []), ...(counts ? await advanceQuests(env, u.id, week, ["breathing"]) : [])];
  const badges = [...(task?.badges_earned ?? []), ...(await checkBadges(env, u.id))];
  await env.DB.prepare("UPDATE breathing_sessions SET xp_awarded = ? WHERE id = ?").bind(sessionXp, id).run();
  const after = await xpTotal(env, u.id);
  return c.json(
    {
      session: { id, pattern: input.pattern, minutes: input.minutes, date: today, started_at: new Date(nowMs - input.minutes * 60_000).toISOString(), ended_at: now, plan_task_id: t?.id ?? null, xp_awarded: sessionXp },
      task: task?.task ?? null,
      xp_awarded: after - before,
      xp_breakdown: { task: task?.xp_breakdown.task ?? 0, breathing: own, streak: task?.xp_breakdown.streak ?? 0, quests: quests.reduce((a, q) => a + q.xp_awarded, 0), badges: badges.reduce((a, b) => a + b.xp_awarded, 0) },
      xp_total: after,
      rank: rankOut(after),
      streak: task?.streak ?? null,
      quests_advanced: quests,
      badges_earned: badges,
      level_up: rankFor(after).level > rankFor(before).level,
    },
    201,
  );
});

// GET /api/breathing/sessions?limit= (added)
focus.get("/api/breathing/sessions", async (c) => {
  const { limit } = query(c, z.object({ limit: q.limit(20, 100) }));
  const r = await c.env.DB.prepare(
    "SELECT id, pattern, minutes, date, started_at, ended_at, plan_task_id, xp_awarded FROM breathing_sessions WHERE user_id = ? ORDER BY id DESC LIMIT ?",
  )
    .bind(c.get("userId"), limit)
    .all();
  return c.json({ items: r.results });
});
