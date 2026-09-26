// Records real model answers from the TEST Worker into test/fixtures/model-output/
// (FULL-BUILD-SPEC §4 Phase G.2): the first plan (quiz complete, plan/today,
// plan/week), the four scans, the voice coach, one chat reply (the raw event
// stream and its final text) and three recipes. A new @test.invalid user is made
// through the API with the test bypass (read here from the secrets folder, never
// printed) and deleted at the end. test/model-output.test.ts then runs every
// string in these files through clean() and checks the looks-AI list.
//   node scripts/record-model-output.mjs [rounds=2]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.E2E_BASE_URL ?? "https://confidence-test.ethannikhil661.workers.dev";
if (/\/\/confidence\.etmarnadi\.workers\.dev/.test(BASE)) throw new Error("records only from the test Worker");
const rounds = Number(process.argv[2] ?? 2);
const OUT = fileURLToPath(new URL("../test/fixtures/model-output/", import.meta.url));
const FX = (f) => fileURLToPath(new URL(`../../test/fixtures/${f}`, import.meta.url));
const bypass = () => readFileSync(join(homedir(), "ethan", "secrets", "test-magic-bypass"), "utf8").trim();
mkdirSync(OUT, { recursive: true });

const ANSWERS = [
  { age_18: true, goals: ["social", "fitness"], confidence_now: 4, scary_situations: ["talking_to_strangers", "public_speaking"], speaking_confidence: 3, social_frequency: "weekly", gym_days: 3, workout_experience: "beginner", sleep_hours: 7, posture: ["slouching"], style_confidence: 5, phone_hours: 4, distraction: "social_media", stress_level: 6, chronotype: "night", minutes_per_day: 30, name: "Sam", confident_you_text: "I speak up in meetings and keep eye contact.", program: "foundation-fitness" },
  { age_18: true, goals: ["mindset", "looks"], confidence_now: 6, speaking_confidence: 5, social_frequency: "monthly", gym_days: 2, workout_experience: "none", sleep_hours: 6, posture: ["none"], style_confidence: 3, phone_hours: 6, stress_level: 7, chronotype: "morning", minutes_per_day: 20, name: "Priya", program: "mindset-reset" },
];
const PHOTOS = [
  { physique: "physique-2.jpg", food: "food-3.jpg", posture: "posture-2.jpg", outfit: "outfit-2.jpg", occasion: "date" },
  { physique: "physique-3.jpg", food: "food-4.jpg", posture: "posture-3.jpg", outfit: "outfit-3.jpg", occasion: "job interview" },
];
const CHAT = ["I skipped three days this week. How do I get back on track without overdoing it?", "Plan my week around exams. I have about 30 minutes a day."];
const TRANSCRIPT = [
  "So um I think the best way to say no is to be kind but clear, like, thank you for asking but I can't make it this time, and then just leave it there.",
  "Last week I went to a party where I knew nobody. I said hello to the host, asked two people how they knew her, and stayed an hour. It was fine.",
];
const INGREDIENTS = ["chicken breast, rice, broccoli, garlic, a lemon, olive oil", "eggs, oats, spinach, feta, tomatoes, bread"];
const GOALS = ["maintain", "bulk"];

async function call(method, path, { token, body, headers } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(headers ?? {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, type: res.headers.get("content-type") ?? "" };
}

function save(name, route, r) {
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ route, status: r.status, recorded_at: new Date().toISOString(), body: r.json ?? r.text }, null, 2) + "\n");
  console.log(`${name}: ${route} ${r.status}`);
  if (r.status >= 300) throw new Error(`${route} answered ${r.status}: ${r.text.slice(0, 200)}`);
}

const img = (f) => readFileSync(FX(f)).toString("base64");

for (let i = 0; i < rounds; i++) {
  const email = `c-fx${i}-${Date.now().toString(36)}@test.invalid`;
  // Part A: the emailed sign-in code (it comes back in the body with the test bypass).
  const sent = await call("POST", "/api/auth/code", { body: { email, invite_code: "TEST-OPEN", quiz_answers: ANSWERS[i % 2] }, headers: { "x-test-bypass": bypass(), "x-test-resend-after": "0" } });
  if (sent.status !== 200 || !sent.json?.code) throw new Error(`code ${sent.status}`);
  const v = await call("POST", "/api/auth/code/verify", { body: { email, code: sent.json.code } });
  const token = v.json?.session_token;
  if (!token) throw new Error(`verify ${v.status}`);
  try {
    await call("POST", "/api/auth/confirm-age", { token, body: { confirmed: true } });
    await call("PATCH", "/api/profile", { token, body: { timezone: "Europe/London", units: "metric" } });
    const tag = `r${i + 1}`;
    save(`plan-complete-${tag}`, "POST /api/quiz/complete", await call("POST", "/api/quiz/complete", { token }));
    save(`plan-today-${tag}`, "GET /api/plan/today", await call("GET", "/api/plan/today", { token }));
    save(`plan-week-${tag}`, "GET /api/plan/week", await call("GET", "/api/plan/week", { token }));
    const p = PHOTOS[i % 2];
    save(`scan-physique-${tag}`, "POST /api/coach/scan/physique", await call("POST", "/api/coach/scan/physique", { token, body: { front: img(p.physique) } }));
    save(`scan-food-${tag}`, "POST /api/coach/scan/food", await call("POST", "/api/coach/scan/food", { token, body: { image: img(p.food) } }));
    save(`scan-food-text-${tag}`, "POST /api/coach/scan/food", await call("POST", "/api/coach/scan/food", { token, body: { text: "Two eggs on toast and a latte" } }));
    save(`scan-posture-${tag}`, "POST /api/coach/scan/posture", await call("POST", "/api/coach/scan/posture", { token, body: { side: img(p.posture) } }));
    save(`scan-outfit-${tag}`, "POST /api/coach/scan/outfit", await call("POST", "/api/coach/scan/outfit", { token, body: { image: img(p.outfit), occasion: p.occasion } }));
    const prompt = await call("GET", "/api/coach/voice/prompt", { token });
    save(`voice-${tag}`, "POST /api/coach/voice", await call("POST", "/api/coach/voice", { token, body: { prompt_key: prompt.json.key, transcript: TRANSCRIPT[i % 2], duration_s: 40 } }));
    const th = await call("POST", "/api/coach/threads", { token, body: {} });
    const chat = await call("POST", `/api/coach/threads/${th.json.thread.id}/messages`, { token, body: { content: CHAT[i % 2] }, headers: { accept: "text/event-stream" } });
    // The stream's last `done` event carries the whole reply.
    const done = chat.text
      .split("\n\n")
      .map((f) => ({ ev: /^event: (.*)$/m.exec(f)?.[1], data: /^data: (.*)$/m.exec(f)?.[1] }))
      .filter((f) => f.ev === "done")
      .map((f) => JSON.parse(f.data))[0];
    save(`chat-${tag}`, "POST /api/coach/threads/:id/messages", { status: chat.status, json: { content_type: chat.type, done, events: chat.text.split("\n\n").filter(Boolean).length }, text: "" });
    if (!done?.content) throw new Error("chat gave no done event");
    save(`recipes-${tag}`, "POST /api/coach/recipes", await call("POST", "/api/coach/recipes", { token, body: { ingredients: INGREDIENTS[i % 2], goal: GOALS[i % 2] } }));
  } finally {
    const d = await call("DELETE", "/api/account", { token, body: { confirm: "DELETE" } });
    console.log(`user deleted: ${d.status}`);
  }
}
