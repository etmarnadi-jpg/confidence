// Onboarding state in the browser (FULL-BUILD-SPEC §1.5) and the quiz helpers.
// - localStorage.pending_quiz: the answers while the quiz runs ({ key: value }).
// - localStorage.pending_invite: a friend's invite code from `/?invite=` (goes with the
//   sign-in link; whoever signs up with it becomes friends with the code's owner).
// - localStorage.age_band = "13_17" | "18_plus": the age answer (quiz question 1, or the
//   question on /start/account when the quiz did not give it), for "save the plan".
// The steps themselves come from the public GET /api/quiz (R7).
import type { Answers } from "./score.ts";

export type StepType = "boolean" | "multi" | "single" | "scale" | "number" | "text" | "height_weight";

export type QuizStep = {
  step: number;
  key: string;
  type: StepType;
  question: string;
  required: boolean;
  options?: Array<string | number>;
  min?: number;
  max?: number;
  max_length?: number;
};

export type { Answers };

function local(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  try {
    return local()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    const s = local();
    if (!s) return;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    /* storage blocked: nothing to keep */
  }
}

export function readPending(): Answers | null {
  const raw = read("pending_quiz");
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    // Final fixes 2/5: question 1 was `age_18: true` before 27 Sep 2026.
    const { age_18, ...rest } = v as Answers;
    if (age_18 === undefined) return v as Answers;
    return age_18 === true && rest.age_band === undefined ? { ...rest, age_band: "18_plus" } : rest;
  } catch {
    return null;
  }
}

export function writePending(a: Answers) {
  write("pending_quiz", JSON.stringify(a));
}

export function readInvite(): string | null {
  const v = read("pending_invite");
  return v && v.trim() ? v.trim() : null;
}

export function writeInvite(code: string | null) {
  write("pending_invite", code && code.trim() ? code.trim().toUpperCase() : null);
}

/** The two bands that get an account (final fixes 2/5, Ethan 27 Sep 2026). */
export type AgeBand = "13_17" | "18_plus";
export const AGE_LABELS: Record<string, string> = { under_13: "Under 13", "13_17": "13 to 17", "18_plus": "18 or older" };

function asBand(v: unknown): AgeBand | null {
  return v === "13_17" || v === "18_plus" ? v : null;
}

/** The age answer kept for "save the plan": the one given on /start/account, else quiz question 1. */
export function ageBand(): AgeBand | null {
  return asBand(read("age_band")) ?? asBand(readPending()?.age_band);
}

export function setAgeBand(band: AgeBand | null) {
  write("age_band", band);
}

/** After "save the plan": the answers and the tick are no longer needed. */
export function clearOnboarding() {
  write("pending_quiz", null);
  write("age_band", null);
  write("age_ticked", null);
  markNewHere(false);
}

/** Under 13 (final fixes 2/5): nothing they typed is kept, the invite included. */
export function dropOnboarding() {
  clearOnboarding();
  write("pending_invite", null);
}

// ------------------------------------------------------------------ display

/** The mono label above each question (design spec 10.2: the pillar). */
const PILLAR: Record<string, string> = {
  confidence_now: "Social",
  scary_situations: "Social",
  speaking_confidence: "Social",
  social_frequency: "Social",
  gym_days: "Fitness",
  workout_experience: "Fitness",
  sleep_hours: "Fitness",
  posture: "Fitness",
  height_weight: "Fitness",
  style_confidence: "Looks",
  phone_hours: "Mindset",
  distraction: "Mindset",
  stress_level: "Mindset",
  chronotype: "Mindset",
  minutes_per_day: "Mindset",
};

export function pillarOf(key: string): string {
  return PILLAR[key] ?? "About you";
}

/** "talking_to_strangers" → "Talking to strangers"; 30 (minutes) → "30 min". */
export function optionLabel(step: QuizStep, opt: string | number): string {
  if (step.key === "age_band" && typeof opt === "string" && AGE_LABELS[opt]) return AGE_LABELS[opt]!;
  if (typeof opt === "number") return step.key === "minutes_per_day" ? `${opt} min` : String(opt);
  const words = opt.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ------------------------------------------------------------------ answers

/** Whether a value counts as an answer for this step (Next is enabled). */
export function isAnswered(step: QuizStep, v: unknown): boolean {
  if (v === undefined || v === null) return false;
  switch (step.type) {
    case "boolean":
      return v === true;
    case "multi":
      return Array.isArray(v) && v.length > 0;
    case "single":
      return (step.options ?? []).some((o) => o === v);
    case "scale":
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "text":
      return typeof v === "string" && v.trim().length > 0;
    case "height_weight": {
      const o = v as { height_cm?: number | null; weight_kg?: number | null };
      const okH = o.height_cm === undefined || o.height_cm === null || (o.height_cm >= 50 && o.height_cm <= 260);
      const okW = o.weight_kg === undefined || o.weight_kg === null || (o.weight_kg >= 20 && o.weight_kg <= 400);
      const any = typeof o.height_cm === "number" || typeof o.weight_kg === "number";
      return any && okH && okW;
    }
  }
  return false;
}

// ------------------------------------------------------------------ height and weight (BH-09, MW-2)

/** Height is cm on the wire (§1.15); imperial users type feet and inches. */
export function ftInToCm(ft: number, inch: number): number {
  return Math.round((ft * 12 + inch) * 2.54);
}

export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = Math.round(cm / 2.54);
  return { ft: Math.floor(total / 12), inch: total % 12 };
}

/** The "Check: ..." sentence for a typed height, or null when it is fine (or empty). */
export function heightCheck(units: "metric" | "imperial", cm: string, ft = "", inch = ""): string | null {
  const num = (s: string) => Number(s.replace(",", "."));
  if (units === "metric") {
    if (!cm.trim()) return null;
    const v = num(cm);
    return Number.isFinite(v) && v >= 50 && v <= 260 ? null : "Enter a height between 50 and 260 cm.";
  }
  if (!ft.trim() && !inch.trim()) return null;
  const f = ft.trim() ? num(ft) : 0;
  const i = inch.trim() ? num(inch) : 0;
  if (!Number.isFinite(i) || i < 0 || i >= 12) return "Enter inches from 0 to 11.";
  const total = f * 12 + i;
  return Number.isFinite(f) && f >= 0 && total >= 20 && total <= 102 ? null : "Enter a height between 1 ft 8 in and 8 ft 6 in.";
}

/** The "Check: ..." sentence for a typed weight in the quiz's unit (20 to 400 kg on the wire). */
export function weightCheck(units: "metric" | "imperial", w: string): string | null {
  if (!w.trim()) return null;
  const v = Number(w.replace(",", "."));
  const [lo, hi] = units === "imperial" ? [45, 880] : [20, 400];
  return Number.isFinite(v) && v >= lo && v <= hi ? null : `Enter a weight between ${lo} and ${hi} ${units === "imperial" ? "lb" : "kg"}.`;
}

/** The value a number step starts at (a stepper always shows a number). */
export function numberStart(step: QuizStep): number {
  const min = step.min ?? 0;
  const max = step.max ?? 10;
  const pick: Record<string, number> = { gym_days: 3, sleep_hours: 7, phone_hours: 4 };
  const v = pick[step.key] ?? Math.round((min + max) / 2);
  return Math.min(max, Math.max(min, v));
}

/** The step for a number stepper: half hours for sleep, else 1. */
export function numberStep(step: QuizStep): number {
  return step.key === "sleep_hours" ? 0.5 : 1;
}

/** Multi-pick with "none": picking it clears the rest, picking another clears it. */
export function toggleMulti(current: unknown, opt: string): string[] {
  const list = Array.isArray(current) ? current.map(String) : [];
  if (list.includes(opt)) return list.filter((x) => x !== opt);
  if (opt === "none") return ["none"];
  return [...list.filter((x) => x !== "none"), opt];
}

/** True when every required step has an answer. */
export function isComplete(steps: QuizStep[], a: Answers | null): boolean {
  if (!a) return false;
  return steps.filter((s) => s.required).every((s) => isAnswered(s, a[s.key]));
}

/** Only the keys of real steps with valid answers (what the server accepts). */
export function cleanAnswers(steps: QuizStep[], a: Answers): Answers {
  const out: Answers = {};
  for (const s of steps) {
    const v = a[s.key];
    if (!isAnswered(s, v)) continue;
    if (s.type === "text") out[s.key] = String(v).trim().slice(0, s.max_length ?? 500);
    else if (s.type === "height_weight") {
      const o = v as { height_cm?: number | null; weight_kg?: number | null };
      const hw: { height_cm?: number; weight_kg?: number } = {};
      if (typeof o.height_cm === "number") hw.height_cm = o.height_cm;
      if (typeof o.weight_kg === "number") hw.weight_kg = o.weight_kg;
      out[s.key] = hw;
    } else out[s.key] = v;
  }
  return out;
}

/** Days of each starter program (all three are 66, from GET /api/programs). */
export const PROGRAM_DAYS: Record<string, number> = { "foundation-fitness": 66, "social-starter": 66, "mindset-reset": 66 };

/**
 * A username made from the quiz name (§1.5 step 5): lowercase, only [a-z0-9_],
 * cut to 12, then "_" and 4 random digits. "member" when there is no name.
 */
export function makeUsername(name: unknown, rand: () => number = Math.random): string {
  const base = (typeof name === "string" ? name : "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 12) || "member";
  const digits = String(Math.floor(rand() * 10000)).padStart(4, "0");
  return `${base}_${digits}`;
}

// Final fixes 2/5: an unknown email that signed in (no quiz, no account answers) lands on
// question 1 with "New here? Take the quiz to sign up." The mark lives for the tab.
export function markNewHere(on: boolean) {
  try {
    if (on) sessionStorage.setItem("new_here", "1");
    else sessionStorage.removeItem("new_here");
  } catch {
    /* private mode */
  }
}

export function isNewHere(): boolean {
  try {
    return sessionStorage.getItem("new_here") === "1";
  } catch {
    return false;
  }
}
