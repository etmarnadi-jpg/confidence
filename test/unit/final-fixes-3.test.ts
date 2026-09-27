// Final fixes part 3 (27 Sep 2026, BUGHUNT-2026-09-27-round-2.md):
// - R2-4: at most 4 sign-in emails an hour from one connection (an IPv4 address, or an IPv6
//   /64 block), on top of 10 a day per connection and 80 a day for the whole app, so a
//   small group of connections cannot spend the day's 80 in one go.
// - R2-5: after 20 wrong codes for an address, a pause of 1 hour (not the rest of the day):
//   no code is checked and no code is emailed while paused, the answer says when to try
//   again, and after the pause the count starts clean.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts), with a fake clock.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { APP_DIR, clock, count, fakeD1, liveEnv, load, req, script, testEnv } from "./fix-round-1-harness.ts";

const m = await load("final-fixes-3");
const HOUR = 3_600_000;
const DAY = 86_400_000;
const day0 = Math.floor(Date.now() / 86_400_000) * 86_400_000;

test("R2-4: one connection gets 4 sign-in emails an hour; the 5th says when to try again and spends nothing", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = liveEnv(d1);
  script.calls = 0;
  clock.set(day0 + 3 * HOUR + 17 * 60_000); // 03:17 UTC
  const st: any[] = [];
  for (let i = 0; i < 5; i++) st.push(await req(m, env, "POST", "/api/auth/code", { body: { email: `hour${i}@example.com` }, ip: "198.51.100.20", bypass: false }));
  assert.deepEqual(st.map((r) => r.status), [200, 200, 200, 200, 429]);
  const r = st[4];
  assert.equal(r.json.error.code, "email_day_limit");
  assert.equal(r.json.error.reason, "connection_hour");
  assert.equal(r.json.error.message, "Too many sign-in emails from this connection this hour. Try again in 43 minutes.");
  assert.equal(r.headers.get("retry-after"), String(43 * 60));
  assert.equal(script.calls, 4, "the 5th was not emailed");
  // The refused send spent none of the connection's day or the app's day.
  assert.equal(count(db, "SELECT count AS n FROM rate_limits WHERE key = 'day:mailip:198.51.100.20'"), 4);
  assert.equal(count(db, "SELECT count AS n FROM rate_limits WHERE key = 'day:mail:'"), 4);
  // The next clock hour: it may send again.
  clock.set(day0 + 4 * HOUR + 1_000);
  assert.equal((await req(m, env, "POST", "/api/auth/code", { body: { email: "hour9@example.com" }, ip: "198.51.100.20", bypass: false })).status, 200);
  assert.equal(m.MAIL_DAY.perIpHour, 4);
  assert.equal(m.MAIL_DAY.perDay, 80, "the whole app's 80 a day stays");
  clock.set(null);
});

test("R2-4: 8 connections flooding for an hour send 32 at most, and everyone else still gets a code", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = liveEnv(d1);
  script.calls = 0;
  clock.set(day0 + 9 * HOUR);
  const tally: Record<string, number> = {};
  for (let i = 0; i < 80; i++) {
    // Spread over the hour (the `auth` bucket, 10 a minute per IP, is not what is tested).
    clock.set(day0 + 9 * HOUR + i * 40_000);
    const r = await req(m, env, "POST", "/api/auth/code", { body: { email: `flood${i}@example.com` }, ip: `192.0.2.${i % 8}`, bypass: false });
    const k = r.status === 200 ? "200" : `${r.status} ${r.json?.error?.reason}`;
    tally[k] = (tally[k] ?? 0) + 1;
  }
  assert.deepEqual(tally, { "200": 32, "429 connection_hour": 48 });
  assert.equal(script.calls, 32);
  const other = await req(m, env, "POST", "/api/auth/code", { body: { email: "real.person@example.com" }, ip: "203.0.113.99", bypass: false });
  assert.equal(other.status, 200, "48 of the day's 80 are left for everyone else");
  clock.set(null);
});

test("R2-4: an IPv6 /64 is one connection (a phone cannot pick a new address for each send)", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = liveEnv(d1);
  clock.set(day0 + 12 * HOUR);
  const st: number[] = [];
  for (let i = 0; i < 5; i++) st.push((await req(m, env, "POST", "/api/auth/code", { body: { email: `v6-${i}@example.com` }, ip: `2001:db8:aa:bb::${(i + 1).toString(16)}:${i}`, bypass: false })).status);
  assert.deepEqual(st, [200, 200, 200, 200, 429]);
  assert.equal((await req(m, env, "POST", "/api/auth/code", { body: { email: "v6-other@example.com" }, ip: "2001:db8:aa:bc::1", bypass: false })).status, 200, "another /64 is another connection");
  clock.set(null);
  assert.equal(m.connectionOf("2001:DB8:aa:bb:1:2:3:4"), "2001:db8:aa:bb::/64");
  assert.equal(m.connectionOf("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(m.connectionOf("2001:0db8:00aa:00bb::"), "2001:db8:aa:bb::/64");
  assert.equal(m.connectionOf("::1"), "0:0:0:0::/64");
  assert.equal(m.connectionOf("::ffff:198.51.100.7"), "198.51.100.7");
  assert.equal(m.connectionOf("198.51.100.7"), "198.51.100.7");
  assert.equal(m.connectionOf("unknown"), "unknown");
  // The test caps header takes an optional 4th number, the hourly cap.
  assert.deepEqual(m.testMailCaps("r 5 5 2"), { ns: "t:r:", perDay: 5, perIp: 5, perIpHour: 2 });
});

/** 20 wrong codes for `email` on the test Worker: 5 codes, 4 wrong tries each. Returns the last code (still good). */
async function twentyWrong(env: unknown, email: string): Promise<string> {
  let right = "";
  for (let round = 0; round < 5; round++) {
    const s = await req(m, env, "POST", "/api/auth/code", { body: { email } });
    assert.equal(s.status, 200, s.text);
    right = s.json.code;
    const bad = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) {
      const v = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: bad } });
      assert.equal(v.json.error.code, "code_wrong", v.text);
    }
  }
  return right;
}

test("R2-5: 20 wrong codes pause the address for 1 hour: nothing checked, nothing emailed, the answer says when", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const live = liveEnv(d1); // the same D1 and secret: the live Worker's view of the same address
  const email = "r2-5@example.com";
  const t0 = day0 + 22 * HOUR + 30 * 60_000; // 22:30 UTC: before R2-5 the lock ran to 00:00
  clock.set(t0);
  const right = await twentyWrong(env, email);

  // Paused: the right code is refused, and no new code is emailed.
  const v = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: right } });
  assert.equal(v.status, 429);
  assert.equal(v.json.error.code, "code_locked");
  assert.equal(v.json.error.message, "Too many wrong codes for this address. Try again in an hour.");
  assert.equal(v.headers.get("retry-after"), "3600");
  script.calls = 0;
  clock.set(t0 + 17 * 60_000);
  const s = await req(m, live, "POST", "/api/auth/code", { body: { email }, bypass: false });
  assert.equal(s.status, 429);
  assert.equal(s.json.error.code, "code_locked");
  assert.equal(s.json.error.reason, "wrong_codes");
  assert.equal(s.json.error.message, "Too many wrong codes for this address. Try again in 43 minutes.");
  assert.equal(s.headers.get("retry-after"), String(43 * 60));
  assert.equal(script.calls, 0, "no email is sent while the address is paused");
  assert.equal(count(db, "SELECT COUNT(*) AS n FROM rate_limits WHERE key LIKE 'ml2:%' OR key LIKE 'day:mail%'"), 0, "and no allowance is spent");
  const t = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(t.status, 429, "the test Worker is paused the same way");
  assert.equal(t.json.code, undefined);
  // Another address is not affected.
  const o = await req(m, env, "POST", "/api/auth/code", { body: { email: "r2-5-other@example.com" } });
  assert.equal((await req(m, env, "POST", "/api/auth/code/verify", { body: { email: "r2-5-other@example.com", code: o.json.code } })).status, 200);

  // The hour is over (at 23:30, not at 00:00): the first code after the pause works.
  clock.set(t0 + HOUR + 1_000);
  const after = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(after.status, 200, after.text);
  const ok = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: after.json.code } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(m.WRONG_CODES.max, 20);
  assert.equal(m.WRONG_CODES.pauseMs, HOUR);
  clock.set(null);
});

test("R2-5: after the pause the count starts clean: 19 more wrong codes do not pause, the 20th does", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const email = "r2-5-again@example.com";
  const t0 = day0 + 2 * HOUR;
  clock.set(t0);
  await twentyWrong(env, email);
  clock.set(t0 + HOUR + 1_000);
  const s = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(s.status, 200);
  const bad = s.json.code === "000000" ? "111111" : "000000";
  const first = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: bad } });
  assert.equal(first.json.error.code, "code_wrong");
  assert.equal(first.json.error.tries_left, 4, "the new code has all its tries");
  assert.equal(count(db, "SELECT count AS n FROM rate_limits WHERE key LIKE 'day:wrong:%'"), 1, "the count began again at 1");
  // 18 more wrong (19 since the pause): still not paused.
  let wrongs = 1;
  let code = s.json.code as string;
  let tries = 1;
  while (wrongs < 19) {
    if (tries === 4) {
      const n = await req(m, env, "POST", "/api/auth/code", { body: { email } });
      assert.equal(n.status, 200, n.text);
      code = n.json.code;
      tries = 0;
    }
    const v = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: code === "000000" ? "111111" : "000000" } });
    assert.equal(v.json.error.code, "code_wrong", v.text);
    wrongs++;
    tries++;
  }
  const n = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(n.status, 200, "19 wrong since the pause: not paused");
  const v20 = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: n.json.code === "000000" ? "111111" : "000000" } });
  assert.equal(v20.json.error.code, "code_wrong");
  const p = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: n.json.code } });
  assert.equal(p.json.error.code, "code_locked", "the 20th since the pause pauses it again");
  clock.set(null);
});

test("R2-5: wrong codes older than 24 hours are forgotten; an old whole-day row pauses for an hour at most", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const email = "r2-5-slow@example.com";
  const t0 = day0 + 5 * HOUR;
  clock.set(t0);
  // 19 wrong codes, then a day passes.
  for (let round = 0; round < 5; round++) {
    const s = await req(m, env, "POST", "/api/auth/code", { body: { email } });
    for (let i = 0; i < 4 && round * 4 + i < 19; i++) {
      await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: s.json.code === "000000" ? "111111" : "000000" } });
    }
  }
  assert.equal(count(db, "SELECT count AS n FROM rate_limits WHERE key LIKE 'day:wrong:%'"), 19);
  clock.set(t0 + 25 * HOUR);
  const s = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  const v = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: s.json.code === "000000" ? "111111" : "000000" } });
  assert.equal(v.json.error.code, "code_wrong", "not paused: the old 19 were forgotten");
  assert.equal(count(db, "SELECT count AS n FROM rate_limits WHERE key LIKE 'day:wrong:%'"), 1);

  // A row written before R2-5 (count 20, window_start = 00:00 UTC) pauses until 01:00 UTC only.
  db.prepare("UPDATE rate_limits SET count = 20, window_start = ? WHERE key LIKE 'day:wrong:%'").run(new Date(day0 + 2 * DAY).toISOString());
  clock.set(day0 + 2 * DAY + 30 * 60_000);
  assert.equal((await req(m, env, "POST", "/api/auth/code", { body: { email } })).status, 429);
  clock.set(day0 + 2 * DAY + HOUR + 1_000);
  const last = await req(m, env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(last.status, 200, last.text);
  clock.set(null);
});

test("Privacy says how long the connection address is kept, and the hourly clean-up keeps it no longer", async () => {
  const r = await req(m, testEnv(fakeD1(APP_DIR).d1), "GET", "/api/legal/privacy");
  assert.equal(r.status, 200);
  assert.match(r.json.markdown, /To stop abuse, the sign-in limits keep your connection's address \(IP address\) for at most\s+2 days, to count sign-in emails and tries\./);
  // The connection address is only in `rate_limits` keys: `day:` rows go after 2 days, the rest after 20 minutes.
  const hourly = readFileSync(join(APP_DIR, "src", "hourly.ts"), "utf8");
  assert.match(hourly, /DELETE FROM rate_limits WHERE \(key NOT LIKE 'day:%' AND window_start < \?\) OR window_start < \?"\)\.bind\(ago\(1_200_000\), ago\(2 \* 86_400_000\)\)/);
});
