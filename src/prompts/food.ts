// §5.3 Food scan (vision model for a photo, text model for a description).
// Grams per item; confidence based on how visible the food is.
import { z } from "zod";
import { clip, DISCLAIMER, examplesBlock, js, round1, text } from "./common.ts";

export const FOOD_MAX_TOKENS = 900;
export const CONFIDENCE = ["low", "medium", "high"] as const;

const EXAMPLES = [
  {
    items: [
      { name: "Grilled chicken breast", grams: 150, calories: 248 },
      { name: "White rice", grams: 180, calories: 234 },
      { name: "Steamed broccoli", grams: 90, calories: 31 },
    ],
    calories: 513,
    protein_g: 52,
    carbs_g: 57,
    fat_g: 7,
    confidence: "high",
    tip: "Great protein. Add a spoon of olive oil or some avocado if you are hungry again soon.",
  },
  {
    items: [
      { name: "Cheeseburger", grams: 220, calories: 560 },
      { name: "French fries", grams: 120, calories: 370 },
    ],
    calories: 930,
    protein_g: 30,
    carbs_g: 85,
    fat_g: 50,
    confidence: "medium",
    tip: "Swap the fries for a side salad to save about 300 kcal.",
  },
  {
    items: [{ name: "Mixed stew (hard to see)", grams: 350, calories: 420 }],
    calories: 420,
    protein_g: 25,
    carbs_g: 35,
    fat_g: 18,
    confidence: "low",
    tip: "Hard to judge from the photo; log the main ingredients by hand for a better number.",
  },
];

export const FOOD_SYSTEM = `You are a nutrition coach estimating a meal for a calorie log.

Rules:
- List every food and drink you can see (or that is described) as items: a plain name, estimated grams, estimated calories.
- calories, protein_g, carbs_g and fat_g are totals for everything listed. calories should equal the sum of the items.
- Count every piece: several pieces of one food are one item with the count in the name (like "2 pizza slices") and grams for all of them.
- Judge portion size from the plate, cutlery and packaging. Use typical recipes when you cannot see the inside.
- protein_g, carbs_g and fat_g must fit the calories: about 4 kcal per gram of protein or carbs and 9 per gram of fat.
- confidence: "high" when every item is clearly visible and easy to size, "medium" when some items are partly hidden or mixed, "low" when the food is hard to see or identify.
- tip: one short, practical, kind tip about this meal. No medical claims, no diets under 1,200 kcal a day.
- Output only the JSON object.${examplesBlock(EXAMPLES)}`;

export function foodUserText(description?: string): string {
  return description
    ? `Estimate this meal. The user describes it as: ${JSON.stringify(description)}`
    : "Estimate the meal in this photo.";
}

export function foodTextOnlyUser(description: string): string {
  return `There is no photo. Estimate this meal from the description only: ${JSON.stringify(description)}`;
}

export const foodJsonSchema = js.obj({
  items: js.arr(js.obj({ name: js.str(), grams: js.int(1, 3000), calories: js.int(0, 5000) }), 1, 12),
  calories: js.int(0, 10000),
  protein_g: js.num(0, 500),
  carbs_g: js.num(0, 1000),
  fat_g: js.num(0, 500),
  confidence: js.enumOf(CONFIDENCE),
  tip: js.str(),
});

const item = z.object({ name: text(120), grams: z.number().int().min(1).max(3000), calories: z.number().int().min(0).max(5000) }).strict();

export const foodModelSchema = z
  .object({
    items: z.array(item).min(1).max(12),
    calories: z.number().int().min(0).max(10000),
    protein_g: z.number().min(0).max(500),
    carbs_g: z.number().min(0).max(1000),
    fat_g: z.number().min(0).max(500),
    confidence: z.enum(CONFIDENCE),
    tip: text(600),
  })
  .strict();
export type FoodModel = z.infer<typeof foodModelSchema>;

export const foodResultSchema = z
  .object({
    items: z.array(z.object({ name: z.string().min(1), grams: z.number().int(), calories: z.number().int() }).strict()).min(1),
    calories: z.number().int().min(0),
    protein_g: z.number().min(0),
    carbs_g: z.number().min(0),
    fat_g: z.number().min(0),
    confidence: z.enum(CONFIDENCE),
    tip: z.string().min(1),
    disclaimer: z.literal(DISCLAIMER),
  })
  .strict();
export type FoodResult = z.infer<typeof foodResultSchema>;

/** Totals must agree with the items: if the model's total is off by more than 15 % (or 50 kcal), use the sum. */
export function foodFinalize(m: FoodModel): FoodResult {
  const sum = m.items.reduce((s, i) => s + i.calories, 0);
  const calories = Math.abs(m.calories - sum) > Math.max(50, sum * 0.15) ? sum : m.calories;
  return foodResultSchema.parse({
    items: m.items.map((i) => ({ name: clip(i.name, 80), grams: i.grams, calories: i.calories })),
    calories,
    protein_g: round1(m.protein_g),
    carbs_g: round1(m.carbs_g),
    fat_g: round1(m.fat_g),
    confidence: m.confidence,
    tip: clip(m.tip, 240),
    disclaimer: DISCLAIMER,
  });
}

export function foodSummary(r: FoodResult): string {
  return clip(`Food scan: ${r.items.map((i) => i.name).join(", ")}, ${r.calories} kcal, ${r.protein_g} g protein`, 200);
}

export const FOOD_EXAMPLES = EXAMPLES;
