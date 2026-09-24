// Fix round, 24 Sep 2026 (FIX-SPEC-2026-09-24): the front-end rules that can be
// checked without a browser. Each test names its BH / MW finding. The rest are in
// e2e/fix-round.spec.ts (run against the test Worker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { hooks, rateWaitUntil, call } from "../src/api.ts";
import { DEV_SWITCHES, forcedState, isMock, readSwitches } from "../src/data/mode.ts";
import { startWorkout } from "../src/data/workout.ts";
import { startFocus } from "../src/data/focus.ts";
import { addFriendWith, addNote } from "../src/data/friends.ts";
import { syncZone } from "../src/data/profile.ts";
import { zoneToday } from "../src/data/ranks.ts";
import { cmToFtIn, ftInToCm, heightCheck, weightCheck } from "../src/quiz.ts";
import { macroPct } from "../src/lib/macros.ts";
import { photoTypeOk, PHOTO_NOTE } from "../src/lib/photo-types.ts";
import { waitMs } from "../src/lib/wait.ts";
import { listen } from "../src/lib/speech.ts";
import { marketing } from "../src/content.ts";
import type { FullProfile } from "../src/data/types.ts";

type Answer = { status: number; body?: unknown };
/** A fake API: answers by "METHOD path" (path without the query string), records every call. */
function fakeApi(routes: Record<string, Answer | (() => Answer)>) {
  const seen: string[] = [];
  hooks.fetch = async (url: string, init: RequestInit) => {
    const key = `${init.method ?? "GET"} ${url.split("?")[0]}`;
    seen.push(key);
    const a = routes[key];
    const ans = typeof a === "function" ? a() : a;
    if (!ans) return new Response(JSON.stringify({ error: { code: "not_found", message: "No such route." } }), { status: 404 });
    return new Response(ans.body === undefined ? null : JSON.stringify(ans.body), { status: ans.status, headers: { "content-type": "application/json" } });
  };
  hooks.go = () => undefined;
  hooks.store = () => undefined;
  hooks.sleep = async () => undefined;
  return seen;
}

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const common: Record<string, Answer> = {
  "GET /api/exercises": { status: 200, body: { items: [], muscles: [], equipment: [], total: 0 } },
  "GET /api/workouts/stats": { status: 200, body: { bests: [], weekly_volume: [], by_muscle: {} } },
  "GET /api/profile": { status: 200, body: { profile: { units: "metric", muted: false, timezone: zone } } },
};
const openW = { id: "w9", routine_id: null, date: "2026-09-24", started_at: "2026-09-24T07:00:00.000Z", ended_at: null, status: "open" };

test("BH-04 (8.34): outside the test build, ?mock= and ?state= do nothing", () => {
  assert.equal(DEV_SWITCHES, false);
  readSwitches("?mock=1");
  assert.equal(isMock("?mock=1"), false);
  assert.equal(forcedState("?state=empty"), null);
});

test("BH-03: a finished or deleted workout reached from history → over, and nothing is posted", async () => {
  let seen = fakeApi({ ...common, "GET /api/workouts/w1": { status: 200, body: { workout: { ...openW, id: "w1", ended_at: "2026-09-24T08:00:00.000Z" }, sets: [] } } });
  assert.deepEqual(await startWorkout({ workout: "w1" }, new AbortController().signal), { over: true });
  assert.ok(!seen.some((s) => s.startsWith("POST")), seen.join());
  seen = fakeApi({ ...common, "GET /api/workouts/w2": { status: 404, body: { error: { code: "not_found", message: "No such workout." } } } });
  assert.deepEqual(await startWorkout({ workout: "w2" }, new AbortController().signal), { over: true });
  assert.ok(!seen.some((s) => s.startsWith("POST")), seen.join());
});

test("BH-03: a routine asked for while another workout is open → blocked (Open it); an empty session carries on with it", async () => {
  const conflict = { status: 409, body: { error: { code: "conflict", message: "A workout is already open.", workout_id: "w9" } } };
  fakeApi({ ...common, "POST /api/workouts": conflict });
  assert.deepEqual(await startWorkout({ routine: "r1" }, new AbortController().signal), { blocked: "w9" });
  fakeApi({ ...common, "POST /api/workouts": conflict, "GET /api/workouts/w9": { status: 200, body: { workout: openW, sets: [] } } });
  const r = await startWorkout({}, new AbortController().signal);
  assert.ok("workout" in r && r.workout.id === "w9");
});

test("BH-07: a focus page reached from history never starts a session", async () => {
  let seen = fakeApi({ "GET /api/focus/journey": { status: 200, body: { today_exercises: 0, goal: 6 } }, "GET /api/focus/sessions": { status: 200, body: { items: [{ id: "f1", status: "done" }] } } });
  assert.equal(await startFocus(25, new AbortController().signal, true), null);
  assert.ok(!seen.includes("POST /api/focus/sessions"), seen.join());
  seen = fakeApi({ "GET /api/focus/journey": { status: 200, body: { today_exercises: 0, goal: 6 } }, "GET /api/focus/sessions": { status: 200, body: { items: [{ id: "f2", status: "running" }] } } });
  const s = await startFocus(25, new AbortController().signal, true);
  assert.equal(s?.session.id, "f2");
  assert.ok(!seen.includes("POST /api/focus/sessions"), seen.join());
  seen = fakeApi({ "GET /api/focus/journey": { status: 200, body: {} }, "POST /api/focus/sessions": { status: 201, body: { session: { id: "f3", status: "running" } } } });
  assert.equal((await startFocus(25, new AbortController().signal, false))?.session.id, "f3");
});

test("BH-09, MW-2: imperial height in feet and inches, cm on the wire, Check lines out of range", () => {
  assert.equal(ftInToCm(5, 10), 178);
  assert.deepEqual(cmToFtIn(178), { ft: 5, inch: 10 });
  assert.deepEqual(cmToFtIn(ftInToCm(6, 0)), { ft: 6, inch: 0 });
  assert.equal(heightCheck("imperial", "", "5", "10"), null);
  assert.equal(heightCheck("imperial", "", "9", "0"), "Enter a height between 1 ft 8 in and 8 ft 6 in.");
  assert.equal(heightCheck("imperial", "", "5", "12"), "Enter inches from 0 to 11.");
  assert.equal(heightCheck("metric", "70"), null);
  assert.equal(heightCheck("metric", "300"), "Enter a height between 50 and 260 cm.");
  assert.equal(heightCheck("metric", ""), null);
  assert.equal(weightCheck("imperial", "30"), "Enter a weight between 45 and 880 lb.");
  assert.equal(weightCheck("imperial", "180"), null);
  assert.equal(weightCheck("metric", "500"), "Enter a weight between 20 and 400 kg.");
});

test("BH-14: a sign-up code in the Friends Add field adds no one, and says so", async () => {
  const r = await addFriendWith("TEST-OPEN", async <T>() => ({ redeemed: true, friend: null }) as T);
  assert.deepEqual(r, { kind: "signup", username: null });
  assert.equal(addNote(r), "That code is for signing up, not for adding a friend.");
});

test("BH-16: a 429 rate_limited starts the shared wait (N seconds); busy is not a wait", async () => {
  fakeApi({ "POST /api/friends/request": { status: 429, body: { error: { code: "rate_limited", message: "Too many requests.", retry_after_seconds: 30 } } } });
  const t0 = Date.now();
  await assert.rejects(call("POST", "/api/friends/request", { body: { username: "leo" } }));
  assert.ok(rateWaitUntil() >= t0 + 29_000 && rateWaitUntil() <= Date.now() + 31_000, String(rateWaitUntil() - t0));
  assert.equal(waitMs({ kind: "note", text: "Slow down.", retryAfter: 12 }), 12_000);
  assert.equal(waitMs({ kind: "coach" }), 0);
});

test("BH-17, BH-18: recognition that stops by itself starts again and keeps the words; a failure hands them over", async () => {
  const made: FakeRec[] = [];
  class FakeRec {
    lang = "";
    continuous = false;
    interimResults = false;
    starts = 0;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() {
      made.push(this);
    }
    start() {
      this.starts++;
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {}
    say(text: string, isFinal: boolean) {
      const r = Object.assign([{ transcript: text }], { isFinal });
      this.onresult?.({ resultIndex: 0, results: [r] });
    }
  }
  (globalThis as { window?: unknown }).window = { SpeechRecognition: FakeRec };
  const g = globalThis as { cancelAnimationFrame?: (n: number) => void };
  g.cancelAnimationFrame ??= () => undefined;
  try {
    const texts: string[] = [];
    const l = listen({ onText: (t) => texts.push(t), onProblem: () => assert.fail("no problem expected") });
    const rec = made[0]!;
    rec.say("I went to", false);
    rec.onend?.(); // the phone ended it after a pause
    assert.equal(rec.starts, 2, "started again");
    rec.say("the market", true);
    assert.equal(await l.stop(), "I went to the market");
    assert.equal(rec.starts, 2, "Stop does not start it again");

    let handed = "";
    listen({ onText: () => undefined, onProblem: (_p, words) => (handed = words) });
    const rec2 = made[1]!;
    rec2.say("hello there", true);
    rec2.onerror?.({ error: "network" });
    assert.equal(handed, "hello there");
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

test("BH-19: the picker takes JPG, PNG and WebP", () => {
  assert.ok(photoTypeOk("image/jpeg") && photoTypeOk("image/png") && photoTypeOk("image/webp"));
  assert.ok(!photoTypeOk("image/heic") && !photoTypeOk("image/gif") && !photoTypeOk(""));
  assert.equal(PHOTO_NOTE, "Pick a JPG, PNG or WebP photo.");
});

test("BH-21 (8.35): the browser's time zone is sent once when it differs from the profile's", async () => {
  const sent: string[] = [];
  const patch = async (tz: string) => {
    sent.push(tz);
    return { profile: { timezone: tz } as FullProfile };
  };
  const p = { timezone: "UTC" } as FullProfile;
  await syncZone(p, "America/Los_Angeles", patch);
  assert.deepEqual(sent, ["America/Los_Angeles"]);
  assert.equal(p.timezone, "America/Los_Angeles");
  assert.equal(syncZone(p, "America/Los_Angeles", patch), null);
  assert.equal(syncZone(p, null, patch), null);
  assert.equal(sent.length, 1);
});

test("BH-27: Ranks' today is the profile zone's day, as the server counts it", () => {
  const at = new Date("2026-09-24T05:30:00Z");
  assert.equal(zoneToday("America/Los_Angeles", at), "2026-09-23");
  assert.equal(zoneToday("Asia/Tokyo", at), "2026-09-24");
});

test("BH-38, MW-4: the home page label shows today's date from the browser", () => {
  assert.equal(marketing.dateLine(new Date(2026, 8, 24, 12)), "Thu 24 Sep · Day 23 of 66");
  assert.equal(marketing.dateLine(new Date(2026, 0, 3, 12)), "Sat 3 Jan · Day 23 of 66");
});

test("MW-1: the macro split is by calories (P and C x4, F x9)", () => {
  assert.deepEqual(macroPct(20, 70, 20), [15, 52, 33]);
  assert.deepEqual(macroPct(0, 0, 0), [0, 0, 0]);
  const p = macroPct(32, 58, 18);
  assert.ok(Math.abs(p[0] + p[1] + p[2] - 100) <= 1, p.join());
});
