import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { ApiError } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { QUIZ, PROGRAM_BY_SLUG } from "../lib/seed";
import { body } from "../lib/validate";
import { AVERAGE_SCORE, quizResult } from "../lib/score";
import { generatePlan, getPlan, mondayOf, todayFor, userCtx } from "../lib/plans";
import { answersRecord, loadAnswers as loadAnswersFor, upsertAnswersStmt } from "../lib/quiz-answers";

export const quiz = new Hono<AppEnv>();
// Phase A (R7): GET /api/quiz is public (onboarding runs before an account exists);
// the answer routes stay behind the session + 18+ gate.
gate(quiz, "/api/quiz/answers", "/api/quiz/complete");

const answersBody = z.object({ answers: answersRecord }).strict();

const loadAnswers = (c: { env: AppEnv["Bindings"] }, userId: string) => loadAnswersFor(c.env, userId);

// GET /api/quiz → the 20 steps
quiz.get("/api/quiz", (c) => c.json({ steps: QUIZ }));

// GET /api/quiz/answers (added) → what is saved so far
quiz.get("/api/quiz/answers", async (c) => c.json({ answers: await loadAnswers(c, c.get("userId")) }));

// PUT /api/quiz/answers { answers: { key: value } } → upsert (partial ok)
quiz.put("/api/quiz/answers", async (c) => {
  const input = await body(c, answersBody);
  const userId = c.get("userId");
  const stmt = upsertAnswersStmt(c.env, userId, input.answers);
  if (stmt) await stmt.run();
  return c.json({ saved: Object.keys(input.answers).length, answers: await loadAnswers(c, userId) });
});

// POST /api/quiz/complete → score, profile, history, first plan
quiz.post("/api/quiz/complete", async (c) => {
  const env = c.env;
  const userId = c.get("userId");
  const a = await loadAnswers(c, userId);
  const missing = QUIZ.filter((s) => s.required && (a[s.key] === undefined || (Array.isArray(a[s.key]) && (a[s.key] as unknown[]).length === 0))).map((s) => s.key);
  if (missing.length) throw new ApiError("validation_failed", `Answer these first: ${missing.join(", ")}.`, { missing });
  // Final fixes 2/5: 13 to 17 or 18 or older (under 13 never gets this far).
  if (a.age_band !== "13_17" && a.age_band !== "18_plus") throw new ApiError("age_required", "Confidence is for ages 13 and up.");

  const { score, bars } = quizResult(a as Record<string, never>);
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
      `INSERT INTO confidence_history (id, user_id, week_start, score, social, fitness, mindset, looks, completion_pct, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, week_start) DO UPDATE SET score = excluded.score, social = excluded.social,
         fitness = excluded.fitness, mindset = excluded.mindset, looks = excluded.looks, updated_at = excluded.updated_at`,
    ).bind(ulid(), userId, weekStart, score, bars.social, bars.fitness, bars.mindset, bars.looks, now, now),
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
