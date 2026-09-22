// Times the recipes-from-photo path on the Spark, the same bodies the Worker sends:
// vision ingredient list (ingredients-1.jpg), then the recipes text call. One call
// at a time. Key from ~/ethan/secrets/llm-api-key (never printed).
//   node ops/time-recipes.ts [runs]
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chatBody, imagePart, parseJson, readCompletion } from "../src/lib/model-body.ts";
import * as R from "../src/prompts/recipes.ts";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = readFileSync(join(APP, "log/ADDRESS.txt"), "utf8").trim().replace(/\/+$/, "");
const KEY = readFileSync(join(homedir(), "ethan/secrets/llm-api-key"), "utf8").trim();
const runs = Number(process.argv[2] ?? 3);

async function post(kind: "text" | "vision", body: unknown) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/${kind}/v1/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
  const data = await r.json();
  const c = readCompletion(data);
  return { ms: Date.now() - t0, c, reasoning: String(data?.choices?.[0]?.message?.reasoning_content ?? "").length };
}

for (let i = 0; i < runs; i++) {
  const img = readFileSync(join(APP, "test/fixtures/ingredients-1.jpg")).toString("base64");
  const v = await post("vision", chatBody("vision", { messages: [{ role: "system", content: R.INGREDIENTS_SYSTEM }, { role: "user", content: [imagePart(img, "image/jpeg"), { type: "text", text: R.INGREDIENTS_USER }] }], max_tokens: R.INGREDIENTS_MAX_TOKENS, json_schema: { name: "ingredients", schema: R.ingredientsJsonSchema } }));
  const list = R.ingredientsSchema.safeParse(parseJson(v.c.content));
  const seen = list.success ? list.data.ingredients : [];
  const t0 = Date.now();
  const parts = await Promise.all(R.RECIPE_STYLES.map((style) => post("text", chatBody("text", { messages: [{ role: "system", content: R.RECIPES_SYSTEM }, { role: "user", content: R.recipesUserMessage(seen.join(", "), "bulk", style) }, { role: "assistant", content: "", reasoning_content: R.RECIPES_PREFILL }], max_tokens: R.RECIPES_MAX_TOKENS, json_schema: { name: "recipe", schema: R.recipeJsonSchema } }))));
  const valid = parts.map((p) => R.recipeModelSchema.safeParse(R.normalizeRecipe(parseJson(p.c.content))).success);
  parts.forEach((p, k) => { if (!valid[k]) { const j = parseJson(p.c.content); console.log("INVALID:", p.c.content.slice(0, 1500)); console.log(JSON.stringify(R.recipeModelSchema.safeParse(R.normalizeRecipe(j)).error?.issues)); } });
  console.log(JSON.stringify({ run: i + 1, vision_ms: v.ms, items: seen.length, recipes_ms: Date.now() - t0, calls: parts.map((p, k) => ({ ms: p.ms, tokens: p.c.completion_tokens, reasoning_chars: p.reasoning, finish: p.c.finish_reason, valid: valid[k] })) }));
}
