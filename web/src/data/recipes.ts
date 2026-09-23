// Data for Recipes `/app/coach/recipes` (10.17, §8.7).
// Reads: GET /api/coach/recipes?saved=1. Writes: POST /api/coach/recipes
// { ingredients, goal: cut|maintain|bulk, image? }, POST /api/coach/recipes/:id/save
// (one id holds all three recipes).
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { RecipeAnswer, RecipeGoal, SavedRecipes } from "./types.ts";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let mockSaved: SavedRecipes[] | null = null;
let lastMock: { id: string; answer: RecipeAnswer; ingredients: string; goal: RecipeGoal } | null = null;
let seq = 0;
function saved() {
  if (!mockSaved) mockSaved = clone(sample.savedRecipes.items) as SavedRecipes[];
  return mockSaved;
}

/** LOSE / KEEP / GAIN → the API's goal (§8.7). */
export const GOALS: Array<{ value: RecipeGoal; label: string }> = [
  { value: "cut", label: "Lose" },
  { value: "maintain", label: "Keep" },
  { value: "bulk", label: "Gain" },
];

export async function loadSaved(signal: AbortSignal): Promise<SavedRecipes[]> {
  if (isMock()) return clone(saved());
  return (await api.get<{ items: SavedRecipes[] }>("/api/coach/recipes?saved=1&limit=20", { signal, mode: "load" })).items;
}

export async function makeRecipes(body: { ingredients: string; goal: RecipeGoal; image?: string }, o: { onWait?: (w: boolean) => void } = {}): Promise<RecipeAnswer> {
  if (!isMock()) return api.post<RecipeAnswer>("/api/coach/recipes", body, { mode: "action", onWait: o.onWait });
  await new Promise((r) => setTimeout(r, 1500));
  const answer = clone(sample.recipesAnswer) as RecipeAnswer;
  answer.recipe_id = `r-new${++seq}`;
  if (body.image) answer.ingredients_seen = ["chicken breast", "rice", "broccoli", "garlic", "lemon"];
  lastMock = { id: answer.recipe_id, answer, ingredients: body.ingredients, goal: body.goal };
  return answer;
}

export async function saveRecipes(id: string): Promise<void> {
  if (!isMock()) {
    await api.post(`/api/coach/recipes/${encodeURIComponent(id)}/save`, undefined, { mode: "action" });
    return;
  }
  if (lastMock && lastMock.id === id && !saved().some((s) => s.id === id)) {
    saved().unshift({ id, ingredients: lastMock.ingredients || "From a photo", goal: lastMock.goal, saved: true, created_at: new Date().toISOString(), result: clone(lastMock.answer.result) });
  }
}
