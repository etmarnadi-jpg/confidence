// Final fixes part 1 (27 Sep 2026, BUGHUNT-2026-09-27-round-2.md): Today's pure parts.
// R2-1: a day left before its answer came is forgotten (so tapping it again loads it).
// R2-2: the wait until the device's next midnight (Today moves to the new day by itself).
// R2-3: the quest line says a join week's quests are sized to the days left.
// R2-6 / R2-7: the phone order of Today's tiles and the tick box as the only tick (source
// checks; the browser checks are in e2e/final-fixes-1.spec.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forgetLoading, joinWeekLine, msToMidnight } from "../src/data/calendar.ts";

type St = { status: "loading" } | { status: "ready" } | { status: "failed" };

test("R2-1: a day still loading is forgotten when left; loaded and failed days stay", () => {
  const m = new Map<string, St>([
    ["2026-09-21", { status: "loading" }],
    ["2026-09-22", { status: "ready" }],
    ["2026-09-23", { status: "failed" }],
  ]);
  const a = forgetLoading(m, "2026-09-21");
  assert.equal(a.has("2026-09-21"), false, "the aborted day is gone, so picking it asks again");
  assert.equal(a.size, 2);
  assert.equal(m.size, 3, "the old map is not changed (a new one for the state)");
  assert.equal(forgetLoading(m, "2026-09-22"), m, "a loaded day stays (same map, no re-render)");
  assert.equal(forgetLoading(m, "2026-09-23"), m, "a failed day stays (its Try again is shown)");
  assert.equal(forgetLoading(m, "2026-09-24"), m, "an unknown day: nothing to do");
});

test("R2-2: the wait until the next local midnight", () => {
  const at = (h: number, mi: number, s = 0) => new Date(2026, 8, 27, h, mi, s);
  assert.equal(msToMidnight(at(23, 59, 0), 0), 60_000);
  assert.equal(msToMidnight(at(0, 0, 0), 0), 24 * 3600_000, "at midnight: the next one");
  assert.equal(msToMidnight(at(12, 0, 0)), 12 * 3600_000 + 2000, "with the 2 s margin");
  assert.ok(msToMidnight(new Date()) > 0);
});

test("R2-3: the join-week quest line", () => {
  assert.equal(joinWeekLine("2026-09-27", "2026-09-21"), true, "joined on the week's Sunday");
  assert.equal(joinWeekLine("2026-09-21", "2026-09-21"), false, "joined on the Monday: a whole week");
  assert.equal(joinWeekLine("2026-09-01", "2026-09-21"), false, "an earlier week");
  assert.equal(joinWeekLine(null, "2026-09-21"), false);
  assert.equal(joinWeekLine("2026-09-29", "2026-09-21"), false, "a later day is not this week");
});

test("R2-6 / R2-7: the tick box is the only tick; the phone puts the tasks before the score card", () => {
  const today = readFileSync(new URL("../src/screens/Today.tsx", import.meta.url), "utf8");
  assert.match(today, /onClick: \(\) => show\(t\)/, "a row opens its task");
  assert.doesNotMatch(today, /onClick: \(\) => toggle\(t\)/, "a row no longer ticks");
  assert.match(today, /<TickBox on=\{t\.status === "done"\}[^>]*onToggle=\{\(\) => toggle\(t\)\}/, "the box ticks");
  const box = readFileSync(new URL("../src/components/Checkbox.tsx", import.meta.url), "utf8");
  assert.match(box, /role="checkbox"[\s\S]*e\.stopPropagation\(\);\s*onToggle\(\)/, "its click stops at the box");
  const css = readFileSync(new URL("../src/screens/Today.css", import.meta.url), "utf8");
  const phone = css.slice(css.lastIndexOf("@media (max-width: 560px)"));
  assert.match(phone, /\.td-lead \{ display: contents; \}/);
  assert.match(phone, /\.td-score, \.today > \.week \{ order: 1; \}/);
});
