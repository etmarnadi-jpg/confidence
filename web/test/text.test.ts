import { test } from "node:test";
import assert from "node:assert/strict";
import { clean, num } from "../src/text.ts";

test("a dash between two digits becomes a hyphen", () => {
  assert.equal(clean("19–25%"), "19-25%");
  assert.equal(clean("19 – 25%"), "19-25%");
  assert.equal(clean("Sets 3—4, reps 8–12"), "Sets 3-4, reps 8-12");
});

test("other dashes become a comma, or a full stop before a new sentence", () => {
  assert.equal(clean("Good form — keep going"), "Good form, keep going");
  assert.equal(clean("Good form — Keep going"), "Good form. Keep going");
  assert.equal(clean("Rest well–then train"), "Rest well, then train");
  assert.equal(clean("— starts with a dash"), "starts with a dash");
  assert.equal(clean("ends with a dash —"), "ends with a dash");
  assert.equal(clean("before a stop —."), "before a stop.");
});

test("exclamation marks become full stops", () => {
  assert.equal(clean("Great work!"), "Great work.");
  assert.equal(clean("Wow!! Nice!"), "Wow. Nice.");
  assert.equal(clean("Really?!"), "Really?");
  assert.equal(clean("Really!?"), "Really?");
});

test("double spaces collapse, line breaks stay, hyphens stay", () => {
  assert.equal(clean("a  b   c"), "a b c");
  assert.equal(clean("line one\nline two"), "line one\nline two");
  assert.equal(clean("4-7-8 breathing"), "4-7-8 breathing");
  assert.equal(clean("  padded  "), "padded");
});

test("empty input", () => {
  assert.equal(clean(""), "");
  assert.equal(clean(null), "");
  assert.equal(clean(undefined), "");
});

test("numbers with commas", () => {
  assert.equal(num(1140), "1,140");
  assert.equal(num(12480.4), "12,480");
});
