import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { addDays, isDate, isoWeek, isoWeekday, localDate, mondayOf, weekDates, secondsToLocalMidnight } from "../../src/lib/dates.ts";
import { bars, confidenceScore, scoreFromBars, weeklyBars, AVERAGE_SCORE } from "../../src/lib/score.ts";
import { RANKS, rankFor, recordActiveDay, applyFreeze, currentStreak, freezeAvailable, EMPTY_STREAK } from "../../src/lib/xp.ts";
import { fallbackPlan, normalizeModelPlan, programDayKeys, recurrenceDates, repairDay, MIN_TASKS, MAX_TASKS, type LibraryTask, type Program } from "../../src/lib/plan-shape.ts";
import { pickWeeklyQuests } from "../../src/lib/quest-pick.ts";
import { planJsonSchema, validatePlan } from "../../src/prompts/plan.ts";

const SEED = join(dirname(fileURLToPath(import.meta.url)), "../../src/seed");
const load = (f: string) => JSON.parse(readFileSync(join(SEED, f), "utf8"));
const LIB: LibraryTask[] = load("tasks.json");
const PROGRAMS: Program[] = load("programs.json");
const QUESTS = load("quests.json");
const BADGES = load("badges.json");
const QUIZ = load("quiz.json").steps;

// ------------------------------------------------------------------ seed files (§1 counts)

test("seed: 120 tasks, unique keys, 30 per goal, xp 10–50, valid slot/kind", () => {
  assert.equal(LIB.length, 120);
  assert.equal(new Set(LIB.map((t) => t.key)).size, 120);
  for (const g of ["social", "fitness", "mindset", "looks"]) assert.equal(LIB.filter((t) => t.goal === g).length, 30, g);
  for (const t of LIB) {
    assert.ok(t.xp >= 10 && t.xp <= 50, t.key);
    assert.ok(["morning", "afternoon", "evening"].includes(t.slot), t.key);
    assert.ok(["do", "journal", "breathing", "social", "workout"].includes(t.kind), t.key);
    assert.ok(t.minutes >= 1 && t.title && t.one_line && t.why && t.icon, t.key);
  }
  assert.ok(LIB.some((t) => t.key === "evening_review"));
});

test("seed: 3 programs × 66 days, every day 3–5 real task keys including the evening review", () => {
  assert.equal(PROGRAMS.length, 3);
  const keys = new Set(LIB.map((t) => t.key));
  for (const p of PROGRAMS) {
    assert.equal(p.days, 66);
    for (let d = 1; d <= 66; d++) {
      const k = programDayKeys(p, d);
      assert.ok(k.length >= 3 && k.length <= 5, `${p.slug} day ${d}`);
      assert.ok(k.every((x) => keys.has(x)), `${p.slug} day ${d}`);
      assert.ok(k.includes("evening_review"), `${p.slug} day ${d}`);
    }
    assert.deepEqual(programDayKeys(p, 0), []);
    assert.deepEqual(programDayKeys(p, 67), []);
  }
});

test("seed: 30 quests (xp 150, known metrics), 24 badges (8/8/8), 20 quiz steps with the §4.4 keys", () => {
  assert.equal(QUESTS.length, 30);
  assert.equal(new Set(QUESTS.map((q: any) => q.key)).size, 30);
  const metrics = ["conversations", "workouts", "evening_reviews", "focus_sessions", "scans", "tasks", "breathing"];
  assert.ok(QUESTS.every((q: any) => q.xp === 150 && metrics.includes(q.metric) && q.target >= 1));
  assert.equal(BADGES.length, 24);
  for (const c of ["fitness", "social", "appearance"]) assert.equal(BADGES.filter((b: any) => b.category === c).length, 8);
  assert.equal(QUIZ.length, 20);
  const need = ["age_band", "goals", "confidence_now", "scary_situations", "gym_days", "sleep_hours", "phone_hours", "distraction", "height_weight", "style_confidence", "posture", "speaking_confidence", "chronotype", "minutes_per_day", "confident_you_text", "program"];
  const have = new Set(QUIZ.map((s: any) => s.key));
  for (const k of need) assert.ok(have.has(k), k);
  assert.deepEqual(QUIZ.map((s: any) => s.step), Array.from({ length: 20 }, (_, i) => i + 1));
});

// ------------------------------------------------------------------ dates

test("dates: local date, Monday, ISO week", () => {
  const t = new Date("2026-09-22T02:30:00Z");
  assert.equal(localDate("America/Los_Angeles", t), "2026-09-21");
  assert.equal(localDate("Asia/Tokyo", t), "2026-09-22");
  assert.equal(mondayOf("2026-09-27"), "2026-09-21");
  assert.equal(mondayOf("2026-09-21"), "2026-09-21");
  assert.equal(isoWeekday("2026-09-27"), 7);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(weekDates("2026-09-21").slice(-1), ["2026-09-27"]);
  assert.equal(isoWeek("2026-09-22"), "2026-W39");
  assert.equal(isoWeek("2027-01-01"), "2026-W53");
  assert.equal(isDate("2026-02-30"), false);
  assert.equal(isDate("2026-02-28"), true);
  const s = secondsToLocalMidnight("UTC", new Date("2026-09-22T23:00:00Z"));
  assert.equal(s, 3600);
});

// ------------------------------------------------------------------ §6.1 score

test("score: formula 0.35/0.35/0.30, bars 0–100, stronger answers score higher", () => {
  const low = confidenceScore({ confidence_now: 1, speaking_confidence: 1, scary_situations: ["a", "b", "c", "d", "e", "f"], gym_days: 0, sleep_hours: 4, posture: ["rounded_shoulders", "forward_head", "slouching"], phone_hours: 12, distraction: "social_media", chronotype: "night", minutes_per_day: 10 });
  const high = confidenceScore({ confidence_now: 10, speaking_confidence: 10, scary_situations: [], gym_days: 5, sleep_hours: 8, posture: ["none"], phone_hours: 1, distraction: "none", chronotype: "morning", minutes_per_day: 60 });
  assert.deepEqual(high.bars, { social: 100, fitness: 100, mindset: 100 });
  assert.equal(high.score, 100);
  assert.ok(low.score < 20, String(low.score));
  for (const v of Object.values(low.bars)) assert.ok(v >= 0 && v <= 100);
  assert.equal(scoreFromBars({ social: 40, fitness: 60, mindset: 80 }), Math.round(0.35 * 40 + 0.35 * 60 + 0.3 * 80));
  const mid = bars({});
  assert.ok(mid.social > 30 && mid.social < 70, JSON.stringify(mid));
  assert.equal(AVERAGE_SCORE, 62);
});

test("score: weekly recompute 0.7·prev + 0.3·completion, bar without tasks unchanged", () => {
  assert.deepEqual(weeklyBars({ social: 50, fitness: 40, mindset: 70 }, { social: 100, fitness: 0, mindset: null }), { social: 65, fitness: 28, mindset: 70 });
});

// ------------------------------------------------------------------ §6.2 ranks

test("ranks: ten, thresholds from the spec, next rank and pct", () => {
  assert.deepEqual(RANKS.map((r) => r.min_xp), [0, 500, 1500, 3000, 5000, 8000, 12000, 15000, 25000, 52000]);
  assert.deepEqual(RANKS.map((r) => r.name), ["Rookie", "Bronze", "Silver", "Gold", "Pro", "Elite", "Prime", "Titan", "Legendary", "Mythic"]);
  assert.equal(rankFor(0).rank_name, "Rookie");
  assert.equal(rankFor(499).rank_name, "Rookie");
  assert.equal(rankFor(500).rank_name, "Bronze");
  const t = rankFor(18500);
  assert.equal(t.rank_name, "Titan");
  assert.equal(t.level, 8);
  assert.equal(t.xp_to_next, 6500);
  assert.equal(t.next_rank, "Legendary");
  assert.equal(rankFor(1000).pct, 50);
  const m = rankFor(60000);
  assert.equal(m.rank_name, "Mythic");
  assert.equal(m.next_rank, null);
  assert.equal(m.xp_to_next, 0);
  assert.equal(m.pct, 100);
});

// ------------------------------------------------------------------ §6.3 streaks

test("streak: consecutive days grow, a gap resets, same day counts once", () => {
  let s = recordActiveDay(EMPTY_STREAK, "2026-09-21").state;
  assert.equal(s.current, 1);
  assert.equal(recordActiveDay(s, "2026-09-21").changed, false);
  s = recordActiveDay(s, "2026-09-22").state;
  s = recordActiveDay(s, "2026-09-23").state;
  assert.equal(s.current, 3);
  assert.equal(currentStreak(s, "2026-09-24"), 3);
  assert.equal(currentStreak(s, "2026-09-25"), 0);
  s = recordActiveDay(s, "2026-09-25").state;
  assert.equal(s.current, 1);
  assert.equal(s.longest, 3);
});

test("streak freeze: covers yesterday once per ISO week, 409 reasons otherwise", () => {
  const s = recordActiveDay(EMPTY_STREAK, "2026-09-21").state; // Monday active, Tuesday missed
  const r = applyFreeze(s, "2026-09-23");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.state.last_active_date, "2026-09-22");
  assert.equal(freezeAvailable(r.state, "2026-09-23"), false);
  assert.equal(freezeAvailable(r.state, "2026-09-28"), true); // next ISO week
  assert.equal(recordActiveDay(r.state, "2026-09-23").state.current, 2);
  const again = applyFreeze(r.state, "2026-09-24");
  assert.ok(!again.ok && again.reason === "no_freeze_left");
  const nothing = applyFreeze(recordActiveDay(EMPTY_STREAK, "2026-09-22").state, "2026-09-23");
  assert.ok(!nothing.ok && nothing.reason === "nothing_to_freeze");
});

// ------------------------------------------------------------------ §5.2 plan rules

const DATES = weekDates("2026-09-21");
const libMap = new Map(LIB.map((t) => [t.key, t]));

test("plan: fallback from a program gives 7 days, 3–6 tasks, one evening review each", () => {
  const p = PROGRAMS.find((x) => x.slug === "social-starter")!;
  const f = fallbackPlan({ dates: DATES, library: LIB, goals: ["social"], minutesPerDay: 30, program: p, programStartedOn: "2026-09-21" });
  for (const d of DATES) {
    const day = f.rows.filter((r) => r.date === d);
    assert.ok(day.length >= MIN_TASKS && day.length <= MAX_TASKS, `${d}: ${day.length}`);
    assert.equal(day.filter((r) => r.task_key === "evening_review").length, 1, d);
    assert.equal(day.find((r) => r.task_key === "evening_review")!.slot, "evening");
  }
  assert.equal(f.focus_label, "Social Confidence");
  // Day 1 of the program = its first template day.
  assert.deepEqual(f.rows.filter((r) => r.date === DATES[0]).map((r) => r.task_key).sort(), programDayKeys(p, 1).sort());
});

test("plan: fallback without a program uses the goals", () => {
  const f = fallbackPlan({ dates: DATES, library: LIB, goals: ["fitness", "looks"], minutesPerDay: 20, program: null, programStartedOn: null });
  assert.equal(new Set(f.rows.map((r) => r.date)).size, 7);
  assert.ok(f.rows.filter((r) => r.task_key !== "evening_review").every((r) => r.goal === "fitness" || r.goal === "looks"));
});

test("plan: model output is repaired (duplicates, 2 new titles max, review added, max 6, padded to 3)", () => {
  const n = (title: string) => ({ title, one_line: "x", why: "y", minutes: 5, xp: 99, icon: "Star!", kind: "do" as const });
  const plan = {
    focus_label: "Social Confidence",
    focus_pct: 140,
    days: DATES.map((date, i) => ({
      date: "garbage",
      slots:
        i === 0
          ? { morning: [{ task_key: "smile_and_greet" }, { task_key: "smile_and_greet" }], afternoon: [n("A"), n("B")], evening: [n("C")] }
          : i === 1
            ? { morning: [{ task_key: "no_such_key" }], afternoon: [], evening: [] }
            : { morning: [{ task_key: "power_pose" }], afternoon: [{ task_key: "order_in_person" }], evening: [{ task_key: "evening_review" }] },
    })),
  };
  const r = normalizeModelPlan(plan, DATES, LIB, ["social"], 30);
  // Fix round 1 (R1-9): counted from the rows (the social ones over all), not the model's 140 → 100.
  assert.equal(r.focus_pct, Math.round((r.rows.filter((x) => x.goal === "social").length / r.rows.length) * 100));
  assert.ok(r.focus_pct < 100);
  const d0 = r.rows.filter((x) => x.date === DATES[0]);
  assert.equal(d0.filter((x) => x.task_key === "smile_and_greet").length, 1);
  assert.equal(d0.filter((x) => !x.task_key).length, 2);
  assert.ok(d0.some((x) => x.task_key === "evening_review"));
  assert.ok(d0.filter((x) => !x.task_key).every((x) => x.xp === 50 && x.icon === "star"));
  const d1 = r.rows.filter((x) => x.date === DATES[1]);
  assert.ok(d1.length >= 3, "padded");
  for (const d of DATES) assert.equal(r.rows.filter((x) => x.date === d && x.task_key === "evening_review").length, 1);
});

test("plan: time budget drops the longest tasks but never below 3 or the review", () => {
  const rows = ["steps_10k", "gym_session", "phone_free_hour", "smile_and_greet"].map((k) => ({ ...libMap.get(k)!, date: DATES[0]!, position: 0, task_key: k }));
  const r = repairDay(rows as any, DATES[0]!, libMap, 20, []);
  assert.ok(r.rows.length >= 3);
  assert.ok(r.rows.some((x) => x.task_key === "evening_review"));
  assert.ok(!r.rows.some((x) => x.task_key === "steps_10k"));
});

test("plan: json schema pins keys to the library, zod rejects a 6-day plan", () => {
  const s: any = planJsonSchema(LIB.map((t) => t.key));
  assert.equal(s.properties.days.minItems, 7);
  assert.equal(s.properties.days.items.properties.slots.properties.morning.items.anyOf[0].properties.task_key.enum.length, 120);
  const day = { date: "d", slots: { morning: [{ task_key: "x" }], afternoon: [], evening: [] } };
  assert.equal(validatePlan({ focus_label: "F", focus_pct: 50, days: Array(6).fill(day) }), null);
  assert.ok(validatePlan({ focus_label: "F", focus_pct: 50, days: Array(7).fill(day) }));
  assert.equal(validatePlan({ focus_label: "F", focus_pct: 50, days: Array(7).fill({ ...day, slots: { ...day.slots, morning: [{ task_key: "x", extra: 1 }] } }) }), null);
});

test("recurrence: none / daily / weekdays / weekly within the week", () => {
  assert.deepEqual(recurrenceDates("none", "2026-09-23", DATES), ["2026-09-23"]);
  assert.deepEqual(recurrenceDates("daily", "2026-09-25", DATES), ["2026-09-25", "2026-09-26", "2026-09-27"]);
  assert.deepEqual(recurrenceDates("weekdays", "2026-09-24", DATES), ["2026-09-24", "2026-09-25"]);
  assert.deepEqual(recurrenceDates("weekly", "2026-09-23", DATES), ["2026-09-23"]);
  const next = weekDates("2026-09-28");
  assert.deepEqual(recurrenceDates("weekly", "2026-09-28", next, 3), ["2026-09-30"]);
  assert.equal(recurrenceDates("weekdays", "2026-09-28", next).length, 5);
});

test("quests: three per week, distinct metrics, deterministic per user+week", () => {
  const a = pickWeeklyQuests(QUESTS, ["social", "fitness"], "u1:2026-09-21");
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map((q: any) => q.metric)).size, 3);
  assert.ok(a.some((q: any) => q.metric === "conversations"));
  assert.deepEqual(a, pickWeeklyQuests(QUESTS, ["social", "fitness"], "u1:2026-09-21"));
  assert.equal(pickWeeklyQuests(QUESTS, [], "x").length, 3);
});
