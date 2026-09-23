// The local score preview for the result screen (FULL-BUILD-SPEC §3, 10.2 Result).
// A copy of the backend formula in app/src/lib/score.ts (§6.1 and BACKEND-REST-SPEC
// R1), asserted against app/test/fixtures/score-fixtures.json by test/score.test.ts.
// The server computes the real score at POST /api/quiz/complete; this only shows it
// before an account exists. Pure: no imports.
//
// score = round(0.35 social + 0.35 fitness + 0.30 mindset). Looks is shown, not
// weighted. A missing answer counts as the middle of its range.

export type Answers = Record<string, unknown>;

export type FourBars = { fitness: number | null; mindset: number | null; social: number | null; looks: number | null };

/** The "average" the result screen compares against. */
export const AVERAGE_SCORE = 62;

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const scale10 = (v: unknown) => ((clamp(num(v, 5.5), 1, 10) - 1) / 9) * 100;
const list = (v: unknown): string[] | null => (Array.isArray(v) ? v.map(String) : null);

export function threeBars(a: Answers): { social: number; fitness: number; mindset: number } {
  const scaryList = list(a.scary_situations);
  const scary = scaryList ? scaryList.length : 3;
  const social = 0.45 * scale10(a.confidence_now) + 0.35 * scale10(a.speaking_confidence) + 0.2 * (1 - Math.min(scary, 6) / 6) * 100;

  const gym = (Math.min(clamp(num(a.gym_days, 2), 0, 7), 5) / 5) * 100;
  const sleep = num(a.sleep_hours, 7);
  const sleepScore = clamp(100 - 25 * (sleep < 7 ? 7 - sleep : sleep > 9 ? sleep - 9 : 0));
  const postureList = list(a.posture);
  const complaints = postureList ? postureList.filter((p) => p !== "none").length : 1;
  const postureScore = clamp(100 - 35 * complaints);
  const fitness = 0.45 * gym + 0.3 * sleepScore + 0.25 * postureScore;

  const phone = clamp(100 - 12 * Math.max(0, num(a.phone_hours, 4) - 1));
  const d = a.distraction;
  const distraction = d === "none" ? 100 : d === "social_media" || d === "videos" ? 40 : 55;
  const chrono = a.chronotype === "morning" ? 100 : a.chronotype === "night" ? 60 : 80;
  const minutes = (Math.min(clamp(num(a.minutes_per_day, 20), 0, 60), 60) / 60) * 100;
  const mindset = 0.35 * phone + 0.2 * distraction + 0.15 * chrono + 0.3 * minutes;

  return { social: Math.round(clamp(social)), fitness: Math.round(clamp(fitness)), mindset: Math.round(clamp(mindset)) };
}

export function looksFromQuiz(a: Answers): number {
  const sc = a.style_confidence;
  const style = typeof sc === "number" && Number.isFinite(sc) ? ((clamp(sc, 1, 10) - 1) / 9) * 100 : 50;
  const postureList = list(a.posture);
  const n = postureList ? Math.min(4, postureList.filter((p) => p !== "none").length) : 0;
  const posture = clamp(100 - 25 * n);
  return clamp(Math.round(0.6 * style + 0.4 * posture));
}

/** Quiz answers → the overall score and the four bars (fitness, mindset, social, looks). */
export function quizResult(a: Answers): { score: number; bars: { fitness: number; mindset: number; social: number; looks: number } } {
  const b = threeBars(a);
  const score = Math.round(0.35 * b.social + 0.35 * b.fitness + 0.3 * b.mindset);
  return { score, bars: { fitness: b.fitness, mindset: b.mindset, social: b.social, looks: looksFromQuiz(a) } };
}

/** The answers that feed each pillar, for the quiz's live preview (10.2, over 1100px). */
const FEEDS: Record<keyof FourBars, string[]> = {
  fitness: ["gym_days", "sleep_hours", "posture"],
  mindset: ["phone_hours", "distraction", "chronotype", "minutes_per_day"],
  social: ["confidence_now", "speaking_confidence", "scary_situations"],
  looks: ["style_confidence", "posture"],
};

/**
 * The live preview while the quiz runs: a pillar stays empty (null) until one of
 * its answers is in, then shows the formula's value for the answers so far.
 */
export function previewBars(a: Answers): FourBars {
  const r = quizResult(a).bars;
  const has = (k: keyof FourBars) => FEEDS[k].some((key) => a[key] !== undefined);
  return {
    fitness: has("fitness") ? r.fitness : null,
    mindset: has("mindset") ? r.mindset : null,
    social: has("social") ? r.social : null,
    looks: has("looks") ? r.looks : null,
  };
}
