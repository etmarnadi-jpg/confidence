// Phase A (R1): the confidence score and all four bars, asserted against
// test/fixtures/score-fixtures.json (the front end asserts the same file).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { looksFromQuiz, quizResult, weeklyLooks } from "../../src/lib/score.ts";

const fixtures = JSON.parse(readFileSync(join(fileURLToPath(import.meta.url), "..", "..", "fixtures", "score-fixtures.json"), "utf8"));

test("score fixtures: 5 complete answer sets → overall score and four bars, key order fitness/mindset/social/looks", () => {
  assert.equal(fixtures.cases.length, 5);
  for (const c of fixtures.cases) {
    const got = quizResult(c.answers);
    assert.deepEqual(got, c.expected, c.label);
    assert.deepEqual(Object.keys(got.bars), ["fitness", "mindset", "social", "looks"], c.label);
  }
});

test("looks = round(0.6 × style + 0.4 × posture): the boundary cases", () => {
  assert.equal(looksFromQuiz({}), 70); // style missing → 50, posture missing → 100
  assert.equal(looksFromQuiz({ style_confidence: 10, posture: ["none"] }), 100);
  assert.equal(looksFromQuiz({ style_confidence: 1, posture: ["rounded_shoulders", "forward_head", "lower_back", "slouching"] }), 0);
  assert.equal(looksFromQuiz({ style_confidence: 5, posture: ["rounded_shoulders"] }), 57); // 26.67 + 30
  assert.equal(looksFromQuiz({ style_confidence: 1, posture: ["none", "slouching"] }), 30); // "none" is not a complaint
});

test("weekly looks: 0.7 × prev + 0.3 × looks-task completion; no tasks keeps prev; no prev → from the quiz", () => {
  assert.equal(weeklyLooks(60, 100, {}), 72);
  assert.equal(weeklyLooks(60, 0, {}), 42);
  assert.equal(weeklyLooks(60, null, {}), 60);
  assert.equal(weeklyLooks(null, 100, { style_confidence: 10, posture: ["none"] }), 100);
});
