// §6.1 Confidence score. Pure module (no imports) so the unit tests can load it.
//
// score = round(0.35*social + 0.35*fitness + 0.30*mindset), each bar 0–100.
// A missing answer counts as the middle of its range, so a half-finished
// quiz still gives a fair number.

export interface QuizAnswers {
  confidence_now?: number; // 1–10
  scary_situations?: string[]; // 0–8 picked
  speaking_confidence?: number; // 1–10
  gym_days?: number; // 0–7
  sleep_hours?: number; // 3–12
  posture?: string[]; // "none" or complaints
  phone_hours?: number; // 0–16
  distraction?: string; // social_media | games | videos | news | messages | none
  chronotype?: string; // morning | night | neither
  minutes_per_day?: number; // 10–60
  [k: string]: unknown;
}

export interface Bars {
  social: number;
  fitness: number;
  mindset: number;
}

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
/** 1–10 scale → 0–100. */
const scale10 = (v: unknown) => ((clamp(num(v, 5.5), 1, 10) - 1) / 9) * 100;

export function bars(a: QuizAnswers): Bars {
  // SOCIAL: how confident you feel (45 %), how you feel speaking (35 %),
  // and how few situations scare you (20 %; six or more = 0).
  const scary = Array.isArray(a.scary_situations) ? a.scary_situations.length : 3;
  const social = 0.45 * scale10(a.confidence_now) + 0.35 * scale10(a.speaking_confidence) + 0.2 * (1 - Math.min(scary, 6) / 6) * 100;

  // FITNESS: training days (45 %; 5+ a week = full), sleep (30 %; 7–9 h = full,
  // 25 points off per hour outside that), posture (25 %; each complaint −35).
  const gym = (Math.min(clamp(num(a.gym_days, 2), 0, 7), 5) / 5) * 100;
  const sleep = num(a.sleep_hours, 7);
  const sleepScore = clamp(100 - 25 * (sleep < 7 ? 7 - sleep : sleep > 9 ? sleep - 9 : 0));
  const complaints = Array.isArray(a.posture) ? a.posture.filter((p) => p !== "none").length : 1;
  const postureScore = clamp(100 - 35 * complaints);
  const fitness = 0.45 * gym + 0.3 * sleepScore + 0.25 * postureScore;

  // MINDSET: phone hours (35 %; 1 h or less = full, −12 per extra hour),
  // biggest distraction (20 %), chronotype (15 %), minutes a day you can give
  // (30 %; 60+ = full).
  const phone = clamp(100 - 12 * Math.max(0, num(a.phone_hours, 4) - 1));
  const distraction =
    a.distraction === "none" ? 100 : a.distraction === "social_media" || a.distraction === "videos" ? 40 : a.distraction ? 55 : 55;
  const chrono = a.chronotype === "morning" ? 100 : a.chronotype === "night" ? 60 : 80;
  const minutes = (Math.min(clamp(num(a.minutes_per_day, 20), 0, 60), 60) / 60) * 100;
  const mindset = 0.35 * phone + 0.2 * distraction + 0.15 * chrono + 0.3 * minutes;

  return { social: Math.round(clamp(social)), fitness: Math.round(clamp(fitness)), mindset: Math.round(clamp(mindset)) };
}

export function scoreFromBars(b: Bars): number {
  return Math.round(0.35 * b.social + 0.35 * b.fitness + 0.3 * b.mindset);
}

export function confidenceScore(a: QuizAnswers): { score: number; bars: Bars } {
  const b = bars(a);
  return { score: scoreFromBars(b), bars: b };
}

/** The "average" the result screen compares against (§4.4). */
export const AVERAGE_SCORE = 62;

/**
 * §6.1 weekly recompute: score_week = 0.7*prev + 0.3*completion_pct, per bar,
 * using that goal's tasks. A bar with no tasks that week keeps its value.
 * Tasks with goal "looks" count toward fitness (appearance and body).
 */
export function weeklyBars(prev: Bars, completion: Partial<Record<keyof Bars, number | null>>): Bars {
  const next = (k: keyof Bars) => {
    const c = completion[k];
    return c === null || c === undefined ? prev[k] : Math.round(0.7 * prev[k] + 0.3 * clamp(c));
  };
  return { social: next("social"), fitness: next("fitness"), mindset: next("mindset") };
}

export function barForGoal(goal: string): keyof Bars {
  return goal === "social" ? "social" : goal === "mindset" ? "mindset" : "fitness";
}
