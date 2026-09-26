// Part A (26 Sep 2026): the sign-in code screen's helpers (src/lib/code.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFailure, mapFailure } from "../src/api.ts";
import { clock, codeDigits, sendOutcome } from "../src/lib/code.ts";

test("Part A: clock counts down as m:ss", () => {
  assert.equal(clock(60), "1:00");
  assert.equal(clock(59.2), "1:00");
  assert.equal(clock(42), "0:42");
  assert.equal(clock(5), "0:05");
  assert.equal(clock(0), "0:00");
  assert.equal(clock(-3), "0:00");
  assert.equal(clock(840), "14:00");
});

test("Part A: codeDigits keeps at most 6 digits of what was typed or pasted", () => {
  assert.equal(codeDigits("123456"), "123456");
  assert.equal(codeDigits("123 456"), "123456");
  assert.equal(codeDigits(" 12-34 56 "), "123456");
  assert.equal(codeDigits("Your code is 012345"), "012345");
  assert.equal(codeDigits("1234567"), "123456");
  assert.equal(codeDigits("abc"), "");
});

const fail429 = (body: Record<string, unknown>) => {
  const b = { code: "rate_limited", message: "x", ...body } as any;
  return new ApiFailure(mapFailure(429, b, "action"), 429, b);
};

test("Part A: a 429 with a reason means a recent code is still good (go to the code screen); the IP limit does not", () => {
  const a = sendOutcome(fail429({ reason: "resend_wait", retry_after_seconds: 42 }));
  assert.deepEqual(a, { recent: true, wait: 42, text: "A code was sent to this address a moment ago. Type that one." });
  const b = sendOutcome(fail429({ reason: "email_limit", retry_after_seconds: 600 }));
  assert.equal(b?.recent, true);
  assert.equal(b?.wait, 600);
  assert.equal(sendOutcome(fail429({ retry_after_seconds: 30 })), null, "the auth bucket (no reason)");
  assert.equal(sendOutcome(new ApiFailure({ kind: "error" }, 500, null)), null);
  assert.equal(sendOutcome(new Error("x")), null);
});
