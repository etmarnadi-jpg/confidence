// Calendar K (CALENDAR-SPEC-2026-09-26 section 3): the landing sample's day row. Seven
// made-up days on the visitor's calendar that agree with the chart, "XP this week" and the
// summary strip (Part E's numbers); earlier days done or missed, later days planned only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayTableModel } from "../src/components/day-table-model.ts";
import { FULL_DAY_XP, marketing as m, sampleDays, sampleWeek, todaySoFar, WEEK_PLAN } from "../src/content.ts";

test("K: the landing sample week: seven days that add up, today on open, past done/missed, future planned", () => {
  for (let i = 0; i < 7; i++) {
    const now = new Date(2026, 8, 21 + i, 12); // Mon 21 .. Sun 27 Sep 2026
    const days = sampleDays(now);
    const wk = sampleWeek(now);
    assert.equal(days.length, 7);
    assert.equal(days[0]!.date, "2026-09-21");
    assert.equal(days[wk.today]!.date, `2026-09-${21 + i}`, "the day shown on open is today's date");
    assert.equal(days[wk.today]!.when, "today");
    let weekXp = 0;
    days.forEach((d, j) => {
      const all = d.groups.flatMap((g) => g.tasks);
      assert.ok(all.length <= 6, `${d.date}: at most 6 tasks`);
      assert.ok(all.reduce((s, x) => s + x.xp, 0) <= FULL_DAY_XP, `${d.date}: at most 155 XP`);
      assert.equal(all.at(-1)!.title, "Evening review", `${d.date}: the evening review last`);
      const doneXp = all.filter((x) => x.status === "done").reduce((s, x) => s + x.xp, 0);
      if (j < i) {
        assert.equal(d.when, "past");
        assert.ok(all.every((x) => x.status === "done" || x.status === "missed"), `${d.date}: done or missed only`);
        const pct = Math.round((all.filter((x) => x.status === "done").length / all.length) * 100);
        assert.equal(wk.values[j], pct, `${d.date}: the chart bar is the day's % done`);
        const mdl = dayTableModel("past", d.groups);
        assert.equal(mdl.strip.right, `${doneXp} / ${all.reduce((s, x) => s + x.xp, 0)} XP`);
        assert.match(mdl.strip.left, new RegExp(` · ${pct}%$`), "R1-20: the % goes with the task count");
        weekXp += doneXp;
      } else if (j === i) {
        assert.ok(all.every((x) => x.status === "done" || x.status === "todo"));
        assert.deepEqual(dayTableModel("today", d.groups).strip, m.summary, "today's strip is the sample's");
        weekXp += doneXp;
      } else {
        assert.equal(d.when, "future");
        assert.ok(all.every((x) => x.status === "planned" && x.xp_earned === 0), `${d.date}: planned, no status`);
        assert.equal(d.count, "");
        assert.equal(dayTableModel("future", d.groups).cols.length, 3);
      }
    });
    assert.equal(weekXp, wk.xp, "XP this week = the days so far");
    assert.equal(days[wk.today]!.count, `${todaySoFar.done}/${todaySoFar.total}`);
  }
  // Workouts: a day counts one when a workout task was done.
  const workoutDays = WEEK_PLAN.map((d) => d.flatMap((g) => g.tasks).some((x) => x.done && x.w));
  assert.deepEqual(workoutDays, [true, false, false, true, false, true, false]);
});
