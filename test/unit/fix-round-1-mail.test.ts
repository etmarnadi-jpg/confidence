// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md), R1-2 (must), R1-11: the sign-in email caps: 80 a day for the whole app, 10 a day per connection, the Gmail script's own count; 20 wrong codes a day per address. (R1-10, the sliding 15 minutes, is in fix-round.test.ts.)
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts); the API suite
// (test/api.test.ts, "fix round 1") checks the same on the test Worker where it can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, APP_DIR, clock, count, fakeD1, liveEnv, load, req, script, signUp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("fix-round-1-mail");

test("R1-2: live-shaped Worker: 120 sends from 12 connections → 80 go out, the rest get plain words; the script's own count wins", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = liveEnv(d1);
  script.calls = 0;
  script.left = (n) => 100 - n;
  const tally: Record<string, number> = {};
  let refused: any = null;
  // R2-4: at most 4 an hour per connection, so the 12 connections take turns over 3 hours
  // (48 an hour), each still sending its 10 of the day.
  const day0 = Math.floor(Date.now() / 86_400_000) * 86_400_000;
  for (let i = 0; i < 120; i++) {
    clock.set(day0 + Math.floor(i / 48) * 3_600_000 + 60_000);
    const r = await req(m, env, "POST", "/api/auth/code", { body: { email: `stranger${i}@example.com` }, ip: `203.0.113.${i % 12}`, bypass: false });
    const k = r.status === 200 ? "200" : `${r.status} ${r.json?.error?.code} ${r.json?.error?.reason}`;
    tally[k] = (tally[k] ?? 0) + 1;
    if (r.status !== 200) refused ??= r;
    assert.equal(r.json?.code, undefined, "the live Worker never returns a code");
  }
  assert.deepEqual(tally, { "200": 80, "429 email_day_limit all": 40 });
  assert.equal(script.calls, 80, "80 emails handed to the Gmail script, not 120");
  assert.equal(m.MAIL_DAY.perDay, 80);
  assert.match(refused.json.error.message, /all the sign-in emails we can for today\. Try again tomorrow\./);
  assert.ok(Number(refused.headers.get("retry-after")) > 0 && refused.json.error.retry_after_seconds <= 86_400);

  // One connection: its 11th email of the day is refused, whatever the address.
  script.calls = 0;
  const { d1: d2, db: db2 } = fakeD1(APP_DIR);
  const env2 = liveEnv(d2);
  const one: number[] = [];
  const reasons: string[] = [];
  for (let i = 0; i < 11; i++) {
    // Spread over hours (R2-4: 4 an hour per connection) and minutes: the `auth` bucket and
    // the hourly cap are not what is tested here.
    clock.set(day0 + Math.floor(i / 4) * 3_600_000 + 60_000);
    db2.prepare("DELETE FROM rate_limits WHERE key LIKE 'auth:%'").run();
    const r = await req(m, env2, "POST", "/api/auth/code", { body: { email: `single${i}@example.com` }, ip: "198.51.100.7", bypass: false });
    one.push(r.status);
    if (r.status !== 200) reasons.push(r.json.error.reason);
  }
  assert.deepEqual(one, [...Array(10).fill(200), 429]);
  assert.deepEqual(reasons, ["connection"]);
  assert.equal(m.MAIL_DAY.perIp, 10);

  // The script says it has 20 left: nothing more goes out today.
  const { d1: d3 } = fakeD1(APP_DIR);
  const env3 = liveEnv(d3);
  script.calls = 0;
  script.left = () => 20;
  assert.equal((await req(m, env3, "POST", "/api/auth/code", { body: { email: "first@example.com" }, bypass: false })).status, 200);
  const after = await req(m, env3, "POST", "/api/auth/code", { body: { email: "second@example.com" }, bypass: false });
  assert.equal(after.status, 429);
  assert.equal(after.json.error.code, "email_day_limit");
  assert.equal(script.calls, 1);
  script.left = (n) => 100 - n;
  clock.set(null);
});

test("R1-2: the test Worker counts only sends that ask for it (x-test-mail-caps), in counters of their own", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  // Plain test sends and sends without the bypass: never counted on the test Worker (no mail leaves it).
  for (let i = 0; i < 3; i++) assert.equal((await req(m, env, "POST", "/api/auth/code", { body: { email: `t${i}@example.test` } })).status, 200);
  for (let i = 0; i < 3; i++) assert.equal((await req(m, env, "POST", "/api/auth/code", { body: { email: `n${i}@example.test` }, bypass: false })).status, 200);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM rate_limits WHERE key LIKE 'day:%'"), 0);
  const caps = { "x-test-mail-caps": "run1 2 50" };
  const st = [];
  for (let i = 0; i < 3; i++) st.push(await req(m, env, "POST", "/api/auth/code", { body: { email: `c${i}@example.test` }, headers: caps }));
  assert.deepEqual(st.map((r) => r.status), [200, 200, 429]);
  assert.equal(st[2]!.json.error.reason, "all");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM rate_limits WHERE key LIKE 'day:mail:t:run1:%'"), 1);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM rate_limits WHERE key = 'day:mail:'"), 0, "the real counter is untouched");
  // The knobs: a real request always gets the real caps; the header shape is strict.
  assert.deepEqual(m.knobsFor(false, new Headers({ "x-test-mail-caps": "x 1 1" })).mailCaps, { ns: "", perDay: 80, perIp: 10, perIpHour: 4 });
  assert.equal(m.testMailCaps("bad name 1 1"), null);
  assert.equal(m.testMailCaps("a 1"), null);
  assert.deepEqual(m.testMailCaps("ab-9 3 2"), { ns: "t:ab-9:", perDay: 3, perIp: 2, perIpHour: 4 });
  assert.deepEqual(m.testMailCaps("ab-9 3 2 1"), { ns: "t:ab-9:", perDay: 3, perIp: 2, perIpHour: 1 });
});

test("R1-2: the hourly clean-up keeps the day counters (2 days) and still clears the short windows", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  db.prepare("INSERT INTO rate_limits (key, count, window_start) VALUES ('day:mail:', 50, ?), ('day:mail:old', 5, ?), ('auth:1.2.3.4', 3, ?), ('ml2:abc:1:x', 1, ?)").run(
    iso(now - 3_600_000),
    iso(now - 3 * 86_400_000),
    iso(now - 3_600_000),
    iso(now - 3_600_000),
  );
  const r = await req(m, env, "POST", "/api/ops/cron/hourly", { body: { weekly: false }, headers: { authorization: `Bearer ${ADMIN}` } });
  assert.equal(r.status, 200, r.text);
  const left = (db.prepare("SELECT key FROM rate_limits ORDER BY key").all() as { key: string }[]).map((x) => x.key);
  assert.deepEqual(left, ["day:mail:"]);
});

test("R1-11 (as changed by R2-5): 20 wrong codes per address, across codes; then no code is checked and none is sent for an hour", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const email = "r1-guess@example.test";
  let wrongs = 0;
  let last: any = null;
  let right = "";
  for (let round = 0; round < 5 && wrongs < 20; round++) {
    const s = await req(m, env, "POST", "/api/auth/code", { body: { email } });
    assert.equal(s.status, 200, s.text);
    right = s.json.code;
    const bad = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4 && wrongs < 20; i++) {
      last = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: bad } });
      assert.equal(last.json.error.code, "code_wrong", last.text);
      wrongs++;
    }
  }
  assert.equal(wrongs, 20);
  const s = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(s.status, 429, "no new code while paused");
  assert.equal(s.json.error.code, "code_locked");
  const locked = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: right } });
  assert.equal(locked.status, 429, "even the right code is not checked after 20 wrong ones");
  assert.equal(locked.json.error.code, "code_locked");
  assert.match(locked.json.error.message, /Too many wrong codes for this address\. Try again in (an hour|\d+ minutes?)\./);
  assert.ok(Number(locked.headers.get("retry-after")) > 0);
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM users WHERE email = ?", email), 0, "no account was made");
  // Another address is not affected.
  const o = await req(m, env, "POST", "/api/auth/code", { body: { email: "r1-other@example.test" } });
  assert.equal((await req(m, env, "POST", "/api/auth/code/verify", { body: { email: "r1-other@example.test", code: o.json.code } })).status, 200);
  assert.equal(m.WRONG_CODES.max, 20);
});
