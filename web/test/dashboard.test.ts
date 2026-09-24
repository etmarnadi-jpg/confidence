// Owner dashboard (8.37) and the finish sheet's XP (10.8, 8.33): the parts that run
// without a browser. The API answers are faked through `hooks.fetch`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFailure, hooks } from "../src/api.ts";
import { isLocked, loadAdmin, lock, moreUsers, setInviteOnly, unlock } from "../src/data/admin.ts";
import { finishXp, WORKOUT_MIN_S } from "../src/lib/sets.ts";

const err = (code: string, message = "x", extra: Record<string, unknown> = {}) => ({ error: { code, message, ...extra } });

function fakeFetch(answers: Array<{ status: number; body?: unknown }>) {
  const seen: Array<{ url: string; init: RequestInit }> = [];
  hooks.fetch = async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    const a = answers.shift();
    if (!a) throw new TypeError("Failed to fetch");
    return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
  };
  return seen;
}

function noNavigation() {
  const went: string[] = [];
  hooks.go = (p) => void went.push(p);
  hooks.store = () => undefined;
  return went;
}

test("8.37: /admin signed out (401) or as a normal user (403) loads as locked, one call, no redirect", async () => {
  const went = noNavigation();
  let seen = fakeFetch([{ status: 401, body: err("unauthorized", "Please sign in.") }]);
  assert.deepEqual(await loadAdmin(new AbortController().signal), { locked: true });
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.url, "/api/admin/overview");
  seen = fakeFetch([{ status: 403, body: err("forbidden", "Admin only.") }]);
  assert.deepEqual(await loadAdmin(new AbortController().signal), { locked: true });
  assert.equal(seen.length, 1);
  assert.deepEqual(went, [], "never sent to /signin or the 404 screen");
});

test("8.37: an open dashboard loads the overview, 100 users with next_cursor, and the codes", async () => {
  noNavigation();
  const overview = { users: 2, users_total: 2, new_week: 1, active_today: 1, active_week: 2 };
  const users = { items: [{ id: "A" }, { id: "B" }], next_cursor: "B" };
  const seen = fakeFetch([
    { status: 200, body: overview },
    { status: 200, body: users },
    { status: 200, body: { items: [] } },
  ]);
  const d = await loadAdmin(new AbortController().signal);
  assert.equal(d.locked, false);
  if (d.locked) return;
  assert.equal(d.overview.users_total, 2);
  assert.equal(d.users.length, 2);
  assert.equal(d.next_cursor, "B");
  assert.deepEqual(seen.map((s) => s.url), ["/api/admin/overview", "/api/admin/users?limit=100", "/api/admin/invites"]);
  fakeFetch([{ status: 200, body: { items: [{ id: "C" }], next_cursor: null } }]);
  const more = await moreUsers("01M395FQ200DE4DN61XWJWXXM5");
  assert.deepEqual(more, { items: [{ id: "C" }], next_cursor: null });
});

test("8.37: unlock sends the password once; wrong (401) is a failure that means 'wrong', not a sign-in redirect", async () => {
  const went = noNavigation();
  let seen = fakeFetch([{ status: 200, body: { ok: true } }]);
  await unlock("typed here");
  assert.equal(seen[0]!.url, "/api/admin/unlock");
  assert.equal(seen[0]!.init.method, "POST");
  assert.equal(seen[0]!.init.body, JSON.stringify({ password: "typed here" }));
  assert.equal(seen[0]!.init.credentials, "include");
  fakeFetch([{ status: 401, body: err("invalid_login", "That password is wrong.") }]);
  await assert.rejects(unlock("nope"), (e: unknown) => e instanceof ApiFailure && e.ui.kind === "signed_out" && isLocked(e.ui));
  fakeFetch([{ status: 429, body: err("rate_limited", "Too many tries.", { retry_after_seconds: 12 }) }]);
  await assert.rejects(unlock("nope"), (e: unknown) => e instanceof ApiFailure && e.ui.kind === "note" && e.ui.text === "Slow down. Try again in 12 seconds.");
  seen = fakeFetch([{ status: 200, body: { ok: true } }]);
  await lock();
  assert.equal(seen[0]!.url, "/api/admin/lock");
  // An action after the cookie ran out: locked, no redirect.
  fakeFetch([{ status: 401, body: err("unauthorized") }]);
  await assert.rejects(setInviteOnly(true), (e: unknown) => e instanceof ApiFailure && isLocked(e.ui));
  assert.deepEqual(went, []);
});

test("10.8 / 8.33: the finish sheet shows +40 only with a done set and 5 minutes; else 0 and the reason", () => {
  assert.equal(WORKOUT_MIN_S, 300);
  assert.deepEqual(finishXp(1, 300), { value: "+40", note: "" });
  assert.deepEqual(finishXp(12, 3600), { value: "+40", note: "" });
  assert.deepEqual(finishXp(3, 299), { value: "0", note: "Workouts under 5 minutes earn no XP." });
  assert.deepEqual(finishXp(0, 30), { value: "0", note: "Workouts under 5 minutes earn no XP." });
  assert.deepEqual(finishXp(0, 900), { value: "0", note: "Workouts with no sets earn no XP." });
});
