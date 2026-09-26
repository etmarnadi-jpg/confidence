// Data for onboarding and sign-in (10.2, 10.3, §1.5):
// - GET /api/quiz (public, R7) → the 20 steps, kept for the visit.
// - GET /api/auth/me as a probe (a 401 only means "not signed in").
// - POST /api/auth/code and POST /api/auth/code/verify (Part A: the emailed 6-digit
//   code), POST /api/auth/login, POST /api/auth/confirm-age.
import { api, ApiFailure } from "../api.ts";
import { quiz as sampleQuiz } from "../mock.ts";
import type { Answers, QuizStep } from "../quiz.ts";
import { isMock } from "./mode.ts";
import type { Me } from "./types.ts";

let steps: QuizStep[] | null = null;

/** The steps already loaded this visit (or null), so a step screen draws at once. */
export function cachedSteps(): QuizStep[] | null {
  return isMock() ? (sampleQuiz.steps as QuizStep[]) : steps;
}

export async function loadQuiz(signal?: AbortSignal): Promise<QuizStep[]> {
  if (isMock()) return sampleQuiz.steps as QuizStep[];
  if (steps) return steps;
  const r = await api.get<{ steps: QuizStep[] }>("/api/quiz", { signal, mode: "load" });
  steps = r.steps;
  return steps;
}

/** GET /api/auth/me as a probe: the answer, or null when not signed in. */
export async function probeMe(signal?: AbortSignal): Promise<Me | null> {
  if (isMock()) return null;
  try {
    return await api.get<Me>("/api/auth/me", { signal, mode: "probe" });
  } catch (e) {
    if (e instanceof ApiFailure && e.ui.kind === "signed_out") return null;
    throw e;
  }
}

export type CodeBody = { email: string; invite_code?: string; quiz_answers?: Answers };
export type CodeSent = { sent: true; expires_in_seconds: number; resend_after_seconds: number };

/** Emails a 6-digit sign-in code (Part A). The answer is the same for any address. */
export async function sendCode(body: CodeBody): Promise<CodeSent> {
  if (isMock()) return { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 };
  return api.post<CodeSent>("/api/auth/code", body, { mode: "action" });
}

/** Checks the code; on success the Worker has set the session cookie. */
export async function verifyCode(email: string, code: string): Promise<void> {
  if (isMock()) {
    if (code !== "123456") throw new ApiFailure({ kind: "note", text: "That code is not right. 4 tries left." }, 400, { code: "code_wrong", message: "That code is not right. 4 tries left.", tries_left: 4 });
    return;
  }
  await api.post("/api/auth/code/verify", { email, code }, { mode: "action" });
}

/** A wrong password is a 401 here, so it is sent as a probe (no jump to /signin). */
export async function login(email: string, password: string): Promise<void> {
  if (isMock()) return;
  await api.post("/api/auth/login", { email, password }, { mode: "probe" });
}
