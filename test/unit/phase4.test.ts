// Phase 4 unit tests: the focus finish rule (§4.10), workout totals and PR flags
// (§4.9), the signed progress-photo link (§4.9, 1 h), local-midnight maths for
// the stats weeks (§4.13), and the 200-exercise seed (§1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { addVisible, focusOutcome, heartbeatDelta, visiblePct } from "../../src/lib/focus-rule.ts";
import { beats, prSets, previousBests, totals } from "../../src/lib/workout-math.ts";
import { checkPhotoLink, LINK_TTL_S, signPhotoLink } from "../../src/lib/signed.ts";
import { localMidnightUtc, tzOffsetMinutes } from "../../src/lib/dates.ts";

const APP = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("focus: heartbeat counts the gap since the last one, at most 60 s", () => {
  assert.equal(heartbeatDelta(0, 30_000), 30);
  assert.equal(heartbeatDelta(0, 600_000), 60);
  assert.equal(heartbeatDelta(10_000, 5_000), 0);
  assert.equal(addVisible(100, 30, true, 1000), 130);
  assert.equal(addVisible(100, 30, false, 1000), 100);
  assert.equal(addVisible(100, 30, true, 110), 110, "never more than elapsed");
});

test("focus: finish rule = visible ≥ 90 % and elapsed ≥ length − 60 s", () => {
  const L = 25;
  assert.deepEqual(focusOutcome(L, 1500, 1500), { status: "done", visible_pct: 100, reason: null });
  assert.equal(focusOutcome(L, 1440, 1440).status, "done", "exactly length − 60 s");
  assert.equal(focusOutcome(L, 1439, 1439).status, "failed", "one second short");
  assert.equal(focusOutcome(L, 1439, 1439).reason, "too_short");
  assert.equal(focusOutcome(L, 1500, 1350).status, "done", "exactly 90 %");
  assert.equal(focusOutcome(L, 1500, 1349).status, "failed", "89.9 % rounds down");
  assert.equal(focusOutcome(L, 1500, 1349).reason, "not_visible");
  assert.equal(focusOutcome(L, 1500, 1200).visible_pct, 80);
  // Long overrun: the share is of the length, capped at 100.
  assert.equal(visiblePct(L, 4000, 1500), 100);
  assert.equal(visiblePct(50, 0, 0), 0);
  assert.equal(focusOutcome(90, 90 * 60, 90 * 54).status, "done");
});

test("workout: totals and PR flags", () => {
  const sets = [
    { id: "a", exercise_key: "barbell_bench_press", reps: 8, weight_kg: 60, seconds: null },
    { id: "b", exercise_key: "barbell_bench_press", reps: 8, weight_kg: 65, seconds: null },
    { id: "c", exercise_key: "push_up", reps: 15, weight_kg: 0, seconds: null },
  ];
  assert.deepEqual(totals(sets), { volume_kg: 1000, sets: 3, exercises: 2 });
  assert.equal(prSets(sets, new Map()).length, 0, "first time is not a PR");
  const prev = previousBests([
    { exercise_key: "barbell_bench_press", reps: 10, weight_kg: 62.5, seconds: null },
    { exercise_key: "barbell_bench_press", reps: 5, weight_kg: 60, seconds: null },
    { exercise_key: "push_up", reps: 15, weight_kg: 0, seconds: null },
  ]);
  assert.deepEqual(prev.get("barbell_bench_press"), { weight_kg: 62.5, reps: 10, seconds: 0 });
  const prs = prSets(sets, prev);
  assert.deepEqual(prs.map((p) => p.set.id), ["b"], "65 kg beats 62.5 kg; 15 push-ups ties 15");
  assert.equal(beats({ weight_kg: 0, reps: 16, seconds: 0 }, { weight_kg: 0, reps: 15, seconds: 0 }), true);
  assert.equal(beats({ weight_kg: 0, reps: 0, seconds: 61 }, { weight_kg: 0, reps: 0, seconds: 60 }), true);
  assert.equal(beats({ weight_kg: 60, reps: 12, seconds: 0 }, { weight_kg: 62.5, reps: 1, seconds: 0 }), false);
});

test("signed photo link: valid for 1 h, expired and tampered links refused", async () => {
  const secret = "unit-test-secret-not-a-real-one";
  const now = Date.UTC(2026, 8, 22, 12, 0, 0);
  const link = await signPhotoLink(secret, "PHOTO1", now);
  assert.equal(link.exp, now / 1000 + LINK_TTL_S);
  const u = new URL(link.url, "https://x.invalid");
  const exp = u.searchParams.get("exp") ?? undefined;
  const sig = u.searchParams.get("sig") ?? undefined;
  assert.equal(await checkPhotoLink(secret, "PHOTO1", exp, sig, now), "ok");
  assert.equal(await checkPhotoLink(secret, "PHOTO1", exp, sig, now + 3599_000), "ok");
  assert.equal(await checkPhotoLink(secret, "PHOTO1", exp, sig, now + 3601_000), "expired");
  assert.equal(await checkPhotoLink(secret, "PHOTO2", exp, sig, now), "bad", "another photo");
  assert.equal(await checkPhotoLink(secret, "PHOTO1", String(Number(exp) + 3600), sig, now), "bad", "stretched expiry");
  const flipped = sig!.slice(0, -1) + (sig!.endsWith("0") ? "1" : "0");
  assert.equal(await checkPhotoLink(secret, "PHOTO1", exp, flipped, now), "bad", "one hex digit changed");
  assert.equal(await checkPhotoLink("other-secret", "PHOTO1", exp, sig, now), "bad");
  assert.equal(await checkPhotoLink(secret, "PHOTO1", undefined, sig, now), "bad");
});

test("stats weeks: local midnight in UTC", () => {
  assert.equal(tzOffsetMinutes("America/Los_Angeles", new Date("2026-09-21T12:00:00Z")), -420);
  assert.equal(localMidnightUtc("America/Los_Angeles", "2026-09-21"), "2026-09-21T07:00:00.000Z");
  assert.equal(localMidnightUtc("America/Los_Angeles", "2026-12-21"), "2026-12-21T08:00:00.000Z");
  assert.equal(localMidnightUtc("Europe/London", "2026-09-21"), "2026-09-20T23:00:00.000Z");
  assert.equal(localMidnightUtc("UTC", "2026-09-21"), "2026-09-21T00:00:00.000Z");
  assert.equal(localMidnightUtc("Asia/Kolkata", "2026-09-21"), "2026-09-20T18:30:00.000Z");
  // DST change day in LA (8 Mar 2026 at 02:00): midnight is still UTC−8.
  assert.equal(localMidnightUtc("America/Los_Angeles", "2026-03-08"), "2026-03-08T08:00:00.000Z");
});

test("seed: 200 exercises, unique keys, valid fields, loaded by a migration", () => {
  const ex = JSON.parse(readFileSync(join(APP, "src/seed/exercises.json"), "utf8"));
  assert.equal(ex.length, 200);
  assert.equal(new Set(ex.map((e: any) => e.key)).size, 200);
  const eq = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band"];
  for (const e of ex) {
    assert.ok(eq.includes(e.equipment), e.key);
    assert.ok(["reps", "time", "distance"].includes(e.kind), e.key);
    assert.equal(e.bodyweight, e.equipment === "bodyweight" ? 1 : 0, e.key);
    assert.ok(Array.isArray(e.secondary_muscles), e.key);
  }
  for (const k of eq) assert.ok(ex.some((e: any) => e.equipment === k), `some ${k} exercise`);
  const sql = readFileSync(join(APP, "migrations/0008_exercises.sql"), "utf8");
  assert.equal(sql.split("\n").filter((l) => l.startsWith("INSERT OR REPLACE INTO exercises")).length, 200);
});
