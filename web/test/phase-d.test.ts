import { test } from "node:test";
import assert from "node:assert/strict";
import { breathAt, cycleSeconds, roundsFor } from "../src/lib/breath.ts";
import { fitSize } from "../src/lib/resize.ts";
import { bestLine, buildTiles, setBody } from "../src/lib/sets.ts";
import { lastDoneBy, mondayOf, weekVolumes } from "../src/data/train.ts";
import { nextRoutine } from "../src/data/workout.ts";
import { filterExercises } from "../src/data/exercises.ts";
import type { Exercise, Routine } from "../src/data/types.ts";

const EX: Exercise[] = [
  { key: "barbell_bench_press", name: "Barbell Bench Press", muscle_group: "chest", secondary_muscles: [], equipment: "barbell", kind: "reps", bodyweight: false },
  { key: "push_up", name: "Push-Up", muscle_group: "chest", secondary_muscles: [], equipment: "bodyweight", kind: "reps", bodyweight: true },
  { key: "plank", name: "Plank", muscle_group: "abs", secondary_muscles: [], equipment: "bodyweight", kind: "time", bodyweight: true },
  { key: "running", name: "Running", muscle_group: "cardio", secondary_muscles: [], equipment: "bodyweight", kind: "distance", bodyweight: true },
];
const list = { items: EX, muscles: ["abs", "cardio", "chest"], equipment: ["barbell", "bodyweight"] };

test("breathing patterns: cycle lengths and rounds", () => {
  assert.equal(cycleSeconds("box"), 16);
  assert.equal(cycleSeconds("478"), 19);
  assert.equal(cycleSeconds("coherence"), 10);
  assert.equal(roundsFor("box", 1), 4);
  assert.equal(roundsFor("box", 2), 8);
  assert.equal(roundsFor("478", 3), 9);
  assert.equal(roundsFor("coherence", 5), 30);
});

test("breathing clock: phase, count and the end", () => {
  assert.deepEqual(breathAt("box", 4, 0), { round: 1, phase: "in", phaseSeconds: 4, count: 4, phaseIndex: 0, done: false });
  assert.equal(breathAt("box", 4, 4_500).phase, "hold-full");
  assert.equal(breathAt("box", 4, 4_500).count, 4);
  assert.equal(breathAt("box", 4, 9_000).phase, "out");
  assert.equal(breathAt("box", 4, 13_000).phase, "hold-empty");
  assert.equal(breathAt("box", 4, 17_000).round, 2);
  assert.equal(breathAt("478", 1, 11_500).phase, "out");
  assert.equal(breathAt("box", 4, 64_000).done, true);
});

test("photo resize keeps the long side at 1024 px, never enlarges", () => {
  assert.deepEqual(fitSize(4032, 3024), { w: 1024, h: 768 });
  assert.deepEqual(fitSize(3024, 4032), { w: 768, h: 1024 });
  assert.deepEqual(fitSize(640, 1024), { w: 640, h: 1024 });
  assert.deepEqual(fitSize(300, 200), { w: 300, h: 200 });
});

test("set bodies by kind (§8.18)", () => {
  const row = { n: 2, w: "60", reps: "8", sec: "45", done: false, id: null, busy: false };
  assert.deepEqual(setBody({ key: "barbell_bench_press", kind: "reps", bodyweight: false }, row, "metric"), { exercise_key: "barbell_bench_press", set_number: 2, reps: 8, weight_kg: 60 });
  const lb = setBody({ key: "barbell_bench_press", kind: "reps", bodyweight: false }, { ...row, w: "135" }, "imperial");
  assert.equal(lb?.weight_kg, 61.235);
  assert.deepEqual(setBody({ key: "push_up", kind: "reps", bodyweight: true }, row, "metric"), { exercise_key: "push_up", set_number: 2, reps: 8 });
  assert.deepEqual(setBody({ key: "plank", kind: "time", bodyweight: true }, row, "metric"), { exercise_key: "plank", set_number: 2, reps: 0, seconds: 45 });
  assert.deepEqual(setBody({ key: "running", kind: "distance", bodyweight: true }, row, "metric"), { exercise_key: "running", set_number: 2, reps: 0, seconds: 45 });
  assert.equal(setBody({ key: "push_up", kind: "reps", bodyweight: true }, { ...row, reps: "" }, "metric"), null);
  assert.equal(setBody({ key: "plank", kind: "time", bodyweight: true }, { ...row, sec: "0" }, "metric"), null);
});

test("previous best line", () => {
  assert.equal(bestLine({ exercise_key: "b", name: "B", weight_kg: 70, reps: 8 }, "metric"), "Best 70 kg × 8");
  assert.equal(bestLine({ exercise_key: "b", name: "B", weight_kg: 70, reps: 8 }, "imperial"), "Best 154.5 lb × 8");
  assert.equal(bestLine({ exercise_key: "p", name: "P", weight_kg: 0, reps: 20 }, "metric"), "Best 20 reps");
  assert.equal(bestLine({ exercise_key: "t", name: "T", weight_kg: 0, reps: 0 }, "metric"), "—");
  assert.equal(bestLine(undefined, "metric"), "—");
});

test("exercise tiles from a routine and logged sets", () => {
  const routine = {
    id: "r",
    name: "R",
    notes: null,
    last_used_at: null,
    created_at: "",
    updated_at: "",
    exercises: [
      { exercise_key: "push_up", position: 0, target_sets: 2, target_reps: 15, target_weight_kg: null, rest_seconds: 60, name: "Push-Up" },
      { exercise_key: "plank", position: 1, target_sets: 1, target_reps: 1, target_weight_kg: null, rest_seconds: 90, name: "Plank" },
    ],
  } as Routine;
  const sets = [
    { id: "s1", exercise_key: "push_up", name: "Push-Up", set_number: 1, reps: 12, weight_kg: 0, seconds: null, is_pr: false },
    { id: "s2", exercise_key: "barbell_bench_press", name: "Barbell Bench Press", set_number: 1, reps: 8, weight_kg: 60, seconds: null, is_pr: false },
  ];
  const t = buildTiles({ routine, sets, exercises: list, units: "metric" });
  assert.deepEqual(t.map((x) => [x.key, x.kind, x.bodyweight, x.rows.length]), [["push_up", "reps", true, 2], ["plank", "time", true, 1], ["barbell_bench_press", "reps", false, 1]]);
  assert.deepEqual(t[0]!.rows.map((r) => [r.reps, r.done]), [["12", true], ["12", false]]);
  assert.equal(t[2]!.rows[0]!.w, "60");
});

test("the next routine: never used first, then used longest ago", () => {
  const r = (id: string, last: string | null, created: string) => ({ id, name: id, notes: null, last_used_at: last, created_at: created, updated_at: created, exercises: [] }) as Routine;
  assert.equal(nextRoutine([]), null);
  assert.equal(nextRoutine([r("a", "2026-09-20", "1"), r("b", "2026-09-18", "2")])!.id, "b");
  assert.equal(nextRoutine([r("a", "2026-09-20", "1"), r("b", null, "2")])!.id, "b");
});

test("this week's volume per day (§8.26), across two months", () => {
  assert.equal(mondayOf("2026-10-01"), "2026-09-28");
  const w = weekVolumes("2026-10-01", [
    { month: "2026-09", days: [{ date: "2026-09-29", workouts: 1, volume_kg: 1200, sets: 5 }], total: 1 },
    { month: "2026-10", days: [{ date: "2026-10-01", workouts: 1, volume_kg: 800, sets: 4 }], total: 1 },
  ]);
  assert.deepEqual(w.map((x) => x.volume_kg), [0, 1200, 0, 800, 0, 0, 0]);
  assert.equal(w[0]!.date, "2026-09-28");
});

test("last done per routine from finished workouts", () => {
  const w = (id: string, routine_id: string | null, date: string, ended: boolean) => ({ id, routine_id, date, started_at: "", ended_at: ended ? "x" : null, notes: null, total_volume_kg: 0, total_sets: 0, status: "", duration_min: 0 });
  assert.deepEqual(lastDoneBy([w("1", "a", "2026-09-20", true), w("2", "a", "2026-09-22", true), w("3", "b", "2026-09-23", false)]), { a: "2026-09-22" });
});

test("picker filter follows the API's rule", () => {
  assert.deepEqual(filterExercises(EX, "push-up", null, null).map((x) => x.key), ["push_up"]);
  assert.deepEqual(filterExercises(EX, "", "chest", "bodyweight").map((x) => x.key), ["push_up"]);
  assert.deepEqual(filterExercises(EX, "PLANK", null, null).map((x) => x.key), ["plank"]);
});
