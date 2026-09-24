// FULL-BUILD-SPEC §8.32: the Today focus line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { focusLine } from "../src/lib/focus.ts";

test("the focus line reads the plan's label and percent", () => {
  assert.equal(focusLine("Social Confidence", 85), "Focus · Social Confidence · 85%");
  assert.equal(focusLine("Mindset Reset", 88), "Focus · Mindset Reset · 88%");
});

test("no line without a label; the label goes through clean()", () => {
  assert.equal(focusLine(null, 70), null);
  assert.equal(focusLine("", 70), null);
  assert.equal(focusLine("Social — confidence!", 60), "Focus · Social, confidence. · 60%");
  assert.equal(focusLine("Social Confidence", null), "Focus · Social Confidence");
});

test("real plan/today answers give a line", () => {
  for (const f of ["plan-today-r1.json", "plan-today-r2.json"]) {
    const b = JSON.parse(readFileSync(new URL(`./fixtures/model-output/${f}`, import.meta.url), "utf8")).body;
    assert.equal(focusLine(b.focus_label, b.focus_pct), `Focus · ${b.focus_label} · ${b.focus_pct}%`);
  }
});
