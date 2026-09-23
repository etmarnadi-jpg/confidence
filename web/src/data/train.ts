// Data for Train `/app/train` (10.7, §8.26).
// Reads: GET /api/plan/today (week_totals: workouts done / goal, and today's date),
// GET /api/routines, GET /api/workouts (last finished per routine), GET
// /api/workouts/stats (weekly_volume, by_muscle, bests), GET /api/workouts/calendar
// (this month, plus last month when this week started in it), GET /api/bodyweight,
// GET /api/progress-photos, the units (GET /api/profile, once per load).
// Writes: POST /api/routines, PATCH/DELETE /api/routines/:id, POST /api/bodyweight,
// POST /api/progress-photos, DELETE /api/progress-photos/:id.
// `?mock=1` keeps a copy of src/mock.ts in memory and changes it like the server.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import type { Units } from "../units.ts";
import { isMock } from "./mode.ts";
import { loadUnits } from "./profile.ts";
import type { Bodyweight, PhotoKind, PlanToday, ProgressPhotoItem, Routine, Workout, WorkoutCalendar, WorkoutStats } from "./types.ts";

export type TrainData = {
  today: string;
  units: Units;
  workoutsDone: number;
  workoutsGoal: number;
  routines: Routine[];
  /** Routine id → the date of its last finished workout. */
  lastDone: Record<string, string>;
  stats: WorkoutStats;
  /** This month's workout calendar. */
  calendar: WorkoutCalendar;
  /** This week, Monday to Sunday: each day's volume in kg (§8.26). */
  week: Array<{ date: string; volume_kg: number }>;
  bodyweight: Bodyweight;
  photos: ProgressPhotoItem[];
};

export type RoutineInput = {
  name: string;
  exercises: Array<{ exercise_key: string; target_sets: number; target_reps: number; target_weight_kg?: number | null; rest_seconds?: number }>;
};

// ------------------------------------------------------------------ dates

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The Monday of the week holding `date`. */
export function mondayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(date, -((dow + 6) % 7));
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** This week's seven days with each day's volume, from one or two months of calendar (§8.26). */
export function weekVolumes(today: string, months: WorkoutCalendar[]): Array<{ date: string; volume_kg: number }> {
  const mon = mondayOf(today);
  const byDay = new Map<string, number>();
  for (const m of months) for (const d of m.days) byDay.set(d.date, (byDay.get(d.date) ?? 0) + d.volume_kg);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mon, i);
    return { date, volume_kg: byDay.get(date) ?? 0 };
  });
}

/** Routine id → the date of the newest finished workout made from it. */
export function lastDoneBy(items: Workout[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const w of items) {
    if (!w.routine_id || !w.ended_at) continue;
    if (!out[w.routine_id] || w.date > out[w.routine_id]!) out[w.routine_id] = w.date;
  }
  return out;
}

// ------------------------------------------------------------------ mock store

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
type Store = { routines: Routine[]; bodyweight: Bodyweight; photos: ProgressPhotoItem[] };
let store: Store | null = null;
let seq = 0;

function mock(): Store {
  if (!store) store = { routines: clone(sample.routines.items) as Routine[], bodyweight: clone(sample.bodyweight), photos: clone(sample.progressPhotos.items) };
  return store;
}

// ------------------------------------------------------------------ reads

export async function loadTrain(signal: AbortSignal): Promise<TrainData> {
  if (isMock()) {
    const s = mock();
    const today = sample.MOCK_TODAY;
    const cal = sample.workoutCalendarFor(today.slice(0, 7));
    return clone({
      today,
      units: "metric",
      workoutsDone: sample.planToday.week_totals.workouts_done,
      workoutsGoal: sample.planToday.week_totals.workouts_goal,
      routines: s.routines,
      lastDone: lastDoneBy(sample.workouts.items as Workout[]),
      stats: sample.workoutStats as WorkoutStats,
      calendar: cal,
      week: weekVolumes(today, [cal]),
      bodyweight: s.bodyweight,
      photos: s.photos,
    });
  }
  const o = { signal, mode: "load" as const };
  const [plan, routines, workouts, stats, bodyweight, photos, units] = await Promise.all([
    api.get<PlanToday>("/api/plan/today", o),
    api.get<{ items: Routine[] }>("/api/routines", o),
    api.get<{ items: Workout[] }>("/api/workouts?limit=100", o),
    api.get<WorkoutStats>("/api/workouts/stats", o),
    api.get<Bodyweight>("/api/bodyweight", o),
    api.get<{ items: ProgressPhotoItem[] }>("/api/progress-photos", o),
    loadUnits(signal),
  ]);
  const month = plan.date.slice(0, 7);
  const monMonth = mondayOf(plan.date).slice(0, 7);
  const [calendar, before] = await Promise.all([
    api.get<WorkoutCalendar>(`/api/workouts/calendar?month=${month}`, o),
    monMonth !== month ? api.get<WorkoutCalendar>(`/api/workouts/calendar?month=${monMonth}`, o) : Promise.resolve(null),
  ]);
  return {
    today: plan.date,
    units,
    workoutsDone: plan.week_totals.workouts_done,
    workoutsGoal: plan.week_totals.workouts_goal,
    routines: routines.items,
    lastDone: lastDoneBy(workouts.items),
    stats,
    calendar,
    week: weekVolumes(plan.date, before ? [before, calendar] : [calendar]),
    bodyweight,
    photos: photos.items,
  };
}

/** Another month of the workout calendar (Prev / Next). */
export async function loadWorkoutMonth(month: string): Promise<WorkoutCalendar> {
  if (isMock()) return sample.workoutCalendarFor(month);
  return api.get<WorkoutCalendar>(`/api/workouts/calendar?month=${month}`, { mode: "action" });
}

// ------------------------------------------------------------------ routines

const EX_NAME = new Map(sample.exercises.items.map((x) => [x.key, x.name]));

export async function saveRoutine(input: RoutineInput, id: string | null, names: Map<string, string> = EX_NAME): Promise<Routine> {
  if (!isMock()) {
    const r = id ? await api.patch<{ routine: Routine }>(`/api/routines/${id}`, input, { mode: "action" }) : await api.post<{ routine: Routine }>("/api/routines", input, { mode: "action" });
    return r.routine;
  }
  const s = mock();
  const now = new Date().toISOString();
  const exercises = input.exercises.map((x, i) => ({
    exercise_key: x.exercise_key,
    position: i,
    target_sets: x.target_sets,
    target_reps: x.target_reps,
    target_weight_kg: x.target_weight_kg ?? null,
    rest_seconds: x.rest_seconds ?? 90,
    name: names.get(x.exercise_key) ?? x.exercise_key,
  }));
  if (id) {
    const r = s.routines.find((x) => x.id === id);
    if (!r) throw new Error("not found");
    Object.assign(r, { name: input.name, exercises, updated_at: now });
    return clone(r);
  }
  const r: Routine = { id: `r-new${++seq}`, name: input.name, notes: null, last_used_at: null, created_at: now, updated_at: now, exercises };
  s.routines.push(r);
  return clone(r);
}

export async function deleteRoutine(id: string): Promise<void> {
  if (!isMock()) {
    await api.del(`/api/routines/${id}`, { mode: "action" });
    return;
  }
  const s = mock();
  s.routines = s.routines.filter((r) => r.id !== id);
}

// ------------------------------------------------------------------ bodyweight

export async function logWeight(date: string, weightKg: number): Promise<Bodyweight> {
  if (!isMock()) {
    await api.post("/api/bodyweight", { date, weight_kg: weightKg }, { mode: "action" });
    return api.get<Bodyweight>("/api/bodyweight", { mode: "action" });
  }
  const b = mock().bodyweight;
  const kg = Math.round(weightKg * 10) / 10;
  const hit = b.items.find((x) => x.date === date);
  if (hit) hit.weight_kg = kg;
  else b.items.push({ id: `bw-new${++seq}`, date, weight_kg: kg });
  b.items.sort((x, y) => x.date.localeCompare(y.date));
  b.latest = b.items[b.items.length - 1] ?? null;
  return clone(b);
}

// ------------------------------------------------------------------ progress photos

export async function addPhoto(kind: PhotoKind, takenOn: string, base64: string, previewUrl: string | null): Promise<ProgressPhotoItem[]> {
  if (!isMock()) {
    await api.post("/api/progress-photos", { kind, taken_on: takenOn, image: base64 }, { mode: "action" });
    return (await api.get<{ items: ProgressPhotoItem[] }>("/api/progress-photos", { mode: "action" })).items;
  }
  const s = mock();
  s.photos.unshift({ id: `pp-new${++seq}`, kind, taken_on: takenOn, note: null, created_at: new Date().toISOString(), mime: "image/jpeg", bytes: Math.round((base64.length * 3) / 4), url: previewUrl, expires_at: "" });
  s.photos.sort((a, b) => b.taken_on.localeCompare(a.taken_on) || b.created_at.localeCompare(a.created_at));
  return clone(s.photos);
}

export async function deletePhoto(id: string): Promise<ProgressPhotoItem[]> {
  if (!isMock()) {
    await api.del(`/api/progress-photos/${id}`, { mode: "action" });
    return (await api.get<{ items: ProgressPhotoItem[] }>("/api/progress-photos", { mode: "action" })).items;
  }
  const s = mock();
  s.photos = s.photos.filter((p) => p.id !== id);
  return clone(s.photos);
}

// ------------------------------------------------------------------ a note for the next screen

/** "Workout saved. +140 XP." handed from the live workout to Train (read once). */
export function passTrainNote(text: string) {
  try {
    sessionStorage.setItem("train_note", text);
  } catch {
    /* no storage: no note */
  }
}

export function takeTrainNote(): string {
  try {
    const t = sessionStorage.getItem("train_note");
    sessionStorage.removeItem("train_note");
    return t ?? "";
  } catch {
    return "";
  }
}
