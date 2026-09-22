import { Hono } from "hono";
import { z, type ZodTypeAny } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { ApiError } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { QUIZ, PROGRAM_BY_SLUG, type QuizStep } from "../lib/seed";
import { body } from "../lib/validate";
import { AVERAGE_SCORE, confidenceScore } from "../lib/score";
import { generatePlan, getPlan, mondayOf, todayFor, userCtx } from "../lib/plans";

export const quiz = new Hono<AppEnv>();
gate(quiz, "/api/quiz");

function answerSchema(s: QuizStep): ZodTypeAny {
  const opts = s.options ?? [];
  switch (s.type) {
    case "boolean":
      return z.boolean();
    case "multi":
      return z.array(z.enum(opts.map(String) as [string, ...string[]])).max(opts.length);
    case "single":
      return typeof opts[0] === "number"
        ? z.number().refine((v) => opts.includes(v), `One of ${opts.join(", ")}.`)
        : z.enum(opts.map(String) as [string, ...string[]]);
    case "scale":
      return z.number().int().min(s.min ?? 1).max(s.max ?? 10);
    case "number":
      return z.number().min(s.min ?? 0).max(s.max ?? 1000);
    case "text":
      return z.string().trim().max(s.max_length ?? 500);
    case "height_weight":
      return z.object({ height_cm: z.number().min(50).max(260).nullable().optional(), weight_kg: z.number().min(20).max(400).nullable().optional() }).strict();
  }
}

const STEP_BY_KEY = new Map(QUIZ.map((s) => [s.key, s]));
const answersBody = z
  .object({
    answers: z
      .record(z.unknown())
      .superRefine((a, ctx) => {
        for (const [k, v] of Object.entries(a)) {
          const step = STEP_BY_KEY.get(k);
          if (!step) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: "Unknown question." });
            continue;
          }
          const r = answerSchema(step).safeParse(v);
          if (!r.success) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: r.error.issues[0]?.message ?? "Invalid answer." });
        }
      }),
  })
  .strict();

async function loadAnswers(c: { env: AppEnv["Bindings"] }, userId: string): Promise<Record<string, unknown>> {
  const r = await c.env.DB.prepare("SELECT question_key, answer FROM quiz_answers WHERE user_id = ?").bind(userId).all<{ question_key: string; answer: string }>();
  const out: Record<string, unknown> = {};
  for (const row of r.results) {
    try {
      out[row.question_key] = JSON.parse(row.answer);
    } catch {
      /* skip */
    }
  }
  return out;
}

// GET /api/quiz → the 20 steps
quiz.get("/api/quiz", (c) => c.json({ steps: QUIZ }));

// GET /api/quiz/answers (added) → what is saved so far
quiz.get("/api/quiz/answers", async (c) => c.json({ answers: await loadAnswers(c, c.get("userId")) }));

// PUT /api/quiz/answers { answers: { key: value } } → upsert (partial ok)
quiz.put("/api/quiz/answers", async (c) => {
  const input = await body(c, answersBody);
  const userId = c.get("userId");
  const entries = Object.entries(input.answers);
  if (entries.length) {
    const now = nowIso();
    const rows = entries.map(([k, v]) => {
      const parsed = answerSchema(STEP_BY_KEY.get(k)!).parse(v);
      return { id: ulid(), step: STEP_BY_KEY.get(k)!.step, key: k, answer: JSON.stringify(parsed) };
    });
    await c.env.DB.prepare(
      `INSERT INTO quiz_answers (id, user_id, step, question_key, answer, created_at, updated_at)
       SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.step'), json_extract(value, '$.key'), json_extract(value, '$.answer'), ?2, ?2
         FROM json_each(?3) WHERE true
       ON CONFLICT(user_id, question_key) DO UPDATE SET answer = excluded.answer, step = excluded.step, updated_at = excluded.updated_at`,
    )
      .bind(userId, now, JSON.stringify(rows))
      .run();
  }
  return c.json({ saved: entries.length, answers: await loadAnswers(c, userId) });
});

// POST /api/quiz/complete → score, profile, history, first plan
quiz.post("/api/quiz/complete", async (c) => {
  const env = c.env;
  const userId = c.get("userId");
  const a = await loadAnswers(c, userId);
  const missing = QUIZ.filter((s) => s.required && (a[s.key] === undefined || (Array.isArray(a[s.key]) && (a[s.key] as unknown[]).length === 0))).map((s) => s.key);
  if (missing.length) throw new ApiError("validation_failed", `Answer these first: ${missing.join(", ")}.`, { missing });
  if (a.age_18 !== true) throw new ApiError("age_required", "This app is for people 18 and older.");

  const { score, bars } = confidenceScore(a as Record<string, never>);
  const goals = [...new Set((a.goals as string[]) ?? [])];
  const slug = String(a.program);
  if (!PROGRAM_BY_SLUG.has(slug)) throw new ApiError("validation_failed", "Unknown program.");
  const u0 = await userCtx(env, userId);
  const today = todayFor(u0);
  const weekStart = mondayOf(today);
  const hw = (a.height_weight ?? {}) as { height_cm?: number | null; weight_kg?: number | null };
  const now = nowIso();
  const programChanged = u0.program?.slug !== slug || !u0.program_started_on;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE profiles SET goals = ?, minutes_per_day = ?, confidence_score = ?,
              current_program_id = ?, program_started_on = CASE WHEN ? THEN ? ELSE program_started_on END,
              height_cm = COALESCE(?, height_cm), weight_kg = COALESCE(?, weight_kg),
              name = COALESCE(name, ?), updated_at = ?
        WHERE user_id = ?`,
    ).bind(
      JSON.stringify(goals),
      Number(a.minutes_per_day),
      score,
      slug,
      programChanged ? 1 : 0,
      today,
      hw.height_cm ?? null,
      hw.weight_kg ?? null,
      typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 60) : null,
      now,
      userId,
    ),
    env.DB.prepare(
      `INSERT INTO confidence_history (id, user_id, week_start, score, social, fitness, mindset, completion_pct, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, week_start) DO UPDATE SET score = excluded.score, social = excluded.social,
         fitness = excluded.fitness, mindset = excluded.mindset, updated_at = excluded.updated_at`,
    ).bind(ulid(), userId, weekStart, score, bars.social, bars.fitness, bars.mindset, now, now),
  ]);

  // First plan from the Spark (fallback if it is down). A second complete keeps a real plan.
  const u = await userCtx(env, userId);
  const existing = await getPlan(env, userId, weekStart);
  let plan = existing;
  let source = existing?.source ?? null;
  let modelMs: number | null = null;
  let modelError: string | null = null;
  if (!existing || existing.source === "program") {
    const g = await generatePlan(env, u, weekStart, { mode: "auto" });
    plan = g.plan;
    source = g.source;
    modelMs = g.model_ms;
    modelError = g.model_error;
  }
  return c.json({
    confidence_score: score,
    average: AVERAGE_SCORE,
    bars,
    plan_id: plan!.id,
    plan_source: source,
    model_ms: modelMs,
    ...(modelError ? { model_error: modelError } : {}),
  });
});
