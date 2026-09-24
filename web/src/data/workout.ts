// Data for the live workout `/app/train/live` (10.8, §8.18).
// Reads: GET /api/workouts/:id, GET /api/routines/:id (or GET /api/routines to pick
// the next one), GET /api/workouts/stats (previous bests, once at start), GET
// /api/exercises (once per app load: each exercise's kind and bodyweight), units.
// Writes: POST /api/workouts, POST /api/workouts/:id/sets, DELETE
// /api/workouts/:id/sets/:setId, POST /api/workouts/:id/finish, DELETE /api/workouts/:id.
import { ApiFailure, api } from "../api.ts";
import * as sample from "../mock.ts";
import type { Units } from "../units.ts";
import { loadExercises, type ExerciseList } from "./exercises.ts";
import { isMock } from "./mode.ts";
import { loadUnits } from "./profile.ts";
import type { Best, FinishResult, Routine, Workout, WorkoutSet, WorkoutStats } from "./types.ts";

export type LiveWorkout = {
  workout: Workout;
  routine: Routine | null;
  sets: WorkoutSet[];
  exercises: ExerciseList;
  bests: Best[];
  units: Units;
};

/** How the screen was opened: `?workout=<id>` (resume), `?routine=<id>`, `?next=1` or nothing (empty session). */
export type StartHow = { workout?: string | null; routine?: string | null; next?: boolean };

export type SetBody = { exercise_key: string; set_number: number; reps: number; weight_kg?: number; seconds?: number | null };

/** The routine to start next: never used first, then the one used longest ago. */
export function nextRoutine(items: Routine[]): Routine | null {
  if (!items.length) return null;
  return [...items].sort((a, b) => {
    if (!a.last_used_at && !b.last_used_at) return a.created_at.localeCompare(b.created_at);
    if (!a.last_used_at) return -1;
    if (!b.last_used_at) return 1;
    return a.last_used_at.localeCompare(b.last_used_at);
  })[0]!;
}

// ------------------------------------------------------------------ mock store

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let mockW: { workout: Workout; routine: Routine | null; sets: WorkoutSet[] } | null = null;
let seq = 0;

function mockStart(routineId: string | null): { workout: Workout; routine: Routine | null; sets: WorkoutSet[] } {
  if (mockW && !mockW.workout.ended_at) return mockW;
  const routine = routineId ? ((sample.routines.items.find((r) => r.id === routineId) ?? null) as Routine | null) : null;
  const now = new Date(Date.now() - 34 * 60_000 - 12_000).toISOString();
  mockW = {
    workout: { id: `w-live${++seq}`, routine_id: routine?.id ?? null, date: sample.MOCK_TODAY, started_at: now, ended_at: null, notes: null, total_volume_kg: null, total_sets: null, status: "open", duration_min: null },
    routine: routine ? clone(routine) : null,
    sets: [],
  };
  if (routine) {
    // Sample: the first exercise half done, so the screen shows sets, rest and the next set.
    const first = routine.exercises[0]!;
    for (let n = 1; n <= Math.min(2, first.target_sets); n++) {
      mockW.sets.push({ id: `s${++seq}`, exercise_key: first.exercise_key, name: first.name, set_number: n, reps: first.target_reps, weight_kg: first.target_weight_kg ?? 0, seconds: null, is_pr: false });
    }
  }
  return mockW;
}

// ------------------------------------------------------------------ start / resume

async function common(signal: AbortSignal): Promise<{ exercises: ExerciseList; bests: Best[]; units: Units }> {
  if (isMock()) return { exercises: sample.exercises as ExerciseList, bests: sample.workoutStats.bests, units: "metric" };
  const [exercises, stats, units] = await Promise.all([loadExercises(signal), api.get<WorkoutStats>("/api/workouts/stats", { signal, mode: "load" }), loadUnits(signal)]);
  return { exercises, bests: stats.bests, units };
}

async function resume(id: string, signal: AbortSignal) {
  const w = await api.get<{ workout: Workout; sets: WorkoutSet[] }>(`/api/workouts/${id}`, { signal, mode: "load" });
  const routine = w.workout.routine_id
    ? await api.get<{ routine: Routine }>(`/api/routines/${w.workout.routine_id}`, { signal, mode: "load" }).then(
        (r) => r.routine,
        () => null,
      )
    : null;
  return { workout: w.workout, routine, sets: w.sets };
}

/**
 * What opening the live screen came to (BH-03):
 * - a workout to show (started, or resumed);
 * - `over`: `?workout=` points at a finished or deleted workout (Back after "Save
 *   workout"): the screen replaces itself with /app/train and never starts one;
 * - `blocked`: a routine was asked for while another workout is open (409): the
 *   screen says so and offers to open that one.
 */
export type Started = LiveWorkout | { over: true } | { blocked: string };

/** Starts a workout (or resumes the open one: the API allows one at a time). */
export async function startWorkout(how: StartHow, signal: AbortSignal): Promise<Started> {
  const shared = await common(signal);
  if (isMock()) {
    const pick = how.routine ?? (how.next ? nextRoutine(sample.routines.items as Routine[])?.id ?? null : null);
    return { ...clone(mockStart(pick)), ...shared };
  }
  if (how.workout) {
    // A history entry never creates a workout: resume it, or leave.
    try {
      const r = await resume(how.workout, signal);
      return r.workout.ended_at ? { over: true } : { ...r, ...shared };
    } catch (e) {
      if (e instanceof ApiFailure && e.status === 404) return { over: true };
      throw e;
    }
  }
  let routineId = how.routine ?? null;
  if (!routineId && how.next) {
    const list = await api.get<{ items: Routine[] }>("/api/routines", { signal, mode: "load" });
    routineId = nextRoutine(list.items)?.id ?? null;
  }
  try {
    const r = await api.post<{ workout: Workout; routine: Routine | null; sets: WorkoutSet[] }>("/api/workouts", routineId ? { routine_id: routineId } : {}, { signal, mode: "load" });
    return { ...r, ...shared };
  } catch (e) {
    // One open workout at a time: 409 carries its id. An empty session carries on with
    // that one; a routine never silently becomes another workout (BH-03).
    const open = e instanceof ApiFailure && e.status === 409 ? (e.body?.workout_id as string | undefined) : undefined;
    if (!open) throw e;
    if (routineId) return { blocked: open };
    return { ...(await resume(open, signal)), ...shared };
  }
}

// ------------------------------------------------------------------ sets

export async function saveSet(workoutId: string, body: SetBody): Promise<WorkoutSet> {
  if (!isMock()) return (await api.post<{ set: WorkoutSet }>(`/api/workouts/${workoutId}/sets`, body, { mode: "action" })).set;
  const w = mockW!;
  const hit = w.sets.find((s) => s.exercise_key === body.exercise_key && s.set_number === body.set_number);
  const name = sample.exercises.items.find((x) => x.key === body.exercise_key)?.name ?? body.exercise_key;
  const row: WorkoutSet = { id: hit?.id ?? `s${++seq}`, exercise_key: body.exercise_key, name, set_number: body.set_number, reps: body.reps, weight_kg: Math.round((body.weight_kg ?? 0) * 10) / 10, seconds: body.seconds ?? null, is_pr: false };
  if (hit) Object.assign(hit, row);
  else w.sets.push(row);
  return clone(row);
}

export async function deleteSet(workoutId: string, setId: string): Promise<void> {
  if (!isMock()) {
    await api.del(`/api/workouts/${workoutId}/sets/${setId}`, { mode: "action" });
    return;
  }
  mockW!.sets = mockW!.sets.filter((s) => s.id !== setId);
}

// ------------------------------------------------------------------ finish / delete

export async function finishWorkout(workoutId: string): Promise<FinishResult> {
  if (!isMock()) return api.post<FinishResult>(`/api/workouts/${workoutId}/finish`, {}, { mode: "action" });
  const w = mockW!;
  if (!w.sets.length) throw new ApiFailure({ kind: "note", text: "Log at least one set before finishing." }, 400, { code: "validation_failed", message: "Log at least one set before finishing." });
  const volume = w.sets.reduce((s, x) => s + x.reps * x.weight_kg, 0);
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(w.workout.started_at)) / 60_000));
  w.workout = { ...w.workout, ended_at: new Date().toISOString(), status: "finished", total_volume_kg: volume, total_sets: w.sets.length, duration_min: mins };
  const total = 2340 + 40;
  return {
    workout: clone(w.workout),
    totals: { volume_kg: volume, sets: w.sets.length, exercises: new Set(w.sets.map((s) => s.exercise_key)).size, duration_min: mins },
    prs: [],
    sets: clone(w.sets),
    xp_awarded: 40,
    xp_breakdown: { workout: 40, quests: 0, badges: 0 },
    xp_total: total,
    rank: { level: 3, rank_name: "Silver", motto: "Habits daily", xp_total: total, next_rank: "Gold", xp_to_next: 3000 - total, pct: 58 },
    quests_advanced: [],
    badges_earned: [],
    level_up: false,
  };
}

export async function deleteWorkout(workoutId: string): Promise<void> {
  if (!isMock()) {
    await api.del(`/api/workouts/${workoutId}`, { mode: "action" });
    return;
  }
  mockW = null;
}
