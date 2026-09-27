// Part A, 26 Sep 2026 (SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section A): sign in with an
// emailed 6-digit code. The whole Worker app runs here on an in-memory D1 (fake-d1.ts),
// so the rules are checked without the network. The first tests prove that a Worker set
// up like the live one (no TEST_MAGIC_BYPASS) never puts the code in an answer, whatever
// the request sends. The API suite (test/api.test.ts, section "Part A") checks the same
// flows on the test Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { APP_DIR } from "../../ops/route-table.ts";
import { fakeD1 } from "./fake-d1.ts";

const outfile = join(APP_DIR, "log", "part-a.bundle.mjs");
await build({
  stdin: {
    contents: `export { app } from "./src/app.ts";
      export { CODE_RULES, REAL_KNOBS, codeHash, codeSubject, codeText, isTestRequest, knobsFor, newCode, resendWait } from "./src/lib/signin-code.ts";
      export { bucketFor } from "./src/lib/ratelimit.ts";`,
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

const SECRET = "unit-test-session-secret-0123456789";
const PEPPER = "unit-test-pepper-not-a-real-one";
const BYPASS = "unit-test-bypass-value";
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} };

/** A Worker set up like the live one: CODE_PEPPER and a mail key, no TEST_MAGIC_BYPASS. */
function liveEnv(d1: unknown, extra: Record<string, unknown> = {}) {
  return { DB: d1, SESSION_SECRET: SECRET, CODE_PEPPER: PEPPER, RESEND_API_KEY: "re_unit_test", APP_ORIGIN: "https://example.test", LLM_BASE_URL: "", FROM_EMAIL: "x@example.test", LLM_API_KEY: "x", ...extra };
}
/** A Worker set up like the test one: the bypass, no mail key. */
function testEnv(d1: unknown, extra: Record<string, unknown> = {}) {
  return { DB: d1, SESSION_SECRET: SECRET, CODE_PEPPER: PEPPER, TEST_MAGIC_BYPASS: BYPASS, APP_ORIGIN: "https://example.test", LLM_BASE_URL: "", FROM_EMAIL: "x@example.test", LLM_API_KEY: "x", ...extra };
}

let ipN = 0;
async function req(env: unknown, method: string, path: string, o: { body?: unknown; headers?: Record<string, string>; ip?: string } = {}) {
  const headers: Record<string, string> = { "cf-connecting-ip": o.ip ?? `10.1.${Math.floor(++ipN / 250)}.${ipN % 250}`, ...(o.headers ?? {}) };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  const res: Response = await m.app.fetch(new Request(`https://example.test${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), env, ctx);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, cookies: res.headers.getSetCookie(), headers: res.headers };
}

// Mail: every Resend call is caught here (never the network).
const mails: { to: string[]; subject: string; text: string }[] = [];
let mailStatus = 200;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === "https://api.resend.com/emails") {
    mails.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(mailStatus === 200 ? { id: "unit" } : { message: "nope" }), { status: mailStatus, headers: { "content-type": "application/json" } });
  }
  throw new Error("no network in unit tests");
}) as typeof fetch;

// Log lines: caught so the tests can say the code never reaches a log.
const logs: string[] = [];
const realLog = console.log;
console.log = (...a: unknown[]) => {
  logs.push(a.map(String).join(" "));
};
process.on("exit", () => {
  console.log = realLog;
});

const codeFromMail = (to: string) => {
  const mail = [...mails].reverse().find((x) => x.to[0] === to);
  return mail ? /^(\d{6}) is your Confidence code$/.exec(mail.subject)?.[1] ?? null : null;
};

// ---------------------------------------------------------------- the live path never returns the code

test("Part A: isTestRequest is false on a Worker without TEST_MAGIC_BYPASS, whatever the header", () => {
  for (const workerBypass of [undefined, ""]) {
    for (const header of [undefined, null, "", "undefined", "null", BYPASS, "x".repeat(64)]) {
      assert.equal(m.isTestRequest(workerBypass, header), false, `${JSON.stringify(workerBypass)} / ${JSON.stringify(header)}`);
    }
  }
  assert.equal(m.isTestRequest(BYPASS, BYPASS), true);
  for (const header of [undefined, null, "", "wrong", BYPASS + "x", BYPASS.slice(0, -1)]) assert.equal(m.isTestRequest(BYPASS, header), false, String(header));
});

test("Part A: a real request always gets the real rules (15 min, 60 s, counted), whatever x-test-* headers it sends", () => {
  const h = new Headers({ "x-test-code-ttl": "0", "x-test-resend-after": "0", "x-test-count-email": "0" });
  // Fix round 1 (R1-2): a real request also counts toward the day's email caps (80 a day, 10 per connection).
  assert.deepEqual(m.knobsFor(false, h), { ttlS: 900, resendAfterS: 60, countEmail: true, mailCaps: { ns: "", perDay: 80, perIp: 10, perIpHour: 4 } });
  assert.deepEqual(m.REAL_KNOBS, { ttlS: 900, resendAfterS: 60, countEmail: true, mailCaps: { ns: "", perDay: 80, perIp: 10, perIpHour: 4 } });
  assert.deepEqual(m.knobsFor(true, h), { ttlS: 0, resendAfterS: 0, countEmail: false, mailCaps: null });
  assert.deepEqual(m.knobsFor(true, new Headers({ "x-test-code-ttl": "99999", "x-test-resend-after": "-1", "x-test-count-email": "1" })), { ttlS: 900, resendAfterS: 60, countEmail: true, mailCaps: null });
  assert.deepEqual(m.knobsFor(true, new Headers()), { ttlS: 900, resendAfterS: 60, countEmail: false, mailCaps: null });
});

test("Part A: live-style Worker: POST /api/auth/code with the bypass header and every x-test-* header → no code in the body, the mail has it, no log has it", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = liveEnv(d1);
  const to = "live-path@example.test";
  const before = logs.length;
  const r = await req(env, "POST", "/api/auth/code", {
    body: { email: to },
    headers: { "x-test-bypass": BYPASS, "x-test-code-ttl": "0", "x-test-resend-after": "0", "x-test-count-email": "0" },
  });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 });
  const code = codeFromMail(to);
  assert.ok(code, "the email's subject starts with the 6-digit code");
  assert.ok(!r.text.includes(code!), "the code is not anywhere in the answer");
  assert.ok(mails.at(-1)!.text.includes(code!), "the email body has the code");
  assert.ok(logs.slice(before).every((l) => !l.includes(code!)), "no log line has the code");
  const row = db.prepare("SELECT code_hash, expires_at, sent_at FROM sign_in_codes WHERE email = ?").get(to) as any;
  assert.notEqual(row.code_hash, code);
  assert.equal(row.code_hash, await m.codeHash(PEPPER, to, code!), "stored: SHA-256 of code, email, pepper");
  assert.equal(Date.parse(row.expires_at) - Date.parse(row.sent_at), 900_000, "the test ttl header was ignored: 15 minutes");
  // The resend header was ignored too: a second send at once waits 60 s.
  const again = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: { "x-test-bypass": BYPASS, "x-test-resend-after": "0" } });
  assert.equal(again.status, 429);
  assert.equal(again.json?.error?.code, "rate_limited");
  assert.ok(again.json.error.retry_after_seconds > 55 && again.json.error.retry_after_seconds <= 60, JSON.stringify(again.json));
});

test("Part A: live-style Worker without CODE_PEPPER → 503 email_failed, no mail, no row", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const n = mails.length;
  const r = await req(liveEnv(d1, { CODE_PEPPER: undefined }), "POST", "/api/auth/code", { body: { email: "nopepper@example.test" } });
  assert.equal(r.status, 503);
  assert.equal(r.json?.error?.code, "email_failed");
  assert.equal(mails.length, n);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sign_in_codes").get() as any).n, 0);
});

test("Part A: mail refused → 503 email_failed, the 60 s wait lifted (ask again at once), the carried answers kept", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  mailStatus = 500;
  try {
    const r = await req(liveEnv(d1), "POST", "/api/auth/code", { body: { email: "refused@example.test", quiz_answers: { program: "mindset-reset" } } });
    assert.equal(r.status, 503);
    assert.equal(r.json?.error?.code, "email_failed");
    const row = db.prepare("SELECT sent_at, pending_answers FROM sign_in_codes").get() as any;
    assert.equal(row.sent_at, "1970-01-01T00:00:00.000Z");
    assert.deepEqual(JSON.parse(row.pending_answers), { program: "mindset-reset" });
  } finally {
    mailStatus = 200;
  }
  const r2 = await req(liveEnv(d1), "POST", "/api/auth/code", { body: { email: "refused@example.test" } });
  assert.equal(r2.status, 200);
});

// ---------------------------------------------------------------- the code

test("Part A: codes are 6 digits, leading zeros kept, spread over 000000-999999; subject puts the code first", () => {
  const seen = new Set<string>();
  let low = 0;
  for (let i = 0; i < 5000; i++) {
    const c = m.newCode();
    assert.match(c, /^\d{6}$/);
    seen.add(c);
    if (c < "500000") low++;
  }
  assert.ok(seen.size > 4900, `mostly different: ${seen.size}`);
  assert.ok(low > 2300 && low < 2700, `about half below 500000: ${low}`);
  assert.equal(m.codeSubject("012345"), "012345 is your Confidence code");
  assert.ok(m.codeText("012345").startsWith("Your Confidence sign-in code is 012345"));
  assert.equal(m.resendWait(null, 60, 0), 0);
  assert.equal(m.resendWait("2026-09-26T10:00:00.000Z", 60, Date.parse("2026-09-26T10:00:30.000Z")), 30);
  assert.equal(m.resendWait("2026-09-26T10:00:00.000Z", 60, Date.parse("2026-09-26T10:01:00.000Z")), 0);
});

test("Part A: the auth bucket covers the two code routes and login; the old link routes are gone", async () => {
  assert.equal(m.bucketFor("POST", "/api/auth/code"), "auth");
  assert.equal(m.bucketFor("POST", "/api/auth/code/verify"), "auth");
  assert.equal(m.bucketFor("POST", "/api/auth/login"), "auth");
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await req(env, "POST", "/api/auth/magic-link", { body: { email: "old@example.test" }, headers: { "x-test-bypass": BYPASS } });
  assert.equal(a.status, 404);
  const b = await req(env, "GET", "/api/auth/verify?token=" + "x".repeat(43));
  assert.equal(b.status, 404);
});

// ---------------------------------------------------------------- the flows (test-style Worker)

const T = { "x-test-bypass": BYPASS };

test("Part A: same answer for a known and an unknown address", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = liveEnv(d1);
  const known = "known@example.test";
  const first = await req(testEnv(d1), "POST", "/api/auth/code", { body: { email: known }, headers: T });
  const v = await req(env, "POST", "/api/auth/code/verify", { body: { email: known, code: first.json.code } });
  assert.equal(v.status, 200, v.text);
  const a = await req(env, "POST", "/api/auth/code", { body: { email: "unknown@example.test" } });
  const b = await req(env, "POST", "/api/auth/code", { body: { email: known } });
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(a.text, b.text);
  assert.deepEqual([...a.headers.keys()].filter((k) => !k.startsWith("x-ratelimit")).sort(), [...b.headers.keys()].filter((k) => !k.startsWith("x-ratelimit")).sort());
});

test("Part A: right code signs in (sid cookie, session_token); a new email makes a user with the quiz answers and the friend invite", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  // A friend with an invite code.
  const f = await req(env, "POST", "/api/auth/code", { body: { email: "friend@example.test" }, headers: T });
  const fv = await req(env, "POST", "/api/auth/code/verify", { body: { email: "friend@example.test", code: f.json.code } });
  const friendId = fv.json.user.id;
  db.prepare("INSERT INTO invite_codes (id, code, owner_user_id, max_uses, uses, disabled, created_at, updated_at) VALUES ('ic1', 'FRIEND1', ?, NULL, 0, 0, 'x', 'x')").run(friendId);

  const to = "New.Person@Example.test";
  const s = await req(env, "POST", "/api/auth/code", { body: { email: to, invite_code: "friend1", quiz_answers: { program: "mindset-reset", gym_days: 7 } }, headers: T });
  assert.equal(s.status, 200, s.text);
  assert.match(s.json.code, /^\d{6}$/);
  assert.equal(s.json.sent, true);
  const v = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: ` ${s.json.code.slice(0, 3)} ${s.json.code.slice(3)} ` } });
  assert.equal(v.status, 200, v.text);
  assert.equal(typeof v.json.session_token, "string");
  assert.equal(v.json.user.email, "new.person@example.test");
  const sid = v.cookies.find((c) => c.startsWith("sid="));
  assert.ok(sid && /HttpOnly/i.test(sid) && /Secure/i.test(sid) && /SameSite=Lax/i.test(sid) && /Max-Age=2592000/i.test(sid), sid);
  const uid = v.json.user.id;
  const answers = db.prepare("SELECT question_key, answer FROM quiz_answers WHERE user_id = ? ORDER BY question_key").all(uid) as any[];
  assert.deepEqual(answers.map((a) => [a.question_key, JSON.parse(a.answer)]), [["gym_days", 7], ["program", "mindset-reset"]]);
  assert.equal((db.prepare("SELECT invite_code_used AS c FROM users WHERE id = ?").get(uid) as any).c, "FRIEND1");
  assert.equal((db.prepare("SELECT uses FROM invite_codes WHERE code = 'FRIEND1'").get() as any).uses, 1);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM friendships WHERE status = 'accepted' AND ((user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?))").get(uid, friendId, friendId, uid) as any).n, 2, "friends on both sides");
  // The cookie works.
  const me = await m.app.fetch(new Request("https://example.test/api/auth/me", { headers: { cookie: sid!.split(";")[0]!, "cf-connecting-ip": "10.9.9.9" } }), env, ctx);
  assert.equal(me.status, 200);
  // Single use: the same code again is gone.
  const again = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: s.json.code } });
  assert.equal(again.status, 400);
  assert.equal(again.json.error.code, "code_expired");
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sign_in_codes WHERE email = ?").get("new.person@example.test") as any).n, 0);
  // An existing user signs in: same id, no new user, answers not written over a score.
  const s2 = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: { ...T, "x-test-resend-after": "0" } });
  const v2 = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: s2.json.code } });
  assert.equal(v2.status, 200);
  assert.equal(v2.json.user.id, uid);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?").get("new.person@example.test") as any).n, 1);
});

test("Part A: wrong code → code_wrong with tries left; the 5th kills the code, even for the right one", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const to = "wrong@example.test";
  const s = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: T });
  const wrong = s.json.code === "000000" ? "000001" : "000000";
  const seen: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const r = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: wrong } });
    assert.equal(r.status, 400);
    seen.push(`${r.json.error.code}:${r.json.error.tries_left}`);
  }
  assert.deepEqual(seen, ["code_wrong:4", "code_wrong:3", "code_wrong:2", "code_wrong:1", "code_used_up:0"]);
  const right = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: s.json.code } });
  assert.equal(right.status, 400);
  assert.equal(right.json.error.code, "code_used_up");
  assert.equal(right.json.error.message, "Too many wrong tries. Send a new code.");
  assert.equal((db.prepare("SELECT attempts FROM sign_in_codes WHERE email = ?").get(to) as any).attempts, 5);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM users").get() as any).n, 0);
  // A new code (after the 60 s) starts again from 0 tries.
  const s2 = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: { ...T, "x-test-resend-after": "0" } });
  const ok = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: s2.json.code } });
  assert.equal(ok.status, 200, ok.text);
  // Not six digits: a field error, not a try.
  const bad = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: "12a456" } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "validation_failed");
  const extra = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: "123456", x: 1 } });
  assert.equal(extra.json.error.code, "validation_failed");
});

test("Part A: expired code (test ttl 0) → code_expired; no code at all → code_expired", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const s = await req(env, "POST", "/api/auth/code", { body: { email: "exp@example.test" }, headers: { ...T, "x-test-code-ttl": "0" } });
  assert.equal(s.json.expires_in_seconds, 0);
  const r = await req(env, "POST", "/api/auth/code/verify", { body: { email: "exp@example.test", code: s.json.code } });
  assert.equal(r.status, 400);
  assert.equal(r.json.error.code, "code_expired");
  assert.equal(r.json.error.message, "That code has expired. Send a new one.");
  const none = await req(env, "POST", "/api/auth/code/verify", { body: { email: "never@example.test", code: "123456" } });
  assert.equal(none.json.error.code, "code_expired");
});

test("Part A: 60 s between two codes; a new code replaces the old one", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const to = "resend@example.test";
  const a = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: T });
  const b = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: T });
  assert.equal(b.status, 429);
  assert.equal(b.json.error.code, "rate_limited");
  assert.ok(b.json.error.retry_after_seconds >= 59 && b.json.error.retry_after_seconds <= 60);
  assert.equal(b.headers.get("retry-after"), String(b.json.error.retry_after_seconds));
  assert.equal(b.json.error.reason, "resend_wait");
  const c = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: { ...T, "x-test-resend-after": "0" } });
  assert.equal(c.status, 200);
  if (a.json.code !== c.json.code) {
    const old = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: a.json.code } });
    assert.equal(old.json.error.code, "code_wrong", "the old code no longer works");
  }
  const ok = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: c.json.code } });
  assert.equal(ok.status, 200);
});

test("Part A: BH-12, at most 3 code emails per address in 15 minutes (real sends); test codes are not counted", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const to = "bh12@example.test";
  const counted = { ...T, "x-test-resend-after": "0", "x-test-count-email": "1" };
  const codes: number[] = [];
  for (let i = 0; i < 4; i++) codes.push((await req(testEnv(d1), "POST", "/api/auth/code", { body: { email: to }, headers: counted })).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
  const r4 = await req(testEnv(d1), "POST", "/api/auth/code", { body: { email: to }, headers: counted });
  assert.equal(r4.json.error.reason, "email_limit");
  const r = await req(testEnv(d1), "POST", "/api/auth/code", { body: { email: to }, headers: { ...T, "x-test-resend-after": "0" } });
  assert.equal(r.status, 200, "a test code (no mail) is not counted");
  // The live path counts every send: 3 real emails (60 s apart, faked by moving sent_at back), then 429.
  const { d1: d2, db: db2 } = fakeD1(APP_DIR);
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    out.push((await req(liveEnv(d2), "POST", "/api/auth/code", { body: { email: to } })).status);
    db2.prepare("UPDATE sign_in_codes SET sent_at = '2000-01-01T00:00:00.000Z'").run();
  }
  assert.deepEqual(out, [200, 200, 200, 429]);
});

test("Part A: a new code without answers (asked for from /signin) keeps the answers and invite the last code carried", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const to = "twodevices@example.test";
  await req(env, "POST", "/api/auth/code", { body: { email: to, invite_code: "abc", quiz_answers: { program: "mindset-reset" } }, headers: T });
  const s2 = await req(env, "POST", "/api/auth/code", { body: { email: to }, headers: { ...T, "x-test-resend-after": "0" } });
  const row = db.prepare("SELECT invite_code, pending_answers FROM sign_in_codes WHERE email = ?").get(to) as any;
  assert.equal(row.invite_code, "ABC");
  assert.deepEqual(JSON.parse(row.pending_answers), { program: "mindset-reset" });
  const v = await req(env, "POST", "/api/auth/code/verify", { body: { email: to, code: s2.json.code } });
  assert.equal(v.status, 200);
  const a = db.prepare("SELECT answer FROM quiz_answers WHERE user_id = ? AND question_key = 'program'").get(v.json.user.id) as any;
  assert.equal(JSON.parse(a.answer), "mindset-reset");
  // New answers on a later code win over the old ones.
  await req(env, "POST", "/api/auth/code", { body: { email: "x2@example.test", quiz_answers: { program: "mindset-reset" } }, headers: T });
  await req(env, "POST", "/api/auth/code", { body: { email: "x2@example.test", quiz_answers: { program: "social-starter" } }, headers: { ...T, "x-test-resend-after": "0" } });
  assert.deepEqual(JSON.parse((db.prepare("SELECT pending_answers FROM sign_in_codes WHERE email = 'x2@example.test'").get() as any).pending_answers), { program: "social-starter" });
});
