// Fix round, 24 Sep 2026 (FIX-SPEC-2026-09-24, FULL-BUILD-SPEC 8.33): the backend rules
// that can be checked without the Worker. The rest are API suite checks (section
// "fix round" in test/api.test.ts). Each test names its BH finding.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { rebuildStreak, EMPTY_STREAK, type StreakState } from "../../src/lib/xp.ts";
import { APP_DIR } from "../../ops/route-table.ts";
import { fakeD1 } from "./fake-d1.ts";

// The modules that import without file extensions (Worker style) are bundled first.
const outfile = join(APP_DIR, "log", "fix-round.bundle.mjs");
await build({
  stdin: {
    contents: `export { takeToken, takeEmailLink, API_PER_USER, EMAIL_LINKS, LIMITS } from "./src/lib/ratelimit.ts";
      export { questRef, DAILY_XP_CAPS } from "./src/lib/progress.ts";
      export { assetOr404 } from "./src/index.ts";
      export { BREAK_MIN_FOCUS_S, BREATHING_PER_DAY } from "./src/routes/focus.ts";
      export { WORKOUT_MIN_MS } from "./src/routes/workouts.ts";
      export { isReadOnly, withReadRetry } from "./src/lib/db.ts";`,
    resolveDir: APP_DIR,
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
  logLevel: "error",
});
const m = await import(pathToFileURL(outfile).href + `?t=${Date.now()}`);

const s = (p: Partial<StreakState>): StreakState => ({ ...EMPTY_STREAK, ...p });

test("BH-13: ticking an earlier day rebuilds the streak from the done days and freezes", () => {
  // Active Mon, nothing Tue, active Wed (streak 1). Tuesday ticked late → 3.
  const before = s({ current: 1, longest: 1, last_active_date: "2026-09-23" });
  assert.deepEqual(rebuildStreak(before, ["2026-09-21", "2026-09-23", "2026-09-22"]), { ...before, current: 3, longest: 3, last_active_date: "2026-09-23" });
  // Order does not matter: the same days give the same streak.
  assert.equal(rebuildStreak(before, ["2026-09-22", "2026-09-21", "2026-09-23"]).current, 3);
  // The 22nd missing keeps the run at 1; with it (a done day or a freeze day) the run is 4.
  assert.equal(rebuildStreak(before, ["2026-09-20", "2026-09-21", "2026-09-23"]).current, 1);
  assert.equal(rebuildStreak(before, ["2026-09-20", "2026-09-21", "2026-09-22", "2026-09-23"]).current, 4);
  // A gap still breaks it; the longest run is kept, never lowered.
  const long = s({ current: 2, longest: 9, last_active_date: "2026-09-23" });
  const r = rebuildStreak(long, ["2026-09-18", "2026-09-22", "2026-09-23"]);
  assert.equal(r.current, 2);
  assert.equal(r.longest, 9);
  // Nothing on record: unchanged.
  assert.deepEqual(rebuildStreak(EMPTY_STREAK, []), EMPTY_STREAK);
});

test("BH-01 (8.33): a custom quest's XP ref is one per week and metric; a library quest's is its row", () => {
  assert.equal(m.questRef({ id: "Q1", custom_title: "Three tasks", metric: "tasks" }, "2026-09-21"), "custom:2026-09-21:tasks");
  assert.equal(m.questRef({ id: "Q2", custom_title: "Other title", metric: "tasks" }, "2026-09-21"), "custom:2026-09-21:tasks");
  assert.equal(m.questRef({ id: "Q3", custom_title: null, metric: "tasks" }, "2026-09-21"), "Q3");
});

test("BH-06 (8.33): the caps and minimum times", () => {
  assert.deepEqual({ ...m.DAILY_XP_CAPS }, { task: 5, workout: 2, breathing: 3 });
  assert.equal(m.BREATHING_PER_DAY, 3);
  assert.equal(m.BREAK_MIN_FOCUS_S, 300);
  assert.equal(m.WORKOUT_MIN_MS, 300_000);
});

test("BH-40: the in-memory bucket takes a size: 240 a minute per user, 120 per IP", () => {
  assert.equal(m.API_PER_USER, 240);
  assert.equal(m.LIMITS.api, 120);
  const t0 = 1_000_000;
  let ok = 0;
  for (let i = 0; i < 260; i++) if (m.takeToken("u:TEST", t0, 240).ok) ok++;
  assert.equal(ok, 240);
  ok = 0;
  for (let i = 0; i < 130; i++) if (m.takeToken("198.51.100.7", t0, 120).ok) ok++;
  assert.equal(ok, 120);
  // Refills at the bucket's own rate: 4 a second for 240/min.
  assert.equal(m.takeToken("u:TEST", t0 + 1000, 240).ok, true);
});

test("BH-12 / R1-10: 3 sign-in emails per address in ANY 15 minutes (sliding, not fixed windows)", async () => {
  // Fix round 1 (R1-10): this test used to allow a 4th email 13 minutes after 3 (a new fixed
  // window), which locked in 6 emails in 22 seconds across a window edge.
  const { d1 } = fakeD1(APP_DIR);
  const at = (s: string) => Date.parse(`2026-09-24T${s}Z`);
  const got = [];
  for (const t of ["10:14:47", "10:14:50", "10:14:53", "10:14:57", "10:15:03", "10:15:12"]) got.push(await m.takeEmailLink(d1, "abc", at(t)));
  assert.deepEqual(got.map((g) => g.ok), [true, true, true, false, false, false], "3 before the old :15 edge, none after it");
  assert.equal(got[3].retryAfter, 15 * 60 - 10, "until the first of the three is 15 minutes old");
  assert.equal(got[5].retryAfter, 15 * 60 - 25);
  assert.equal((await m.takeEmailLink(d1, "other", at("10:14:57"))).ok, true, "another address has its own three");
  assert.equal((await m.takeEmailLink(d1, "ab", at("10:14:58"))).ok, true, "a hash that is a prefix of another is its own address");
  assert.equal((await m.takeEmailLink(d1, "abc", at("10:29:46"))).ok, false, "14:59 after the first: still 3 in the window");
  assert.equal((await m.takeEmailLink(d1, "abc", at("10:29:48"))).ok, true, "15 minutes after the first: one more");
  assert.equal((await m.takeEmailLink(d1, "abc", at("10:29:49"))).ok, false);
  assert.equal(m.EMAIL_LINKS.max, 3);
});

test("BH-34: a missing file under /assets/ is a 404, not the page", async () => {
  const env = (res: Response) => ({ ASSETS: { fetch: async () => res } });
  const req = new Request("https://x.test/assets/nope.js");
  let r = await m.assetOr404(req, env(new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })));
  assert.equal(r.status, 404);
  assert.ok(!(r.headers.get("content-type") ?? "").startsWith("text/html"));
  r = await m.assetOr404(req, env(new Response("x", { status: 404 })));
  assert.equal(r.status, 404);
  r = await m.assetOr404(req, env(new Response("export{}", { status: 200, headers: { "content-type": "text/javascript" } })));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "export{}");
});

test("D1 internal errors (seen in the fix round's suite runs): a read is tried again, a write never", async () => {
  assert.equal(m.isReadOnly("SELECT id FROM users WHERE id = ?"), true);
  assert.equal(m.isReadOnly("  with x as (select 1) select * from x"), true);
  assert.equal(m.isReadOnly("UPDATE users SET x = 1 RETURNING id"), false);
  assert.equal(m.isReadOnly("INSERT INTO t SELECT 1"), false);
  const ctr = { n: 0 };
  let tries = 0;
  const flaky = async () => {
    if (++tries < 3) throw new Error("D1_ERROR: internal error; reference = x");
    return "ok";
  };
  assert.equal(await m.withReadRetry(true, ctr, flaky, [1, 1]), "ok");
  assert.equal(tries, 3);
  assert.equal(ctr.n, 2);
  tries = 0;
  await assert.rejects(m.withReadRetry(false, ctr, flaky, [1, 1]), /internal error/);
  assert.equal(tries, 1, "a write is not repeated");
  tries = 0;
  await assert.rejects(m.withReadRetry(true, ctr, async () => { tries++; throw new Error("no such table: x"); }, [1, 1]), /no such table/);
  assert.equal(tries, 1, "other errors are not retried");
});
