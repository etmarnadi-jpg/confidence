// MW-1: the food result's macro split is by calories, not grams.

/** kcal per gram: protein and carbs 4, fat 9. */
export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

/** MW-1: each macro's share of the macro calories, in whole percent. */
export function macroPct(protein: number, carbs: number, fat: number): [number, number, number] {
  const k = [Math.max(0, protein) * KCAL_PER_G.protein, Math.max(0, carbs) * KCAL_PER_G.carbs, Math.max(0, fat) * KCAL_PER_G.fat];
  const total = k[0]! + k[1]! + k[2]! || 1;
  return k.map((x) => Math.round((x / total) * 100)) as [number, number, number];
}

