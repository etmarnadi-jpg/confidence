import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFailure, call, hooks, mapFailure, sseParser } from "../src/api.ts";

const e = (code: string, message = "Msg.", extra: Record<string, unknown> = {}) => ({ code, message, ...extra });

test("401: sign in, except for the three probes", () => {
  assert.deepEqual(mapFailure(401, e("unauthorized"), "load"), { kind: "signin" });
  assert.deepEqual(mapFailure(401, e("unauthorized"), "action"), { kind: "signin" });
  assert.deepEqual(mapFailure(401, e("unauthorized"), "probe"), { kind: "signed_out" });
});

test("403: age, forbidden; no invite kind any more (Part B)", () => {
  assert.deepEqual(mapFailure(403, e("age_required"), "load"), { kind: "age" });
  // Part B: the invite gate is gone; an old 403 code is no special case (no jump to an invite step).
  assert.notEqual(mapFailure(403, e("invite_required"), "action").kind, "invite");
  assert.deepEqual(mapFailure(403, e("forbidden"), "load"), { kind: "notfound" });
  assert.deepEqual(mapFailure(403, e("forbidden", "You cannot do that."), "action"), { kind: "note", text: "You cannot do that." });
});

test("429: rate limited, daily limit, busy", () => {
  assert.deepEqual(mapFailure(429, e("rate_limited", "x", { retry_after_seconds: 37 }), "action"), { kind: "note", text: "Slow down. Try again in 37 seconds.", retryAfter: 37 });
  assert.deepEqual(mapFailure(429, e("limit_reached", "x", { metric: "scan", limit: 10 }), "action"), { kind: "limit", metric: "scan", limit: 10 });
  assert.deepEqual(mapFailure(429, e("busy"), "action"), { kind: "coach" });
});

test("503: coach tile, email_failed note", () => {
  assert.deepEqual(mapFailure(503, e("coach_offline"), "action"), { kind: "coach" });
  assert.deepEqual(mapFailure(503, e("coach_bad_output"), "action"), { kind: "coach" });
  assert.deepEqual(mapFailure(503, e("email_failed", "The email did not send — try again!"), "action"), { kind: "note", text: "The email did not send, try again." });
});

test("photo errors: the per-tool sentence for wrong_photo, else the message", () => {
  const o = { wrongPhoto: "That photo does not look like food." };
  assert.deepEqual(mapFailure(400, e("wrong_photo", "Wrong."), "action", o), { kind: "error", text: "That photo does not look like food." });
  assert.deepEqual(mapFailure(400, e("unsafe_photo", "That photo cannot be used."), "action", o), { kind: "error", text: "That photo cannot be used." });
  assert.deepEqual(mapFailure(400, e("bad_photo", "Not an image."), "action"), { kind: "error", text: "Not an image." });
  assert.deepEqual(mapFailure(413, e("photo_too_large", "Too big."), "action"), { kind: "error", text: "Too big." });
  assert.deepEqual(mapFailure(409, e("photo_limit", "24 is the most."), "action"), { kind: "error", text: "24 is the most." });
});

test("validation_failed with fields: Check lines per field", () => {
  const f = mapFailure(400, e("validation_failed", "email: Enter a valid email address.", { fields: ["email"] }), "action");
  assert.deepEqual(f, { kind: "fields", fields: { email: "Enter a valid email address." }, text: "Check: Enter a valid email address." });
});

test("BH-05: validation_failed never shows raw zod text", () => {
  const f = mapFailure(400, e("validation_failed", "content: String must contain at most 2000 character(s)", { fields: ["content"] }), "action");
  assert.deepEqual(f, { kind: "fields", fields: { content: "Keep it under 2,000 characters." }, text: "Check: Keep it under 2,000 characters." });
  const g = mapFailure(400, e("validation_failed", "target: Number must be greater than or equal to 3", { fields: ["target"] }), "action");
  assert.deepEqual(g, { kind: "fields", fields: { target: "Use 3 or more." }, text: "Check: Use 3 or more." });
  const h = mapFailure(400, e("validation_failed", "Expected object, received string"), "action");
  assert.deepEqual(h, { kind: "note", text: "Check this and try again." });
  const i = mapFailure(400, e("validation_failed", "Log at least one set before finishing."), "action");
  assert.deepEqual(i, { kind: "note", text: "Log at least one set before finishing." });
});

test("other 4xx: note on actions, Error tile on loads; 404 and 500", () => {
  assert.deepEqual(mapFailure(409, e("username_taken", "That username is taken."), "action"), { kind: "note", text: "That username is taken." });
  assert.deepEqual(mapFailure(409, e("no_freeze_left", "No freeze left this week."), "action"), { kind: "note", text: "No freeze left this week." });
  assert.deepEqual(mapFailure(404, e("not_found"), "load"), { kind: "error" });
  assert.deepEqual(mapFailure(500, e("server_error"), "load"), { kind: "error" });
  assert.deepEqual(mapFailure(0, null, "load"), { kind: "offline" });
});

function fakeFetch(answers: Array<{ status: number; body?: unknown } | "network">) {
  const seen: Array<{ url: string; init: RequestInit }> = [];
  hooks.fetch = async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    const a = answers.shift();
    if (!a || a === "network") throw new TypeError("Failed to fetch");
    return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
  };
  return seen;
}

test("call: credentials include, JSON body, the answer back", async () => {
  const seen = fakeFetch([{ status: 200, body: { ok: true } }]);
  const r = await call<{ ok: boolean }>("POST", "/api/auth/confirm-age", { body: { confirmed: true } });
  assert.deepEqual(r, { ok: true });
  assert.equal(seen[0]!.init.credentials, "include");
  assert.equal(seen[0]!.init.body, '{"confirmed":true}');
  assert.equal((seen[0]!.init.headers as Record<string, string>)["content-type"], "application/json");
});

test("call: 401 saves return_to and goes to /signin; probe does not", async () => {
  const went: string[] = [];
  const kept: Record<string, string> = {};
  hooks.go = (p) => void went.push(p);
  hooks.store = (k, v) => void (kept[k] = v);
  hooks.here = () => "/app/train?x=1";
  fakeFetch([{ status: 401, body: { error: e("unauthorized") } }]);
  await assert.rejects(call("GET", "/api/plan/today"), (err: unknown) => err instanceof ApiFailure && err.ui.kind === "signin");
  assert.deepEqual(went, ["/signin"]);
  assert.equal(kept.return_to, "/app/train?x=1");
  fakeFetch([{ status: 401, body: { error: e("unauthorized") } }]);
  await assert.rejects(call("GET", "/api/auth/me", { mode: "probe" }), (err: unknown) => err instanceof ApiFailure && err.ui.kind === "signed_out");
  assert.deepEqual(went, ["/signin"]);
});

test("call: 403 age_required → /age; no 403 ever sends anyone to an invite step (Part B)", async () => {
  const went: string[] = [];
  hooks.go = (p) => void went.push(p);
  hooks.store = () => undefined;
  fakeFetch([{ status: 403, body: { error: e("age_required") } }, { status: 403, body: { error: e("invite_required") } }]);
  await assert.rejects(call("GET", "/api/plan/today"));
  await assert.rejects(call("POST", "/api/auth/magic-link", { body: {} }));
  assert.deepEqual(went, ["/age"]);
});

test("call: busy retries 3 times after retry_after_seconds, then the Coach tile", async () => {
  const waits: number[] = [];
  const flags: boolean[] = [];
  hooks.sleep = async (ms) => void waits.push(ms);
  const busy = { status: 429, body: { error: e("busy", "Busy.", { retry_after_seconds: 10 }) } };
  const seen = fakeFetch([busy, busy, busy, busy]);
  await assert.rejects(call("POST", "/api/coach/scan/food", { body: {}, onWait: (w) => flags.push(w) }), (err: unknown) => err instanceof ApiFailure && err.ui.kind === "coach");
  assert.equal(seen.length, 4);
  assert.deepEqual(waits, [10000, 10000, 10000]);
  assert.deepEqual(flags, [true, false, true, false, true, false]);
});

test("call: busy then success", async () => {
  hooks.sleep = async () => undefined;
  fakeFetch([{ status: 429, body: { error: e("busy", "Busy.", { retry_after_seconds: 10 }) } }, { status: 200, body: { calories: 540 } }]);
  assert.deepEqual(await call("POST", "/api/coach/scan/food", { body: {} }), { calories: 540 });
});

test("call: coach_offline retries once after 5 s", async () => {
  const waits: number[] = [];
  hooks.sleep = async (ms) => void waits.push(ms);
  const off = { status: 503, body: { error: e("coach_offline") } };
  const seen = fakeFetch([off, off]);
  await assert.rejects(call("POST", "/api/coach/recipes", { body: {} }), (err: unknown) => err instanceof ApiFailure && err.ui.kind === "coach");
  assert.equal(seen.length, 2);
  assert.deepEqual(waits, [5000]);
});

test("call: network failure is the Offline tile", async () => {
  fakeFetch(["network"]);
  await assert.rejects(call("GET", "/api/xp"), (err: unknown) => err instanceof ApiFailure && err.ui.kind === "offline");
});

test("sse: events split across chunks, several per chunk, UTF-8 kept", () => {
  const feed = sseParser();
  const out = [
    ...feed('event: delta\ndata: {"text":"Hel'),
    ...feed('lo "}\n\nevent: delta\ndata: {"text":"wörld"}\n\nevent: do'),
    ...feed('ne\ndata: {"content":"Hello wörld","message_id":"m","user_message_id":"u","thread_id":"t"}\n\n'),
  ];
  assert.deepEqual(
    out.map((x) => x.event),
    ["delta", "delta", "done"],
  );
  assert.equal((out[1]!.data as { text: string }).text, "wörld");
});
