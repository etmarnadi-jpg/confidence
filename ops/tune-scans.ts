// Prompt tuning for the four scans (§8 Phase 3): runs each scan prompt on its
// 5 sample photos (test/fixtures, see SOURCES.md) straight against the Spark's
// vision model through the tunnel, with the SAME request body and the SAME zod
// schemas the Worker uses, and reports how many validate on the FIRST try.
//
//   ~/.local/bin/node ops/tune-scans.ts [physique|food|posture|outfit ...]
//
// Reads the tunnel address from log/ADDRESS.txt and the model key from
// ~/ethan/secrets/llm-api-key (never printed). Writes log/tune-<kind>.json.
// Runs one call at a time: the vision server has 2 slots and is shared.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chatBody, imagePart, parseJson, readCompletion, type ChatMessage } from "../src/lib/model-body.ts";
import { ACCEPTS, MODERATION_MAX_TOKENS, MODERATION_SYSTEM, MODERATION_USER, moderationJsonSchema, moderationSchema } from "../src/prompts/moderation.ts";
import * as physique from "../src/prompts/physique.ts";
import * as food from "../src/prompts/food.ts";
import * as posture from "../src/prompts/posture.ts";
import * as outfit from "../src/prompts/outfit.ts";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIX = join(APP, "test/fixtures");
const BASE = readFileSync(join(APP, "log/ADDRESS.txt"), "utf8").trim();
const KEY = readFileSync(join(homedir(), "ethan/secrets/llm-api-key"), "utf8").trim();

const OCCASIONS = ["job interview", "first date at a restaurant", "casual weekend brunch", "summer wedding guest", "night out with friends"];

async function vision(system: string, text: string, files: string[], schemaName: string, schema: Record<string, unknown>, max_tokens: number) {
  const content = [...files.map((f) => imagePart(readFileSync(join(FIX, f)).toString("base64"), "image/jpeg")), { type: "text" as const, text }];
  const messages: ChatMessage[] = [{ role: "system", content: system }, { role: "user", content }];
  const t0 = Date.now();
  const res = await fetch(`${BASE}/vision/v1/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify(chatBody("vision", { messages, max_tokens, json_schema: { name: schemaName, schema } })),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json();
  const c = readCompletion(data);
  return { ms: Date.now() - t0, http: res.status, ...c, parsed: parseJson(c.content) };
}

type Kind = "physique" | "food" | "posture" | "outfit";
const KINDS: Kind[] = ["physique", "food", "posture", "outfit"];

async function one(kind: Kind, i: number) {
  const file = `${kind}-${i}.jpg`;
  const mod = await vision(MODERATION_SYSTEM, MODERATION_USER, [file], "moderation", moderationJsonSchema, MODERATION_MAX_TOKENS);
  const m = moderationSchema.safeParse(mod.parsed);
  const modOk = m.success && !m.data.unsafe && ACCEPTS[kind]!.includes(m.data.category);
  let r: Awaited<ReturnType<typeof vision>>;
  let result: unknown = null;
  let error: string | null = null;
  const occasion = OCCASIONS[i - 1]!;
  if (kind === "physique") r = await vision(physique.PHYSIQUE_SYSTEM, physique.physiqueUserText(false), [file], "physique_scan", physique.physiqueJsonSchema, physique.PHYSIQUE_MAX_TOKENS);
  else if (kind === "food") r = await vision(food.FOOD_SYSTEM, food.foodUserText(), [file], "food_scan", food.foodJsonSchema, food.FOOD_MAX_TOKENS);
  else if (kind === "posture") r = await vision(posture.POSTURE_SYSTEM, posture.POSTURE_USER, [file], "posture_scan", posture.postureJsonSchema, posture.POSTURE_MAX_TOKENS);
  else r = await vision(outfit.OUTFIT_SYSTEM, outfit.outfitUserText(occasion), [file], "outfit_scan", outfit.outfitJsonSchema, outfit.OUTFIT_MAX_TOKENS);
  try {
    if (r.finish_reason === "length") throw new Error("cut_off");
    if (r.parsed === undefined) throw new Error("invalid_json");
    if (kind === "physique") result = physique.physiqueFinalize(physique.physiqueModelSchema.parse(r.parsed));
    else if (kind === "food") result = food.foodFinalize(food.foodModelSchema.parse(r.parsed));
    else if (kind === "posture") result = posture.postureFinalize(posture.postureModelSchema.parse(r.parsed));
    else result = outfit.outfitFinalize(outfit.outfitModelSchema.parse(r.parsed), occasion);
  } catch (err) {
    error = err instanceof Error ? err.message.slice(0, 300) : String(err);
  }
  return {
    file,
    moderation: m.success ? m.data : mod.content,
    moderation_ok: modOk,
    moderation_ms: mod.ms,
    scan_ms: r.ms,
    prompt_tokens: r.prompt_tokens,
    completion_tokens: r.completion_tokens,
    valid: error === null,
    error,
    result,
    raw: error ? r.content.slice(0, 1500) : undefined,
  };
}

const want = (process.argv.slice(2).filter((a) => KINDS.includes(a as Kind)) as Kind[]);
const kinds = want.length ? want : KINDS;
const summary: string[] = [];
for (const kind of kinds) {
  const rows = [];
  for (let i = 1; i <= 5; i++) {
    const row = await one(kind, i);
    rows.push(row);
    console.log(`${kind} ${row.file}: moderation ${JSON.stringify(row.moderation)} ${row.moderation_ok ? "ok" : "WRONG"} (${row.moderation_ms} ms), scan ${row.valid ? "VALID" : "INVALID " + row.error} (${row.scan_ms} ms, ${row.prompt_tokens}+${row.completion_tokens} tokens)`);
    if (row.valid) console.log(`  ${JSON.stringify(row.result)}`);
    else console.log(`  raw: ${row.raw}`);
  }
  const valid = rows.filter((r) => r.valid).length;
  const mods = rows.filter((r) => r.moderation_ok).length;
  const ms = rows.map((r) => r.scan_ms).sort((a, b) => a - b);
  const line = `${kind}: ${valid}/5 valid on the first try, moderation ${mods}/5 accepted, scan ${ms[0]}-${ms[4]} ms (median ${ms[2]})`;
  summary.push(line);
  writeFileSync(join(APP, `log/tune-${kind}.json`), JSON.stringify({ at: new Date().toISOString(), line, rows }, null, 1));
}
console.log("\n" + summary.join("\n"));
