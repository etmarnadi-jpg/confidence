// "Save the plan" (FULL-BUILD-SPEC §1.5). Runs on `/?signed_in=1` and from the
// signed-in variant of /start/account:
//   (1) age not confirmed: POST /api/auth/confirm-age { age_band } when the age answer is kept (localStorage.age_band or quiz question 1),
//       otherwise show /age first and continue here afterwards;
//   (2) PATCH /api/profile { timezone, units } before the plan, so its dates are right;
//   (3) the server has no answers but pending_quiz exists: PUT /api/quiz/answers;
//   (4) POST /api/quiz/complete (20-40 s on the Spark);
//   (5) no username yet: PATCH /api/profile { username } from the quiz name, up to
//       3 tries on 409 username_taken;
//   (6) → /app. Neither answers nor pending_quiz → /start. Then pending_quiz and
//       age_band are cleared.
import { api, ApiFailure } from "../api.ts";
import { isMock } from "../data/mode.ts";
import type { Me, Profile } from "../data/types.ts";
import { ageBand, clearOnboarding, makeUsername, markNewHere, readPending, writeInvite, type Answers } from "../quiz.ts";
import { isSafePath } from "../router.ts";
import { defaultUnits } from "../units.ts";

export type SaveStep = "age" | "profile" | "answers" | "complete" | "username" | "done";

/** Where to go next: a path, or "/age" (continue at `/?signed_in=1` after it). */
export type SaveResult = { go: string };

function takeReturnTo(): string {
  try {
    const p = sessionStorage.getItem("return_to");
    sessionStorage.removeItem("return_to");
    return isSafePath(p) && !p.startsWith("/signin") ? p : "/app";
  } catch {
    return "/app";
  }
}

function browserZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Where /age goes back to once the tick is sent. */
export function continueAfterAge(path: string) {
  try {
    sessionStorage.setItem("age_return", path);
  } catch {
    /* no storage: /age falls back to /app */
  }
}

async function setUsername(name: unknown): Promise<void> {
  for (let i = 0; i < 3; i++) {
    try {
      await api.patch("/api/profile", { username: makeUsername(name) }, { mode: "action" });
      return;
    } catch (e) {
      if (e instanceof ApiFailure && e.body?.code === "username_taken") continue;
      throw e;
    }
  }
}

/**
 * Runs the steps for a signed-in user. `me` is the GET /api/auth/me answer.
 * `from` is the path to come back to after /age (`/?signed_in=1` or /start/account).
 */
export async function saveThePlan(me: Me, from: string, onStep: (s: SaveStep) => void = () => undefined, onWait?: (waiting: boolean) => void): Promise<SaveResult> {
  if (isMock()) {
    clearOnboarding();
    return { go: "/app" };
  }
  if (me.onboarding.has_score) {
    clearOnboarding();
    return { go: takeReturnTo() };
  }
  const pending: Answers | null = readPending();
  if (!me.onboarding.has_answers && !pending) {
    // An unknown email signed in without the quiz: question 1 says "New here? ..." (final fixes 2/5).
    markNewHere(true);
    return { go: "/start" };
  }

  // (1) The age band (final fixes 2/5: 13 to 17, or 18 or older), asked one time only.
  if (!me.user.age_confirmed) {
    const band = ageBand();
    if (!band) {
      continueAfterAge(from);
      return { go: "/age" };
    }
    onStep("age");
    await api.post("/api/auth/confirm-age", { age_band: band }, { mode: "action" });
  }

  // (2) Time zone and units, before the plan.
  onStep("profile");
  const units = defaultUnits(typeof navigator === "undefined" ? undefined : navigator.language);
  const zone = browserZone();
  try {
    await api.patch("/api/profile", zone ? { timezone: zone, units } : { units }, { mode: "action" });
  } catch (e) {
    // A zone the server does not know: keep its default zone, still send the units.
    if (!(e instanceof ApiFailure) || !zone || e.body?.code !== "validation_failed") throw e;
    await api.patch("/api/profile", { units }, { mode: "action" });
  }

  // (3) The local answers when the link carried none.
  if (!me.onboarding.has_answers && pending) {
    onStep("answers");
    await api.put("/api/quiz/answers", { answers: pending }, { mode: "action" });
  }

  // (4) Score, profile and the first plan.
  onStep("complete");
  await api.post("/api/quiz/complete", undefined, { mode: "action", onWait });

  // (5) A username, if there is none yet.
  if (!me.profile.username && !me.user.username) {
    onStep("username");
    let name: unknown = pending?.name;
    if (typeof name !== "string" || !name.trim()) {
      const p = await api.get<{ profile: Profile }>("/api/profile", { mode: "action" });
      name = p.profile.name;
    }
    await setUsername(name);
  }

  // (6)
  onStep("done");
  clearOnboarding();
  // The invite code went with the sign-in link and was used at sign-up.
  writeInvite(null);
  return { go: "/app" };
}
