import { test } from "node:test";
import assert from "node:assert/strict";
import { LB_KG, defaultUnits, formatVolume, formatWeight, unitLabel, volumeOut, weightIn, weightOut } from "../src/units.ts";

test("1 lb is exactly 0.45359237 kg", () => {
  assert.equal(LB_KG, 0.45359237);
});

test("default unit before an account: imperial only for en-US", () => {
  assert.equal(defaultUnits("en-US"), "imperial");
  assert.equal(defaultUnits("en-us"), "imperial");
  assert.equal(defaultUnits("en-GB"), "metric");
  assert.equal(defaultUnits("de-DE"), "metric");
  assert.equal(defaultUnits(undefined), "metric");
});

test("labels", () => {
  assert.equal(unitLabel("metric"), "KG");
  assert.equal(unitLabel("imperial"), "LB");
});

test("display rounds to 0.1 kg or 0.5 lb", () => {
  assert.equal(weightOut(78.24, "metric"), 78.2);
  assert.equal(weightOut(78.26, "metric"), 78.3);
  assert.equal(weightOut(100, "imperial"), 220.5); // 220.46 lb
  assert.equal(weightOut(70, "imperial"), 154.5); // 154.32 lb
  assert.equal(weightOut(20, "imperial"), 44); // 44.09 lb
});

test("input in the user's unit goes to the API in kg", () => {
  assert.equal(weightIn(80, "metric"), 80);
  assert.equal(weightIn(225, "imperial"), 102.058); // 102.0582833 kg
  assert.equal(weightIn(1, "imperial"), 0.454);
});

test("a round trip through pounds lands on the same half pound", () => {
  for (const lb of [45, 95.5, 135, 185.5, 225, 315]) {
    assert.equal(weightOut(weightIn(lb, "imperial"), "imperial"), lb);
  }
});

test("volumes are whole numbers", () => {
  assert.equal(volumeOut(12480.4, "metric"), 12480);
  assert.equal(volumeOut(1000, "imperial"), 2205);
  assert.equal(formatVolume(12480, "metric"), "12,480");
  assert.equal(formatVolume(null, "metric"), "—");
});

test("formatted weights", () => {
  assert.equal(formatWeight(78.2, "metric"), "78.2");
  assert.equal(formatWeight(80, "metric"), "80");
  assert.equal(formatWeight(100, "imperial"), "220.5");
  assert.equal(formatWeight(null, "imperial"), "—");
});
