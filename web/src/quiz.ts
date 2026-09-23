// Onboarding state in the browser (FULL-BUILD-SPEC §1.5) and the quiz helpers.
// - localStorage.pending_quiz: the answers while the quiz runs ({ key: value }).
// - localStorage.pending_invite: an invite code from `/?invite=` or the invite step.
// - localStorage.age_ticked = "1": the 18+ tick on /start/account.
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
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Answers) : null;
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

export function ageTicked(): boolean {
  return read("age_ticked") === "1";
}

export function setAgeTicked(on: boolean) {
  write("age_ticked", on ? "1" : null);
}

/** After "save the plan": the answers and the tick are no longer needed. */
export function clearOnboarding() {
  write("pending_quiz", null);
  write("age_ticked", null);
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
