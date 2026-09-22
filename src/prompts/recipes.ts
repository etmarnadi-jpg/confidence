// §5.5 Recipes (text model): 3 recipes with macros, within the goal. A photo
// of ingredients is first turned into a list by the vision model.
import { z } from "zod";
import { clip, js, round1, text } from "./common.ts";

// Kept small on purpose: the 20b server is shared and ran at ~19 tokens/s under load
// (measured 22 Sep 2026: the old prompt wrote 1,621 tokens in 86 s, over the 60 s
// timeout). Short fields + a hard cap keep one attempt well inside 60 s.
// The 20b server is shared and ran at ~18 tokens/s under load (measured 22 Sep 2026):
// one call writing all 3 recipes took 45-86 s and once hit the cap while still
// thinking. Now the 3 recipes are 3 small calls in parallel (one style each), with
// the thinking pre-filled, so each takes 7-18 s and the slowest sets the time.
export const RECIPES_MAX_TOKENS = 900;
/** Pre-filled thinking for each recipe call (see TextCall.prefill_reasoning). */
export const RECIPES_PREFILL = "Simple. Write it now.";
/** Per attempt: the calls take 7-18 s, so two attempts still end inside a minute. */
export const RECIPES_TIMEOUT_MS = 30_000;
export const INGREDIENTS_MAX_TOKENS = 200;
/** At most this many ingredients from a photo are passed on to the recipes call. */
export const MAX_SEEN_INGREDIENTS = 12;
export const GOALS = ["cut", "bulk", "maintain"] as const;
export type RecipeGoal = (typeof GOALS)[number];

const GOAL_RULES: Record<RecipeGoal, string> = {
  cut: "cut (losing fat): about 350-600 kcal per serving, at least 30 g protein, lots of vegetables",
  bulk: "bulk (gaining muscle): about 700-1,000 kcal per serving, at least 40 g protein",
  maintain: "maintain: about 500-750 kcal per serving, balanced protein, carbs and fat",
};

export const RECIPES_SYSTEM = `You are a practical home-cooking coach. Write exactly 1 simple recipe the user can cook tonight, in the style asked for. Decide quickly and keep every field short.

Rules:
- Use mainly the user's ingredients (you need not use all of them). You may add pantry basics (oil, salt, pepper, spices, garlic) and at most 2 other common items.
- Pick 3-6 of the ingredients that go well together.
- The recipe: name (a few words), minutes (total time), ingredients (3-8 lines, each like "150 g chicken breast"), steps (3-5 short sentences), and protein_g, carbs_g, fat_g for ONE serving.
- Macros: a rough, realistic estimate in whole grams is enough; do not calculate carefully. Calories are worked out from them.
- Follow the goal. No diets under 1,200 kcal a day, no medical claims.
- Output only the JSON object.`;

/** One style per parallel call, so the 3 recipes differ. */
export const RECIPE_STYLES = [
  "a quick pan or stir-fry dish",
  "a one-pot, baked or oven dish",
  "a bowl, salad, wrap or other no-fuss dish",
] as const;

export function recipesUserMessage(ingredients: string, goal: RecipeGoal, style: string = RECIPE_STYLES[0]): string {
  return `My ingredients: ${ingredients}\nGoal: ${GOAL_RULES[goal]}\nStyle: ${style}\nWrite 1 recipe.`;
}

// No maxLength on strings: a grammar that cuts a sentence makes the model split it
// across array items. Brevity comes from the prompt and the item counts.
const line = { type: "string", minLength: 3 };
const recipeJs = js.obj({
  name: line,
  minutes: js.int(5, 240),
  ingredients: js.arr(line, 3, 8),
  steps: js.arr(line, 3, 5),
  protein_g: js.num(0, 300),
  carbs_g: js.num(0, 400),
  fat_g: js.num(0, 200),
});
/** One recipe per call (the Worker makes 3 calls); the envelope is the stored result's shape. */
export const recipeJsonSchema = recipeJs;
export const recipesJsonSchema = js.obj({ recipes: js.arr(recipeJs, 3, 3) });

const recipeZ = z
  .object({
    name: text(120),
    minutes: z.number().int().min(5).max(240),
    ingredients: z.array(text(200)).min(2).max(15),
    steps: z.array(text(600)).min(2).max(10),
    protein_g: z.number().min(0).max(300),
    carbs_g: z.number().min(0).max(400),
    fat_g: z.number().min(0).max(200),
  })
  .strict();
export const recipeModelSchema = recipeZ;

/**
 * Tidies one recipe before validation: the model sometimes puts several lines
 * in one array item ("…\n1 tbsp oil") or leaves an empty one. Split on new
 * lines, trim, drop empties, keep at most 15 ingredients / 10 steps.
 */
export function normalizeRecipe(v: unknown): unknown {
  if (!v || typeof v !== "object") return v;
  const o = { ...(v as Record<string, unknown>) };
  const lines = (a: unknown, max: number) =>
    Array.isArray(a)
      ? a
          .flatMap((x) => (typeof x === "string" ? x.split(/\r?\n/) : [x]))
          .map((x) => (typeof x === "string" ? x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim() : x))
          .filter((x) => x !== "")
          .slice(0, max)
      : a;
  o.ingredients = lines(o.ingredients, 15);
  o.steps = lines(o.steps, 10);
  if (typeof o.name === "string") o.name = o.name.trim();
  return o;
}
export const recipesModelSchema = z.object({ recipes: z.array(recipeZ).length(3) }).strict();
export type RecipesModel = z.infer<typeof recipesModelSchema>;
/** What the API returns: the model's recipe plus calories worked out in code (4/4/9). */
export const recipesResultSchema = z
  .object({ recipes: z.array(recipeZ.extend({ calories: z.number().int().min(0).max(5000) })).length(3) })
  .strict();
export type RecipesResult = z.infer<typeof recipesResultSchema>;

export const caloriesFromMacros = (p: number, c: number, f: number) => Math.round(4 * p + 4 * c + 9 * f);

export function recipesFinalize(m: RecipesModel): RecipesResult {
  return recipesResultSchema.parse({
    recipes: m.recipes.map((r) => ({
      name: clip(r.name, 80),
      minutes: r.minutes,
      ingredients: r.ingredients.map((i) => clip(i, 120)),
      steps: r.steps.map((s) => clip(s, 300)),
      calories: caloriesFromMacros(round1(r.protein_g), round1(r.carbs_g), round1(r.fat_g)),
      protein_g: round1(r.protein_g),
      carbs_g: round1(r.carbs_g),
      fat_g: round1(r.fat_g),
    })),
  });
}

// ------------------------------------------------------------------ ingredients from a photo (vision)

export const INGREDIENTS_SYSTEM = `You list cooking ingredients seen in a photo. Name each distinct food item plainly in 1-3 words (like "red onions", "garlic", "chicken breast"), at most 12, no brands, no non-food objects. Output only the JSON object.`;
export const INGREDIENTS_USER = "List the ingredients in this photo.";
export const ingredientsJsonSchema = js.obj({ ingredients: js.arr({ type: "string", minLength: 2, maxLength: 40 }, 1, MAX_SEEN_INGREDIENTS) });
export const ingredientsSchema = z.object({ ingredients: z.array(text(80)).min(1).max(20) }).strict();
