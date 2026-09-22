// §4.9 workout totals and PR flags. Pure module (no imports) so the unit tests can load it.

export interface SetLike {
  id: string;
  exercise_key: string;
  reps: number;
  weight_kg: number;
  seconds: number | null;
}
export interface Best {
  weight_kg: number;
  reps: number;
  seconds: number;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function totals(sets: SetLike[]): { volume_kg: number; sets: number; exercises: number } {
  return {
    volume_kg: round1(sets.reduce((s, x) => s + x.reps * x.weight_kg, 0)),
    sets: sets.length,
    exercises: new Set(sets.map((x) => x.exercise_key)).size,
  };
}

/** a beats b: heavier; or as heavy with more reps; or as heavy and as many reps, held longer. */
export function beats(a: Best, b: Best): boolean {
  if (a.weight_kg !== b.weight_kg) return a.weight_kg > b.weight_kg;
  if (a.reps !== b.reps) return a.reps > b.reps;
  return a.seconds > b.seconds;
}

const asBest = (s: SetLike): Best => ({ weight_kg: s.weight_kg, reps: s.reps, seconds: s.seconds ?? 0 });

/** The best set of each exercise. */
export function bestSets(sets: SetLike[]): Map<string, SetLike> {
  const out = new Map<string, SetLike>();
  for (const s of sets) {
    const cur = out.get(s.exercise_key);
    if (!cur || beats(asBest(s), asBest(cur))) out.set(s.exercise_key, s);
  }
  return out;
}

/**
 * PR flags: per exercise, this workout's best set is a PR when it beats the best
 * set of every earlier finished workout. An exercise never done before has no
 * record to beat, so its first time is not a PR.
 */
export function prSets(sets: SetLike[], previous: Map<string, Best>): { set: SetLike; previous: Best }[] {
  const out: { set: SetLike; previous: Best }[] = [];
  for (const [key, s] of bestSets(sets)) {
    const p = previous.get(key);
    if (p && beats(asBest(s), p)) out.push({ set: s, previous: p });
  }
  return out;
}

/** Folds rows of earlier sets into the best per exercise. */
export function previousBests(rows: { exercise_key: string; reps: number; weight_kg: number; seconds: number | null }[]): Map<string, Best> {
  const out = new Map<string, Best>();
  for (const r of rows) {
    const b = { weight_kg: r.weight_kg, reps: r.reps, seconds: r.seconds ?? 0 };
    const cur = out.get(r.exercise_key);
    if (!cur || beats(b, cur)) out.set(r.exercise_key, b);
  }
  return out;
}
