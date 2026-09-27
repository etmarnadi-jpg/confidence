// Part E (SIGNIN-CLEANUP-MARK-SPEC section E.8, 26 Sep 2026): every sample number on the
// home page adds up. Browser checks (layout, contrast, phones) are in e2e/part-e.spec.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FULL_DAY_XP, hoursMinutes, marketing as m, sampleWeek, todaySoFar, weekdayIndex } from "../src/content.ts";
import { RANKS } from "../../src/lib/xp.ts";
import { scoreFromBars } from "../../src/lib/score.ts";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

test("E.8: the chart's today is the weekday of the date shown, every day of a week", () => {
  for (let i = 0; i < 7; i++) {
    const now = new Date(2026, 8, 21 + i, 12); // Mon 21 Sep .. Sun 27 Sep 2026
    const w = sampleWeek(now);
    const shown = m.dateLine(now).split(" ")[0]!;
    assert.equal(shown, DAY[now.getDay()]);
    assert.equal(w.today, i, `${shown}: chart today index`);
    assert.equal(["M", "T", "W", "T", "F", "S", "S"][w.today], shown[0], `${shown}: chart label`);
    assert.equal(w.values[w.today], todaySoFar.pct, "today's bar is the sample table's % done");
    assert.ok(w.values.slice(i + 1).every((v) => v === null), "no bars after today");
    assert.ok(w.values.slice(0, i + 1).every((v) => v !== null && v > 0), "every day so far active (the 23-day streak)");
  }
  assert.equal(weekdayIndex(new Date(2026, 8, 27, 23, 59)), 6);
});

test("E.8: XP this week is possible at 155 XP a day; workouts and focus fit the days so far", () => {
  for (let i = 0; i < 7; i++) {
    const w = sampleWeek(new Date(2026, 8, 21 + i, 12));
    assert.ok(w.xp <= FULL_DAY_XP * (i + 1), `day ${i + 1}: ${w.xp} XP <= ${FULL_DAY_XP * (i + 1)}`);
    assert.ok(w.xp >= todaySoFar.xp);
    assert.ok(w.workouts >= 1 && w.workouts <= Math.min(4, i + 1), `day ${i + 1}: ${w.workouts} workouts`);
    assert.ok(w.focus <= 24 * 60 * (i + 1));
    assert.equal(w.kv[1]!.value, w.xp.toLocaleString("en-US"));
    assert.equal(w.kv[2]!.value, `${w.workouts} of 4`);
    assert.equal(w.kv[3]!.value, hoursMinutes(w.focus));
    // 2,340 total XP is at least this week's XP and reachable in 23 days.
    assert.ok(2340 >= w.xp && 2340 <= 23 * FULL_DAY_XP);
  }
  assert.equal(hoursMinutes(170), "2h 50m");
  assert.equal(hoursMinutes(25), "25m");
});

test("E.8: the sample day is a real plan day, and its strip adds up", () => {
  const tasks = m.today.flatMap((g) => g.tasks);
  assert.equal(tasks.length, 6, "six tasks: the caption says so, and MAX_TASKS is 6");
  assert.equal(tasks.at(-1)!.title, "Evening review", "the evening review last");
  const all = tasks.reduce((s, t) => s + t.xp, 0);
  const done = tasks.filter((t) => t.done);
  assert.equal(all, FULL_DAY_XP);
  assert.ok(tasks.every((t) => t.xp >= 10 && t.xp <= 50));
  const pct = Math.round((done.length / tasks.length) * 100); // donePct: tasks, not XP
  assert.equal(m.summary.right, `${done.reduce((s, t) => s + t.xp, 0)} / ${all} XP`);
  assert.equal(m.summary.left, `${done.length} of ${m.today.flatMap((g) => g.tasks).length} done · ${pct}%`, "R1-20: the % goes with the task count");
});

test("E.8: the score is the weighted pillars; the XP line is Silver's share", () => {
  assert.equal(scoreFromBars({ social: m.bars.social, fitness: m.bars.fitness, mindset: m.bars.mindset }), m.score);
  const silver = RANKS.find((r) => r.name === "Silver")!.min_xp;
  const gold = RANKS.find((r) => r.name === "Gold")!.min_xp;
  assert.equal(m.xpLine.pct, Math.floor(((2340 - silver) / (gold - silver)) * 100));
  assert.equal(m.xpLine.next, `${(gold - 2340).toLocaleString("en-US")} to Gold`);
});

test("E.8: rank words match their XP at 155 a day; the page and the server list agree", () => {
  assert.equal(m.ranks.length, RANKS.length);
  m.ranks.forEach((r, i) => {
    assert.equal(r.name, RANKS[i]!.name);
    assert.equal(Number(r.xp.replace(/,/g, "")), RANKS[i]!.min_xp);
    assert.equal(r.motto, RANKS[i]!.motto);
  });
  const days = (name: string) => RANKS.find((r) => r.name === name)!.min_xp / FULL_DAY_XP;
  const months = (name: string) => days(name) / 30.44;
  assert.ok(days("Gold") >= 14 && days("Gold") < 28, "Gold: weeks of work"); // 19 days
  assert.ok(Math.round(days("Elite") / 7) === 7, "Elite: seven weeks"); // 52 days
  assert.ok(Math.round(months("Titan")) === 3, "Titan: about three months"); // 97 days
  assert.ok(Math.round(months("Legendary")) === 5, "Legendary: five months"); // 161 days
  assert.ok(Math.round(months("Mythic")) === 11, "Mythic: eleven months"); // 335 days
});
