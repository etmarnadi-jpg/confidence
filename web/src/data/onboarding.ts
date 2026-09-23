// Data for onboarding and sign-in (10.2, 10.3, §1.5):
// - GET /api/quiz (public, R7) → the 20 steps, kept for the visit.
// - GET /api/health → invite_only (the invite step of /start).
// - GET /api/auth/me as a probe (a 401 only means "not signed in").
// - POST /api/auth/magic-link, POST /api/auth/login, POST /api/auth/confirm-age.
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

/** Whether sign-up needs an invite code right now. Unknown (offline) → false. */
export async function inviteOnly(signal?: AbortSignal): Promise<boolean> {
  if (isMock()) return sampleQuiz.inviteOnly;
  try {
    const r = await api.get<{ invite_only?: boolean }>("/api/health", { signal, mode: "load" });
    return !!r.invite_only;
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") throw e;
    return false;
  }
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

export type LinkBody = { email: string; invite_code?: string; quiz_answers?: Answers };

export async function sendLink(body: LinkBody): Promise<void> {
  if (isMock()) return;
  await api.post("/api/auth/magic-link", body, { mode: "action" });
}

/** A wrong password is a 401 here, so it is sent as a probe (no jump to /signin). */
export async function login(email: string, password: string): Promise<void> {
  if (isMock()) return;
  await api.post("/api/auth/login", { email, password }, { mode: "probe" });
}
