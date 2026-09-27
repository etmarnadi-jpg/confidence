// §4.9 Workout: exercises, routines, workouts and sets, stats, bodyweight,
// progress photos (bytes in the D1 `photos` table, read through a signed link).
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv, Env } from "../env";
import { gate } from "../lib/gate";
import { refusePersonPhotosUnder18 } from "../lib/auth";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { addDays, isDate, mondayOf } from "../lib/dates";
import { body, q, query } from "../lib/validate";
import { todayFor, userCtx } from "../lib/plans";
import { advanceQuests, awardXp, takeXpSlot, checkBadges, ensureQuests, xpTotal } from "../lib/progress";
import { rankFor, XP } from "../lib/xp";
import { rankOut } from "../lib/tasks";
import { EQUIPMENT, EXERCISE_BY_KEY, EXERCISES, MUSCLE_GROUPS } from "../lib/seed";
import { prSets, previousBests, round1, totals, type SetLike } from "../lib/workout-math";
import { blobSql, checkImage, checkPhotoCount, decodeBase64Image, MAX_PROGRESS_PHOTOS, readPhotoBytes } from "../lib/photos";
import { checkPhotoLink, signPhotoLink, SIGNED_PHOTO_PATH } from "../lib/signed";

export const workouts = new Hono<AppEnv>();
gate(workouts, "/api/exercises", "/api/routines", "/api/workouts", "/api/bodyweight", "/api/progress-photos");

type C = Context<AppEnv>;
const dateStr = z.string().refine(isDate, "Use a date like 2026-09-21.");
const idStr = z.string().min(1).max(40);
const exerciseKey = z.string().refine((k) => EXERCISE_BY_KEY.has(k), "Unknown exercise_key (see GET /api/exercises).");
const nameOf = (k: string) => EXERCISE_BY_KEY.get(k)?.name ?? k;


// ------------------------------------------------------------------ exercises (seeded, bundled)

workouts.get("/api/exercises", (c) => {
  const input = query(
    c,
    z.object({
      q: z.string().max(60, "q is at most 60 characters.").optional(),
      muscle: z.string().refine((m) => MUSCLE_GROUPS.includes(m), `muscle must be one of ${MUSCLE_GROUPS.join(", ")}.`).optional(),
      equipment: z.string().refine((e) => (EQUIPMENT as readonly string[]).includes(e), `equipment must be one of ${EQUIPMENT.join(", ")}.`).optional(),
    }),
  );
  const q = (input.q ?? "").trim().toLowerCase();
  const { muscle, equipment } = input;
  const items = EXERCISES.filter(
    (e) =>
      (!muscle || e.muscle_group === muscle || e.secondary_muscles.includes(muscle)) &&
      (!equipment || e.equipment === equipment) &&
      (!q || e.name.toLowerCase().includes(q) || e.key.includes(q.replace(/[^a-z0-9]+/g, "_"))),
  ).map((e) => ({ ...e, bodyweight: e.bodyweight === 1 }));
  return c.json({ items, total: items.length, muscles: MUSCLE_GROUPS, equipment: EQUIPMENT });
});

// ------------------------------------------------------------------ routines

const routineExercise = z
  .object({
    exercise_key: exerciseKey,
    target_sets: z.number().int().min(1).max(20),
    target_reps: z.number().int().min(1).max(100),
    target_weight_kg: z.number().min(0).max(1000).nullable().optional(),
    rest_seconds: z.number().int().min(0).max(600).optional(),
  })
  .strict();
const routineBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    notes: z.string().trim().max(1000).nullable().optional(),
    exercises: z.array(routineExercise).min(1).max(30),
  })
  .strict();
const routinePatch = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    exercises: z.array(routineExercise).min(1).max(30).optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, "Send at least one field.");
const MAX_ROUTINES = 50;

interface RoutineRow {
  id: string;
  name: string;
  notes: string | null;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}
interface RoutineExRow {
  routine_id: string;
  exercise_key: string;
  position: number;
  target_sets: number;
  target_reps: number;
  target_weight_kg: number | null;
  rest_seconds: number | null;
}

async function loadRoutines(env: Env, userId: string, id?: string) {
  const where = id ? "AND id = ?" : "";
  const args = id ? [userId, id] : [userId];
  const [rs, xs] = await env.DB.batch([
    env.DB.prepare(`SELECT id, name, notes, last_used_at, created_at, updated_at FROM routines WHERE user_id = ? ${where} ORDER BY created_at, id`).bind(...args),
    env.DB.prepare(
      `SELECT routine_id, exercise_key, position, target_sets, target_reps, target_weight_kg, rest_seconds FROM routine_exercises
        WHERE user_id = ? ${id ? "AND routine_id = ?" : ""} ORDER BY routine_id, position`,
    ).bind(...args),
  ]);
  const ex = (xs!.results as unknown as RoutineExRow[]).map((x) => ({ ...x, name: nameOf(x.exercise_key), rest_seconds: x.rest_seconds ?? 90 }));
  return (rs!.results as unknown as RoutineRow[]).map((r) => ({
    ...r,
    exercises: ex.filter((x) => x.routine_id === r.id).map(({ routine_id: _r, ...x }) => x),
  }));
}

function exerciseStmts(env: Env, userId: string, routineId: string, list: z.infer<typeof routineExercise>[], now: string): D1PreparedStatement[] {
  return list.map((x, i) =>
    env.DB.prepare(
      `INSERT INTO routine_exercises (id, routine_id, user_id, exercise_key, position, target_sets, target_reps, target_weight_kg, rest_seconds, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(ulid(), routineId, userId, x.exercise_key, i, x.target_sets, x.target_reps, x.target_weight_kg ?? null, x.rest_seconds ?? 90, now, now),
  );
}

workouts.get("/api/routines", async (c) => c.json({ items: await loadRoutines(c.env, c.get("userId")) }));

workouts.post("/api/routines", async (c) => {
  const input = await body(c, routineBody);
  const userId = c.get("userId");
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM routines WHERE user_id = ?").bind(userId).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_ROUTINES) return fail(c, "conflict", `At most ${MAX_ROUTINES} routines.`);
  const id = ulid();
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO routines (id, user_id, name, notes, last_used_at, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)").bind(id, userId, input.name, input.notes ?? null, now, now),
    ...exerciseStmts(c.env, userId, id, input.exercises, now),
  ]);
  const [routine] = await loadRoutines(c.env, userId, id);
  return c.json({ routine }, 201);
});

workouts.get("/api/routines/:id", async (c) => {
  const [routine] = await loadRoutines(c.env, c.get("userId"), c.req.param("id"));
  if (!routine) return fail(c, "not_found", "No such routine.");
  return c.json({ routine });
});

workouts.patch("/api/routines/:id", async (c) => {
  const input = await body(c, routinePatch);
  const userId = c.get("userId");
  const id = c.req.param("id");
  const now = nowIso();
  const sets: string[] = [];
  const args: unknown[] = [];
  if (input.name !== undefined) (sets.push("name = ?"), args.push(input.name));
  if (input.notes !== undefined) (sets.push("notes = ?"), args.push(input.notes));
  const r = await c.env.DB.prepare(`UPDATE routines SET ${[...sets, "updated_at = ?"].join(", ")} WHERE id = ? AND user_id = ?`)
    .bind(...args, now, id, userId)
    .run();
  if (!(r.meta.changes ?? 0)) return fail(c, "not_found", "No such routine.");
  if (input.exercises) {
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM routine_exercises WHERE routine_id = ? AND user_id = ?").bind(id, userId),
      ...exerciseStmts(c.env, userId, id, input.exercises, now),
    ]);
  }
  const [routine] = await loadRoutines(c.env, userId, id);
  return c.json({ routine });
});

workouts.delete("/api/routines/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const res = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM routine_exercises WHERE routine_id = ? AND user_id = ?").bind(id, userId),
    c.env.DB.prepare("DELETE FROM routines WHERE id = ? AND user_id = ?").bind(id, userId),
  ]);
  if (!(res[1]?.meta.changes ?? 0)) return fail(c, "not_found", "No such routine.");
  return c.json({ deleted: true });
});

// ------------------------------------------------------------------ workouts

interface WorkoutRow {
  id: string;
  routine_id: string | null;
  date: string;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  total_volume_kg: number | null;
  total_sets: number | null;
}
interface SetRow extends SetLike {
  workout_id: string;
  set_number: number;
  is_pr: number;
  created_at: string;
}
const W_COLS = "id, routine_id, date, started_at, ended_at, notes, total_volume_kg, total_sets";
const S_COLS = "id, workout_id, exercise_key, set_number, reps, weight_kg, seconds, is_pr, created_at";

const setOut = (s: SetRow) => ({
  id: s.id,
  exercise_key: s.exercise_key,
  name: nameOf(s.exercise_key),
  set_number: s.set_number,
  reps: s.reps,
  weight_kg: s.weight_kg,
  seconds: s.seconds,
  is_pr: s.is_pr === 1,
});
const workoutOut = (w: WorkoutRow) => ({
  ...w,
  status: w.ended_at ? "finished" : "open",
  duration_min: w.ended_at ? Math.max(0, Math.round((Date.parse(w.ended_at) - Date.parse(w.started_at)) / 60_000)) : null,
});

async function loadWorkout(env: Env, userId: string, id: string): Promise<WorkoutRow> {
  const w = await env.DB.prepare(`SELECT ${W_COLS} FROM workouts WHERE id = ? AND user_id = ?`).bind(id, userId).first<WorkoutRow>();
  if (!w) throw new ApiError("not_found", "No such workout.");
  return w;
}
async function loadSets(env: Env, workoutId: string): Promise<SetRow[]> {
  const r = await env.DB.prepare(`SELECT ${S_COLS} FROM workout_sets WHERE workout_id = ? ORDER BY exercise_key, set_number`).bind(workoutId).all<SetRow>();
  return r.results;
}

// POST /api/workouts { routine_id? } → starts one (one open workout at a time)
workouts.post("/api/workouts", async (c) => {
  const input = await body(c, z.object({ routine_id: idStr.nullable().optional() }).strict());
  const u = await userCtx(c.env, c.get("userId"));
  const open = await c.env.DB.prepare("SELECT id FROM workouts WHERE user_id = ? AND ended_at IS NULL LIMIT 1").bind(u.id).first<{ id: string }>();
  if (open) return fail(c, "conflict", "A workout is already open. Finish or delete it first.", { workout_id: open.id });
  let routine: Awaited<ReturnType<typeof loadRoutines>>[number] | null = null;
  if (input.routine_id) {
    routine = (await loadRoutines(c.env, u.id, input.routine_id))[0] ?? null;
    if (!routine) return fail(c, "not_found", "No such routine.");
  }
  const id = ulid();
  const now = nowIso();
  const stmts = [
    c.env.DB.prepare(
      `INSERT INTO workouts (id, user_id, routine_id, date, started_at, ended_at, notes, total_volume_kg, total_sets, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)`,
    ).bind(id, u.id, routine?.id ?? null, todayFor(u), now, now, now),
  ];
  if (routine) stmts.push(c.env.DB.prepare("UPDATE routines SET last_used_at = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(now, now, routine.id, u.id));
  await c.env.DB.batch(stmts);
  return c.json({ workout: workoutOut(await loadWorkout(c.env, u.id, id)), routine, sets: [] }, 201);
});

// POST /api/workouts/:id/sets { exercise_key, set_number, reps, weight_kg?, seconds? } (upsert on exercise + set number)
const setBody = z
  .object({
    exercise_key: exerciseKey,
    set_number: z.number().int().min(1).max(100),
    reps: z.number().int().min(0).max(1000),
    weight_kg: z.number().min(0).max(1000).optional(),
    seconds: z.number().int().min(0).max(86_400).nullable().optional(),
  })
  .strict()
  .refine((s) => s.reps > 0 || (s.seconds ?? 0) > 0, "A set needs reps or seconds.");

workouts.post("/api/workouts/:id/sets", async (c) => {
  const input = await body(c, setBody);
  const userId = c.get("userId");
  const w = await loadWorkout(c.env, userId, c.req.param("id"));
  if (w.ended_at) return fail(c, "conflict", "This workout is finished.");
  const now = nowIso();
  const s = await c.env.DB.prepare(
    `INSERT INTO workout_sets (id, workout_id, user_id, exercise_key, set_number, reps, weight_kg, seconds, is_pr, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(workout_id, exercise_key, set_number) DO UPDATE SET reps = excluded.reps, weight_kg = excluded.weight_kg,
       seconds = excluded.seconds, updated_at = excluded.updated_at
     RETURNING ${S_COLS}`,
  )
    .bind(ulid(), w.id, userId, input.exercise_key, input.set_number, input.reps, round1(input.weight_kg ?? 0), input.seconds ?? null, now, now)
    .first<SetRow>();
  if (!s) throw new ApiError("server_error", "Set not saved.");
  return c.json({ set: setOut(s) }, 201);
});

workouts.delete("/api/workouts/:id/sets/:setId", async (c) => {
  const userId = c.get("userId");
  const w = await loadWorkout(c.env, userId, c.req.param("id"));
  if (w.ended_at) return fail(c, "conflict", "This workout is finished.");
  const r = await c.env.DB.prepare("DELETE FROM workout_sets WHERE id = ? AND workout_id = ? AND user_id = ?").bind(c.req.param("setId"), w.id, userId).run();
  if (!(r.meta.changes ?? 0)) return fail(c, "not_found", "No such set.");
  return c.json({ deleted: true });
});

/** 8.33: a workout pays XP only after 5 minutes. */
export const WORKOUT_MIN_MS = 5 * 60_000;

// POST /api/workouts/:id/finish { notes? } → totals, PR flags, xp 40, quest `workouts`, badges. 8.33: the 40 XP and the quest / challenge count only for a workout with at least one set that lasted 5 minutes, at most 2 a day; others finish with xp_breakdown.workout 0.
workouts.post("/api/workouts/:id/finish", async (c) => {
  const input = await body(c, z.object({ notes: z.string().trim().max(2000).nullable().optional() }).strict());
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const w = await loadWorkout(env, u.id, c.req.param("id"));
  let sets = await loadSets(env, w.id);
  const before = await xpTotal(env, u.id);

  if (w.ended_at) {
    // Finished already: the same summary, nothing paid twice.
    return c.json(summary(w, sets, [], 0, before, before, [], []));
  }
  if (!sets.length) return fail(c, "validation_failed", "Log at least one set before finishing.");

  const keys = [...new Set(sets.map((s) => s.exercise_key))];
  const prev = await env.DB.prepare(
    `SELECT s.exercise_key, s.reps, s.weight_kg, s.seconds FROM workout_sets s JOIN workouts w ON w.id = s.workout_id
      WHERE s.user_id = ? AND w.ended_at IS NOT NULL AND w.id != ? AND s.exercise_key IN (SELECT value FROM json_each(?))`,
  )
    .bind(u.id, w.id, JSON.stringify(keys))
    .all<{ exercise_key: string; reps: number; weight_kg: number; seconds: number | null }>();
  const prs = prSets(sets, previousBests(prev.results));
  const prIds = prs.map((p) => p.set.id);
  const t = totals(sets);
  const now = nowIso();
  const res = await env.DB.batch([
    env.DB.prepare("UPDATE workout_sets SET is_pr = CASE WHEN id IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END, updated_at = ? WHERE workout_id = ?").bind(JSON.stringify(prIds), now, w.id),
    env.DB.prepare("UPDATE workouts SET ended_at = ?, notes = COALESCE(?, notes), total_volume_kg = ?, total_sets = ?, updated_at = ? WHERE id = ? AND ended_at IS NULL").bind(
      now,
      input.notes ?? null,
      t.volume_kg,
      t.sets,
      now,
      w.id,
    ),
  ]);
  const finished = await loadWorkout(env, u.id, w.id);
  sets = await loadSets(env, w.id);
  if (!(res[1]?.meta.changes ?? 0)) return c.json(summary(finished, sets, [], 0, before, before, [], []));

  // 8.33: 40 XP (and the quest / challenge count) only for a workout with at least one
  // set that lasted 5 minutes, and for at most 2 workouts a day (the workout's local
  // day). Others finish normally with xp_breakdown.workout 0.
  const lasted = Date.parse(finished.ended_at ?? now) - Date.parse(finished.started_at);
  const counts = sets.length >= 1 && lasted >= WORKOUT_MIN_MS && (await takeXpSlot(env, u.id, "workout", finished.date, w.id));
  const xp = counts ? await awardXp(env, u.id, "workout", w.id, XP.workout) : 0;
  let quests: Awaited<ReturnType<typeof advanceQuests>> = [];
  let badges: Awaited<ReturnType<typeof checkBadges>> = [];
  if (xp > 0) {
    const week = mondayOf(finished.date);
    await ensureQuests(env, u.id, week, u.goals);
    quests = await advanceQuests(env, u.id, week, ["workouts"]);
    badges = await checkBadges(env, u.id);
  }
  const awarded = xp + quests.reduce((s, q) => s + q.xp_awarded, 0) + badges.reduce((s, b) => s + b.xp_awarded, 0);
  return c.json(summary(finished, sets, prs, xp, before, before + awarded, quests, badges));
});

function summary(
  w: WorkoutRow,
  sets: SetRow[],
  prs: { set: SetLike; previous: { weight_kg: number; reps: number; seconds: number } }[],
  workoutXp: number,
  before: number,
  after: number,
  quests: Awaited<ReturnType<typeof advanceQuests>>,
  badges: Awaited<ReturnType<typeof checkBadges>>,
) {
  const t = totals(sets);
  const flagged = prs.length
    ? prs.map((p) => ({ exercise_key: p.set.exercise_key, name: nameOf(p.set.exercise_key), weight_kg: p.set.weight_kg, reps: p.set.reps, seconds: p.set.seconds, previous: p.previous }))
    : sets.filter((s) => s.is_pr === 1).map((s) => ({ exercise_key: s.exercise_key, name: nameOf(s.exercise_key), weight_kg: s.weight_kg, reps: s.reps, seconds: s.seconds, previous: null }));
  return {
    workout: workoutOut(w),
    totals: { volume_kg: t.volume_kg, sets: t.sets, exercises: t.exercises, duration_min: workoutOut(w).duration_min },
    prs: flagged,
    sets: sets.map(setOut),
    xp_awarded: after - before,
    xp_breakdown: { workout: workoutXp, quests: quests.reduce((s, q) => s + q.xp_awarded, 0), badges: badges.reduce((s, b) => s + b.xp_awarded, 0) },
    xp_total: after,
    rank: rankOut(after),
    quests_advanced: quests,
    badges_earned: badges,
    level_up: rankFor(after).level > rankFor(before).level,
  };
}

workouts.delete("/api/workouts/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const res = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM workout_sets WHERE workout_id = ? AND user_id = ?").bind(id, userId),
    c.env.DB.prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?").bind(id, userId),
  ]);
  if (!(res[1]?.meta.changes ?? 0)) return fail(c, "not_found", "No such workout.");
  return c.json({ deleted: true });
});

// GET /api/workouts?limit=&cursor= → newest first
workouts.get("/api/workouts", async (c) => {
  const { limit, cursor } = query(c, z.object({ limit: q.limit(20, 100), cursor: q.cursor() }));
  const r = await c.env.DB.prepare(
    `SELECT ${W_COLS} FROM workouts WHERE user_id = ? ${cursor ? "AND id < ?" : ""} ORDER BY id DESC LIMIT ?`,
  )
    .bind(...(cursor ? [c.get("userId"), cursor, limit + 1] : [c.get("userId"), limit + 1]))
    .all<WorkoutRow>();
  const rows = r.results.slice(0, limit);
  return c.json({ items: rows.map(workoutOut), next_cursor: r.results.length > limit ? rows[rows.length - 1]!.id : null });
});

// GET /api/workouts/calendar?month=YYYY-MM → finished workouts per day
workouts.get("/api/workouts/calendar", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const month = query(c, z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must look like 2026-09.").optional() })).month ?? todayFor(u).slice(0, 7);
  const r = await c.env.DB.prepare(
    `SELECT date, COUNT(*) AS workouts, COALESCE(SUM(total_volume_kg), 0) AS volume_kg, COALESCE(SUM(total_sets), 0) AS sets
       FROM workouts WHERE user_id = ? AND ended_at IS NOT NULL AND date BETWEEN ? AND ? GROUP BY date ORDER BY date`,
  )
    .bind(u.id, `${month}-01`, `${month}-31`)
    .all<{ date: string; workouts: number; volume_kg: number; sets: number }>();
  return c.json({ month, days: r.results.map((d) => ({ ...d, volume_kg: round1(d.volume_kg) })), total: r.results.reduce((s, d) => s + d.workouts, 0) });
});

// GET /api/workouts/stats → { weekly_volume: [12 weeks], by_muscle, bests }
workouts.get("/api/workouts/stats", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const thisWeek = mondayOf(todayFor(u));
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(thisWeek, (i - 11) * 7));
  const first = weeks[0]!;
  const [perDay, perEx, bests] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT date, COUNT(*) AS workouts, COALESCE(SUM(total_volume_kg), 0) AS volume_kg, COALESCE(SUM(total_sets), 0) AS sets
         FROM workouts WHERE user_id = ? AND ended_at IS NOT NULL AND date >= ? GROUP BY date`,
    ).bind(u.id, first),
    c.env.DB.prepare(
      `SELECT s.exercise_key, COUNT(*) AS sets, COALESCE(SUM(s.reps * s.weight_kg), 0) AS volume_kg
         FROM workout_sets s JOIN workouts w ON w.id = s.workout_id
        WHERE s.user_id = ? AND w.ended_at IS NOT NULL AND w.date >= ? GROUP BY s.exercise_key`,
    ).bind(u.id, first),
    c.env.DB.prepare(
      `SELECT s.exercise_key, s.weight_kg, MAX(s.reps) AS reps
         FROM workout_sets s JOIN workouts w ON w.id = s.workout_id AND w.ended_at IS NOT NULL
         JOIN (SELECT s2.exercise_key, MAX(s2.weight_kg) AS mw FROM workout_sets s2 JOIN workouts w2 ON w2.id = s2.workout_id AND w2.ended_at IS NOT NULL
                WHERE s2.user_id = ?1 GROUP BY s2.exercise_key) m ON m.exercise_key = s.exercise_key AND m.mw = s.weight_kg
        WHERE s.user_id = ?1 GROUP BY s.exercise_key ORDER BY s.weight_kg DESC, reps DESC`,
    ).bind(u.id),
  ]);
  const weekly = weeks.map((week_start) => ({ week_start, volume_kg: 0, workouts: 0, sets: 0 }));
  for (const d of perDay!.results as { date: string; workouts: number; volume_kg: number; sets: number }[]) {
    const wk = weekly.find((x) => x.week_start === mondayOf(d.date));
    if (!wk) continue;
    wk.volume_kg = round1(wk.volume_kg + d.volume_kg);
    wk.workouts += d.workouts;
    wk.sets += d.sets;
  }
  const byMuscle: Record<string, { sets: number; volume_kg: number }> = {};
  for (const x of perEx!.results as { exercise_key: string; sets: number; volume_kg: number }[]) {
    const m = EXERCISE_BY_KEY.get(x.exercise_key)?.muscle_group ?? "other";
    const cur = (byMuscle[m] ??= { sets: 0, volume_kg: 0 });
    cur.sets += x.sets;
    cur.volume_kg = round1(cur.volume_kg + x.volume_kg);
  }
  return c.json({
    weeks,
    weekly_volume: weekly,
    by_muscle: byMuscle,
    bests: (bests!.results as { exercise_key: string; weight_kg: number; reps: number }[]).map((b) => ({ exercise_key: b.exercise_key, name: nameOf(b.exercise_key), weight_kg: b.weight_kg, reps: b.reps })),
  });
});

workouts.get("/api/workouts/:id", async (c) => {
  const w = await loadWorkout(c.env, c.get("userId"), c.req.param("id"));
  const sets = await loadSets(c.env, w.id);
  return c.json({ workout: workoutOut(w), totals: totals(sets), sets: sets.map(setOut) });
});

// ------------------------------------------------------------------ bodyweight

workouts.get("/api/bodyweight", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const qs = query(c, z.object({ from: q.date("from and to must be dates, from ≤ to."), to: q.date("from and to must be dates, from ≤ to.") }));
  const from = qs.from ?? addDays(today, -90);
  const to = qs.to ?? today;
  if (from > to) return fail(c, "validation_failed", "from and to must be dates, from ≤ to.");
  const r = await c.env.DB.prepare("SELECT id, date, weight_kg FROM bodyweight_log WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date LIMIT 1000")
    .bind(u.id, from, to)
    .all<{ id: string; date: string; weight_kg: number }>();
  return c.json({ from, to, items: r.results, latest: r.results[r.results.length - 1] ?? null });
});

workouts.post("/api/bodyweight", async (c) => {
  const input = await body(c, z.object({ date: dateStr, weight_kg: z.number().min(20).max(400) }).strict());
  const u = await userCtx(c.env, c.get("userId"));
  if (input.date > todayFor(u)) return fail(c, "validation_failed", "That day has not come yet.", { fields: ["date"] });
  const now = nowIso();
  const row = await c.env.DB.prepare(
    `INSERT INTO bodyweight_log (id, user_id, date, weight_kg, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg, updated_at = excluded.updated_at
     RETURNING id, date, weight_kg`,
  )
    .bind(ulid(), u.id, input.date, round1(input.weight_kg), now, now)
    .first();
  return c.json({ entry: row }, 201);
});

// ------------------------------------------------------------------ progress photos (D1 `photos`, signed read link)

const PHOTO_KINDS = ["physique", "posture", "outfit"] as const;
const photoBody = z
  .object({
    kind: z.enum(PHOTO_KINDS),
    taken_on: dateStr,
    note: z.string().trim().max(500).nullable().optional(),
    image: z.string().min(1),
  })
  .strict();

interface ProgressRow {
  id: string;
  kind: string;
  taken_on: string;
  note: string | null;
  created_at: string;
  mime: string;
  bytes: number;
}
async function photoOut(env: Env, p: ProgressRow) {
  const link = await signPhotoLink(env.SESSION_SECRET, p.id);
  return { id: p.id, kind: p.kind, taken_on: p.taken_on, note: p.note, created_at: p.created_at, mime: p.mime, bytes: p.bytes, url: link.url, expires_at: link.expires_at };
}
const P_SELECT = `SELECT pp.id, pp.kind, pp.taken_on, pp.note, pp.created_at, ph.mime, length(ph.bytes) AS bytes
                    FROM progress_photos pp JOIN photos ph ON ph.id = pp.photo_id AND ph.user_id = pp.user_id`;

workouts.post("/api/progress-photos", async (c) => {
  refusePersonPhotosUnder18(c.get("user")); // final fixes 2/5: 13 to 17, no photos of the person
  const input = await body(c, photoBody);
  const u = await userCtx(c.env, c.get("userId"));
  if (input.taken_on > todayFor(u)) return fail(c, "validation_failed", "taken_on cannot be in the future.", { fields: ["taken_on"] });
  const bytes = decodeBase64Image(input.image);
  const mime = checkImage(bytes);
  // R10: at most 24 progress photos per user; the 25th is refused, nothing is deleted.
  await checkPhotoCount(c.env.DB, u.id, [...PHOTO_KINDS], 1, MAX_PROGRESS_PHOTOS, "progress photos");
  const id = ulid();
  const photoId = ulid();
  const now = nowIso();
  const blob = blobSql(bytes);
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO photos (id, user_id, kind, mime, bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ${blob.sql}, ?, ?)`).bind(photoId, u.id, input.kind, mime, ...blob.args, now, now),
    c.env.DB.prepare(
      "INSERT INTO progress_photos (id, user_id, photo_id, kind, taken_on, note, scan_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)",
    ).bind(id, u.id, photoId, input.kind, input.taken_on, input.note ?? null, now, now),
  ]);
  return c.json({ item: await photoOut(c.env, { id, kind: input.kind, taken_on: input.taken_on, note: input.note ?? null, created_at: now, mime, bytes: bytes.length }) }, 201);
});

workouts.get("/api/progress-photos", async (c) => {
  const { kind } = query(c, z.object({ kind: z.enum(PHOTO_KINDS, { errorMap: () => ({ message: `kind must be one of ${PHOTO_KINDS.join(", ")}.` }) }).optional() }));
  const r = await c.env.DB.prepare(`${P_SELECT} WHERE pp.user_id = ? ${kind ? "AND pp.kind = ?" : ""} ORDER BY pp.taken_on DESC, pp.id DESC LIMIT 200`)
    .bind(...(kind ? [c.get("userId"), kind] : [c.get("userId")]))
    .all<ProgressRow>();
  return c.json({ items: await Promise.all(r.results.map((p) => photoOut(c.env, p))) });
});

workouts.delete("/api/progress-photos/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const p = await c.env.DB.prepare("SELECT photo_id FROM progress_photos WHERE id = ? AND user_id = ?").bind(id, userId).first<{ photo_id: string }>();
  if (!p) return fail(c, "not_found", "No such photo.");
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM photos WHERE id = ? AND user_id = ?").bind(p.photo_id, userId),
    c.env.DB.prepare("DELETE FROM progress_photos WHERE id = ? AND user_id = ?").bind(id, userId),
  ]);
  return c.json({ deleted: true });
});

// GET /api/signed/progress-photos/:id?exp=&sig= → the bytes. No session: the HMAC link is the pass (1 h).
// (The literal path is SIGNED_PHOTO_PATH; written out so ops/route-table.ts can read it.)
const signedQuery = z.object({ exp: z.string().regex(/^\d{1,12}$/), sig: z.string().regex(/^[0-9a-f]{64}$/) });
workouts.get("/api/signed/progress-photos/:id", async (c) => {
  const id = c.req.param("id");
  const sq = signedQuery.safeParse(c.req.query());
  const verdict = sq.success ? await checkPhotoLink(c.env.SESSION_SECRET, id, sq.data.exp, sq.data.sig) : "bad";
  if (verdict === "expired") return fail(c, "link_expired", "This photo link has expired. Ask for the list again.");
  if (verdict === "bad") return fail(c, "bad_link", "This photo link is not valid.");
  const p = await c.env.DB.prepare(
    "SELECT ph.id, ph.user_id, ph.mime FROM progress_photos pp JOIN photos ph ON ph.id = pp.photo_id AND ph.user_id = pp.user_id WHERE pp.id = ?",
  )
    .bind(id)
    .first<{ id: string; user_id: string; mime: string }>();
  const bytes = p ? await readPhotoBytes(c.env.DB, p.id, p.user_id) : null;
  if (!p || !bytes) return fail(c, "not_found", "No such photo.");
  const left = Math.max(0, Number(sq.success ? sq.data.exp : 0) - Math.floor(Date.now() / 1000));
  return new Response(bytes, { headers: { "content-type": p.mime, "cache-control": `private, max-age=${left}`, "x-content-type-options": "nosniff" } });
});

