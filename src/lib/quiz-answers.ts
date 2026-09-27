// Quiz answers (§4.4): the per-step zod schemas, shared by PUT /api/quiz/answers
// and POST /api/auth/code { quiz_answers } (Phase A R8; Part A: the code replaced the link), and the upsert.
import { z, type ZodTypeAny } from "zod";
import type { Env } from "../env";
import { nowIso, ulid } from "./ids";
import { QUIZ, type QuizStep } from "./seed";

export function answerSchema(s: QuizStep): ZodTypeAny {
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

export const STEP_BY_KEY = new Map(QUIZ.map((s) => [s.key, s]));

/** R8: quiz answers carried by a sign-in link may be at most 8 KB of JSON. */
export const MAX_PENDING_ANSWERS_BYTES = 8 * 1024;

/**
 * Final fixes 2/5: question 1 was `age_18: true` ("Are you 18 or older?") before 27 Sep 2026.
 * A saved or in-flight older answer still counts: `age_18: true` reads as `age_band: "18_plus"`.
 */
export function legacyAge(a: Record<string, unknown>): Record<string, unknown> {
  if (!("age_18" in a)) return a;
  const { age_18, ...rest } = a;
  return age_18 === true && rest.age_band === undefined ? { ...rest, age_band: "18_plus" } : rest;
}

/** `{ question_key: answer }`, every key a real step, every value valid for its step. */
export const answersRecord = z.preprocess((v) => (v && typeof v === "object" && !Array.isArray(v) ? legacyAge(v as Record<string, unknown>) : v), z.record(z.unknown()).superRefine((a, ctx) => {
  // Under 13: no account, nothing kept (Ethan, 27 Sep 2026).
  if (a.age_band === "under_13") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["age_band"], message: "Confidence is for ages 13 and up." });
  for (const [k, v] of Object.entries(a)) {
    const step = STEP_BY_KEY.get(k);
    if (!step) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: "Unknown question." });
      continue;
    }
    const r = answerSchema(step).safeParse(v);
    if (!r.success) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: r.error.issues[0]?.message ?? "Invalid answer." });
  }
}));

/** The same record, refused over 8 KB of JSON before any per-step check. */
export const pendingAnswers = z
  .record(z.unknown())
  .refine((a) => new TextEncoder().encode(JSON.stringify(a)).length <= MAX_PENDING_ANSWERS_BYTES, "Quiz answers must be at most 8 KB.")
  .pipe(answersRecord);

export async function loadAnswers(env: Env, userId: string): Promise<Record<string, unknown>> {
  const r = await env.DB.prepare("SELECT question_key, answer FROM quiz_answers WHERE user_id = ?").bind(userId).all<{ question_key: string; answer: string }>();
  const out: Record<string, unknown> = {};
  for (const row of r.results) {
    try {
      out[row.question_key] = JSON.parse(row.answer);
    } catch {
      /* skip */
    }
  }
  return legacyAge(out);
}

/** One statement that upserts every answer (already validated) for the user. null when there is nothing to write. */
export function upsertAnswersStmt(env: Env, userId: string, answers: Record<string, unknown>): D1PreparedStatement | null {
  const entries = Object.entries(answers).filter(([k]) => STEP_BY_KEY.has(k));
  if (!entries.length) return null;
  const now = nowIso();
  const rows = entries.map(([k, v]) => {
    const parsed = answerSchema(STEP_BY_KEY.get(k)!).parse(v);
    return { id: ulid(), step: STEP_BY_KEY.get(k)!.step, key: k, answer: JSON.stringify(parsed) };
  });
  return env.DB.prepare(
    `INSERT INTO quiz_answers (id, user_id, step, question_key, answer, created_at, updated_at)
     SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.step'), json_extract(value, '$.key'), json_extract(value, '$.answer'), ?2, ?2
       FROM json_each(?3) WHERE true
     ON CONFLICT(user_id, question_key) DO UPDATE SET answer = excluded.answer, step = excluded.step, updated_at = excluded.updated_at`,
  ).bind(userId, now, JSON.stringify(rows));
}
