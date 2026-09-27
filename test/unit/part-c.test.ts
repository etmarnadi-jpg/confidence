// Part C, 26 Sep 2026 (SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section C): sign-in codes go out
// through Ethan's Gmail script when GMAIL_SCRIPT_URL and GMAIL_SCRIPT_SECRET are both set;
// Resend is the fallback (not set, or the script clearly fails; since Fix 3 a time-out counts as sent). The network is faked
// here: every fetch is caught below, nothing leaves the machine. Also: the test-Worker path
// is unchanged (no mail sent, the code only in the body with the bypass header), and
// tools/gmail-sender.gs itself is run with Google's services faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { APP_DIR } from "../../ops/route-table.ts";
import { fakeD1 } from "./fake-d1.ts";

const outfile = join(APP_DIR, "log", "part-c.bundle.mjs");
await build({
  stdin: {
    contents: `export { app } from "./src/app.ts";
      export { sendSignInCode, sendViaGmailScript, gmailScriptReady, scriptClearlyFailed, GMAIL_SCRIPT_TIMEOUT_MS } from "./src/lib/email.ts";`,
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

const SCRIPT_URL = "https://script.google.com/macros/s/unit-test-deployment/exec";
const SCRIPT_SECRET = "unit-test-script-secret-0123456789abcdef-not-real";
const RESEND = "https://api.resend.com/emails";
const BYPASS = "unit-test-bypass-value";
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} };

// ---------------------------------------------------------------- the faked network

type Call = { url: string; body: any; headers: Record<string, string>; redirect?: string };
const calls: Call[] = [];
/** What the fake Google script does next: answer with JSON, a status, an HTML page, throw, hang
 * until the timeout, answer 200 and then hang in the body, or answer 200 and cut the body off. */
let script:
  | { kind: "ok" }
  | { kind: "refuse" }
  | { kind: "status"; status: number }
  | { kind: "html" }
  | { kind: "throw" }
  | { kind: "hang" }
  | { kind: "slow-body" }
  | { kind: "cut-body" } = { kind: "ok" };
let resendStatus = 200;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const headers = Object.fromEntries(new Headers(init?.headers).entries());
  calls.push({ url, body: JSON.parse(String(init?.body)), headers, redirect: init?.redirect });
  if (url === SCRIPT_URL) {
    switch (script.kind) {
      case "ok":
        return new Response(JSON.stringify({ ok: true, left: 97 }), { status: 200, headers: { "content-type": "application/json" } });
      case "refuse":
        return new Response(JSON.stringify({ ok: false, error: "Wrong secret." }), { status: 200 });
      case "status":
        return new Response("oops", { status: script.status });
      case "html":
        return new Response("<html>Sign in - Google Accounts</html>", { status: 200, headers: { "content-type": "text/html" } });
      case "throw":
        throw new TypeError("fetch failed");
      case "hang":
        return new Promise((_, reject) => {
          const s = init?.signal;
          // Node's AbortSignal.timeout timer does not hold the process open; this one
          // does (as a real slow Google would), and the abort clears it.
          const hold = setTimeout(() => reject(new Error("fake Google hung past 30 s")), 30_000);
          s?.addEventListener("abort", () => {
            clearTimeout(hold);
            reject(s.reason);
          });
        });
      case "slow-body":
      case "cut-body": {
        // Google answered 200 (the script has run); the body then never finishes (and errors
        // with the timeout, as a real fetch body does) or breaks off.
        const s = init?.signal;
        const cut = script.kind === "cut-body";
        const body = new ReadableStream({
          start(c) {
            c.enqueue(new TextEncoder().encode('{"ok":tr'));
            if (cut) {
              setTimeout(() => c.error(new TypeError("terminated")), 5);
              return;
            }
            const hold = setTimeout(() => c.error(new Error("fake Google body hung past 30 s")), 30_000);
            s?.addEventListener("abort", () => {
              clearTimeout(hold);
              c.error(s.reason);
            });
          },
        });
        return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
      }
    }
  }
  if (url === RESEND) {
    return new Response(JSON.stringify(resendStatus === 200 ? { id: "unit" } : { message: "nope" }), { status: resendStatus, headers: { "content-type": "application/json" } });
  }
  throw new Error("no network in unit tests: " + url);
}) as typeof fetch;

const logs: string[] = [];
const realLog = console.log;
console.log = (...a: unknown[]) => {
  logs.push(a.map(String).join(" "));
};
process.on("exit", () => {
  console.log = realLog;
});

function reset() {
  calls.length = 0;
  script = { kind: "ok" };
  resendStatus = 200;
}

const base = { SESSION_SECRET: "unit-test-session-secret-0123456789", CODE_PEPPER: "unit-test-pepper-not-a-real-one", APP_ORIGIN: "https://example.test", LLM_BASE_URL: "", FROM_EMAIL: "x@example.test", LLM_API_KEY: "x" };
const withScript = { GMAIL_SCRIPT_URL: SCRIPT_URL, GMAIL_SCRIPT_SECRET: SCRIPT_SECRET };
const TO = "stranger@example.test";
const CODE = "012345";

/** Every log line written since `from`: none may hold the secret, the code or the address. */
function assertCleanLogs(from: number) {
  for (const l of logs.slice(from)) {
    assert.ok(!l.includes(SCRIPT_SECRET), "no log has the script secret");
    assert.ok(!l.includes(CODE), "no log has the code");
    assert.ok(!l.includes(TO), "no log has the address");
    assert.ok(!l.includes(SCRIPT_URL), "no log has the script address");
  }
}

// ---------------------------------------------------------------- the choice

test("Part C: both script secrets set → the code goes through the Gmail script only (text/plain, follows Google's redirect)", async () => {
  reset();
  const from = logs.length;
  const r = await m.sendSignInCode({ ...base, ...withScript, RESEND_API_KEY: "re_unit" }, TO, CODE);
  // Fix round 1 (R1-2): the script's own count of what it may still send today comes back.
  assert.deepEqual(r, { ok: true, left: 97 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, SCRIPT_URL);
  assert.equal(calls[0].headers["content-type"], "text/plain;charset=utf-8");
  assert.equal(calls[0].redirect, "follow");
  assert.equal(calls[0].body.secret, SCRIPT_SECRET);
  assert.equal(calls[0].body.to, TO);
  assert.equal(calls[0].body.subject, "012345 is your Confidence code");
  assert.ok(calls[0].body.text.startsWith("Your Confidence sign-in code is 012345"));
  assert.ok(!/https?:\/\//.test(calls[0].body.text), "plain text, no links");
  assert.equal(calls[0].body.name, "Confidence");
  assert.ok(logs.slice(from).some((l) => l.includes('"via":"gmail_script"') && l.includes('"left":97')));
  assertCleanLogs(from);
});

test("Part C: script secrets not set (or only one of the two, or blank) → Resend, as before part C", async () => {
  for (const partial of [{}, { GMAIL_SCRIPT_URL: SCRIPT_URL }, { GMAIL_SCRIPT_SECRET: SCRIPT_SECRET }, { GMAIL_SCRIPT_URL: " ", GMAIL_SCRIPT_SECRET: SCRIPT_SECRET }, { GMAIL_SCRIPT_URL: SCRIPT_URL, GMAIL_SCRIPT_SECRET: "" }]) {
    reset();
    assert.equal(m.gmailScriptReady(partial), false, JSON.stringify(Object.keys(partial)));
    const r = await m.sendSignInCode({ ...base, ...partial, RESEND_API_KEY: "re_unit" }, TO, CODE);
    assert.equal(r.ok, true);
    assert.deepEqual(calls.map((c) => c.url), [RESEND]);
    assert.equal(calls[0].body.subject, "012345 is your Confidence code");
  }
  assert.equal(m.gmailScriptReady(withScript), true);
});

test("Part C: the script fails (refuses, error status, a Google page instead of its JSON, network) → the same email once through Resend", async () => {
  for (const kind of [{ kind: "refuse" }, { kind: "status", status: 500 }, { kind: "status", status: 403 }, { kind: "html" }, { kind: "throw" }] as const) {
    reset();
    script = kind;
    const from = logs.length;
    const r = await m.sendSignInCode({ ...base, ...withScript, RESEND_API_KEY: "re_unit" }, TO, CODE);
    assert.equal(r.ok, true, JSON.stringify(kind));
    assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL, RESEND], JSON.stringify(kind));
    assert.equal(calls[1].body.subject, calls[0].body.subject);
    assert.equal(calls[1].body.text, calls[0].body.text);
    assert.deepEqual(calls[1].body.to, [TO]);
    assert.ok(logs.slice(from).some((l) => l.includes('"via":"gmail_script"') && l.includes('"fallback":"resend"')));
    // The script's own error words ("Wrong secret.") are never logged or passed on.
    assert.ok(logs.slice(from).every((l) => !l.includes("Wrong secret") && !l.includes("Google Accounts")));
    assertCleanLogs(from);
  }
});

test("Part C: the script fails and Resend fails too → not sent (the route answers email_failed)", async () => {
  reset();
  script = { kind: "status", status: 500 };
  resendStatus = 403;
  const r = await m.sendSignInCode({ ...base, ...withScript, RESEND_API_KEY: "re_unit" }, TO, CODE);
  assert.equal(r.ok, false);
  assert.equal(r.skipped, false);
  assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL, RESEND]);
});

test("Part C: the script fails and there is no Resend key → not sent, not 'skipped' (so the route says email_failed)", async () => {
  reset();
  script = { kind: "refuse" };
  const r = await m.sendSignInCode({ ...base, ...withScript }, TO, CODE);
  assert.deepEqual(r, { ok: false, skipped: false, error: "gmail_script_refused" });
  assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL]);
});

test("Part C: a script that never answers is given up on (timeout), without waiting on Google", async () => {
  reset();
  script = { kind: "hang" };
  const t0 = Date.now();
  const r = await m.sendViaGmailScript(withScript, TO, "012345 is your Confidence code", "x", 60);
  assert.deepEqual(r, { ok: false, error: "timeout" });
  assert.ok(Date.now() - t0 < 2000, `gave up quickly: ${Date.now() - t0} ms`);
});

// ---------------------------------------------------------------- Fix 3: a slow script counts as sent

test("Fix 3: the Worker waits 20 s for the script; only a time-out or a cut-off reply counts as sent", () => {
  assert.equal(m.GMAIL_SCRIPT_TIMEOUT_MS, 20_000);
  for (const e of ["timeout", "cut_off"]) assert.equal(m.scriptClearlyFailed(e), false, e);
  for (const e of ["network", "http_500", "http_403", "unreadable", "refused"]) assert.equal(m.scriptClearlyFailed(e), true, e);
});

test("Fix 3: the script times out → answered as sent, logged gmail_timeout, Resend not tried", async () => {
  for (const env of [{ ...base, ...withScript, RESEND_API_KEY: "re_unit" }, { ...base, ...withScript }]) {
    reset();
    script = { kind: "hang" };
    const from = logs.length;
    const r = await m.sendSignInCode(env, TO, CODE, 60);
    assert.deepEqual(r, { ok: true });
    assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL], "no Resend");
    const line = logs.slice(from).find((l) => l.includes('"email":"gmail_timeout"'));
    assert.ok(line, "a gmail_timeout line");
    assert.match(line!, /"counted_as":"sent".*"fallback":"none"/);
    assertCleanLogs(from);
  }
});

test("Fix 3: Google answers 200 and the reply then times out or is cut off → sent, no Resend", async () => {
  for (const [kind, word] of [["slow-body", "timeout"], ["cut-body", "cut_off"]] as const) {
    reset();
    script = { kind };
    assert.deepEqual(await m.sendViaGmailScript(withScript, TO, "012345 is your Confidence code", "x", 60), { ok: false, error: word });
    reset();
    script = { kind };
    const from = logs.length;
    const r = await m.sendSignInCode({ ...base, ...withScript, RESEND_API_KEY: "re_unit" }, TO, CODE, 60);
    assert.deepEqual(r, { ok: true }, kind);
    assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL], `${kind}: no Resend`);
    assert.ok(logs.slice(from).some((l) => l.includes(`"email":"gmail_${word}"`)), kind);
    assertCleanLogs(from);
  }
});

test("Fix 3: a script that answers inside the wait is not cut short (a slow Google, 150 ms of a 2 s wait)", async () => {
  reset();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    await new Promise((r) => setTimeout(r, 150));
    return realFetch(input, init);
  }) as typeof fetch;
  try {
    const r = await m.sendSignInCode({ ...base, ...withScript, RESEND_API_KEY: "re_unit" }, TO, CODE, 2000);
    assert.deepEqual(r, { ok: true, left: 97 });
    assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---------------------------------------------------------------- through the whole Worker

let ipN = 0;
async function req(env: unknown, path: string, bodyObj: unknown, headers: Record<string, string> = {}) {
  const res: Response = await m.app.fetch(
    new Request(`https://example.test${path}`, {
      method: "POST",
      headers: { "cf-connecting-ip": `10.3.${Math.floor(++ipN / 250)}.${ipN % 250}`, "content-type": "application/json", ...headers },
      body: JSON.stringify(bodyObj),
    }),
    env,
    ctx,
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

test("Part C: live-style Worker with the script → POST /api/auth/code mails through the script; the code verifies; no code in the answer", async () => {
  reset();
  const { d1 } = fakeD1(APP_DIR);
  const env = { DB: d1, ...base, ...withScript, RESEND_API_KEY: "re_unit" };
  const to = "via-script@example.test";
  const r = await req(env, "/api/auth/code", { email: to }, { "x-test-bypass": BYPASS });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 });
  assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL]);
  const code = /^(\d{6}) is your Confidence code$/.exec(calls[0].body.subject)![1];
  assert.ok(!r.text.includes(code));
  const v = await req(env, "/api/auth/code/verify", { email: to, code });
  assert.equal(v.status, 200, v.text);
  assert.equal(v.json.user.email, to);
});

test("Fix 3: live-style Worker, the script never answers → POST /api/auth/code says sent after the full 20 s wait, no Resend", async () => {
  reset();
  script = { kind: "hang" };
  const { d1 } = fakeD1(APP_DIR);
  const env = { DB: d1, ...base, ...withScript, RESEND_API_KEY: "re_unit" };
  const from = logs.length;
  const t0 = Date.now();
  const r = await req(env, "/api/auth/code", { email: "slow-google@example.test" });
  const ms = Date.now() - t0;
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 });
  assert.deepEqual(calls.map((c) => c.url), [SCRIPT_URL], "no Resend");
  assert.ok(ms >= 19_900 && ms < 22_000, `waited about 20 s for Google: ${ms} ms`);
  assert.ok(logs.slice(from).some((l) => l.includes('"email":"gmail_timeout"')));
});

test("Part C: live-style Worker, script and Resend both fail → 503 email_failed, the 60 s wait lifted", async () => {
  reset();
  script = { kind: "throw" };
  resendStatus = 500;
  const { d1, db } = fakeD1(APP_DIR);
  const env = { DB: d1, ...base, ...withScript, RESEND_API_KEY: "re_unit" };
  const r = await req(env, "/api/auth/code", { email: "both-down@example.test" });
  assert.equal(r.status, 503);
  assert.equal(r.json?.error?.code, "email_failed");
  assert.equal((db.prepare("SELECT sent_at FROM sign_in_codes").get() as any).sent_at, "1970-01-01T00:00:00.000Z");
});

test("Part C: the test-Worker path is unchanged: no mail secrets there → nothing is sent; the bypass header gets the code in the body", async () => {
  reset();
  const { d1 } = fakeD1(APP_DIR);
  // Set up like the test Worker: the bypass, no RESEND_API_KEY, no GMAIL_SCRIPT_*.
  const env = { DB: d1, ...base, TEST_MAGIC_BYPASS: BYPASS };
  const a = await req(env, "/api/auth/code", { email: "tester-a@example.test" }, { "x-test-bypass": BYPASS });
  assert.equal(a.status, 200, a.text);
  assert.match(String(a.json.code), /^\d{6}$/);
  const b = await req(env, "/api/auth/code", { email: "tester-b@example.test" });
  assert.equal(b.status, 200, b.text);
  assert.deepEqual(b.json, { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 });
  assert.equal(calls.length, 0, "no fetch at all: no mail left the test Worker");
  // And the test Worker's settings file names no mail secret.
  const toml = readFileSync(join(APP_DIR, "wrangler.toml"), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
  assert.ok(!/GMAIL_SCRIPT|RESEND_API_KEY/.test(toml), "wrangler.toml sets no mail secret");
});

// ---------------------------------------------------------------- tools/gmail-sender.gs itself

function loadScript(props: Record<string, string | null>, quota = 100) {
  const sent: any[] = [];
  const sandbox: any = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null }) },
    MailApp: {
      getRemainingDailyQuota: () => quota - sent.length,
      sendEmail: (o: any) => sent.push(o),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(APP_DIR, "tools", "gmail-sender.gs"), "utf8"), sandbox);
  const post = (o: unknown) => sandbox.doPost({ postData: { contents: JSON.stringify(o) } });
  return { sandbox, sent, post };
}

test("Part C: gmail-sender.gs: the secret comes from Script Properties (none in the file); only Confidence codes to one address are sent", () => {
  const src = readFileSync(join(APP_DIR, "tools", "gmail-sender.gs"), "utf8");
  assert.ok(!/var SECRET\s*=/.test(src), "no secret written in the file");
  assert.ok(src.includes("PropertiesService.getScriptProperties()"));

  const good = { secret: SCRIPT_SECRET, to: "first.last+x@mail.example.co.uk", subject: "012345 is your Confidence code", text: "Your Confidence sign-in code is 012345", name: "Confidence" };
  const s = loadScript({ CONFIDENCE_SECRET: SCRIPT_SECRET });
  assert.deepEqual(s.post(good), { ok: true, left: 99 });
  assert.equal(s.sent.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(s.sent[0])), { to: good.to, subject: good.subject, body: good.text, name: "Confidence" });

  assert.equal(s.post({ ...good, secret: "wrong" }).error, "Wrong secret.");
  assert.equal(s.post({ ...good, to: "a@x.com, b@y.com" }).error, "That is not one email address.");
  assert.equal(s.post({ ...good, to: "not-an-address" }).error, "That is not one email address.");
  assert.equal(s.post({ ...good, subject: "Hello from Ethan" }).error, "Only Confidence sign-in codes are sent.");
  assert.equal(s.post({ ...good, text: "x".repeat(1001) }).error, "The message is too long for a sign-in code.");
  assert.equal(s.sent.length, 1, "none of the refused ones were sent");
  assert.equal(s.sandbox.doGet().ok, false);

  // Secret not set (or too short) in Script Properties → everything refused.
  for (const props of [{}, { CONFIDENCE_SECRET: "" }, { CONFIDENCE_SECRET: "short" }]) {
    const t = loadScript(props);
    assert.equal(t.post(good).error, "The secret is not set in Script Properties.");
    assert.equal(t.sent.length, 0);
  }
  // Out of today's allowance → a plain refusal, nothing sent.
  const full = loadScript({ CONFIDENCE_SECRET: SCRIPT_SECRET }, 0);
  assert.match(full.post(good).error, /used up/);
  assert.equal(full.sent.length, 0);
});
