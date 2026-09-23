// GET /api/exercises, fetched once per app load (FULL-BUILD-SPEC §3 10.8, §8.18):
// each exercise's `kind` (reps / time / distance) and `bodyweight` decide the set
// table of the live workout, and the picker (10.9) filters the same list.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { Exercise } from "./types.ts";

export type ExerciseList = { items: Exercise[]; muscles: string[]; equipment: string[] };

let cached: Promise<ExerciseList> | null = null;

export function loadExercises(signal?: AbortSignal): Promise<ExerciseList> {
  if (isMock()) return Promise.resolve(sample.exercises as ExerciseList);
  if (!cached) {
    cached = api.get<ExerciseList & { total: number }>("/api/exercises", { signal, mode: "load" }).catch((e: unknown) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}

/** "full_body" → "Full body". */
export function words(s: string): string {
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** The picker's filter (the same rule as the API's ?q=&muscle=&equipment=). */
export function filterExercises(items: Exercise[], q: string, muscle: string | null, equipment: string | null): Exercise[] {
  const needle = q.trim().toLowerCase();
  return items.filter(
    (x) =>
      (!muscle || x.muscle_group === muscle) &&
      (!equipment || x.equipment === equipment) &&
      (!needle || x.name.toLowerCase().includes(needle) || x.key.includes(needle.replace(/[^a-z0-9]+/g, "_"))),
  );
}
