// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md): the web side's pure pieces.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapFailure, sessionFrom } from "../src/api.ts";
import { ACCOUNT_NEXT, CODE_LINE, sendOutcome } from "../src/lib/code.ts";
import { inviteLine } from "../src/shell/landing.ts";
import { dayStrip } from "../src/components/day-table-model.ts";
import { ApiFailure } from "../src/api.ts";

test("R1-2: the day's sign-in email cap reads as its own plain words, with no 'slow down' wait", () => {
  for (const reason of ["all", "connection"]) {
    const message = reason === "all" ? "We have sent all the sign-in emails we can for today. Try again tomorrow." : "Too many sign-in emails from this connection today. Try again tomorrow.";
    const ui = mapFailure(429, { code: "email_day_limit", message, retry_after_seconds: 40_000, reason } as never, "action");
    assert.deepEqual(ui, { kind: "note", text: message }, "no retryAfter: the page is not frozen for hours");
    // Not a "recent code" answer: the email step stays and shows the words.
    assert.equal(sendOutcome(new ApiFailure(ui, 429, { code: "email_day_limit", message, reason } as never)), null);
  }
});

test("R1-11: too many wrong codes for the day reads as its own plain words", () => {
  const message = "Too many wrong codes for this address today. Try again tomorrow.";
  assert.deepEqual(mapFailure(429, { code: "code_locked", message, retry_after_seconds: 3600 } as never, "action"), { kind: "note", text: message });
});

test("R1-14: the invite line names who sent the link, and says nothing for a code that does not work", () => {
  assert.equal(inviteLine({ valid: true, name: "Sam" }), "Sam invited you. Take the quiz and you will be friends.");
  assert.equal(inviteLine({ valid: true, name: " sam_2061 " }), "sam_2061 invited you. Take the quiz and you will be friends.");
  assert.equal(inviteLine({ valid: false, name: null }), null);
  assert.equal(inviteLine({ valid: true, name: null }), null);
  assert.equal(inviteLine(null), null);
});

test("R1-15 / R1-17: the email step's line and 'What happens next'", () => {
  assert.equal(CODE_LINE, "We email you a 6-digit code. No password.");
  assert.equal(ACCOUNT_NEXT.length, 3);
  assert.match(ACCOUNT_NEXT[0], /6-digit code/);
  assert.match(ACCOUNT_NEXT[1], /No password/);
});

test("R1-20: the % sits with the task count, the XP half is only XP", () => {
  const t = (xp: number, status: "done" | "todo") => ({ key: String(Math.random()), title: "t", minutes: 5, xp, xp_earned: status === "done" ? xp : 0, status });
  const s = dayStrip("today", [t(15, "done"), t(20, "todo"), t(10, "todo"), t(20, "todo")]);
  assert.deepEqual(s, { left: "1 of 4 done · 25%", right: "15 / 65 XP" });
});

test("R1-22 / R1-23: the session hint: on after a signed-in answer, off after a 401, a sign-out or a deleted account", () => {
  assert.equal(sessionFrom("GET", "/api/plan/today", 200), "on");
  assert.equal(sessionFrom("GET", "/api/auth/me", 200), "on");
  assert.equal(sessionFrom("POST", "/api/auth/code/verify", 200), "on", "the right code signs in");
  assert.equal(sessionFrom("POST", "/api/auth/login", 200), "on");
  assert.equal(sessionFrom("GET", "/api/auth/me", 401), "off");
  assert.equal(sessionFrom("GET", "/api/xp?x=1", 401), "off");
  assert.equal(sessionFrom("POST", "/api/auth/logout", 200), "off");
  assert.equal(sessionFrom("POST", "/api/auth/logout-all", 200), "off");
  assert.equal(sessionFrom("DELETE", "/api/account", 200), "off");
  for (const open of ["/api/health", "/api/quiz", "/api/legal/terms", "/api/auth/code", "/api/auth/invite?code=AB", "/api/admin/unlock"]) {
    assert.equal(sessionFrom("GET", open, 200), null, `${open} says nothing about a session`);
  }
  assert.equal(sessionFrom("GET", "/api/plan/today", 500), null, "a 5xx says nothing");
});
