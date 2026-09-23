import { test } from "node:test";
import assert from "node:assert/strict";
import { dayMonth, fillerParts, plain, scanCell, scoreCell, SEVERITY } from "../src/lib/coach.ts";
import { REFUSAL } from "../src/data/coach.ts";
import { GOALS } from "../src/data/recipes.ts";
import { mapFailure } from "../src/api.ts";

test("scan cells: score out of 10, kcal, issues, else a dash", () => {
  assert.equal(scanCell({ kind: "physique", result: { overall: 7 } }), "7 / 10");
  assert.equal(scanCell({ kind: "outfit", result: { score: 3 } }), "3 / 10");
  assert.equal(scanCell({ kind: "food", result: { calories: 1240 } }), "1,240 kcal");
  assert.equal(scanCell({ kind: "posture", result: { issues: [{}, {}, {}] } }), "3 issues");
  assert.equal(scanCell({ kind: "posture", result: { issues: [{}] } }), "1 issue");
  assert.equal(scanCell({ kind: "physique", result: {} }), "—");
});

test("Stats Scans score (§8.8): score / 10, else kcal for food, else a dash", () => {
  assert.equal(scoreCell({ kind: "outfit", score: 6, calories: null }), "6 / 10");
  assert.equal(scoreCell({ kind: "food", score: null, calories: 540 }), "540 kcal");
  assert.equal(scoreCell({ kind: "posture", score: null, calories: null }), "—");
});

test("posture severity words (§8.4)", () => {
  assert.deepEqual(SEVERITY, { mild: "Low", moderate: "Medium", marked: "High" });
});

test("refusal sentences per tool (§8.4) and the wrong_photo mapping", () => {
  assert.equal(REFUSAL.physique, "That photo does not look like a person. Try a clear full-body photo.");
  assert.equal(REFUSAL.food, "That photo does not look like food.");
  assert.equal(REFUSAL.posture, "That photo does not look like a side view of a person.");
  assert.equal(REFUSAL.outfit, "That photo does not look like an outfit.");
  const ui = mapFailure(400, { code: "wrong_photo", message: "That is a photo of food." }, "action", { wrongPhoto: REFUSAL.outfit });
  assert.deepEqual(ui, { kind: "error", text: REFUSAL.outfit });
  assert.deepEqual(mapFailure(429, { code: "limit_reached", message: "x", metric: "voice", limit: 5 }, "action"), { kind: "limit", metric: "voice", limit: 5 });
  assert.deepEqual(mapFailure(503, { code: "coach_offline", message: "x" }, "action"), { kind: "coach" });
});

test("recipe goals (§8.7): LOSE / KEEP / GAIN → cut / maintain / bulk", () => {
  assert.deepEqual(GOALS.map((g) => [g.label, g.value]), [["Lose", "cut"], ["Keep", "maintain"], ["Gain", "bulk"]]);
});

test("chat text: markdown marks out, clean() applied", () => {
  assert.equal(plain("1. **Power pose** – stand tall!\n\n**Next step:** do it."), "1. Power pose, stand tall.\n\nNext step: do it.");
  assert.equal(plain("## Plan\nWalk 19–25 min"), "Plan\nWalk 19-25 min");
});

test("filler words are marked as whole words, any case", () => {
  const parts = fillerParts("Um, so I also like, basically ran.", ["um", "like", "basically", "so"]);
  assert.deepEqual(
    parts.filter((p) => p.filler).map((p) => p.text),
    ["Um", "so", "like", "basically"],
  );
  assert.equal(parts.map((p) => p.text).join(""), "Um, so I also like, basically ran.");
  assert.deepEqual(fillerParts("Plain.", []), [{ text: "Plain.", filler: false }]);
});

test("chart end labels", () => {
  assert.equal(dayMonth("2026-07-06"), "6 Jul");
  assert.equal(dayMonth("2026-09-21"), "21 Sep");
});
