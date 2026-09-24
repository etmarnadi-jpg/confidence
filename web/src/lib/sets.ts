// The live workout's set rows (10.8, §8.18), kept apart from the screen so they
// can be unit-tested: the exercise tiles built from a routine and the logged sets,
// the API body of a set by the exercise's kind, and the previous-best line.
import type { LiveWorkout, SetBody } from "../data/workout.ts";
import type { Best, ExerciseKind } from "../data/types.ts";
import { formatWeight, unitLabel, weightIn, type Units } from "../units.ts";

export type Row = { n: number; w: string; reps: string; sec: string; done: boolean; id: string | null; busy: boolean };
export type ExTile = { key: string; name: string; kind: ExerciseKind; bodyweight: boolean; rest: number; rows: Row[] };

export const DEFAULT_SEC = "30";
export const DEFAULT_REST = 90;

/** "Best 70 kg × 8", "Best 20 reps", or "—" (§8.18). */
export function bestLine(b: Best | undefined, u: Units): string {
  if (!b) return "—";
  if (b.weight_kg > 0) return `Best ${formatWeight(b.weight_kg, u)} ${unitLabel(u).toLowerCase()} × ${b.reps}`;
  if (b.reps > 0) return `Best ${b.reps} reps`;
  return "—";
}

const plain = (kg: number | null | undefined, u: Units) => (kg === null || kg === undefined ? "" : formatWeight(kg, u).replace(/,/g, ""));

/** The exercise tiles: the routine's exercises with their target sets, then what was logged. */
export function buildTiles(d: Pick<LiveWorkout, "routine" | "sets" | "exercises" | "units">): ExTile[] {
  const info = new Map(d.exercises.items.map((x) => [x.key, x]));
  const u = d.units;
  const tiles: ExTile[] = [];
  const logged = (key: string) => d.sets.filter((s) => s.exercise_key === key).sort((a, b) => a.set_number - b.set_number);
  const make = (key: string, name: string, n: number, target: { reps: number; kg: number | null } | null, rest: number): ExTile => {
    const x = info.get(key);
    const kind = x?.kind ?? "reps";
    const sets = logged(key);
    const count = Math.max(n, sets.length ? sets[sets.length - 1]!.set_number : 0, 1);
    const rows: Row[] = [];
    for (let i = 1; i <= count; i++) {
      const s = sets.find((y) => y.set_number === i);
      if (s) rows.push({ n: i, w: plain(s.weight_kg, u), reps: String(s.reps), sec: String(s.seconds ?? DEFAULT_SEC), done: true, id: s.id, busy: false });
      else {
        const prev = rows[rows.length - 1];
        rows.push({ n: i, w: prev?.w ?? plain(target?.kg, u), reps: prev?.reps ?? String(target?.reps ?? 10), sec: prev?.sec ?? DEFAULT_SEC, done: false, id: null, busy: false });
      }
    }
    return { key, name: x?.name ?? name, kind, bodyweight: !!x?.bodyweight, rest, rows };
  };
  const seen = new Set<string>();
  for (const r of [...(d.routine?.exercises ?? [])].sort((a, b) => a.position - b.position)) {
    if (seen.has(r.exercise_key)) continue;
    seen.add(r.exercise_key);
    tiles.push(make(r.exercise_key, r.name, r.target_sets, { reps: r.target_reps, kg: r.target_weight_kg }, r.rest_seconds || DEFAULT_REST));
  }
  for (const s of d.sets) {
    if (seen.has(s.exercise_key)) continue;
    seen.add(s.exercise_key);
    tiles.push(make(s.exercise_key, s.name, 0, null, DEFAULT_REST));
  }
  return tiles;
}

/** The set body for the API, or null while the row is not filled in. */
export function setBody(t: Pick<ExTile, "key" | "kind" | "bodyweight">, r: Row, u: Units): SetBody | null {
  if (t.kind !== "reps") {
    const sec = Math.round(Number(r.sec));
    return Number.isFinite(sec) && sec >= 1 && sec <= 86_400 ? { exercise_key: t.key, set_number: r.n, reps: 0, seconds: sec } : null;
  }
  const reps = Math.round(Number(r.reps));
  if (!r.reps.trim() || !Number.isFinite(reps) || reps < 1 || reps > 1000) return null;
  if (t.bodyweight) return { exercise_key: t.key, set_number: r.n, reps };
  const w = r.w.trim() === "" ? 0 : Number(r.w.replace(",", "."));
  const kg = weightIn(w, u);
  if (!Number.isFinite(w) || w < 0 || kg > 1000) return null;
  return { exercise_key: t.key, set_number: r.n, reps, weight_kg: kg };
}


/** 8.33: a workout pays its 40 XP only with at least one set and after 5 minutes. */
export const WORKOUT_MIN_S = 5 * 60;
export const WORKOUT_XP = 40;

/**
 * The finish sheet's XP key-value and the note line under it (10.8, 8.33), as far as the
 * client can tell: "+40" with at least one done set and 5 minutes; otherwise "0" and the
 * reason. The 2-a-day cap is the server's; after saving, the note shows its xp_awarded.
 */
export function finishXp(doneSets: number, elapsedS: number): { value: string; note: string } {
  if (elapsedS < WORKOUT_MIN_S) return { value: "0", note: "Workouts under 5 minutes earn no XP." };
  if (doneSets < 1) return { value: "0", note: "Workouts with no sets earn no XP." };
  return { value: `+${WORKOUT_XP}`, note: "" };
}
