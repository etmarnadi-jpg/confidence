// Times the slow text-model calls on the Spark with the Worker's own bodies:
// the weekly plan, the text-only food scan and the voice feedback, each with
// and without the pre-filled thinking line (TextCall.prefill_reasoning).
// One call at a time. Key from ~/ethan/secrets/llm-api-key (never printed).
//   node ops/time-text.ts [runs] [plan|food|voice|all] [prefill|plain|both]
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chatBody, parseJson, readCompletion, type ChatMessage } from "../src/lib/model-body.ts";
import * as P from "../src/prompts/plan.ts";
import * as F from "../src/prompts/food.ts";
import * as V from "../src/prompts/voice.ts";
import { PREFILL } from "../src/prompts/common.ts";
import { countFillers, paceWpm } from "../src/lib/voice-metrics.ts";
import * as C from "../src/prompts/coach.ts";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = readFileSync(join(APP, "log/ADDRESS.txt"), "utf8").trim().replace(/\/+$/, "");
const KEY = readFileSync(join(homedir(), "ethan/secrets/llm-api-key"), "utf8").trim();
const runs = Number(process.argv[2] ?? 3);
const which = process.argv[3] ?? "all";
const mode = process.argv[4] ?? "both";
const LIBRARY = JSON.parse(readFileSync(join(APP, "src/seed/tasks.json"), "utf8"));

function monday(): string[] {
  const d = new Date();
  const back = (d.getUTCDay() + 6) % 7;
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back));
  return Array.from({ length: 7 }, (_, i) => new Date(m.getTime() + i * 86_400_000).toISOString().slice(0, 10));
}

const cases: Record<string, () => { system: string; user: string; schema?: { name: string; schema: Record<string, unknown> }; max: number; ok: (v: unknown) => boolean }> = {
  chat: () => ({
    system: C.coachSystem({ name: "Sam", goals: ["social", "fitness"], program: { name: "Social Starter", day: 3, days: 66 }, focus_label: "Social Confidence", week_completion_pct: 40, today: monday()[0]!, today_tasks: [{ title: "Casual Conversation", status: "todo" }, { title: "Evening Review", status: "todo" }], streak: 2, rank: "Rookie", xp: 120, scans: [], workouts: [] }),
    user: "I get nervous before talking to people at the gym. What is one thing I can do today?",
    max: C.CHAT_MAX_TOKENS,
    ok: () => true,
  }),
  plan: () => ({
    system: P.PLAN_SYSTEM,
    user: P.planUserMessage({ dates: monday(), goals: ["social", "fitness"], minutes_per_day: 30, quiz: { confidence_now: 4, gym_days: 2, sleep_hours: 7, phone_hours: 5 }, program: null, last_week: { completion_pct: null, skipped: [] }, note: null, custom_tasks: [], library: LIBRARY }),
    schema: { name: "weekly_plan", schema: P.planJsonSchema(LIBRARY.map((t: { key: string }) => t.key)) },
    max: P.PLAN_MAX_TOKENS,
    ok: (v) => P.validatePlan(v) !== null,
  }),
  food: () => ({
    system: F.FOOD_SYSTEM,
    user: F.foodTextOnlyUser("two eggs on toast with butter and a glass of orange juice"),
    schema: { name: "food_scan", schema: F.foodJsonSchema },
    max: F.FOOD_MAX_TOKENS + 800,
    ok: (v) => F.foodModelSchema.safeParse(v).success,
  }),
  voice: () => {
    const t = "Um, so, I'm Sam and I, like, build websites for small shops. I guess I like it because, you know, people get to see their stuff online.";
    const f = countFillers(t);
    return {
      system: V.VOICE_SYSTEM,
      user: V.voiceUserMessage({ prompt: "Introduce yourself in 30 seconds.", transcript: t, duration_s: 20, pace_wpm: paceWpm(t, 20), filler_count: f.filler_count, fillers: f.fillers }),
      schema: { name: "voice_feedback", schema: V.voiceJsonSchema },
      max: V.VOICE_MAX_TOKENS,
      ok: (v) => V.voiceModelSchema.safeParse(v).success,
    };
  },
};

// The Worker's way (Phase 6): the week in two calls at once, days 1-4 and 5-7, pre-filled.
async function planSplit(run: number) {
  const dates = monday();
  const t0 = Date.now();
  const parts = await Promise.all(
    P.PLAN_PARTS.map(async ([from, to]) => {
      const ds = dates.slice(from, to);
      const user = P.planUserMessage({ dates: ds, goals: ["social", "fitness"], minutes_per_day: 30, quiz: { confidence_now: 4, gym_days: 2, sleep_hours: 7, phone_hours: 5 }, program: null, last_week: { completion_pct: null, skipped: [] }, note: null, custom_tasks: [], library: LIBRARY });
      const messages: ChatMessage[] = [{ role: "system", content: P.PLAN_SYSTEM }, { role: "user", content: user }, { role: "assistant", content: "", reasoning_content: PREFILL }];
      const s0 = Date.now();
      const r = await fetch(`${BASE}/text/v1/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(chatBody("text", { messages, max_tokens: P.PLAN_MAX_TOKENS, json_schema: { name: "weekly_plan", schema: P.planJsonSchema(LIBRARY.map((t: { key: string }) => t.key), ds.length) } })), signal: AbortSignal.timeout(180_000) });
      const k = readCompletion(await r.json());
      return { ms: Date.now() - s0, tokens: k.completion_tokens, valid: P.validatePlan(parseJson(k.content), ds.length) !== null };
    }),
  );
  console.log(JSON.stringify({ call: "plan_split", prefill: true, run, ms: Date.now() - t0, parts }));
}
if (which === "plan_split") {
  for (let i = 0; i < runs; i++) await planSplit(i + 1);
  process.exit(0);
}

for (const name of which === "all" ? Object.keys(cases) : [which]) {
  for (const pre of mode === "both" ? [false, true] : [mode === "prefill"]) {
    for (let i = 0; i < runs; i++) {
      const c = cases[name]!();
      const messages: ChatMessage[] = [{ role: "system", content: c.system }, { role: "user", content: c.user }];
      if (pre) messages.push({ role: "assistant", content: "", reasoning_content: PREFILL });
      const t0 = Date.now();
      let out: Record<string, unknown>;
      try {
        const r = await fetch(`${BASE}/text/v1/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(chatBody("text", { messages, max_tokens: c.max, json_schema: c.schema })), signal: AbortSignal.timeout(180_000) });
        const data = await r.json();
        const k = readCompletion(data);
        out = { ms: Date.now() - t0, tokens: k.completion_tokens, finish: k.finish_reason, valid: c.schema ? c.ok(parseJson(k.content)) : k.content.trim().length > 0, chars: k.content.length };
      } catch (err) {
        out = { ms: Date.now() - t0, error: String(err).slice(0, 80) };
      }
      console.log(JSON.stringify({ call: name, prefill: pre, run: i + 1, ...out }));
    }
  }
}
