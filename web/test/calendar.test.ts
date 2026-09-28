// Calendar K (CALENDAR-SPEC-2026-09-26): the day row on Today (the landing sample's is in
// calendar-landing.test.ts).
// Picking a day changes the list and the summary; Prev and Next move a whole week; future
// days have no tick boxes (and no status); past days show done or missed. The browser checks
// (layout, keyboard, the real Worker) are in e2e/calendar.spec.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calMove, calPick, calStart, canMove, loadedWeeks, otherDayView, rowCells } from "../src/data/calendar.ts";
import { dayStrip, dayTableModel } from "../src/components/day-table-model.ts";
import { addDays, dayAria, longDay, mondayOf, noPlanLine, shiftWeeks, weekBounds, weekLabel, weekOf } from "../src/lib/days.ts";
import { MOCK_JOINED, MOCK_TODAY, planDayFor, planToday } from "../src/mock.ts";
import type { PlanDay, PlanToday, Task } from "../src/data/types.ts";

const p = planToday as unknown as PlanToday;
const live = [...p.slots.morning, ...p.slots.afternoon, ...p.slots.evening] as Task[];
const day = (date: string) => planDayFor(date) as unknown as PlanDay;
const tableOf = (date: string) => {
  const v = otherDayView(day(date));
  assert.equal(v.kind, "table", `${date} has tasks`);
  return v.kind === "table" ? dayTableModel(v.when, v.groups) : null!;
};
const words = (mdl: ReturnType<typeof dayTableModel>) =>
  mdl.groups.flatMap((g) => g.rows.map((r) => (r.cells.find((c) => typeof c !== "string") as { word: string } | undefined)?.word ?? null));

test("K: date helpers: week labels, spoken labels, the no-plan line, the range", () => {
  assert.equal(weekLabel("2026-09-21"), "21-27 Sep");
  assert.equal(weekLabel("2026-09-28"), "28 Sep-4 Oct");
  assert.equal(mondayOf("2026-09-27"), "2026-09-21", "Sunday belongs to the week before");
  assert.deepEqual(weekOf("2026-09-21"), ["2026-09-21", "2026-09-22", "2026-09-23", "2026-09-24", "2026-09-25", "2026-09-26", "2026-09-27"]);
  assert.equal(longDay("2026-09-22"), "Tuesday 22 September");
  assert.equal(dayAria("2026-09-22", "2026-09-23", { tasks: 6, done: 3 }, false), "Tuesday 22 September, 3 of 6 done");
  assert.equal(dayAria("2026-09-23", "2026-09-23", { tasks: 6, done: 1 }, false), "Wednesday 23 September, today, 1 of 6 done");
  assert.equal(dayAria("2026-09-24", "2026-09-23", { tasks: 6, done: 0 }, false), "Thursday 24 September, 6 tasks planned");
  assert.equal(dayAria("2026-09-29", "2026-09-23", { tasks: 0, done: 0 }, false), "Tuesday 29 September, no plan yet");
  assert.equal(dayAria("2026-08-31", "2026-09-23", { tasks: 6, done: 0 }, true), "Monday 31 August, before you joined");
  assert.equal(noPlanLine("2026-09-30", "2026-09-23"), "Next week's plan is made on Monday.");
  assert.equal(noPlanLine("2026-10-07", "2026-09-23"), "The plan for 5-11 Oct is made on Mon 5 Oct.");
  assert.equal(noPlanLine("2026-10-21", "2026-09-23"), "The plan for 19-25 Oct is made on Mon 19 Oct.");
  const b = weekBounds("2026-09-23");
  assert.equal(b.first, addDays("2026-09-21", -364));
  assert.equal(b.last, "2026-10-19");
});

test("K: Today opens on today; picking a day changes the list and the summary", () => {
  let c = calStart(p);
  assert.deepEqual(c, { picked: MOCK_TODAY, weekStart: "2026-09-21" });
  const cells = rowCells(p, live, c.weekStart, new Map());
  assert.equal(cells.length, 7);
  assert.deepEqual(cells.map((x) => x.today), [false, false, true, false, false, false, false], "today is marked");
  assert.equal(cells[2]!.count, "4/9", "today's count is the live list");
  assert.equal(cells[0]!.label, "Monday 21 September, 6 of 6 done");
  assert.equal(cells[1]!.count, "6/7");
  assert.equal(cells[3]!.count, "", "future days show no count");
  assert.equal(cells[3]!.label, "Thursday 24 September, 6 tasks planned");

  // Tuesday: the record. Its list and strip are not today's.
  c = calPick(c, "2026-09-22");
  assert.equal(c.picked, "2026-09-22");
  const tue = tableOf(c.picked);
  const todayStrip = dayStrip("today", live.map((t) => ({ key: t.id, title: t.title, minutes: t.minutes, xp: t.xp, xp_earned: t.status === "done" ? t.xp : 0, status: t.status === "done" ? "done" : "todo" })));
  assert.deepEqual(todayStrip, { left: "4 of 9 done · 44%", right: "70 / 155 XP" }, "today's strip (the live list's numbers; R1-20: the % with the task count)");
  assert.equal(tue.strip.left, "6 of 7 done · 86%");
  assert.notDeepEqual(tue.strip, todayStrip, "the summary follows the picked day");
  assert.equal(tue.strip.right, `${day("2026-09-22").summary.xp_earned} / ${day("2026-09-22").summary.xp_planned} XP`);
  assert.match(tue.strip.left, / · 86%$/);

  // A day outside the week on show is not picked.
  assert.equal(calPick(c, "2026-09-30"), c);
});

test("K: past days show done or missed with the XP earned; no tick boxes", () => {
  const thu = day("2026-09-17"); // last week, a Thursday: 4 of 6 done
  const mdl = tableOf("2026-09-17");
  assert.deepEqual(mdl.cols.map((x) => x.label), ["Task", "Min", "Earned", "Status"]);
  const w = words(mdl);
  assert.equal(w.filter((x) => x === "Done").length, 4);
  assert.ok(w.every((x) => x === "Done" || x === "Missed" || x === "Skipped"), JSON.stringify(w));
  assert.ok(w.includes("Missed"));
  assert.equal(mdl.strip.left, "4 of 6 done · 67%");
  assert.equal(mdl.strip.right, `${thu.summary.xp_earned} / ${thu.summary.xp_planned} XP`);
  assert.match(mdl.strip.left, / · 67%$/);
  // Earned XP: the done tasks' XP, 0 for the others.
  for (const g of mdl.groups) for (const r of g.rows) assert.equal(r.cells[2], r.done ? r.cells[2] : "0");
  assert.ok(mdl.cols.every((x) => x.label !== "Done"), "no tick-box column");
  assert.equal(mdl.note, null);
  // 9 and 10 Sep match the streak calendar: nothing done.
  assert.equal(tableOf("2026-09-10").strip.left, "0 of 6 done · 0%");
});

test("K: future days are look only: no tick boxes, no status, the plain line", () => {
  const mdl = tableOf("2026-09-25");
  assert.deepEqual(mdl.cols.map((x) => x.label), ["Task", "Min", "XP"]);
  assert.equal(mdl.note, "You can tick these off on the day.");
  assert.ok(mdl.groups.every((g) => g.rows.every((r) => r.cells.length === 3 && r.cells.every((c) => typeof c === "string"))), "no status, no box");
  assert.deepEqual(mdl.strip, { left: "6 tasks planned", right: `${day("2026-09-25").summary.xp_planned} XP to earn` });
});

test("K: Next and Prev move a whole week (same weekday); next week has no plan yet; before joining says so", () => {
  let c = calStart(p);
  c = calMove(c, 1, p.date);
  assert.deepEqual(c, { weekStart: "2026-09-28", picked: "2026-09-30" });
  const next = otherDayView(day(c.picked));
  assert.deepEqual(next, { kind: "empty", date: "2026-09-30", head: "No plan yet", line: "Next week's plan is made on Monday." });
  c = calMove(c, -1, p.date);
  assert.deepEqual(c, calStart(p), "back to this week, today picked again");
  c = calMove(calMove(c, -1, p.date), -1, p.date);
  assert.deepEqual(c, { weekStart: "2026-09-07", picked: "2026-09-09" });
  // The loaded day's answer carries its whole week: the row's counts for that week.
  const loaded = loadedWeeks([day("2026-09-09")]);
  const cells = rowCells(p, live, c.weekStart, loaded);
  assert.equal(cells.find((x) => x.date === "2026-09-07")!.count, "6/6");
  assert.equal(cells.find((x) => x.date === "2026-09-10")!.label, "Thursday 10 September, 0 of 6 done");
  // The week Sam joined (Tue 1 Sep): Monday 31 Aug is before joining.
  c = calMove(calMove(c, -1, p.date), -1, p.date);
  assert.equal(c.weekStart, "2026-08-24");
  c = calMove(c, 1, p.date);
  c = calPick(c, "2026-08-31");
  assert.equal(c.picked, "2026-08-31");
  assert.equal(MOCK_JOINED, "2026-09-01");
  assert.deepEqual(otherDayView(day("2026-08-31")), { kind: "empty", date: "2026-08-31", head: "Before you joined", line: "Your first day was Tue 1 Sep." });
  assert.equal(rowCells(p, live, "2026-08-31", loadedWeeks([day("2026-08-31")]))[0]!.label, "Monday 31 August, before you joined");
  // The range: 52 weeks back, 4 ahead, then the buttons stop.
  let far = calStart(p);
  for (let i = 0; i < 4; i++) far = calMove(far, 1, p.date);
  assert.equal(far.weekStart, shiftWeeks(p.week_start, 4));
  assert.equal(canMove(far, 1, p.date), false);
  assert.equal(calMove(far, 1, p.date), far);
  let back = calStart(p);
  for (let i = 0; i < 52; i++) back = calMove(back, -1, p.date);
  assert.equal(canMove(back, -1, p.date), false);
});

test("K: a day before joining shows 'Before you joined' even when the week's plan put tasks on it", () => {
  const d = { ...day("2026-09-22"), before_joined: true, joined_on: "2026-09-23" } as PlanDay;
  assert.deepEqual(otherDayView(d), { kind: "empty", date: "2026-09-22", head: "Before you joined", line: "Your first day was Wed 23 Sep." });
  const q = { ...p, joined_on: "2026-09-23" } as PlanToday;
  const cells = rowCells(q, live, q.week_start, new Map());
  assert.equal(cells[0]!.count, "", "no count before joining");
  assert.equal(cells[0]!.label, "Monday 21 September, before you joined");
  assert.equal(cells[2]!.count, "4/9");
});
