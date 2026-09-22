// §5.5 Recipes (text model): 3 recipes with macros, within the goal. A photo
// of ingredients is first turned into a list by the vision model.
import { z } from "zod";
import { clip, js, round1, text } from "./common.ts";

export const RECIPES_MAX_TOKENS = 3500;
export const INGREDIENTS_MAX_TOKENS = 300;
export const GOALS = ["cut", "bulk", "maintain"] as const;
export type RecipeGoal = (typeof GOALS)[number];

const GOAL_RULES: Record<RecipeGoal, string> = {
  cut: "cut (losing fat): about 350-600 kcal per serving, at least 30 g protein, lots of vegetables",
  bulk: "bulk (gaining muscle): about 700-1,000 kcal per serving, at least 40 g protein",
  maintain: "maintain: about 500-750 kcal per serving, balanced protein, carbs and fat",
};

export const RECIPES_SYSTEM = `You are a practical home-cooking coach. Write exactly 3 different recipes the user can cook tonight.

Rules:
- Use mainly the user's ingredients. You may add pantry basics (oil, salt, pepper, spices, garlic, stock) and at most 2 other common items.
- Each recipe: name, minutes (total time), ingredients (with amounts, like "150 g chicken breast"), steps (short, numbered by order, 3-8 of them), and calories, protein_g, carbs_g, fat_g for ONE serving.
- Macros must be realistic for the amounts: calories ≈ 4 x protein + 4 x carbs + 9 x fat.
- Follow the goal. No diets under 1,200 kcal a day, no medical claims.
- Output only the JSON object.`;

export function recipesUserMessage(ingredients: string, goal: RecipeGoal): string {
  return `My ingredients: ${ingredients}\nGoal: ${GOAL_RULES[goal]}\nWrite 3 recipes.`;
}

const recipeJs = js.obj({
  name: js.str(),
  minutes: js.int(5, 240),
  ingredients: js.arr(js.str(), 2, 15),
  steps: js.arr(js.str(), 2, 10),
  calories: js.int(50, 2500),
  protein_g: js.num(0, 300),
  carbs_g: js.num(0, 400),
  fat_g: js.num(0, 200),
});
export const recipesJsonSchema = js.obj({ recipes: js.arr(recipeJs, 3, 3) });

const recipeZ = z
  .object({
    name: text(120),
    minutes: z.number().int().min(5).max(240),
    ingredients: z.array(text(200)).min(2).max(15),
    steps: z.array(text(600)).min(2).max(10),
    calories: z.number().int().min(50).max(2500),
    protein_g: z.number().min(0).max(300),
    carbs_g: z.number().min(0).max(400),
    fat_g: z.number().min(0).max(200),
  })
  .strict();
export const recipesModelSchema = z.object({ recipes: z.array(recipeZ).length(3) }).strict();
export type RecipesModel = z.infer<typeof recipesModelSchema>;
export const recipesResultSchema = recipesModelSchema;
export type RecipesResult = RecipesModel;

export function recipesFinalize(m: RecipesModel): RecipesResult {
  return recipesResultSchema.parse({
    recipes: m.recipes.map((r) => ({
      name: clip(r.name, 80),
      minutes: r.minutes,
      ingredients: r.ingredients.map((i) => clip(i, 120)),
      steps: r.steps.map((s) => clip(s, 300)),
      calories: r.calories,
      protein_g: round1(r.protein_g),
      carbs_g: round1(r.carbs_g),
      fat_g: round1(r.fat_g),
    })),
  });
}

// ------------------------------------------------------------------ ingredients from a photo (vision)

export const INGREDIENTS_SYSTEM = `You list cooking ingredients seen in a photo. Name each distinct food item plainly (like "red onions", "garlic", "chicken breast"), at most 20, no brands, no non-food objects. Output only the JSON object.`;
export const INGREDIENTS_USER = "List the ingredients in this photo.";
export const ingredientsJsonSchema = js.obj({ ingredients: js.arr(js.str(), 1, 20) });
export const ingredientsSchema = z.object({ ingredients: z.array(text(80)).min(1).max(20) }).strict();
