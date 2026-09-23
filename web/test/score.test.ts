// The front end's copy of the score formula (src/score.ts) against the backend's
// fixtures (app/test/fixtures/score-fixtures.json, BACKEND-REST-SPEC R1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AVERAGE_SCORE, previewBars, quizResult } from "../src/score.ts";

type Case = { label: string; answers: Record<string, unknown>; expected: { score: number; bars: Record<string, number> } };
const file = new URL("../../test/fixtures/score-fixtures.json", import.meta.url);
const { cases } = JSON.parse(readFileSync(file, "utf8")) as { cases: Case[] };

test("the fixture file has the five sets", () => {
  assert.equal(cases.length, 5);
});

for (const c of cases) {
  test(`score fixture: ${c.label}`, () => {
    const r = quizResult(c.answers);
    assert.equal(r.score, c.expected.score);
    assert.deepEqual(r.bars, c.expected.bars);
    // Key order: fitness, mindset, social, looks (§8.15).
    assert.deepEqual(Object.keys(r.bars), ["fitness", "mindset", "social", "looks"]);
  });
}

test("average is 62", () => {
  assert.equal(AVERAGE_SCORE, 62);
});

test("preview: pillars stay empty until one of their answers is in", () => {
  assert.deepEqual(previewBars({}), { fitness: null, mindset: null, social: null, looks: null });
  const p = previewBars({ confidence_now: 10 });
  assert.equal(p.fitness, null);
  assert.equal(typeof p.social, "number");
  const q = previewBars({ posture: ["none"] });
  assert.equal(typeof q.fitness, "number");
  assert.equal(typeof q.looks, "number");
});
