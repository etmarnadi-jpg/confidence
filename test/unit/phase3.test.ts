// Phase 3 unit tests: voice metrics (§5.5), scan prompt schemas and the
// code-side clean-up of model output (§5.3), moderation rules (§5.1), chat bits (§5.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { countFillers, paceWpm, wordCount } from "../../src/lib/voice-metrics.ts";
import { chatBody, imagePart, parseJson } from "../../src/lib/model-body.ts";
import { clip, DISCLAIMER } from "../../src/prompts/common.ts";
import * as physique from "../../src/prompts/physique.ts";
import * as food from "../../src/prompts/food.ts";
import * as posture from "../../src/prompts/posture.ts";
import * as outfit from "../../src/prompts/outfit.ts";
import * as voice from "../../src/prompts/voice.ts";
import * as recipes from "../../src/prompts/recipes.ts";
import { ACCEPTS, moderationSchema } from "../../src/prompts/moderation.ts";
import { coachSystem, suggestions, threadTitle } from "../../src/prompts/coach.ts";

const SEED = join(dirname(fileURLToPath(import.meta.url)), "../../src/seed");

test("voice: word count, pace in words per minute", () => {
  assert.equal(wordCount("Hi, I'm Sam. I build websites."), 6);
  assert.equal(paceWpm("one two three four five six seven eight nine ten", 5), 120);
  assert.equal(paceWpm("a b c", 0), 0);
});

test("voice: fillers counted in code, whole words only, phrases once", () => {
  const f = countFillers("Um, so I, like, basically... you know, um, I like it. Sofa and umbrella are not fillers.");
  // um ×2, so ×1, like ×2, basically ×1, you know ×1 → 7 ("Sofa", "umbrella" do not count)
  assert.equal(f.filler_count, 7);
  assert.deepEqual(f.fillers, ["like", "um", "basically", "so", "you know"]);
  assert.equal(countFillers("I build websites for small shops.").filler_count, 0);
});

test("seed: 60 voice prompts, unique keys, 30/45/60 s", () => {
  const p = JSON.parse(readFileSync(join(SEED, "prompts.json"), "utf8"));
  assert.equal(p.length, 60);
  assert.equal(new Set(p.map((x: any) => x.key)).size, 60);
  for (const x of p) assert.ok([30, 45, 60].includes(x.seconds) && x.text.length > 10 && x.category, x.key);
});

test("every few-shot example validates and finalizes to the §4.11 result shape", () => {
  for (const e of physique.PHYSIQUE_EXAMPLES) physique.physiqueResultSchema.parse(physique.physiqueFinalize(physique.physiqueModelSchema.parse(e)));
  for (const e of food.FOOD_EXAMPLES) food.foodResultSchema.parse(food.foodFinalize(food.foodModelSchema.parse(e)));
  for (const e of posture.POSTURE_EXAMPLES) posture.postureResultSchema.parse(posture.postureFinalize(posture.postureModelSchema.parse(e)));
  for (const e of outfit.OUTFIT_EXAMPLES) outfit.outfitResultSchema.parse(outfit.outfitFinalize(outfit.outfitModelSchema.parse(e), "date"));
});

test("physique: body fat is always a range, 3–6 points, never one number", () => {
  const base = physique.PHYSIQUE_EXAMPLES[0]!;
  const r = (lo: number, hi: number) => physique.physiqueFinalize(physique.physiqueModelSchema.parse({ ...base, body_fat_low: lo, body_fat_high: hi })).body_fat_range;
  assert.equal(r(15, 18), "15–18%");
  assert.equal(r(18, 15), "15–18%");
  assert.equal(r(20, 20), "20–23%");
  assert.equal(r(10, 30), "17–23%");
  assert.equal(physique.physiqueFinalize(physique.physiqueModelSchema.parse(base)).disclaimer, DISCLAIMER);
  assert.equal(physique.physiqueModelSchema.safeParse({ ...base, strengths: ["a", "b"] }).success, false);
});

test("food: totals follow the items when the model's total is off", () => {
  const m = food.foodModelSchema.parse({ ...food.FOOD_EXAMPLES[0], calories: 2000 });
  assert.equal(food.foodFinalize(m).calories, 513);
  const ok = food.foodModelSchema.parse({ ...food.FOOD_EXAMPLES[0], calories: 530 });
  assert.equal(food.foodFinalize(ok).calories, 530);
  assert.equal(food.foodModelSchema.safeParse({ ...food.FOOD_EXAMPLES[0], confidence: "sure" }).success, false);
});

test("outfit: footwear may be null (shoes not visible), other parts may not", () => {
  const e = outfit.OUTFIT_EXAMPLES[1]!;
  assert.equal(outfit.outfitFinalize(outfit.outfitModelSchema.parse(e), "night out").footwear.score, null);
  assert.equal(outfit.outfitModelSchema.safeParse({ ...e, fit: { score: null, note: "x" } }).success, false);
});

test("voice and recipes: result schemas", () => {
  const v = { prompt: "p", transcript: "t", duration_s: 30, pace_wpm: 130, filler_count: 2, fillers: ["um"] };
  const r = voice.voiceFinalize(voice.voiceModelSchema.parse({ clarity: 6, confidence: 5, fixes: ["a", "b", "c"], better_version: "x" }), v);
  assert.equal(r.pace_wpm, 130);
  assert.equal(r.filler_count, 2);
  const rec = { name: "Bowl", minutes: 20, ingredients: ["rice", "egg"], steps: ["cook", "eat"], protein_g: 30, carbs_g: 50, fat_g: 15 };
  const fin = recipes.recipesFinalize(recipes.recipesModelSchema.parse({ recipes: [rec, rec, rec] }));
  assert.equal(fin.recipes.length, 3);
  assert.equal(fin.recipes[0]!.calories, 4 * 30 + 4 * 50 + 9 * 15, "calories worked out in code from the macros");
  assert.equal(recipes.recipeModelSchema.safeParse({ ...rec, calories: 500 }).success, false, "the model does not send calories");
  const messy = recipes.normalizeRecipe({ ...rec, ingredients: ["1 tbsp mint\n1 tbsp oil", " rice "], steps: ["Cook.\nServe.", "Eat", ""] }) as any;
  assert.deepEqual(messy.ingredients, ["1 tbsp mint", "1 tbsp oil", "rice"]);
  assert.deepEqual(messy.steps, ["Cook.", "Serve.", "Eat"]);
  assert.ok(recipes.recipeModelSchema.safeParse(messy).success);
  assert.equal(recipes.recipesModelSchema.safeParse({ recipes: [rec, rec] }).success, false);
});

test("json schemas: every property required, no extras (llama-server grammar)", () => {
  const all = [physique.physiqueJsonSchema, food.foodJsonSchema, posture.postureJsonSchema, outfit.outfitJsonSchema, voice.voiceJsonSchema, recipes.recipesJsonSchema] as any[];
  const walk = (s: any) => {
    if (s?.type === "object") {
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      assert.equal(s.additionalProperties, false);
      Object.values(s.properties).forEach(walk);
    }
    if (s?.type === "array") walk(s.items);
    if (s?.anyOf) s.anyOf.forEach(walk);
  };
  all.forEach(walk);
});

test("moderation: food is refused by the outfit and physique scans, accepted by food and recipes", () => {
  assert.ok(!ACCEPTS.outfit!.includes("food"));
  assert.ok(!ACCEPTS.physique!.includes("food"));
  assert.ok(ACCEPTS.food!.includes("food") && ACCEPTS.recipe!.includes("ingredients"));
  assert.ok(ACCEPTS.physique!.includes("person") && ACCEPTS.posture!.includes("person"));
  assert.equal(moderationSchema.safeParse({ category: "cat", unsafe: false }).success, false);
});

test("model body: text has reasoning_effort low + temp 0.4; vision temp 0.2; stream asks for usage", () => {
  const t = chatBody("text", { messages: [], max_tokens: 10, json_schema: { name: "x", schema: {} } }) as any;
  assert.equal(t.model, "gpt-oss-20b");
  assert.equal(t.temperature, 0.4);
  assert.equal(t.reasoning_effort, "low");
  assert.equal(t.response_format.type, "json_schema");
  const v = chatBody("vision", { messages: [], max_tokens: 10 }) as any;
  assert.equal(v.model, "qwen3-vl-8b");
  assert.equal(v.temperature, 0.2);
  assert.equal(v.reasoning_effort, undefined);
  const s = chatBody("text", { messages: [], max_tokens: 10, stream: true }) as any;
  assert.equal(s.stream, true);
  assert.equal(s.stream_options.include_usage, true);
  assert.deepEqual(imagePart("QUJD", "image/jpeg"), { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } });
  assert.deepEqual(parseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(parseJson("not json"), undefined);
});

test("chat: 6 suggestion chips, thread titles, system prompt holds the context", () => {
  for (const g of [[], ["social"], ["fitness", "looks"], ["social", "fitness", "mindset", "looks"]]) {
    const s = suggestions(g);
    assert.equal(s.length, 6);
    assert.equal(new Set(s).size, 6);
  }
  assert.equal(threadTitle("  How do   I start?  "), "How do I start?");
  assert.ok(threadTitle("x ".repeat(100)).length <= 60);
  const sys = coachSystem({ name: "Sam", goals: ["social"], program: { name: "Social Starter", day: 3, days: 66 }, focus_label: "Social Confidence", week_completion_pct: 40, today: "2026-09-22", today_tasks: [{ title: "Say hi", status: "done" }], streak: 2, rank: "Rookie", xp: 120, scans: ["Outfit scan: 7/10"], workouts: [] });
  for (const bit of ["Sam", "Social Starter, day 3 of 66", "40%", "Say hi [done]", "Outfit scan: 7/10", "1,200 kcal"]) assert.ok(sys.includes(bit), bit);
  assert.equal(clip("word ".repeat(100), 20).length <= 21, true);
  assert.equal(clip('End with a summary.”],"'), "End with a summary.");
  assert.equal(clip('She said "hi"'), 'She said "hi"');
});
