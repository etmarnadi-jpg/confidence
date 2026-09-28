// API suite for BACKEND-SPEC.md §7. Runs against a deployed TEST Worker:
//   npm test -- --url https://confidence-test.ethannikhil661.workers.dev
// (the test Worker lives on its own Cloudflare account since 24 Sep 2026; wrangler calls
// for it get secrets/cloudflare-api-token-test, see ops/wrangler.mjs).
// It needs the test Worker's TEST_MAGIC_BYPASS (read from the secrets folder,
// never printed). It creates two users (and short-lived C and D for the age gates), walks every Phase 1–5 route, deletes
// both accounts, checks nothing was left behind, then prints
//   "Phase N: <passed> checks passed, <failed> failed, <skipped> skipped"
// and writes that line to PROGRESS.md and to /status on the LIVE Worker.
//
// Plain Node 22 (type stripping). No dependencies.

import { execFileSync, spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as score from "../src/lib/score.ts";
import * as voiceMetrics from "../src/lib/voice-metrics.ts";
import { checkVapid, decryptPush, newBrowserKeys, type FakeBrowser } from "./push-client.ts";
import { WRANGLER_BIN, wranglerEnv } from "../ops/wrangler.mjs";
import { isLocalUrl, LOCAL_LOG, localD1 } from "../ops/local.mjs";

// ------------------------------------------------------------------ config

const LIVE_URL = "https://confidence.etmarnadi.workers.dev";
// The first test Worker, on the live account (retired 24 Sep 2026: its tests spent the live
// account's D1 write quota). Left in place, but the suite no longer runs against it.
const OLD_TEST_URL = "https://confidence-test.etmarnadi.workers.dev";
const LIVE_DB = "confidence";
const TEST_DB = "confidence-test";

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const SECRETS = join(homedir(), "ethan", "secrets");

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const BASE = (arg("url") ?? "").replace(/\/+$/, "");
// R15: the phase label comes from --phase <X> (default: the last one used), not a
// constant, and is not part of the green-run fingerprint (log/ is outside it).
const PHASE_FILE = join(APP_DIR, "log", "phase.json");
const PHASE = (() => {
  const given = arg("phase");
  if (given) {
    try {
      writeFileSync(PHASE_FILE, JSON.stringify({ phase: given }));
    } catch {
      /* label only */
    }
    return given;
  }
  try {
    return String(JSON.parse(readFileSync(PHASE_FILE, "utf8")).phase ?? "6");
  } catch {
    return "6";
  }
})();
// Fix round 1 (R1-12): the suite writes PROGRESS.md and the LIVE /status (a live D1 write)
// only when asked with --write-live; by default (and always with --no-write) it writes nothing.
// Release 2 (27 Sep 2026): --local runs against the local copy on the Spark (`node ops/local.mjs
// start`: the test Worker under `wrangler dev --local`, http://127.0.0.1:<port>). Every TEST D1
// query then goes to the LOCAL D1 (ops/local.mjs localD1, no Cloudflare token at all), the
// request-log check reads log/local-worker.log instead of `wrangler tail`, and nothing is ever
// written to a remote D1 (--write-live is refused). The read-only checks of the live Worker
// (health, secret names, the live exercise count, no fake push service there) stay as they are.
const LOCAL = process.argv.includes("--local");
const WRITE = !LOCAL && process.argv.includes("--write-live") && !process.argv.includes("--no-write");
if (LOCAL && process.argv.includes("--write-live")) {
  console.error("--local never writes PROGRESS.md or the live /status: drop --write-live.");
  process.exit(2);
}
if (!BASE) {
  console.error("usage: npm test -- --url https://confidence-test.ethannikhil661.workers.dev");
  process.exit(2);
}
if (new URL(BASE).host === new URL(LIVE_URL).host) {
  // The live Worker has no bypass: every sign-in code there would be real mail.
  console.error("Refusing to run the API suite against the live Worker. Use the test Worker.");
  process.exit(2);
}
if (new URL(BASE).host === new URL(OLD_TEST_URL).host) {
  console.error("The old test Worker (live account) is retired. Use https://confidence-test.ethannikhil661.workers.dev");
  process.exit(2);
}
if (LOCAL && !isLocalUrl(BASE)) {
  console.error("--local runs only against the local copy: --url http://127.0.0.1:<port>");
  process.exit(2);
}
if (!LOCAL && isLocalUrl(BASE)) {
  // Without --local the suite would read and change the REMOTE test D1 while the Worker under test is local.
  console.error("A local Worker needs --local (its D1 is the local one).");
  process.exit(2);
}

function secret(name: string): string {
  const env = process.env[name.toUpperCase().replace(/-/g, "_")];
  if (env) return env.trim();
  const p = join(SECRETS, name);
  if (!existsSync(p)) {
    console.error(`Missing secret file: secrets/${name}`);
    process.exit(2);
  }
  return readFileSync(p, "utf8").trim();
}
const BYPASS = secret("test-magic-bypass");

// ------------------------------------------------------------------ checks

let passed = 0;
let failed = 0;
let skipped = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail?: unknown): boolean {
  if (ok) {
    passed++;
    console.log(`  ok    ${name}`);
  } else {
    failed++;
    const d = detail === undefined ? "" : `  →  ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 300)}`;
    failures.push(name);
    console.log(`  FAIL  ${name}${d}`);
  }
  return ok;
}

function section(title: string) {
  console.log(`\n# ${title}`);
}

// ------------------------------------------------------------------ http with rate-limit pacing

const AUTH_ROUTES = new Set(["POST /api/auth/code", "POST /api/auth/code/verify", "POST /api/auth/login"]);
const remaining: Record<string, { left: number; resetAt: number }> = {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function bucket(method: string, path: string): string {
  return AUTH_ROUTES.has(`${method} ${path.split("?")[0]}`) ? "auth" : "api";
}

/** Waits until the bucket's window resets. `need` = requests about to be made. */
async function pace(b: string, need = 1) {
  const r = remaining[b];
  if (r && r.left < need && Date.now() < r.resetAt) {
    const ms = r.resetAt - Date.now() + 1500;
    console.log(`  ..    waiting ${Math.ceil(ms / 1000)} s for the ${b} rate-limit window`);
    await sleep(ms);
    delete remaining[b];
  }
}

interface Res {
  status: number;
  headers: Headers;
  json: any;
  text: string;
  bytes: Uint8Array;
  cookies: string[];
}

interface Opts {
  body?: unknown;
  token?: string;
  cookie?: string;
  headers?: Record<string, string>;
  raw?: BodyInit;
  redirect?: "manual" | "follow";
  noPace?: boolean;
}

async function call(method: string, path: string, o: Opts = {}): Promise<Res> {
  const r = await callOnce(method, path, o);
  // A 429 we did not ask for (e.g. a previous run's logins still fill this minute's window): wait it out, retry once.
  if (!o.noPace && r.status === 429 && r.json?.error?.code === "rate_limited") {
    const ms = (Number(r.json?.error?.retry_after_seconds) || 60) * 1000 + 1500;
    console.log(`  ..    rate-limited by an earlier window; waiting ${Math.ceil(ms / 1000)} s and retrying`);
    await sleep(ms);
    return callOnce(method, path, o);
  }
  return r;
}

async function callOnce(method: string, path: string, o: Opts = {}): Promise<Res> {
  const b = bucket(method, path);
  if (!o.noPace) await pace(b);
  const headers: Record<string, string> = { accept: "application/json", ...(o.headers ?? {}) };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  if (o.cookie) headers.cookie = o.cookie;
  let body: BodyInit | undefined = o.raw;
  if (o.body !== undefined) {
    headers["content-type"] = "application/json";
    body = typeof o.body === "string" ? o.body : JSON.stringify(o.body);
  }
  const res = await fetch(BASE + path, { method, headers, body, redirect: o.redirect ?? "manual" });
  const lim = res.headers.get("x-ratelimit-remaining");
  const reset = res.headers.get("x-ratelimit-reset");
  if (lim !== null && reset !== null) {
    remaining[b] = { left: Number(lim), resetAt: Date.now() + Number(reset) * 1000 };
  } else if (res.status === 429) {
    remaining[b] = { left: 0, resetAt: Date.now() + Number(res.headers.get("retry-after") ?? "60") * 1000 };
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  note1102(method, path, res.status, text);
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  record(method, path, o, res.status, res.headers.get("content-type") ?? "", json, text);
  return { status: res.status, headers: res.headers, json, text, bytes, cookies: res.headers.getSetCookie() };
}

// R12 trip-wire: Cloudflare answers "Error 1102 · Worker exceeded resource limits"
// when a request goes over its CPU. Every response of the run is looked at.
const seen1102: string[] = [];
function note1102(method: string, path: string, status: number, text: string) {
  if (/error\s*(code:?\s*)?1102|exceeded resource limits/i.test(text.slice(0, 20_000))) seen1102.push(`${method} ${path.split("?")[0]} → ${status}`);
}

// ------------------------------------------------------------------ API.md examples
// The first two successful calls of each method + path are kept (redacted: no
// tokens, signatures, keys, real-looking emails or photo bytes) in
// log/api-examples.json; ops/gen-api.ts turns them into API.md's examples.

const examples: Record<string, { method: string; path: string; status: number; request?: unknown; response?: unknown; content_type: string }[]> = {};
const ID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

function redact(v: unknown, key = ""): unknown {
  if (typeof v === "string") {
    // 8.37: a password (the owner dashboard's comes from DASHBOARD_PASSWORD) never reaches log/ or API.md, whatever its length.
    if (/password/i.test(key)) return "<password>";
    // Part A: a test sign-in code (already used or dead by then) shows as a placeholder.
    // (Also typed with a space, "123 456": the suite checks that spaces are ignored.)
    if (key === "code" && /^\d{3}\s?\d{3}$/.test(v)) return v.includes(" ") ? "123 456" : "123456";
    if (/token|secret|sig$|^auth$|authorization|p256dh|vapid|public_key|^key$/i.test(key) && v.length >= 16) return `<${key}>`;
    let t = v.replace(/[\w.+-]+@test\.invalid/gi, "you@example.com").replace(/([?&](token|sig)=)[^&\s"]+/g, "$1<$2>").replace(BASE, "https://<worker>");
    if (t.length > 200 && /^[A-Za-z0-9+/=_:;,.-]+$/.test(t.slice(0, 200))) t = `<base64, ${t.length} chars>`;
    else if (t.length > 400) t = t.slice(0, 400) + "…";
    return t;
  }
  if (Array.isArray(v)) {
    const head = v.slice(0, 3).map((x) => redact(x, key));
    return v.length > 3 ? [...head, `… ${v.length - 3} more`] : head;
  }
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = redact(x, k);
    return out;
  }
  return v;
}

function record(method: string, path: string, o: Opts, status: number, contentType: string, json: unknown, text: string) {
  if (status < 200 || status >= 300) return;
  const bare = path.split("?")[0]!;
  const key = `${method} ${bare.split("/").map((s) => (ID_RE.test(s) ? ":id" : s)).join("/")}`;
  const list = (examples[key] ??= []);
  if (list.length >= 2) return;
  let request: unknown;
  if (o.body !== undefined) {
    try {
      request = redact(typeof o.body === "string" ? JSON.parse(o.body) : o.body);
    } catch {
      request = "<not JSON>";
    }
  } else if (o.raw !== undefined) request = "<multipart or raw body>";
  const ct = contentType.split(";")[0] ?? "";
  const response = json !== null ? redact(json) : ct.startsWith("text/") ? redact(text.slice(0, 600), "text") : ct ? `<${ct}, ${text.length} bytes>` : undefined;
  list.push({ method, path: redact(path) as string, status, request, response, content_type: contentType.split(";")[0] ?? "" });
}

function writeExamples() {
  const dir = join(APP_DIR, "log");
  try {
    writeFileSync(join(dir, "api-examples.json"), JSON.stringify({ written_at: new Date().toISOString(), base: "https://<worker>", examples }, null, 1));
  } catch (err) {
    console.log(`  ..    could not write log/api-examples.json: ${String(err).slice(0, 120)}`);
  }
}

const isErr = (r: Res, status: number, code: string) =>
  r.status === status && r.json?.error?.code === code && typeof r.json?.error?.message === "string";

// ------------------------------------------------------------------ fixtures

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const EMAIL_A = `p1-${RUN}-a@test.invalid`;
const EMAIL_B = `p1-${RUN}-b@test.invalid`;
const EMAIL_C = `p1-${RUN}-c@test.invalid`;
const USERNAME_A = `a_${RUN}`.slice(0, 20);

function fakeJpeg(size: number): Uint8Array {
  const b = new Uint8Array(size);
  for (let i = 0; i < size; i++) b[i] = (i * 31 + 7) & 0xff;
  b.set([0xff, 0xd8, 0xff, 0xe0], 0);
  return b;
}
function fakePng(size: number): Uint8Array {
  const b = new Uint8Array(size);
  for (let i = 0; i < size; i++) b[i] = (i * 17 + 3) & 0xff;
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return b;
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

// Everything we may need to clean up if the run dies half way.
const live: { email: string; token?: string; cookie?: string }[] = [];

/**
 * Part A: the test headers for a sign-in code. The bypass makes the code come back in the
 * body (test Worker only); `x-test-resend-after: 0` lifts the 60 s wait for this send, so
 * one address can get a new code at once. The Part A section checks the real rules.
 */
const TEST_CODE: Record<string, string> = { "x-test-bypass": BYPASS, "x-test-resend-after": "0" };

/** POST /api/auth/code with the test headers → the code (or null, after a failed check). */
async function sendCode(email: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}): Promise<{ code: string | null; res: Res }> {
  const res = await call("POST", "/api/auth/code", { body: { email, ...extra }, headers: { ...TEST_CODE, ...headers } });
  return { code: res.status === 200 && /^\d{6}$/.test(res.json?.code ?? "") ? res.json.code : null, res };
}

async function signIn(email: string, invite?: string): Promise<{ token: string; res: Res } | null> {
  const { code, res: sent } = await sendCode(email, invite ? { invite_code: invite } : {});
  if (!code) {
    check(`sign-in code for ${email.split("@")[0]}`, false, { status: sent.status, body: sent.json });
    return null;
  }
  const v = await call("POST", "/api/auth/code/verify", { body: { email, code } });
  if (v.status !== 200 || typeof v.json?.session_token !== "string") {
    check(`verify code for ${email.split("@")[0]}`, false, { status: v.status, body: v.json });
    return null;
  }
  return { token: v.json.session_token, res: v };
}

// ------------------------------------------------------------------ wrangler helpers (test DB + live /status)

function wrangler(args: string[]): string {
  // `--env test` → the test account's token, anything else → the live one (ops/wrangler.mjs).
  return execFileSync(WRANGLER_BIN, args, {
    cwd: APP_DIR,
    env: wranglerEnv(args),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
}

function d1Query(db: string, sql: string, testEnv: boolean): any[] {
  // --local: the TEST D1 is the local SQLite file (no token); a live query may only read.
  const toLocal = LOCAL && testEnv && db === TEST_DB;
  if (LOCAL && !toLocal && !/^\s*SELECT\b/i.test(sql)) throw new Error("--local: only a read may reach a remote D1");
  // Fix round: `wrangler d1 execute` itself fails now and then (seen twice in four runs on
  // 24 Sep, the command, not the check); it is tried up to 3 times, and each failure is
  // printed with the first line wrangler gave for it.
  for (let attempt = 1; ; attempt++) {
    try {
      if (toLocal) return localD1(sql);
      const out = wrangler(["d1", "execute", db, "--remote", ...(testEnv ? ["--env", "test"] : []), "--json", "--command", sql]);
      const parsed = JSON.parse(out.slice(out.indexOf("[")));
      return parsed[0]?.results ?? [];
    } catch (err) {
      const e = err as { stderr?: string; stdout?: string; message?: string };
      const why = String(e.stderr || e.stdout || e.message || err).split("\n").map((l) => l.trim()).find((l) => /error|✘|failed/i.test(l)) ?? String(err).slice(0, 120);
      console.log(`  ..    wrangler d1 execute failed (attempt ${attempt} of 3): ${why.replace(/[A-Za-z0-9_-]{32,}/g, "…").slice(0, 200)}`);
      if (attempt >= 3) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
    }
  }
}

/**
 * R2: the request log line carries `d1` = the D1 statements the request ran. This
 * tails the TEST Worker (`wrangler tail --format json`), makes the request until a
 * log line for `route` shows up, and returns that line's `d1` (null if none came).
 */
async function loggedD1Count(route: string, doRequest: () => Promise<unknown>, timeoutMs = 90_000): Promise<{ d1: number | null; seen: number }> {
  if (LOCAL) return loggedD1CountLocal(route, doRequest, timeoutMs);
  const tailArgs = ["tail", "--env", "test", "--format", "json"];
  const child = spawn(WRANGLER_BIN, tailArgs, { cwd: APP_DIR, env: wranglerEnv(tailArgs), stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (b) => (out += String(b)));
  child.stderr.on("data", () => undefined);
  const find = (): { d1: number | null; seen: number } => {
    let seen = 0;
    for (const m of out.matchAll(/"message":\s*\[\s*"((?:[^"\\]|\\.)*)"/g)) {
      let line: any = null;
      try {
        line = JSON.parse(JSON.parse(`"${m[1]}"`));
      } catch {
        continue;
      }
      seen++;
      if (line?.route === route && typeof line?.d1 === "number") return { d1: line.d1, seen };
    }
    return { d1: null, seen };
  };
  const until = Date.now() + timeoutMs;
  let got = { d1: null as number | null, seen: 0 };
  try {
    await sleep(6000); // the tail needs a few seconds to attach
    while (Date.now() < until) {
      await doRequest();
      for (let i = 0; i < 10 && got.d1 === null; i++) {
        await sleep(1000);
        got = find();
      }
      if (got.d1 !== null) break;
    }
  } finally {
    child.kill("SIGTERM");
  }
  return got;
}

/** --local: the same, from the local Worker's own output (log/local-worker.log, one JSON line per request). */
async function loggedD1CountLocal(route: string, doRequest: () => Promise<unknown>, timeoutMs: number): Promise<{ d1: number | null; seen: number }> {
  const from = existsSync(LOCAL_LOG) ? statSync(LOCAL_LOG).size : 0;
  const until = Date.now() + timeoutMs;
  let seen = 0;
  while (Date.now() < until) {
    await doRequest();
    for (let i = 0; i < 10; i++) {
      await sleep(500);
      const text = readFileSync(LOCAL_LOG).subarray(from).toString("utf8");
      seen = 0;
      for (const l of text.split("\n")) {
        if (!l.startsWith("{")) continue;
        let line: any = null;
        try {
          line = JSON.parse(l);
        } catch {
          continue;
        }
        seen++;
        if (line?.route === route && typeof line?.d1 === "number") return { d1: line.d1, seen };
      }
    }
  }
  return { d1: null, seen };
}

// ------------------------------------------------------------------ the suite

async function suite() {
  section("health and plumbing");
  {
    const h = await call("GET", "/api/health");
    check("GET /api/health → 200", h.status === 200, h.status);
    check("health: db ok, r2 not_used, version", h.json?.db === "ok" && h.json?.r2 === "not_used" && typeof h.json?.version === "string", h.json);
    check("Part B: health has no invite-only field (anyone can join)", !!h.json && !Object.keys(h.json).some((k) => k.startsWith("invite")), Object.keys(h.json ?? {}));
    check("health: model fields are online|offline", ["online", "offline"].includes(h.json?.text_model) && ["online", "offline"].includes(h.json?.vision_model), h.json);
    check("rate-limit headers on every response", h.headers.get("x-ratelimit-limit") === "120" && h.headers.get("x-ratelimit-remaining") !== null, Object.fromEntries(h.headers));
    const s = await call("GET", "/status");
    check("GET /status → 200 plain text", s.status === 200 && (s.headers.get("content-type") ?? "").startsWith("text/plain") && !s.text.includes("<"), s.text);
    // §4.1 legal pages (added in Phase 6: the hardening audit found them missing).
    for (const [path, title, must] of [["/api/legal/terms", "Terms of use", "Settings, Export my data"], ["/api/legal/privacy", "Privacy", "only if you turn on Save to my progress"]] as const) {
      const lg = await call("GET", path);
      check(`GET ${path} → { title, updated, markdown }, no auth`, lg.status === 200 && lg.json?.title === title && /^\d{4}-\d{2}-\d{2}$/.test(lg.json?.updated ?? "") && typeof lg.json?.markdown === "string" && lg.json.markdown.includes(must) && Object.keys(lg.json).length === 3, lg.json);
      check(`${path}: no prices, no HTML`, !/[$€£]\s?\d|\bprice\b|<[a-z]/i.test(lg.text), lg.text.slice(0, 80));
      // BH-20: plain words for people: no routes, no field names, no "PBKDF2"; dated the fix-round deploy.
      check(`BH-20: ${path} has no developer text (routes, field names, PBKDF2) and is dated 2026-09-27 (fix round 1)`, !/\/api\/|save: true|confirm"|PBKDF2|`/.test(lg.json?.markdown ?? "") && lg.json?.updated === "2026-09-27", (lg.json?.markdown ?? "").match(/\/api\/\S*|save: true|PBKDF2/g));
      // R1-3: nothing says sign-up needs an invite; R1-4: no "sign-in links".
      check(`R1-3/R1-4: ${path} never says invite only, may need an invite, or sign-in links`, !/invite only|may need an invite|sign-in link/i.test(lg.json?.markdown ?? ""), (lg.json?.markdown ?? "").match(/.{0,30}(invite only|may need an invite|sign-in link).{0,30}/gi));
    }
    {
      const t = (await call("GET", "/api/legal/terms")).json?.markdown ?? "";
      const p = (await call("GET", "/api/legal/privacy")).json?.markdown ?? "";
      check("R1-3: Terms describe friend invites and say anyone can join", /Friend invites/.test(t) && /Anyone with an email address can join/.test(t), t.slice(0, 200));
      check("R1-4: Privacy names the owner's Gmail through Google Apps Script (Google), Resend only as the fallback and for some reminders", /owner's Gmail through Google Apps Script \(Google\)/.test(p) && /Only if that fails is the\s+code sent through Resend/.test(p) && /Some reminders[^.]*Resend/.test(p), p.slice(p.indexOf("## Who"), p.indexOf("## Logs")));
    }
    const nf = await call("GET", "/api/nope");
    check("unknown route → 404 not_found (error shape)", isErr(nf, 404, "not_found"), nf.json);
    const bad = await call("POST", "/api/auth/code", { body: "{not json" });
    check("POST /api/auth/code with broken JSON → 400 validation_failed", isErr(bad, 400, "validation_failed"), bad.json);
  }

  section("phase A (R5): static assets on the Worker; /api, /api/* and /status run the Worker first");
  {
    const html = (r: Res) => (r.headers.get("content-type") ?? "").startsWith("text/html");
    let r = await call("GET", "/", { headers: { accept: "text/html" } });
    check("GET / → 200 text/html (the front-end build)", r.status === 200 && html(r) && r.text.includes("Confidence"), { status: r.status, type: r.headers.get("content-type") });
    r = await call("GET", `/no-such-page-${RUN}`, { headers: { accept: "text/html" } });
    check("GET /no-such-page → 200 text/html (single-page-app fallback)", r.status === 200 && html(r), { status: r.status, type: r.headers.get("content-type") });
    for (const p of ["/api", "/api/", `/api/no-such-route-${RUN}`, "/api/health.js"]) {
      r = await call("GET", p);
      check(`GET ${p.replace(RUN, "…")} → 404 JSON not_found (the Worker answered, not the app shell)`, isErr(r, 404, "not_found") && (r.headers.get("content-type") ?? "").startsWith("application/json"), { status: r.status, type: r.headers.get("content-type"), body: r.text.slice(0, 80) });
    }
  }

  section("sign-in code: validation; no code in the body without the bypass; no invite gate (Part B)");
  {
    let r = await call("POST", "/api/auth/code", { body: { email: "not-an-email" } });
    check("bad email → 400 validation_failed", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/auth/code", { body: { email: EMAIL_A, extra: 1 } });
    check("unknown field → 400 validation_failed", isErr(r, 400, "validation_failed"), r.json);
    // No bypass header: the real answer, never the code. The test Worker has no mail key,
    // so no mail can leave it.
    r = await call("POST", "/api/auth/code", { body: { email: EMAIL_A } });
    check("Part A: new email, no bypass → 200 exactly { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 } (no code in the body)", r.status === 200 && JSON.stringify(r.json) === '{"sent":true,"expires_in_seconds":900,"resend_after_seconds":60}', r.json);
    // Wrong bypass value: must behave like the real thing (no code in the body, and the
    // x-test-* headers are ignored: the 60 s wait since the send above still holds).
    await pace("auth", 2);
    r = await call("POST", "/api/auth/code", { body: { email: EMAIL_A }, headers: { "x-test-bypass": "wrong", "x-test-resend-after": "0" }, noPace: true });
    check("Part A: wrong bypass value → no code in the body, x-test-resend-after ignored → 429 rate_limited (the 60 s wait)", isErr(r, 429, "rate_limited") && /ask for a new code/.test(r.json?.error?.message ?? "") && !("code" in (r.json ?? {})) && !/\b\d{6}\b/.test(r.text), r.json);
    // A dead or unknown invite code never blocks sign-up (Part B).
    for (const code of ["TEST-OFF", "TEST-FULL", "TEST-OLD", "NO-SUCH-CODE"]) {
      const s1 = await sendCode(EMAIL_A, { invite_code: code });
      check(`Part B: invite ${code} (disabled/used up/expired/unknown) does not block sign-up → 200 with a code`, s1.res.status === 200 && !!s1.code, s1.res.json);
    }
  }

  section("sign-in with a code: user A (session token), user B (cookie)");
  let tokenA = "";
  let cookieB = "";
  {
    const sa = await sendCode(EMAIL_A.toUpperCase());
    check("code for A with bypass → 200 { sent, expires_in_seconds: 900, resend_after_seconds: 0, code: 6 digits }", sa.res.status === 200 && sa.res.json?.sent === true && sa.res.json?.expires_in_seconds === 900 && sa.res.json?.resend_after_seconds === 0 && !!sa.code, sa.res.json);
    check("the auth bucket (10 a minute) covers POST /api/auth/code", sa.res.headers.get("x-ratelimit-limit") === "10", sa.res.headers.get("x-ratelimit-limit"));
    const codeA = sa.code ?? "000000";
    const wrongA = codeA === "000000" ? "000001" : "000000";

    let r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_A, code: wrongA } });
    check("verify, wrong code → 400 code_wrong with tries_left 4", isErr(r, 400, "code_wrong") && r.json?.error?.tries_left === 4 && r.json?.error?.message === "That code is not right. 4 tries left.", r.json);
    check("the auth bucket (10 a minute) covers POST /api/auth/code/verify", r.headers.get("x-ratelimit-limit") === "10", r.headers.get("x-ratelimit-limit"));
    r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_A, code: "12ab56" } });
    check("verify, not 6 digits → 400 validation_failed (not counted as a try)", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_A } });
    check("verify, no code → 400 validation_failed", isErr(r, 400, "validation_failed"), r.json);

    const v = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_A.toUpperCase(), code: `${codeA.slice(0, 3)} ${codeA.slice(3)}` } });
    const u = v.json?.user;
    check("verify A, right code (spaces and case ignored) → 200 { session_token, user }", v.status === 200 && typeof v.json?.session_token === "string" && typeof u?.id === "string", v.json?.error ?? v.status);
    check("new user: email lowercased, age_confirmed false, not admin, username null", u?.email === EMAIL_A && u?.age_confirmed === false && u?.is_admin === false && u?.username === null && typeof u?.created_at === "string", u);
    check("user id is a ULID", /^[0-9A-HJKMNP-TV-Z]{26}$/.test(u?.id ?? ""), u?.id);
    const sidA = v.cookies.find((c) => c.startsWith("sid="));
    check("right code sets the sid cookie too", !!sidA, v.cookies.map((c) => c.split("=")[0]));
    tokenA = v.json?.session_token ?? "";
    live.push({ email: EMAIL_A, token: tokenA });
    r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_A, code: codeA } });
    check("same code twice → 400 code_expired (single use)", isErr(r, 400, "code_expired") && r.json?.error?.message === "That code has expired. Send a new one.", r.json);

    const sb = await sendCode(EMAIL_B);
    const rb = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_B, code: sb.code ?? "" } });
    check("verify B → 200", rb.status === 200 && typeof rb.json?.user?.id === "string", rb.json?.error ?? rb.status);
    const sid = rb.cookies.find((c) => c.startsWith("sid="));
    check("cookie sid: HttpOnly, Secure, SameSite=Lax, 30 days", !!sid && /HttpOnly/i.test(sid) && /Secure/i.test(sid) && /SameSite=Lax/i.test(sid) && /Max-Age=2592000/i.test(sid), sid?.replace(/sid=[^;]+/, "sid=…"));
    cookieB = sid ? sid.split(";")[0]! : "";
    live.push({ email: EMAIL_B, cookie: cookieB });
  }

  section("Part A: the sign-in code rules on the test Worker");
  {
    const EMAIL_PU = `pa-${RUN}-unknown@test.invalid`;
    const EMAIL_P5 = `pa-${RUN}-five@test.invalid`;
    const EMAIL_PX = `pa-${RUN}-expire@test.invalid`;
    // Same answer for a known address (B signed in just now; the used code is gone, so no
    // 60 s wait) and an unknown one, both without the bypass (the real path).
    // Four auth-bucket calls back to back (no pause between the send and the resend).
    await pace("auth", 4);
    const known = await call("POST", "/api/auth/code", { body: { email: EMAIL_B }, noPace: true });
    const unknown = await call("POST", "/api/auth/code", { body: { email: EMAIL_PU }, noPace: true });
    check("code sent: the same answer for a known and an unknown address (status, body, type)", known.status === 200 && unknown.status === 200 && known.text === unknown.text && known.headers.get("content-type") === unknown.headers.get("content-type"), { known: known.json, unknown: unknown.json });

    // 60 s between two codes, on the real path and on the test path (without the lift).
    let r = await call("POST", "/api/auth/code", { body: { email: EMAIL_PU }, noPace: true });
    const wait = Number(r.json?.error?.retry_after_seconds);
    check("60 s resend limit: a second code at once → 429 rate_limited, retry_after_seconds 50-60, Retry-After, plain words", isErr(r, 429, "rate_limited") && wait >= 50 && wait <= 60 && r.headers.get("retry-after") === String(wait) && /^Wait \d+ seconds, then ask for a new code\.$/.test(r.json?.error?.message ?? ""), r.json);
    r = await call("POST", "/api/auth/code", { body: { email: EMAIL_PU }, headers: { "x-test-bypass": BYPASS }, noPace: true });
    check("60 s resend limit holds for a test request too (no x-test-resend-after) → 429", isErr(r, 429, "rate_limited") && !("code" in (r.json ?? {})), r.json);

    // 5 wrong tries kill the code (the right code no longer works; no account is made).
    const s5 = await sendCode(EMAIL_P5);
    const wrong = s5.code === "000000" ? "000001" : "000000";
    const seen: string[] = [];
    await pace("auth", 6);
    for (let i = 0; i < 5; i++) {
      const w = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_P5, code: wrong }, noPace: true });
      seen.push(`${w.status} ${w.json?.error?.code}:${w.json?.error?.tries_left}`);
    }
    check("wrong code 5 times → code_wrong 4, 3, 2, 1 tries left, then code_used_up", JSON.stringify(seen) === JSON.stringify(["400 code_wrong:4", "400 code_wrong:3", "400 code_wrong:2", "400 code_wrong:1", "400 code_used_up:0"]), seen);
    r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_P5, code: s5.code ?? "" }, noPace: true });
    check("after 5 wrong tries the right code is dead too → 400 code_used_up \"Too many wrong tries. Send a new code.\"", isErr(r, 400, "code_used_up") && r.json?.error?.message === "Too many wrong tries. Send a new code.", r.json);
    try {
      const n = d1Query(TEST_DB, `SELECT (SELECT COUNT(*) FROM users WHERE email = ${sqlStr(EMAIL_P5)}) AS users, (SELECT attempts FROM sign_in_codes WHERE email = ${sqlStr(EMAIL_P5)}) AS attempts, (SELECT length(code_hash) FROM sign_in_codes WHERE email = ${sqlStr(EMAIL_P5)}) AS hash_len`, true)[0] ?? {};
      check("test D1: no account made by the dead code, attempts 5, only a 64-hex hash stored", n.users === 0 && n.attempts === 5 && n.hash_len === 64, n);
    } catch (err) {
      check("test D1: the dead code's row", false, String(err).slice(0, 200));
    }
    // A new code starts from 0 tries.
    const s5b = await sendCode(EMAIL_P5);
    r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_P5, code: s5b.code === "000000" ? "000001" : "000000" } });
    check("a new code after the dead one starts again: 4 tries left after one wrong try", isErr(r, 400, "code_wrong") && r.json?.error?.tries_left === 4, r.json);

    // Expired: a test code that lives 1 s, typed 3 s later.
    const sx = await sendCode(EMAIL_PX, {}, { "x-test-code-ttl": "1" });
    check("test path: x-test-code-ttl 1 → expires_in_seconds 1", sx.res.json?.expires_in_seconds === 1 && !!sx.code, sx.res.json);
    await sleep(3000);
    r = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_PX, code: sx.code ?? "" } });
    check("expired code → 400 code_expired \"That code has expired. Send a new one.\" (no account made)", isErr(r, 400, "code_expired") && r.json?.error?.message === "That code has expired. Send a new one." && !r.cookies.some((c) => c.startsWith("sid=")), r.json);
    r = await call("POST", "/api/auth/code/verify", { body: { email: `pa-${RUN}-never@test.invalid`, code: "123456" } });
    check("no code ever sent to the address → 400 code_expired", isErr(r, 400, "code_expired"), r.json);

    // The magic link is retired.
    r = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_PU } });
    const r2 = await call("GET", "/api/auth/verify?token=" + "x".repeat(43));
    check("the retired routes POST /api/auth/magic-link and GET /api/auth/verify → 404 not_found", isErr(r, 404, "not_found") && isErr(r2, 404, "not_found"), { a: r.status, b: r2.status });
  }

  section("me, sessions, age");
  let userA: any = null;
  let userB: any = null;
  {
    let r = await call("GET", "/api/auth/me");
    check("me without a session → 401 unauthorized", isErr(r, 401, "unauthorized"), r.json);
    r = await call("GET", "/api/auth/me", { token: "not-a-real-token" });
    check("me with a made-up token → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("GET", "/api/auth/me", { token: tokenA });
    userA = r.json?.user;
    check("me A (Bearer) → { user, profile }", r.status === 200 && userA?.email === EMAIL_A && typeof r.json?.profile === "object" && r.json.profile !== null, r.json);
    check("me: user has exactly id,email,username,age_confirmed,age_band,is_admin,created_at", JSON.stringify(Object.keys(userA ?? {}).sort()) === JSON.stringify(["age_band", "age_confirmed", "created_at", "email", "id", "is_admin", "username"]), Object.keys(userA ?? {}));
    check("R8: me.onboarding for a code sent without quiz answers → { has_answers: false, has_score: false }", JSON.stringify(r.json?.onboarding) === '{"has_answers":false,"has_score":false}', r.json?.onboarding);
    r = await call("GET", "/api/auth/me", { cookie: cookieB });
    userB = r.json?.user;
    check("me B (cookie) → 200", r.status === 200 && userB?.email === EMAIL_B, r.json);
    check("A and B are different users", !!userA?.id && !!userB?.id && userA.id !== userB.id);

    r = await call("POST", "/api/auth/confirm-age", { token: tokenA, body: { confirmed: false } });
    check("confirm-age { confirmed: false } → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/auth/confirm-age", { body: { confirmed: true } });
    check("confirm-age without session → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("POST", "/api/auth/confirm-age", { token: tokenA, body: { confirmed: true } });
    const at = r.json?.age_confirmed_at;
    check("confirm-age → 200 { age_confirmed: true, age_confirmed_at }", r.status === 200 && r.json?.age_confirmed === true && typeof at === "string" && !Number.isNaN(Date.parse(at)), r.json);
    r = await call("POST", "/api/auth/confirm-age", { token: tokenA, body: { confirmed: true } });
    check("confirm-age twice keeps the first timestamp (idempotent)", r.status === 200 && r.json?.age_confirmed_at === at, r.json);
    r = await call("GET", "/api/auth/me", { token: tokenA });
    check("me A now says age_confirmed true", r.json?.user?.age_confirmed === true, r.json?.user);
  }

  section("password and login");
  {
    let r = await call("POST", "/api/auth/password", { token: tokenA, body: { password: "short" } });
    check("password under 8 chars → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/auth/password", { body: { password: "long enough 123" } });
    check("password without session → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("POST", "/api/auth/login", { body: { email: EMAIL_A, password: "long enough 123" } });
    check("login before a password is set → 401 invalid_login", isErr(r, 401, "invalid_login"), r.json);
    r = await call("POST", "/api/auth/password", { token: tokenA, body: { password: "long enough 123" } });
    check("set password → 200 { ok: true }", r.status === 200 && r.json?.ok === true, r.json);
    r = await call("POST", "/api/auth/login", { body: { email: EMAIL_A, password: "wrong password 1" } });
    check("login, wrong password → 401 invalid_login", isErr(r, 401, "invalid_login"), r.json);
    r = await call("POST", "/api/auth/login", { body: { email: `nobody-${RUN}@test.invalid`, password: "long enough 123" } });
    check("login, unknown email → 401 invalid_login (same answer)", isErr(r, 401, "invalid_login"), r.json);
    r = await call("POST", "/api/auth/login", { body: { email: EMAIL_A.toUpperCase(), password: "long enough 123" } });
    const loginToken = r.json?.session_token;
    check("login, right password (email any case) → 200 { session_token, user }", r.status === 200 && typeof loginToken === "string" && r.json?.user?.id === userA?.id, r.json);
    check("login sets the sid cookie too", r.cookies.some((c) => c.startsWith("sid=")));
    r = await call("POST", "/api/auth/logout", { token: loginToken });
    check("logout → 200, cookie cleared", r.status === 200 && r.json?.ok === true && r.cookies.some((c) => c.startsWith("sid=;") || /Max-Age=0/i.test(c)), { body: r.json, cookies: r.cookies.map((c) => c.split(";").slice(1).join(";")) });
    r = await call("GET", "/api/auth/me", { token: loginToken });
    check("the logged-out session no longer works → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("GET", "/api/auth/me", { token: tokenA });
    check("A's other session still works after that logout", r.status === 200, r.status);
    r = await call("POST", "/api/auth/logout");
    check("logout without session → 401", isErr(r, 401, "unauthorized"), r.json);
  }

  section("profile");
  {
    let r = await call("GET", "/api/profile");
    check("GET /api/profile without session → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("GET", "/api/profile", { token: tokenA });
    const p = r.json?.profile;
    check("GET /api/profile → defaults", r.status === 200 && Array.isArray(p?.goals) && p.goals.length === 0 && p?.units === "imperial" && p?.notify_morning === "07:30" && p?.notify_evening === "20:00" && p?.muted === false && p?.timezone === "America/Los_Angeles" && p?.avatar_url === null, p);

    const patch = { name: "Test A", username: USERNAME_A, goals: ["social", "fitness", "social"], units: "metric", height_cm: 180, weight_kg: 75.5, timezone: "Europe/London", notify_morning: "06:45", notify_evening: "21:15", muted: true, minutes_per_day: 30 };
    r = await call("PATCH", "/api/profile", { token: tokenA, body: patch });
    const q = r.json?.profile;
    check("PATCH /api/profile (every field) → 200 and every value saved", r.status === 200 && q?.name === "Test A" && q?.username === USERNAME_A && JSON.stringify(q?.goals) === '["social","fitness"]' && q?.units === "metric" && q?.height_cm === 180 && q?.weight_kg === 75.5 && q?.timezone === "Europe/London" && q?.notify_morning === "06:45" && q?.notify_evening === "21:15" && q?.muted === true && q?.minutes_per_day === 30, r.json);
    r = await call("GET", "/api/profile", { token: tokenA });
    check("GET /api/profile reads the saved values back", r.json?.profile?.timezone === "Europe/London" && r.json?.profile?.muted === true, r.json?.profile);
    r = await call("PATCH", "/api/profile", { token: tokenA, body: { name: null } });
    check("PATCH name: null clears it, leaves the rest", r.status === 200 && r.json?.profile?.name === null && r.json?.profile?.units === "metric", r.json?.profile);
    r = await call("GET", "/api/auth/me", { token: tokenA });
    check("me shows the new username", r.json?.user?.username === USERNAME_A, r.json?.user);

    const bads: [string, unknown][] = [
      ["goals with an unknown goal", { goals: ["wealth"] }],
      ["unknown field", { favourite_colour: "blue" }],
      ["unknown timezone", { timezone: "Mars/Olympus" }],
      ["notify time 25:00", { notify_morning: "25:00" }],
      ["username with a space", { username: "has space" }],
      ["height as a string", { height_cm: "180" }],
      ["minutes_per_day 1000", { minutes_per_day: 1000 }],
      ["units 'stone'", { units: "stone" }],
    ];
    for (const [label, b] of bads) {
      r = await call("PATCH", "/api/profile", { token: tokenA, body: b });
      check(`PATCH ${label} → 400 validation_failed`, isErr(r, 400, "validation_failed"), r.json);
    }
    r = await call("PATCH", "/api/profile", { cookie: cookieB, body: { username: USERNAME_A } });
    check("B takes A's username → 409 username_taken", isErr(r, 409, "username_taken"), r.json);
    r = await call("PATCH", "/api/profile", { cookie: cookieB, body: { username: USERNAME_A.toUpperCase() } });
    check("B takes A's username in capitals → 409 (case-insensitive)", isErr(r, 409, "username_taken"), r.json);
    r = await call("PATCH", "/api/profile", { token: tokenA, body: { username: USERNAME_A } });
    check("A re-saves own username → 200", r.status === 200, r.json);
    r = await call("GET", "/api/profile", { cookie: cookieB });
    check("B's profile is untouched by A's changes", r.status === 200 && r.json?.profile?.username === null && r.json?.profile?.units === "imperial", r.json?.profile);

    // Phase A (R9): the two reminder switches in Settings.
    check("R9: GET /api/profile → notify_streak_risk and notify_plan_ready default to true", r.json?.profile?.notify_streak_risk === true && r.json?.profile?.notify_plan_ready === true, r.json?.profile);
    r = await call("PATCH", "/api/profile", { token: tokenA, body: { notify_streak_risk: false, notify_plan_ready: false } });
    const off = await call("GET", "/api/profile", { token: tokenA });
    const badSwitch = await call("PATCH", "/api/profile", { token: tokenA, body: { notify_plan_ready: "no" } });
    check("R9: PATCH both switches off → saved and read back false; a non-boolean → 400", r.status === 200 && r.json?.profile?.notify_streak_risk === false && r.json?.profile?.notify_plan_ready === false && off.json?.profile?.notify_streak_risk === false && off.json?.profile?.notify_plan_ready === false && isErr(badSwitch, 400, "validation_failed"), { patch: r.json?.profile, get: off.json?.profile, bad: badSwitch.json });
    await call("PATCH", "/api/profile", { token: tokenA, body: { notify_streak_risk: true, notify_plan_ready: true } });
  }

  section("avatar (stored in D1, no R2)");
  let lastAvatar: Uint8Array = new Uint8Array(0);
  {
    let r = await call("GET", "/api/profile/avatar", { token: tokenA });
    check("GET avatar before any upload → 404", isErr(r, 404, "not_found"), r.json);
    const jpg = fakeJpeg(40_000);
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: b64(jpg) } });
    const key1 = r.json?.avatar_key;
    check("PUT avatar base64 JPEG → 200 { avatar_key, avatar_url, mime, bytes }", r.status === 200 && typeof key1 === "string" && r.json?.mime === "image/jpeg" && r.json?.bytes === jpg.length && r.json?.avatar_url === `/api/profile/avatar?v=${key1}`, r.json);
    r = await call("GET", "/api/profile/avatar", { token: tokenA });
    check("GET avatar → the same bytes, image/jpeg", r.status === 200 && r.headers.get("content-type") === "image/jpeg" && sameBytes(r.bytes, jpg), { status: r.status, type: r.headers.get("content-type"), len: r.bytes.length });
    r = await call("GET", "/api/profile", { token: tokenA });
    check("profile.avatar_key points at the photo", r.json?.profile?.avatar_key === key1, r.json?.profile?.avatar_key);

    const png = fakePng(20_000);
    const form = new FormData();
    form.append("image", new Blob([png], { type: "image/png" }), "a.png");
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, raw: form });
    const key2 = r.json?.avatar_key;
    check("PUT avatar multipart PNG → 200, replaces the old one", r.status === 200 && r.json?.mime === "image/png" && typeof key2 === "string" && key2 !== key1, r.json);
    r = await call("GET", "/api/profile/avatar", { token: tokenA });
    check("GET avatar → the PNG now", r.status === 200 && r.headers.get("content-type") === "image/png" && sameBytes(r.bytes, png), r.headers.get("content-type"));

    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: b64(new TextEncoder().encode("this is not an image at all")) } });
    check("PUT avatar that is not an image → 400 bad_photo", isErr(r, 400, "bad_photo"), r.json);
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: "%%%not base64%%%" } });
    check("PUT avatar with broken base64 → 400 bad_photo", isErr(r, 400, "bad_photo"), r.json);
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: b64(fakeJpeg(1_600_000)) } });
    check("PUT avatar 1.6 MB → 413 photo_too_large", isErr(r, 413, "photo_too_large"), r.json);
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: b64(fakeJpeg(210 * 1024)) } });
    check("R10: PUT avatar 210 KB → 413 photo_too_large (avatars ≤ 200 KB)", isErr(r, 413, "photo_too_large") && r.json?.error?.max_bytes === 200 * 1024, r.json);
    const big = fakeJpeg(195 * 1024);
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: `data:image/jpeg;base64,${b64(big)}` } });
    check("PUT avatar 195 KB as a data: URL → 200 (under the 200 KB avatar cap)", r.status === 200 && r.json?.bytes === big.length, r.json);
    r = await call("GET", "/api/profile/avatar", { token: tokenA });
    check("GET the 195 KB avatar back byte-for-byte", r.status === 200 && sameBytes(r.bytes, big), r.bytes.length);
    lastAvatar = big;
    r = await call("PUT", "/api/profile/avatar", { body: { image: b64(jpg) } });
    check("PUT avatar without session → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("GET", "/api/profile/avatar", { cookie: cookieB });
    check("B cannot get an avatar (B has none; A's is not reachable) → 404", isErr(r, 404, "not_found"), r.json);

    // B uploads and deletes one, to prove DELETE works and leaves nothing.
    r = await call("PUT", "/api/profile/avatar", { cookie: cookieB, body: { image: b64(jpg) } });
    check("B uploads an avatar → 200", r.status === 200, r.json);
    r = await call("DELETE", "/api/profile/avatar", { cookie: cookieB });
    check("DELETE /api/profile/avatar → 200 { deleted: true }", r.status === 200 && r.json?.deleted === true, r.json);
    r = await call("GET", "/api/profile/avatar", { cookie: cookieB });
    check("B's avatar is gone → 404", isErr(r, 404, "not_found"), r.json);
  }

  section("export");
  {
    let r = await call("GET", "/api/export");
    check("GET /api/export without session → 401", isErr(r, 401, "unauthorized"), r.json);
    // Part A: a code waiting for A's address is A's data too (exported without its hash).
    const waiting = await sendCode(EMAIL_A);
    check("a new code for A (to see it in the export)", !!waiting.code, waiting.res.json);
    r = await call("GET", "/api/export", { token: tokenA });
    const t = r.json?.tables ?? {};
    check("GET /api/export → 200 JSON download", r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("application/json") && (r.headers.get("content-disposition") ?? "").startsWith("attachment"), { status: r.status, cd: r.headers.get("content-disposition") });
    check("export has users, profiles, sessions, photos, sign_in_codes, magic_links, invite_codes", ["users", "profiles", "sessions", "photos", "sign_in_codes", "magic_links", "invite_codes"].every((k) => Array.isArray(t[k])), Object.keys(t));
    check("export users: A only, no password_hash", t.users?.length === 1 && t.users[0].id === userA?.id && !("password_hash" in t.users[0]) && t.users[0].age_confirmed_at, t.users);
    check("export sessions: A's, no token_hash", t.sessions?.length >= 1 && t.sessions.every((s: any) => s.user_id === userA?.id && !("token_hash" in s)), t.sessions?.map((s: any) => Object.keys(s)));
    check("export sign_in_codes: the one code waiting for A's email, no code_hash, never the code", t.sign_in_codes?.length === 1 && t.sign_in_codes[0].email === EMAIL_A && !("code_hash" in t.sign_in_codes[0]) && !r.text.includes(waiting.code ?? "no-code"), t.sign_in_codes);
    check("export magic_links (retired in Part A): none for A", t.magic_links?.length === 0, t.magic_links?.length);
    check("export profiles: A's saved values", t.profiles?.length === 1 && t.profiles[0].units === "metric" && t.profiles[0].user_id === userA?.id, t.profiles);
    const ph = t.photos ?? [];
    check("export photos: exactly one (old avatars were removed), listed by id and URL with its size, no bytes (R12)", ph.length === 1 && ph[0].kind === "avatar" && !("bytes" in ph[0]) && ph[0].size_bytes === lastAvatar.length && ph[0].url === `/api/profile/avatar?v=${ph[0].id}`, ph);
    check("export never contains B's rows", !r.text.includes(userB?.id ?? "no-id") && !r.text.includes(EMAIL_B));
    r = await call("GET", "/api/export", { cookie: cookieB });
    check("export B: B's rows only, no photos left after delete", r.status === 200 && r.json?.tables?.users?.[0]?.id === userB?.id && r.json?.tables?.photos?.length === 0 && !r.text.includes(userA?.id ?? "no-id"), r.json?.tables?.photos);
  }

  section("logout everywhere");
  {
    const again = await signIn(EMAIL_A); // existing user: no invite code needed
    check("existing user gets a sign-in code without an invite code and signs in", !!again);
    const second = again?.token ?? "";
    let r = await call("POST", "/api/auth/logout-all", { token: second });
    check("logout-all → 200, ended every session of A (≥ 2)", r.status === 200 && r.json?.ok === true && r.json?.sessions_ended >= 2, r.json);
    const [x, y] = await Promise.all([call("GET", "/api/auth/me", { token: tokenA }), call("GET", "/api/auth/me", { token: second })]);
    check("both of A's sessions are dead → 401", isErr(x, 401, "unauthorized") && isErr(y, 401, "unauthorized"), [x.status, y.status]);
    r = await call("GET", "/api/auth/me", { cookie: cookieB });
    check("B is still signed in", r.status === 200, r.status);
    const fresh = await signIn(EMAIL_A);
    tokenA = fresh?.token ?? "";
    live[0]!.token = tokenA;
    check("A signs in again", !!tokenA);
  }

  // ================================================================== PHASE 2
  await phase2(tokenA, cookieB, userA, userB);

  // ================================================================== PHASE A (R8: answers travel with the link)
  await phaseAOnboarding(tokenA);

  // ================================================================== PHASE 3
  await phase3(tokenA, cookieB, userA);

  // ================================================================== PHASE 4
  await phase4(tokenA, cookieB, userA);

  // ================================================================== PHASE 5
  await phase5(tokenA, cookieB, userA, userB);

  // ================================================================== FIX ROUND (24 Sep 2026)
  await fixRound(tokenA, cookieB, userB);

  section("phase A (R11): plain requests write nothing to D1 (in-memory limiter)");
  try {
    d1Query(TEST_DB, "DELETE FROM rate_limits WHERE key LIKE 'api:%'", true);
    const x = await call("GET", "/api/xp", { token: tokenA });
    const x2 = await call("GET", "/api/streak", { token: tokenA });
    const rows = d1Query(TEST_DB, "SELECT key FROM rate_limits WHERE key LIKE 'api:%'", true);
    // BH-40: a signed-in request counts against its user, 240 a minute (still in memory).
    check("R11: after the api:<ip> rows are deleted, GET /api/xp and /api/streak (200, signed in: X-RateLimit-Limit 240, BH-40) leave no api:<ip> row in rate_limits", x.status === 200 && x2.status === 200 && x.headers.get("x-ratelimit-limit") === "240" && rows.length === 0, { x: x.status, x2: x2.status, rows: rows.length });
  } catch (err) {
    check("R11 rate_limits query ran", false, String(err).slice(0, 200));
  }

  section("delete account");
  {
    let r = await call("DELETE", "/api/account", { token: tokenA, body: { confirm: "delete" } });
    check('DELETE /api/account { confirm: "delete" } → 400', isErr(r, 400, "validation_failed"), r.json);
    r = await call("DELETE", "/api/account", { token: tokenA, body: {} });
    check("DELETE /api/account {} → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("DELETE", "/api/account", { body: { confirm: "DELETE" } });
    check("DELETE /api/account without session → 401", isErr(r, 401, "unauthorized"), r.json);
    const waitingA = await sendCode(EMAIL_A);
    check("a code waiting for A's address before the delete", !!waitingA.code, waitingA.res.json);
    r = await call("DELETE", "/api/account", { token: tokenA, body: { confirm: "DELETE" } });
    check("DELETE /api/account A → 200 { deleted, rows_deleted, photos_deleted: 2 (avatar + progress photo) }", r.status === 200 && r.json?.deleted === true && r.json?.rows_deleted >= 5 && r.json?.photos_deleted === 2, r.json);
    if (r.status === 200) live[0]!.token = undefined;
    try {
      const n = d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM sign_in_codes WHERE email = ${sqlStr(EMAIL_A)}`, true)[0]?.n;
      check("account delete removed the code waiting for A's address", n === 0, n);
    } catch (err) {
      check("test D1: A's sign-in codes", false, String(err).slice(0, 200));
    }
    r = await call("GET", "/api/auth/me", { token: tokenA });
    check("A's session is gone → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("POST", "/api/auth/login", { body: { email: EMAIL_A, password: "long enough 123" } });
    check("A's password no longer logs in → 401", isErr(r, 401, "invalid_login"), r.json);
    const again = await sendCode(EMAIL_A);
    check("A's email is a stranger again: can sign up again with no invite code → 200 with a code", again.res.status === 200 && !!again.code, again.res.json);
    try {
      d1Query(TEST_DB, `DELETE FROM sign_in_codes WHERE email = ${sqlStr(EMAIL_A)}`, true);
    } catch (err) {
      check("test D1: A's new sign-in code removed", false, String(err).slice(0, 200));
    }
    r = await call("DELETE", "/api/account", { cookie: cookieB, body: { confirm: "DELETE" } });
    check("DELETE /api/account B (cookie) → 200", r.status === 200 && r.json?.deleted === true && r.json?.photos_deleted === 0, r.json);
    if (r.status === 200) live[1]!.cookie = undefined;
    r = await call("GET", "/api/profile", { cookie: cookieB });
    check("B's cookie is dead → 401", isErr(r, 401, "unauthorized"), r.json);
  }

  section("rate limit: auth routes 10 a minute per IP");
  {
    // Start from a fresh window so the count is exact.
    const probe = remaining["auth"];
    if (probe && Date.now() < probe.resetAt) {
      const ms = probe.resetAt - Date.now() + 1500;
      console.log(`  ..    waiting ${Math.ceil(ms / 1000)} s for a fresh auth window`);
      await sleep(ms);
    }
    const codes: number[] = [];
    let last: Res | null = null;
    for (let i = 0; i < 11; i++) {
      last = await call("POST", "/api/auth/login", { body: { email: `nobody-${RUN}@test.invalid`, password: "whatever 123" }, noPace: true });
      codes.push(last.status);
    }
    check("10 logins in a minute are answered (401 each)", codes.slice(0, 10).every((s) => s === 401), codes);
    check("the 11th → 429 rate_limited with retry_after_seconds and Retry-After", !!last && isErr(last, 429, "rate_limited") && Number(last.json?.error?.retry_after_seconds) > 0 && Number(last.headers.get("retry-after")) > 0, last?.json);
    const other = await call("GET", "/api/health", { noPace: true });
    check("other routes are a separate bucket (still 200)", other.status === 200, other.status);
  }

  section("nothing left behind");
  try {
    phase5Leftovers();
    const rows = d1Query(TEST_DB, `SELECT (SELECT COUNT(*) FROM users WHERE email LIKE 'p1-${RUN}-%') AS users, (SELECT COUNT(*) FROM sign_in_codes WHERE email LIKE 'p1-${RUN}-%' OR email LIKE 'pa-${RUN}-%' OR email LIKE 'fx-${RUN}-%') AS links, (SELECT COUNT(*) FROM photos WHERE user_id IN ('${userA?.id ?? "-"}','${userB?.id ?? "-"}')) AS photos, (SELECT COUNT(*) FROM sessions WHERE user_id IN ('${userA?.id ?? "-"}','${userB?.id ?? "-"}')) AS sessions, (SELECT COUNT(*) FROM profiles WHERE user_id IN ('${userA?.id ?? "-"}','${userB?.id ?? "-"}')) AS profiles`, true);
    const c = rows[0] ?? {};
    check("test D1: 0 users, sign-in codes, photos, sessions, profiles left from this run", c.users === 0 && c.links === 0 && c.photos === 0 && c.sessions === 0 && c.profiles === 0, c);
    const ids = `'${userA?.id ?? "-"}','${userB?.id ?? "-"}'`;
    const p2 = ["plans", "plan_tasks", "task_completions", "journal_entries", "xp_events", "streaks", "streak_freezes", "user_badges", "quest_progress", "quiz_answers", "confidence_history", "usage_counters", "model_calls", "scans", "meals", "recipes", "coach_threads", "coach_messages", "voice_sessions", "workouts", "workout_sets", "routines", "routine_exercises", "bodyweight_log", "progress_photos", "focus_sessions", "focus_breaks", "focus_settings", "breathing_sessions"];
    const left = d1Query(TEST_DB, `SELECT ${p2.map((t) => `(SELECT COUNT(*) FROM ${t} WHERE user_id IN (${ids})) AS ${t}`).join(", ")}`, true)[0] ?? {};
    check("test D1: 0 rows left in every Phase 2, 3, 4 and A table", p2.every((t) => left[t] === 0), left);
    const p5 = d1Query(TEST_DB, `SELECT (SELECT COUNT(*) FROM friendships WHERE user_id IN (${ids}) OR friend_id IN (${ids})) AS friendships, (SELECT COUNT(*) FROM challenges WHERE creator_id IN (${ids}) OR opponent_id IN (${ids})) AS challenges, (SELECT COUNT(*) FROM push_subscriptions WHERE user_id IN (${ids})) AS push_subscriptions, (SELECT COUNT(*) FROM notifications WHERE user_id IN (${ids})) AS notifications, (SELECT COUNT(*) FROM invite_codes WHERE owner_user_id IN (${ids})) AS invite_codes, (SELECT COUNT(*) FROM test_push_inbox WHERE sink_id LIKE '%-${RUN}-%') AS push_inbox, (SELECT COUNT(*) FROM invite_codes WHERE code = 'P5-${RUN.toUpperCase()}') AS admin_codes`, true)[0] ?? {};
    check("test D1: 0 rows left in every Phase 5 table (both sides of friendships and challenges), fake push inbox emptied", Object.values(p5).every((n) => n === 0) && Object.keys(p5).length === 7, p5);
    const del = d1Query(TEST_DB, "SELECT COUNT(*) AS n FROM deletions WHERE completed_at > datetime('now','-1 hour')", true);
    check("test D1: deletions log has the two deletes (hashes only)", (del[0]?.n ?? 0) >= 2, del);
  } catch (err) {
    check("test D1 leftover query ran", false, String(err).slice(0, 200));
  }

  section("phase A (R12): no error 1102 in the whole run");
  check(`R12: no response in this run was a Cloudflare error 1102 (CPU limit)`, seen1102.length === 0, seen1102);

  section("live Worker (read-only, no mail)");
  {
    const h = await fetch(LIVE_URL + "/api/health").then(async (r) => ({ status: r.status, json: (await r.json().catch(() => null)) as any }));
    check("live /api/health → 200, db ok, r2 not_used", h.status === 200 && h.json?.db === "ok" && h.json?.r2 === "not_used", h.json);
    try {
      const out = wrangler(["secret", "list"]);
      check("live Worker has no TEST_MAGIC_BYPASS secret", out.includes("SESSION_SECRET") && !out.includes("TEST_MAGIC_BYPASS"));
      const outT = wrangler(["secret", "list", "--env", "test"]);
      check("test Worker has no RESEND_API_KEY (cannot send mail)", outT.includes("TEST_MAGIC_BYPASS") && !outT.includes("RESEND_API_KEY"));
      // Part C: nor Ethan's Gmail script (it would send real mail from his Gmail).
      check("test Worker has no GMAIL_SCRIPT_URL / GMAIL_SCRIPT_SECRET (Part C: cannot send through Gmail)", outT.includes("TEST_MAGIC_BYPASS") && !outT.includes("GMAIL_SCRIPT"));
      check("both Workers have VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (Web Push)", [out, outT].every((o) => o.includes("VAPID_PUBLIC_KEY") && o.includes("VAPID_PRIVATE_KEY")));
    } catch (err) {
      check("wrangler secret list ran", false, String(err).slice(0, 200));
    }
  }
}

// ------------------------------------------------------------------ Phase 2 (§4.4–4.8, §5.2, §6, weekly cron)

const ADMIN = secret("test-admin-token");
const addDaysT = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const flat = (days: any[]) => days.flatMap((d: any) => d.tasks);

async function phase2(tokenA: string, cookieB: string, userA: any, userB: any) {
  const A = { token: tokenA };
  const B = { cookie: cookieB };

  section("phase 2: every §4.4–4.8 route needs a session and 18+ (age_required)");
  {
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/quiz/answers"], ["PUT", "/api/quiz/answers", { answers: {} }], ["POST", "/api/quiz/complete"],
      ["GET", "/api/programs"], ["GET", "/api/programs/current"], ["POST", "/api/programs/social-starter/start"],
      ["GET", "/api/plan/today"], ["GET", "/api/plan/week"], ["POST", "/api/plan/generate", {}], ["PUT", "/api/plan/note", { note: "x" }],
      ["POST", "/api/tasks", {}], ["PATCH", "/api/tasks/x", { xp: 20 }], ["DELETE", "/api/tasks/x"], ["PUT", "/api/tasks/reorder", {}],
      ["POST", "/api/tasks/x/complete", {}], ["POST", "/api/tasks/x/uncomplete"], ["POST", "/api/tasks/x/skip"], ["GET", "/api/journal"],
      ["GET", "/api/xp"], ["GET", "/api/xp/events"], ["GET", "/api/streak"], ["POST", "/api/streak/freeze"], ["GET", "/api/streak/calendar"], ["GET", "/api/badges"],
      ["GET", "/api/quests"], ["POST", "/api/quests", { quest_key: "tasks_10" }], ["DELETE", "/api/quests/tasks_10"],
    ];
    let noSession = 0;
    let gated = 0;
    const bad: string[] = [];
    for (const [m, p, b] of routes) {
      const r1 = await call(m, p, { body: b });
      if (isErr(r1, 401, "unauthorized")) noSession++;
      else bad.push(`${m} ${p} no session → ${r1.status}`);
      const r2 = await call(m, p, { ...B, body: b });
      if (isErr(r2, 403, "age_required")) gated++;
      else bad.push(`${m} ${p} under-18 → ${r2.status}`);
    }
    check(`all ${routes.length} routes → 401 without a session`, noSession === routes.length, bad);
    check(`all ${routes.length} routes → 403 age_required before confirm-age (user B)`, gated === routes.length, bad);
    const r = await call("POST", "/api/auth/confirm-age", { ...B, body: { confirmed: true } });
    check("B confirms age → 200", r.status === 200, r.json);
    const q = await call("GET", "/api/quiz/answers", B);
    check("B passes the gate afterwards (GET /api/quiz/answers → 200)", q.status === 200, q.status);

    // Phase A (R7): the quiz itself is public (onboarding runs before an account exists).
    const pub = await call("GET", "/api/quiz");
    check("R7: GET /api/quiz without a session → 200, the 20 steps", pub.status === 200 && pub.json?.steps?.length === 20, { status: pub.status, n: pub.json?.steps?.length });
    const put = await call("PUT", "/api/quiz/answers", { body: { answers: { confidence_now: 5 } } });
    check("R7: PUT /api/quiz/answers without a session → still 401", isErr(put, 401, "unauthorized"), put.json);
  }

  section("phase 2: quiz (§4.4)");
  const answers = {
    age_band: "18_plus", goals: ["social", "fitness"], confidence_now: 4, scary_situations: ["public_speaking", "dating", "groups"],
    speaking_confidence: 3, social_frequency: "monthly", gym_days: 2, workout_experience: "beginner", sleep_hours: 6.5,
    posture: ["rounded_shoulders"], height_weight: { height_cm: 178, weight_kg: 74 }, style_confidence: 5, phone_hours: 5,
    distraction: "social_media", stress_level: 6, chronotype: "night", minutes_per_day: 30, name: "Test A",
    confident_you_text: "Walks into a room and starts talking without rehearsing it first.", program: "social-starter",
  };
  let planId = "";
  let weekStart = "";
  {
    const g = await call("GET", "/api/quiz", A);
    const steps = g.json?.steps ?? [];
    check("GET /api/quiz → 20 steps { step, key, type, question, required }", g.status === 200 && steps.length === 20 && steps.every((s: any) => typeof s.step === "number" && s.key && s.type && s.question && typeof s.required === "boolean"), steps.length);
    const keys = new Set(steps.map((s: any) => s.key));
    check("quiz has every §4.4 key", ["age_band", "goals", "confidence_now", "scary_situations", "gym_days", "sleep_hours", "phone_hours", "distraction", "height_weight", "style_confidence", "posture", "speaking_confidence", "chronotype", "minutes_per_day", "confident_you_text", "program"].every((k) => keys.has(k)), [...keys]);
    check("every step answer in the test fixture is a real key", Object.keys(answers).every((k) => keys.has(k)) && Object.keys(answers).length === 20);

    let r = await call("POST", "/api/quiz/complete", A);
    check("complete before answering → 400 with the missing keys", isErr(r, 400, "validation_failed") && Array.isArray(r.json?.error?.missing) && r.json.error.missing.includes("goals"), r.json);
    const bads: [string, unknown][] = [
      ["unknown question", { answers: { favourite_food: "pizza" } }],
      ["confidence_now 11", { answers: { confidence_now: 11 } }],
      ["goals with 'wealth'", { answers: { goals: ["wealth"] } }],
      ["program 'nope'", { answers: { program: "nope" } }],
      ["minutes_per_day 25 (not an option)", { answers: { minutes_per_day: 25 } }],
      ["no answers wrapper", { confidence_now: 5 }],
    ];
    for (const [label, b] of bads) {
      r = await call("PUT", "/api/quiz/answers", { ...A, body: b });
      check(`PUT answers, ${label} → 400`, isErr(r, 400, "validation_failed"), r.json);
    }
    r = await call("PUT", "/api/quiz/answers", { ...A, body: { answers: { ...answers, program: "foundation-fitness" } } });
    check("PUT all 20 answers → 200 saved 20", r.status === 200 && r.json?.saved === 20 && r.json?.answers?.program === "foundation-fitness", r.json);
    r = await call("PUT", "/api/quiz/answers", { ...A, body: { answers: { program: "social-starter" } } });
    check("PUT one answer again (upsert) → the new value, others kept", r.status === 200 && r.json?.answers?.program === "social-starter" && r.json?.answers?.gym_days === 2, r.json?.answers);

    const expected = score.quizResult(answers as any);
    console.log("  ..    asking the Spark (gpt-oss-20b) for the first 7-day plan …");
    const t0 = Date.now();
    r = await call("POST", "/api/quiz/complete", A);
    const took = Date.now() - t0;
    console.log(`  ..    POST /api/quiz/complete took ${(took / 1000).toFixed(1)} s (model ${r.json?.model_ms ?? "?"} ms)`);
    check("complete → { confidence_score, average: 62, bars (fitness, mindset, social, looks), plan_id }", r.status === 200 && typeof r.json?.confidence_score === "number" && r.json?.average === 62 && typeof r.json?.plan_id === "string" && JSON.stringify(Object.keys(r.json?.bars ?? {})) === '["fitness","mindset","social","looks"]' && ["social", "fitness", "mindset", "looks"].every((k) => typeof r.json?.bars?.[k] === "number"), r.json);
    check("confidence score = §6.1 formula on these answers, looks = R1 rule (style 5, one posture complaint → 57)", r.json?.confidence_score === expected.score && JSON.stringify(r.json?.bars) === JSON.stringify(expected.bars) && r.json?.bars?.looks === 57, { got: r.json?.bars, want: expected.bars });
    check("first plan came from the Spark (plan_source 'model')", r.json?.plan_source === "model", r.json);
    planId = r.json?.plan_id ?? "";

    const w = await call("GET", "/api/plan/week", A);
    weekStart = w.json?.week_start ?? "";
    const days = w.json?.days ?? [];
    console.log(`\n  PLAN FROM THE SPARK  week of ${weekStart}  source=${w.json?.plan?.source}  focus: "${w.json?.plan?.focus_label}" ${w.json?.plan?.focus_pct}%`);
    for (const d of days) console.log(`    ${d.date}  ${d.tasks.map((t: any) => `[${t.slot}] ${t.title}`).join(" · ")}`);
    console.log("");
    check("GET /api/plan/week → 7 days, the model plan", w.status === 200 && days.length === 7 && w.json?.plan?.id === planId && w.json?.plan?.source === "model", { status: w.status, n: days.length });
    // Fix round 1, R1-1: the join week is planned from the join day on (A joined today); the days
    // before it have no tasks, so they are never scored.
    const joinedA = (await call("GET", "/api/plan/today", A)).json?.joined_on ?? "";
    const fromJoin = days.filter((d: any) => d.date >= joinedA);
    check("R1-1: every day from the join day on has 3–6 tasks; the days before it have none", days.length === 7 && fromJoin.length >= 1 && fromJoin.every((d: any) => d.tasks.length >= 3 && d.tasks.length <= 6) && days.filter((d: any) => d.date < joinedA).every((d: any) => d.tasks.length === 0), { joinedA, n: days.map((d: any) => d.tasks.length) });
    check("every planned day has exactly one evening review, in the evening", fromJoin.length >= 1 && fromJoin.every((d: any) => d.tasks.filter((t: any) => t.task_key === "evening_review" && t.slot === "evening").length === 1));
    try {
      const early = d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM plan_tasks WHERE user_id = '${String(userA?.id).replace(/[^A-Z0-9]/g, "")}' AND date < '${joinedA.replace(/[^0-9-]/g, "")}'`, true);
      check("R1-1: test D1: no plan row for A before the join day", early[0]?.n === 0, early);
    } catch (err) {
      check("test D1 R1-1 query ran", false, String(err).slice(0, 200));
    }
    check("days are Monday..Sunday of this week", days.length === 7 && days[0].date === weekStart && days[6].date === addDaysT(weekStart, 6));
    check("task shape { id, title, one_line, why, minutes, xp, icon, kind, position, status }", flat(days).every((t: any) => t.id && t.title && typeof t.minutes === "number" && t.xp >= 10 && t.xp <= 50 && typeof t.position === "number" && t.status === "todo" && "why" in t && "icon" in t && "kind" in t), flat(days)[0]);
    try {
      const rows = d1Query(TEST_DB, `SELECT source, length(model_raw) AS raw FROM plans WHERE id = '${planId.replace(/[^A-Z0-9]/g, "")}'`, true);
      check("test D1: plans.source = 'model' for this plan, raw model JSON kept", rows[0]?.source === "model" && rows[0]?.raw > 100, rows);
      const calls = d1Query(TEST_DB, `SELECT COUNT(*) AS n, SUM(ok) AS ok FROM model_calls WHERE user_id = '${String(userA?.id).replace(/[^A-Z0-9]/g, "")}' AND kind = 'plan'`, true);
      check("model_calls logged the plan call (ok)", calls[0]?.n >= 1 && calls[0]?.ok >= 1, calls);
    } catch (err) {
      check("test D1 plan query ran", false, String(err).slice(0, 200));
    }

    r = await call("POST", "/api/quiz/complete", A);
    check("complete again → same plan, no new model call", r.status === 200 && r.json?.plan_id === planId && r.json?.model_ms === null, r.json);
    const p = await call("GET", "/api/profile", A);
    check("profile now has the quiz's goals, minutes, program, score", JSON.stringify(p.json?.profile?.goals) === '["social","fitness"]' && p.json?.profile?.minutes_per_day === 30 && p.json?.profile?.current_program_id === "social-starter" && p.json?.profile?.confidence_score === expected.score, p.json?.profile);
  }

  section("phase 2: programs (§4.5)");
  {
    let r = await call("GET", "/api/programs", A);
    check("GET /api/programs → the 3 programs of 66 days", r.status === 200 && r.json?.items?.length === 3 && r.json.items.every((p: any) => p.days === 66) && r.json.items.map((p: any) => p.slug).sort().join() === "foundation-fitness,mindset-reset,social-starter", r.json);
    r = await call("GET", "/api/programs/current", A);
    check("current → Social Starter, day 1 of 66, pct 2", r.status === 200 && r.json?.program?.slug === "social-starter" && r.json?.day === 1 && r.json?.days === 66 && r.json?.pct === 2, r.json);
    r = await call("POST", "/api/programs/no-such/start", A);
    check("start an unknown program → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("GET", "/api/programs/current", B);
    check("B has no program yet → program null, day 0", r.status === 200 && r.json?.program === null && r.json?.day === 0, r.json);
    r = await call("POST", "/api/programs/mindset-reset/start", B);
    check("B starts Mindset Reset → day 1", r.status === 200 && r.json?.program?.slug === "mindset-reset" && r.json?.day === 1, r.json);
  }

  section("phase 2: today's plan (§4.6)");
  let today = "";
  let todayTasks: any[] = [];
  {
    const r = await call("GET", "/api/plan/today", A);
    const j = r.json ?? {};
    today = j.date ?? "";
    todayTasks = [...(j.slots?.morning ?? []), ...(j.slots?.afternoon ?? []), ...(j.slots?.evening ?? [])];
    check("GET /api/plan/today → date, focus, completion, week ×7, slots, program, rank, streak", r.status === 200 && typeof today === "string" && typeof j.focus_label === "string" && typeof j.focus_pct === "number" && j.completion_pct === 0 && j.week?.length === 7 && j.program?.program?.slug === "social-starter" && j.rank?.rank_name === "Rookie" && j.streak === 0, j);
    check("today's slots hold today's model tasks", todayTasks.length >= 3 && todayTasks.every((t: any) => t.date === today) && j.plan_id === planId, todayTasks.length);

    // Phase A (R2): the top row (confidence, four bars) and the week panel (week_totals).
    const cf = j.confidence;
    const wt = j.week_totals;
    check("R2: plan/today → confidence { score, delta_vs_last_week, bars fitness/mindset/social/looks } + week_totals { streak_days, xp_this_week, workouts_done, workouts_goal, focus_minutes }", typeof cf?.score === "number" && "delta_vs_last_week" in (cf ?? {}) && JSON.stringify(Object.keys(cf?.bars ?? {})) === '["fitness","mindset","social","looks"]' && JSON.stringify(Object.keys(wt ?? {})) === '["streak_days","xp_this_week","workouts_done","workouts_goal","focus_minutes"]' && Object.values(wt ?? {}).every((v) => typeof v === "number") && wt.workouts_goal === 2 && wt.streak_days === j.streak, { cf, wt });
    check("R2: a new user (one confidence row, from the quiz) → delta_vs_last_week null, the quiz's score and four bars", cf?.delta_vs_last_week === null && cf?.score === score.quizResult(answers as any).score && JSON.stringify(cf?.bars) === JSON.stringify(score.quizResult(answers as any).bars), cf);
  }

  section("phase 2: complete, uncomplete, skip, journal (§4.6, §6.2, §6.3)");
  let xpAfter = 0;
  const doneIds: string[] = [];
  {
    const qBefore = await call("GET", "/api/quests", A);
    check("GET /api/quests → this week's 3 quests", qBefore.status === 200 && qBefore.json?.items?.length === 3 && qBefore.json.items.every((q: any) => q.progress === 0 && q.xp === 150 && q.target >= 1), qBefore.json);
    const tasksQuest = (qBefore.json?.items ?? []).find((q: any) => q.metric === "tasks");

    const t1 = todayTasks.find((t: any) => t.task_key !== "evening_review" && t.kind !== "journal") ?? todayTasks[0];
    let r = await call("POST", `/api/tasks/${t1.id}/complete`, { ...A, body: {} });
    const j = r.json ?? {};
    check("complete a task → 200 { xp_awarded, xp_total, rank, streak, quests_advanced, badges_earned, level_up }", r.status === 200 && typeof j.xp_awarded === "number" && typeof j.xp_total === "number" && j.rank?.rank_name && Array.isArray(j.quests_advanced) && Array.isArray(j.badges_earned) && j.level_up === false, j);
    check("first task pays its XP + streak day 20 + badge 'Day One' 50", j.xp_breakdown?.task === t1.xp && j.xp_breakdown?.streak === 20 && j.badges_earned?.some((b: any) => b.key === "first_task" && b.xp_awarded === 50), j.xp_breakdown);
    check("streak is 1", j.streak === 1, j.streak);
    check("xp_total = sum of the awards", j.xp_total === j.xp_awarded, { total: j.xp_total, awarded: j.xp_awarded });
    if (tasksQuest) check("the 'tasks' quest moved by one", j.quests_advanced?.some((q: any) => q.key === tasksQuest.key && q.progress === 1), j.quests_advanced);
    doneIds.push(t1.id);
    xpAfter = j.xp_total;

    r = await call("POST", `/api/tasks/${t1.id}/complete`, { ...A, body: {} });
    check("complete the same task again → 200, xp_awarded 0 (idempotent)", r.status === 200 && r.json?.xp_awarded === 0 && r.json?.xp_total === xpAfter, r.json);
    r = await call("POST", `/api/tasks/${t1.id}/uncomplete`, A);
    check("uncomplete → status todo, the XP its tick paid taken back (R2-7)", r.status === 200 && r.json?.task?.status === "todo" && r.json?.xp_taken_back === j.xp_awarded && r.json?.xp_total === xpAfter - j.xp_awarded, r.json);
    r = await call("GET", "/api/plan/today", A);
    check("today shows it as todo again", [...r.json.slots.morning, ...r.json.slots.afternoon, ...r.json.slots.evening].find((t: any) => t.id === t1.id)?.status === "todo");
    r = await call("POST", `/api/tasks/${t1.id}/complete`, { ...A, body: {} });
    check("complete it again after uncomplete → done, the same pay again (R2-7), so the total is as after the first tick", r.status === 200 && r.json?.task?.status === "done" && r.json?.xp_awarded === j.xp_awarded && r.json?.xp_total === xpAfter, r.json);

    const review = todayTasks.find((t: any) => t.task_key === "evening_review");
    r = await call("POST", `/api/tasks/${review.id}/complete`, { ...A, body: { journal: "Talked to the barista. Nervous but fine." } });
    check("complete the evening review with journal text → 200, XP, no second streak day", r.status === 200 && r.json?.xp_breakdown?.task === review.xp && r.json?.xp_breakdown?.streak === 0 && r.json?.task?.journal === "Talked to the barista. Nervous but fine.", r.json);
    xpAfter = r.json?.xp_total ?? xpAfter;
    doneIds.push(review.id);
    r = await call("GET", "/api/journal", A);
    check("GET /api/journal → the entry, with the task title", r.status === 200 && r.json?.items?.some((e: any) => e.body.startsWith("Talked to the barista") && e.title === review.title && e.date === today), r.json);
    r = await call("GET", "/api/journal?from=2026-13-01", A);
    check("journal with a bad date → 400", isErr(r, 400, "validation_failed"), r.json);

    const t3 = todayTasks.find((t: any) => !doneIds.includes(t.id));
    r = await call("POST", `/api/tasks/${t3.id}/skip`, A);
    check("skip → status skipped", r.status === 200 && r.json?.task?.status === "skipped", r.json);
    r = await call("POST", `/api/tasks/${t3.id}/complete`, { ...A, body: { date: addDaysT(today, -1) } });
    check("complete with a date that is not the task's → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", `/api/tasks/01NOSUCHTASK0000000000000/complete`, { ...A, body: {} });
    check("complete an unknown task → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/tasks/${t1.id}/complete`, { ...B, body: {} });
    check("B cannot complete A's task → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/tasks/${t1.id}/complete`, { ...A, body: { journal: "" } });
    check("empty journal text → 400", isErr(r, 400, "validation_failed"), r.json);

    r = await call("GET", "/api/plan/today", A);
    const all = [...r.json.slots.morning, ...r.json.slots.afternoon, ...r.json.slots.evening];
    check("completion_pct = done / today's tasks", r.json?.completion_pct === Math.round((2 / all.length) * 100), { pct: r.json?.completion_pct, n: all.length });
    check("the week strip shows today's done_pct", r.json?.week?.find((d: any) => d.date === today)?.done_pct === r.json?.completion_pct);
    const xpNow = (await call("GET", "/api/xp", A)).json?.total;
    check("R2: week_totals.xp_this_week moved with the completed tasks (= all of A's XP, all earned this week)", typeof xpNow === "number" && xpNow > 0 && r.json?.week_totals?.xp_this_week === xpNow, { wt: r.json?.week_totals, xpNow });

    // R2 delta: a row for last week (TEST D1 only), then the difference shows; the row is removed again.
    const lastWeek = addDaysT(weekStart, -7);
    try {
      d1Query(TEST_DB, `INSERT INTO confidence_history (id, user_id, week_start, score, social, fitness, mindset, looks, completion_pct, created_at, updated_at) VALUES ('TESTR2${RUN}', '${String(userA?.id).replace(/[^A-Z0-9]/g, "")}', '${lastWeek}', 50, 50, 50, 50, NULL, 40, '${lastWeek}T12:00:00.000Z', '${lastWeek}T12:00:00.000Z')`, true);
      const t = await call("GET", "/api/plan/today", A);
      const sc = t.json?.confidence?.score;
      check("R2: after a second history row (last week, score 50) → delta_vs_last_week = score − 50", typeof sc === "number" && t.json?.confidence?.delta_vs_last_week === sc - 50, t.json?.confidence);
    } catch (err) {
      check("R2 history row written", false, String(err).slice(0, 200));
    } finally {
      try { d1Query(TEST_DB, `DELETE FROM confidence_history WHERE id = 'TESTR2${RUN}'`, true); } catch { /* the leftover check would show it */ }
    }

    // R2 statement budget: the whole request, middleware included, ≤ 20 D1 statements (free plan: 50).
    const logged = await loggedD1Count("/api/plan/today", () => call("GET", "/api/plan/today", A));
    console.log(`  ..    wrangler tail: GET /api/plan/today logged d1=${logged.d1} (${logged.seen} log lines read)`);
    check("R2: the request log line for GET /api/plan/today says d1 ≤ 20 statements", typeof logged.d1 === "number" && logged.d1 > 0 && logged.d1 <= 20, logged);
  }

  section("phase 2: custom tasks, edit XP, reorder, delete (§4.6)");
  let dailySeries = "";
  {
    const base = { title: "Text one old friend", minutes: 5, slot: "evening", xp: 25, date: today };
    const daysLeft = 7 - ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7);
    let r = await call("POST", "/api/tasks", { ...A, body: { ...base, recurrence: "daily" } });
    dailySeries = r.json?.series_id ?? "";
    check(`POST /api/tasks daily from today → 201, one copy per day to Sunday (${daysLeft})`, r.status === 201 && r.json?.tasks?.length === daysLeft && r.json.tasks.every((t: any) => t.custom === true && t.recurrence === "daily" && t.xp === 25), r.json);
    const bads: [string, unknown][] = [
      ["xp 60", { ...base, xp: 60 }], ["xp 5", { ...base, xp: 5 }], ["slot 'night'", { ...base, slot: "night" }],
      ["date a year ahead", { ...base, date: addDaysT(today, 365) }], ["no title", { ...base, title: "" }], ["recurrence 'monthly'", { ...base, recurrence: "monthly" }],
    ];
    for (const [label, b] of bads) {
      r = await call("POST", "/api/tasks", { ...A, body: b });
      check(`POST /api/tasks ${label} → 400`, isErr(r, 400, "validation_failed"), r.json);
    }
    r = await call("POST", "/api/tasks", { ...A, body: { ...base, title: "Stretch at lunch", slot: "afternoon", xp: 15, recurrence: "none" } });
    const single = r.json?.task;
    check("POST /api/tasks one-off → 201, one task", r.status === 201 && r.json?.tasks?.length === 1 && single?.recurrence === "none", r.json);

    // Edit XP on a model task (the complaint: "cannot change task XP").
    const modelTask = todayTasks.find((t: any) => !doneIds.includes(t.id) && t.status === "todo" && !t.custom) ?? todayTasks[2];
    r = await call("PATCH", `/api/tasks/${modelTask.id}`, { ...A, body: { xp: 45, title: "Renamed task" } });
    check("PATCH a model task's xp to 45 and title → 200", r.status === 200 && r.json?.task?.xp === 45 && r.json?.task?.title === "Renamed task", r.json);
    r = await call("PATCH", `/api/tasks/${modelTask.id}`, { ...A, body: { xp: 51 } });
    check("PATCH xp 51 → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("PATCH", `/api/tasks/${modelTask.id}`, { ...A, body: {} });
    check("PATCH with nothing → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("PATCH", `/api/tasks/${modelTask.id}`, { ...B, body: { xp: 20 } });
    check("B cannot edit A's task → 404", isErr(r, 404, "not_found"), r.json);

    // Reorder today's evening slot, reversed.
    r = await call("GET", "/api/plan/today", A);
    const evening = r.json.slots.evening.map((t: any) => t.id);
    const reversed = [...evening].reverse();
    r = await call("PUT", "/api/tasks/reorder", { ...A, body: { date: today, slot: "evening", ids: reversed } });
    check("PUT /api/tasks/reorder (evening reversed) → positions 0..n in that order", r.status === 200 && JSON.stringify(r.json?.tasks?.map((t: any) => t.id)) === JSON.stringify(reversed) && r.json.tasks.every((t: any, i: number) => t.position === i), r.json?.tasks?.map((t: any) => [t.id.slice(-4), t.position]));
    r = await call("GET", "/api/plan/today", A);
    check("today reads the new order back", JSON.stringify(r.json.slots.evening.map((t: any) => t.id)) === JSON.stringify(reversed));
    r = await call("PUT", "/api/tasks/reorder", { ...A, body: { date: today, slot: "evening", ids: reversed.slice(1) } });
    check("reorder missing an id → 400", isErr(r, 400, "validation_failed"), r.json);

    r = await call("DELETE", `/api/tasks/${single?.id}`, A);
    check("DELETE a task → deleted 1", r.status === 200 && r.json?.deleted === 1, r.json);
    r = await call("DELETE", `/api/tasks/${single?.id}`, A);
    check("DELETE it again → 404", isErr(r, 404, "not_found"), r.json);
    // Part A carry-over: a daily task, not a "weekdays" one. A weekdays task dated today has
    // no copies on a Saturday or Sunday (src/lib/plan-shape.ts recurrenceDates), which made
    // these two checks fail at weekends. A daily one has a copy today on any day.
    r = await call("POST", "/api/tasks", { ...A, body: { ...base, title: "Daily walk", slot: "afternoon", recurrence: "daily" } });
    const wk = r.json?.tasks ?? [];
    check("a daily task has a copy today (any day of the week)", wk.length >= 1 && wk[0]?.date === today, { had: wk.length, date: wk[0]?.date, today });
    let bs = await call("DELETE", `/api/tasks/${wk[0]?.id}?scope=everything`, A);
    check("DELETE /api/tasks/:id?scope=everything → 400 (Phase 6: was read as scope=one)", isErr(bs, 400, "validation_failed"), bs.json);
    r = await call("DELETE", `/api/tasks/${wk[0]?.id}?scope=series`, A);
    check("DELETE ?scope=series removes every copy from that day on", r.status === 200 && wk.length >= 1 && r.json?.deleted === wk.length, { deleted: r.json?.deleted, had: wk.length });

    // Complete the edited task: pays the new XP.
    r = await call("POST", `/api/tasks/${modelTask.id}/complete`, { ...A, body: {} });
    check("completing the edited task pays 45", r.status === 200 && r.json?.xp_breakdown?.task === 45, r.json?.xp_breakdown);
    xpAfter = r.json?.xp_total ?? xpAfter;
    doneIds.push(modelTask.id);
  }

  section("phase 2: quests (§4.8, §6.3)");
  {
    let r = await call("GET", "/api/quests", A);
    const items = r.json?.items ?? [];
    const tq = items.find((q: any) => q.metric === "tasks");
    if (tq) check("the 'tasks' quest counted every first completion (3)", tq.progress === Math.min(3, tq.target), tq);
    r = await call("POST", "/api/quests", { ...A, body: { quest_key: items[0]?.key } });
    check("add a quest that is already on → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("POST", "/api/quests", { ...A, body: { quest_key: "no_such_quest" } });
    check("add an unknown quest → 404", isErr(r, 404, "not_found"), r.json);
    // 8.33 (BH-01): a custom quest's target is 3 to 100.
    r = await call("POST", "/api/quests", { ...A, body: { custom_title: "Do one more task", metric: "tasks", target: 1 } });
    check("BH-01: a custom quest with target 1 → 400 validation_failed on target", isErr(r, 400, "validation_failed") && (r.json?.error?.fields ?? []).includes("target"), r.json);
    r = await call("POST", "/api/quests", { ...A, body: { custom_title: "Do one more task", metric: "tasks", target: 3 } });
    const custom = r.json?.item;
    check("add a custom quest (target 3) → 201 { custom: true }", r.status === 201 && custom?.custom === true && custom?.title === "Do one more task" && custom?.target === 3, r.json);
    r = await call("POST", "/api/quests", { ...A, body: { custom_title: "x", metric: "money", target: 1 } });
    check("custom quest with an unknown metric → 400", isErr(r, 400, "validation_failed"), r.json);
    const seeded = ["breathing_2", "tasks_40"];
    for (const k of seeded) await call("POST", "/api/quests", { ...A, body: { quest_key: k } });
    r = await call("GET", "/api/quests", A);
    const n = r.json?.items?.length ?? 0;
    let extra = n < 6 ? await call("POST", "/api/quests", { ...A, body: { quest_key: "scans_1" } }) : null;
    r = await call("POST", "/api/quests", { ...A, body: { quest_key: "focus_sessions_2" } });
    check("a 7th active quest → 409 (max 6)", isErr(r, 409, "conflict") && r.json?.error?.max_active === 6, { n, extra: extra?.status, got: r.json });
    r = await call("DELETE", "/api/quests/tasks_40", A);
    check("DELETE /api/quests/:key → removed", r.status === 200 && r.json?.deleted === true && !r.json.items.some((q: any) => q.key === "tasks_40"), r.json);
    r = await call("DELETE", "/api/quests/tasks_40", A);
    check("DELETE it again → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", "/api/quests", { ...A, body: { quest_key: "tasks_40" } });
    check("re-add a removed quest → 201", r.status === 201 && r.json?.item?.key === "tasks_40", r.json);

    // One more task done → the custom quest completes: +150 and the "Quest Complete" badge.
    // (Its progress is set to 2 of 3 in the TEST D1 first, so one task finishes it.)
    try {
      d1Query(TEST_DB, `UPDATE quest_progress SET progress = 2 WHERE quest_key = '${String(custom?.key).replace(/[^a-z0-9_]/g, "")}' AND user_id = '${String(userA?.id).replace(/[^A-Z0-9]/g, "")}'`, true);
    } catch (err) {
      check("test D1 custom quest progress set", false, String(err).slice(0, 200));
    }
    // R2-3 (join-week quests sized to the days left): user A joined this week, so on a late day
    // (a Sunday: 1 day left, targets of 1) an earlier tick may already have finished a quest and
    // earned "Quest Complete". Then this tick must not earn it a second time.
    const hadFirstQuest = !!((await call("GET", "/api/badges", A)).json?.items ?? []).find((x: any) => x.key === "first_quest")?.earned_at;
    const t = await call("GET", "/api/plan/today", A);
    const next = [...t.json.slots.morning, ...t.json.slots.afternoon, ...t.json.slots.evening].find((x: any) => x.status === "todo");
    r = await call("POST", `/api/tasks/${next?.id}/complete`, { ...A, body: {} });
    const qa = (r.json?.quests_advanced ?? []).find((q: any) => q.key === custom?.key);
    check("the custom quest completes → xp 150", qa?.completed === true && qa?.xp_awarded === 150, r.json?.quests_advanced);
    const earnedNow = (r.json?.badges_earned ?? []).some((b: any) => b.key === "first_quest");
    check("…and earns the 'Quest Complete' badge (here, or already by a join-week quest, never twice)", hadFirstQuest ? !earnedNow : earnedNow, { hadFirstQuest, earned: r.json?.badges_earned });
    xpAfter = r.json?.xp_total ?? xpAfter;
    r = await call("GET", "/api/quests", A);
    check("GET /api/quests shows it completed", r.json?.items?.find((q: any) => q.key === custom?.key)?.completed_at !== null, r.json?.items);
  }

  section("phase 2: XP, rank, streak, badges (§4.7)");
  {
    let r = await call("GET", "/api/xp", A);
    // The rank follows the total: join-week quests (R2-3) can finish in the first days, so the
    // total may already be past Rookie. The current rank is the last one whose min_xp ≤ total.
    const rk = r.json?.ranks ?? [];
    const ci = rk.reduce((i: number, x: any, j: number) => (x.min_xp <= xpAfter ? j : i), -1);
    check("GET /api/xp → total, level, rank_name, motto, next_rank, xp_to_next, pct, ranks[10] (rank from the total)", r.status === 200 && r.json?.total === xpAfter && rk.length === 10 && ci >= 0 && r.json?.level === rk[ci]?.level && r.json?.rank_name === rk[ci]?.name && rk[ci]?.current === true && r.json?.next_rank === rk[ci + 1]?.name && r.json?.xp_to_next === rk[ci + 1]?.min_xp - xpAfter && typeof r.json?.motto === "string", { xpAfter, got: { ...r.json, ranks: undefined } });
    r = await call("GET", "/api/xp/events?limit=2", A);
    const page1 = r.json?.items ?? [];
    check("GET /api/xp/events?limit=2 → 2 items and a next_cursor", r.status === 200 && page1.length === 2 && typeof r.json?.next_cursor === "string", r.json);
    // Phase 6 hardening: the query string is zod-validated too.
    let bad = await call("GET", "/api/xp/events?limit=500", A);
    check("GET /api/xp/events?limit=500 → 400 validation_failed (was silently clamped)", isErr(bad, 400, "validation_failed") && bad.json?.error?.fields?.includes("limit"), bad.json);
    bad = await call("GET", "/api/xp/events?cursor=not-an-id", A);
    check("GET /api/xp/events?cursor=not-an-id → 400 validation_failed", isErr(bad, 400, "validation_failed"), bad.json);
    const r2 = await call("GET", `/api/xp/events?limit=200&cursor=${r.json?.next_cursor}`, A);
    const allEvents = [...page1, ...(r2.json?.items ?? [])];
    check("events add up to the XP total, no duplicates", allEvents.reduce((s: number, e: any) => s + e.amount, 0) === xpAfter && new Set(allEvents.map((e: any) => e.id)).size === allEvents.length, { sum: allEvents.reduce((s: number, e: any) => s + e.amount, 0), xpAfter });
    check("event kinds seen: task, streak, badge, quest", ["task", "streak", "badge", "quest"].every((k) => allEvents.some((e: any) => e.kind === k)), [...new Set(allEvents.map((e: any) => e.kind))]);
    r = await call("GET", "/api/streak", A);
    check("GET /api/streak → current 1, longest 1, today, freeze available", r.status === 200 && r.json?.current === 1 && r.json?.longest === 1 && r.json?.last_active_date === today && r.json?.freeze_available === true, r.json);
    r = await call("POST", "/api/streak/freeze", A);
    check("freeze with nothing missed → 409 nothing_to_freeze", isErr(r, 409, "nothing_to_freeze"), r.json);
    r = await call("GET", "/api/badges", A);
    const b = r.json?.items ?? [];
    check("GET /api/badges → all 24, 8 per category", r.status === 200 && b.length === 24 && ["fitness", "social", "appearance"].every((c) => b.filter((x: any) => x.category === c).length === 8), b.length);
    check("earned badges carry earned_at (Day One, Quest Complete), the rest null", b.find((x: any) => x.key === "first_task")?.earned_at && b.find((x: any) => x.key === "first_quest")?.earned_at && b.find((x: any) => x.key === "workouts_50")?.earned_at === null, b.filter((x: any) => x.earned_at).map((x: any) => x.key));
  }

  section("phase 2: streak freeze on a missed day (user B)");
  {
    let r = await call("GET", "/api/plan/today", B);
    const todayB = r.json?.date;
    check("B's today plan is made instantly from the program (source 'program')", r.status === 200 && r.json?.source === "program" && r.json?.program?.program?.slug === "mindset-reset", { status: r.status, source: r.json?.source });
    r = await call("POST", "/api/tasks", { ...B, body: { title: "Walk", minutes: 10, slot: "morning", xp: 10, date: addDaysT(todayB, -2), recurrence: "none" } });
    const old = r.json?.task;
    check("B adds a task two days ago → 201", r.status === 201 && old?.date === addDaysT(todayB, -2), r.json);
    r = await call("POST", `/api/tasks/${old?.id}/complete`, { ...B, body: {} });
    check("calendar K: B cannot tick a task of two days ago (own day only) → 400 validation_failed", isErr(r, 400, "validation_failed") && /That day is over/.test(r.json?.error?.message ?? ""), r.json);
    // Calendar K closed late ticks, so the done day two days ago and the streak alive through it
    // are written in the TEST D1 (the freeze needs a missed yesterday after an active day).
    const idB = String(userB?.id ?? "-").replace(/[^A-Z0-9]/g, "");
    const d2 = addDaysT(todayB, -2);
    try {
      d1Query(
        TEST_DB,
        `INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at) VALUES ('K2TC${idB.slice(0, 22)}', '${String(old?.id ?? "-").replace(/[^A-Z0-9]/g, "")}', '${idB}', '${d2}', 'done', '${d2}T12:00:00Z', '${d2}T12:00:00Z', '${d2}T12:00:00Z'); ` +
          `INSERT INTO streaks (id, user_id, current, longest, last_active_date, freeze_available_week, freezes_used, created_at, updated_at) VALUES ('K2ST${idB.slice(0, 22)}', '${idB}', 1, 1, '${d2}', NULL, 0, '${d2}T12:00:00Z', '${d2}T12:00:00Z') ON CONFLICT(user_id) DO UPDATE SET current = 1, longest = 1, last_active_date = excluded.last_active_date`,
        true,
      );
    } catch (err) {
      check("test D1: B's done day two days ago written", false, String(err).slice(0, 200));
    }
    r = await call("GET", "/api/streak", B);
    check("B's streak was alive two days ago → broken today (0)", r.status === 200 && r.json?.current === 0 && r.json?.last_active_date === d2, r.json);
    r = await call("POST", "/api/streak/freeze", B);
    check("freeze → 200, covers yesterday, streak alive (1), no freeze left", r.status === 200 && r.json?.frozen_date === addDaysT(todayB, -1) && r.json?.current === 1 && r.json?.freeze_available === false, r.json);
    r = await call("POST", "/api/streak/freeze", B);
    check("freeze again this week → 409 no_freeze_left", isErr(r, 409, "no_freeze_left"), r.json);
    r = await call("GET", "/api/plan/today", B);
    const t = r.json?.slots?.morning?.[0] ?? r.json?.slots?.evening?.[0];
    r = await call("POST", `/api/tasks/${t?.id}/complete`, { ...B, body: {} });
    check("B completes a task today → streak 2", r.status === 200 && r.json?.streak === 2, r.json?.streak);
    r = await call("POST", `/api/tasks/${old?.id}/complete`, { ...A, body: {} });
    check("A cannot see B's task → 404", isErr(r, 404, "not_found"), r.json);

    // Phase A (R3): the streak calendar on /app/ranks.
    const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
    const yB = addDaysT(todayB, -1);
    const calB = await call("GET", `/api/streak/calendar?month=${yB.slice(0, 7)}`, B);
    const dayB = (d: string) => (calB.json?.days ?? []).find((x: any) => x.date === d);
    check("R3: after the freeze, B's calendar shows yesterday frozen (no tasks), the day before active", calB.status === 200 && dayB(yB)?.frozen === true && dayB(yB)?.active === false && dayB(yB)?.tasks_done === 0 && (addDaysT(todayB, -2).slice(0, 7) !== yB.slice(0, 7) || (dayB(addDaysT(todayB, -2))?.active === true && dayB(addDaysT(todayB, -2))?.frozen === false)), { y: dayB(yB), d2: dayB(addDaysT(todayB, -2)) });
    const calA = await call("GET", "/api/streak/calendar", A);
    const cm = calA.json?.month ?? "";
    check("R3: GET /api/streak/calendar (A, no month) → this month, every day { date, tasks_done, active, frozen }", calA.status === 200 && cm === today.slice(0, 7) && calA.json?.days?.length === daysIn(cm) && calA.json.days.every((d: any, i: number) => d.date === `${cm}-${String(i + 1).padStart(2, "0")}` && typeof d.tasks_done === "number" && typeof d.active === "boolean" && typeof d.frozen === "boolean"), { month: cm, n: calA.json?.days?.length });
    const tA = (calA.json?.days ?? []).find((d: any) => d.date === today);
    check("R3: a day with completed tasks is active (A today: tasks_done ≥ 3, not frozen)", tA?.active === true && tA?.tasks_done >= 3 && tA?.frozen === false, tA);
    const nextMonth = addDaysT(`${cm}-01`, daysIn(cm)).slice(0, 7);
    const calN = await call("GET", `/api/streak/calendar?month=${nextMonth}`, A);
    check("R3: future days are inactive (next month: every day tasks_done 0, active false)", calN.status === 200 && calN.json?.days?.length === daysIn(nextMonth) && calN.json.days.every((d: any) => d.tasks_done === 0 && d.active === false && d.frozen === false), calN.json?.days?.slice(0, 2));
    const calBad = await call("GET", "/api/streak/calendar?month=2026-13", A);
    check("R3: calendar?month=2026-13 → 400 validation_failed", isErr(calBad, 400, "validation_failed"), calBad.json);
  }

  section("phase 2: regenerate (§4.6 POST /api/plan/generate, fallback, daily limit)");
  {
    let r = await call("POST", "/api/plan/generate", { ...A, body: { fallback: "yes" } });
    check("generate with a bad body → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/plan/generate", { ...A, body: { fallback: true, note: "Busy week at work, keep it light." } });
    const days = r.json?.days ?? [];
    check("generate { fallback: true } → 200, source 'fallback', 7 days", r.status === 200 && r.json?.source === "fallback" && r.json?.plan?.source === "fallback" && days.length === 7, { status: r.status, body: r.json?.error ?? r.json?.source });
    const all = flat(days);
    check("done tasks survive the regenerate", doneIds.every((id) => all.some((t: any) => t.id === id && t.status === "done")), doneIds);
    check("the daily custom task survives on every day it had", all.filter((t: any) => t.custom && t.title === "Text one old friend").length === 7 - ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    check("the note is saved on the plan", r.json?.plan?.note === "Busy week at work, keep it light.", r.json?.plan);
    check("future days still have 3+ tasks and one evening review", days.filter((d: any) => d.date > today).every((d: any) => d.tasks.length >= 3 && d.tasks.filter((t: any) => t.task_key === "evening_review").length === 1));
    r = await call("POST", "/api/plan/generate", { ...A, body: { fallback: true } });
    check("a second regenerate today → 429 limit_reached with retry_after_seconds", isErr(r, 429, "limit_reached") && r.json?.error?.retry_after_seconds > 0 && r.json?.error?.metric === "plan_regen", r.json);
    r = await call("PUT", "/api/plan/note", { ...A, body: { note: "Went to a meetup!" } });
    check("PUT /api/plan/note → saved", r.status === 200 && r.json?.note === "Went to a meetup!", r.json);
    r = await call("GET", `/api/plan/week?week_start=${addDaysT(weekStart, 1)}`, A);
    check("plan/week with a week_start that is not a Monday → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", `/api/plan/week?week_start=${addDaysT(weekStart, -7)}`, A);
    check("plan/week for last week (no plan) → plan null, 7 empty days", r.status === 200 && r.json?.plan === null && r.json?.days?.length === 7 && flat(r.json.days).length === 0, r.json?.plan);
  }

  section("phase 2: weekly cron (Monday 12:00 UTC), run on demand for next week");
  {
    const next = addDaysT(weekStart, 7);
    let r = await call("POST", "/api/ops/cron/weekly", { body: { week_start: next } });
    check("ops cron without the admin token → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/ops/cron/weekly", { ...A, body: { week_start: next } });
    check("ops cron with a user session (not admin) → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/ops/cron/weekly", { headers: { authorization: `Bearer ${ADMIN}` }, body: { week_start: addDaysT(next, 2) } });
    check("ops cron with a week_start that is not a Monday → 400", isErr(r, 400, "validation_failed"), r.json);
    console.log("  ..    running the weekly cron for A, next week (asks the Spark) …");
    const t0 = Date.now();
    r = await call("POST", "/api/ops/cron/weekly", { headers: { authorization: `Bearer ${ADMIN}` }, body: { week_start: next, user_id: userA?.id } });
    const u = r.json?.users?.[0];
    console.log(`  ..    cron took ${((Date.now() - t0) / 1000).toFixed(1)} s: source=${u?.source} model_ms=${u?.model_ms} score=${u?.score}`);
    check("cron made A's plan for next week (model, or fallback if the Spark failed)", r.status === 200 && r.json?.week_start === next && ["model", "fallback"].includes(u?.source), r.json);
    r = await call("GET", `/api/plan/week?week_start=${next}`, A);
    const all = flat(r.json?.days ?? []);
    check("next week: 7 days with tasks", r.status === 200 && r.json?.days?.length === 7 && r.json.days.every((d: any) => d.tasks.length >= 3), r.json?.days?.map((d: any) => d.tasks.length));
    check("next week: the daily custom task carried into all 7 days", all.filter((t: any) => t.custom && t.title === "Text one old friend" && t.recurrence === "daily").length === 7, all.filter((t: any) => t.custom).length);
    check("next week: the deleted weekday series did not come back", !all.some((t: any) => t.title === "Weekday walk"));
    check("cron recomputed the confidence score for next week (§6.1 weekly)", typeof u?.score === "number", u);
    r = await call("POST", "/api/ops/cron/weekly", { headers: { authorization: `Bearer ${ADMIN}` }, body: { week_start: next, user_id: userA?.id } });
    check("cron again → nothing to do for A (plan exists)", r.status === 200 && r.json?.users?.length === 0, r.json);
    try {
      const h = d1Query(TEST_DB, `SELECT week_start, score FROM confidence_history WHERE user_id = '${String(userA?.id).replace(/[^A-Z0-9]/g, "")}' ORDER BY week_start`, true);
      check("test D1: confidence_history has this week (quiz) and next week (cron)", h.length === 2 && h[0].week_start === weekStart && h[1].week_start === next, h);
    } catch (err) {
      check("confidence_history query ran", false, String(err).slice(0, 200));
    }
  }

  section("phase 2: export and delete cover the new tables");
  {
    const r = await call("GET", "/api/export", A);
    const t = r.json?.tables ?? {};
    check("export has plans, plan_tasks, task_completions, journal_entries, xp_events, streaks, user_badges, quest_progress, quiz_answers, confidence_history, usage_counters, model_calls", ["plans", "plan_tasks", "task_completions", "journal_entries", "xp_events", "streaks", "user_badges", "quest_progress", "quiz_answers", "confidence_history", "usage_counters", "model_calls"].every((k) => Array.isArray(t[k]) && t[k].length > 0), Object.fromEntries(Object.entries(t).map(([k, v]: any) => [k, v.length])));
    check("export XP rows are A's only", (t.xp_events ?? []).every((e: any) => e.user_id === userA?.id));
  }
}

// ------------------------------------------------------------------ Phase A, R8: quiz answers travel with the sign-in link

const EMAIL_H = `p1-${RUN}-h@test.invalid`;

async function phaseAOnboarding(tokenA: string) {
  section("phase A (R8) / Part A: quiz answers sent with the sign-in code are saved when it is typed; me.onboarding");
  const sent = { age_band: "18_plus", goals: ["social", "looks"], confidence_now: 6, style_confidence: 8, posture: ["none"], gym_days: 3, minutes_per_day: 20, program: "mindset-reset" };
  const ml = await sendCode(EMAIL_H, { quiz_answers: sent });
  const v = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_H, code: ml.code ?? "" } });
  const tokenH = v.json?.session_token ?? "";
  if (tokenH) live.push({ email: EMAIL_H, token: tokenH });
  check("Part A: a new email + the right code makes a new user and sets sid", v.status === 200 && v.json?.user?.email === EMAIL_H && v.cookies.some((c) => c.startsWith("sid=")), v.json?.error ?? v.status);
  let r = await call("GET", "/api/auth/me", { token: tokenH });
  check("R8: a new user whose code carried quiz answers → me.onboarding { has_answers: true, has_score: false }", ml.res.status === 200 && v.status === 200 && JSON.stringify(r.json?.onboarding) === '{"has_answers":true,"has_score":false}', { ml: ml.res.status, v: v.status, onboarding: r.json?.onboarding });
  await call("POST", "/api/auth/confirm-age", { token: tokenH, body: { confirmed: true } });
  r = await call("GET", "/api/quiz/answers", { token: tokenH });
  const got = r.json?.answers ?? {};
  check("R8: the answers were stored through the code (GET /api/quiz/answers = what the code carried)", r.status === 200 && Object.keys(sent).length === Object.keys(got).length && Object.entries(sent).every(([k, x]) => JSON.stringify(got[k]) === JSON.stringify(x)), got);

  // A already has a score (the quiz in Phase 2): answers on a later code are NOT applied.
  const before = (await call("GET", "/api/quiz/answers", { token: tokenA })).json?.answers ?? {};
  const mlA = await sendCode(EMAIL_A, { quiz_answers: { program: "mindset-reset", gym_days: 7 } });
  const va = await call("POST", "/api/auth/code/verify", { body: { email: EMAIL_A, code: mlA.code ?? "" } });
  const after = (await call("GET", "/api/quiz/answers", { token: tokenA })).json?.answers ?? {};
  const meA = await call("GET", "/api/auth/me", { token: tokenA });
  check("R8: a user who already has a score keeps their answers (a code with new answers changes nothing, same user); me.onboarding { true, true }", va.status === 200 && va.json?.user?.email === EMAIL_A && after.program === "social-starter" && after.gym_days === 2 && JSON.stringify(after) === JSON.stringify(before) && JSON.stringify(meA.json?.onboarding) === '{"has_answers":true,"has_score":true}', { program: after.program, gym: after.gym_days, onboarding: meA.json?.onboarding });

  const big = await call("POST", "/api/auth/code", { body: { email: EMAIL_H, quiz_answers: { name: "x".repeat(9000) } }, headers: TEST_CODE });
  const wrong = await call("POST", "/api/auth/code", { body: { email: EMAIL_H, quiz_answers: { program: "nope" } }, headers: TEST_CODE });
  check("R8: quiz_answers over 8 KB → 400 validation_failed (and an invalid answer → 400)", isErr(big, 400, "validation_failed") && /8 KB/.test(big.json?.error?.message ?? "") && isErr(wrong, 400, "validation_failed"), { big: big.json, wrong: wrong.json });

  const del = await call("DELETE", "/api/account", { token: tokenH, body: { confirm: "DELETE" } });
  if (del.status === 200) {
    const i = live.findIndex((x) => x.email === EMAIL_H);
    if (i >= 0) live[i]!.token = undefined;
  } else check("user H deleted", false, del.json);
}

// ------------------------------------------------------------------ Phase 3 (§4.11, §5.1 vision, §5.3–5.5)

const FIXTURES = join(APP_DIR, "test", "fixtures");
const fx = (f: string) => readFileSync(join(FIXTURES, f)).toString("base64");
const fxBytes = (f: string) => new Uint8Array(readFileSync(join(FIXTURES, f)));
const secs = (t0: number) => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const inRange = (n: unknown, lo: number, hi: number) => typeof n === "number" && n >= lo && n <= hi;
const strs = (a: unknown, n?: number) => Array.isArray(a) && a.every((s) => typeof s === "string" && s.length > 0) && (n === undefined || a.length === n);
const DISCLAIMER = "AI guess, not medical advice.";
const printResult = (label: string, r: Res, t0: number) => console.log(`  ..    ${label} (${secs(t0)}): ${JSON.stringify(r.json?.result ?? r.json)}`);

/** Reads a text/event-stream answer to the end: every event with its parsed data. */
async function sse(path: string, token: string, body: unknown): Promise<{ status: number; type: string; events: { event: string; data: any }[]; firstMs: number; ms: number; json: any }> {
  await pace("api");
  const t0 = Date.now();
  const res = await fetch(BASE + path, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "text/event-stream" }, body: JSON.stringify(body) });
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("text/event-stream")) {
    const text = await res.text();
    note1102("POST", path, res.status, text);
    let json: any = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, type, events: [], firstMs: 0, ms: Date.now() - t0, json };
  }
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let firstMs = 0;
  const events: { event: string; data: any }[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!firstMs) firstMs = Date.now() - t0;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = /^event: (.+)$/m.exec(block)?.[1] ?? "message";
      const data = /^data: (.+)$/m.exec(block)?.[1];
      let parsed: any = data;
      try { parsed = data ? JSON.parse(data) : null; } catch { /* keep text */ }
      events.push({ event: ev, data: parsed });
    }
  }
  return { status: res.status, type, events, firstMs, ms: Date.now() - t0, json: null };
}

async function phase3(tokenA: string, cookieB: string, userA: any) {
  const A = { token: tokenA };
  const B = { cookie: cookieB };
  const idA = String(userA?.id ?? "-").replace(/[^A-Z0-9]/g, "");
  const scanPhotos = () => Number(d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM photos WHERE user_id = '${idA}' AND kind = 'scan'`, true)[0]?.n ?? -1);

  section("phase 3: models online (§7: offline = skipped and the run fails)");
  const h = await call("GET", "/api/health");
  const online = h.json?.text_model === "online" && h.json?.vision_model === "online";
  check("test Worker health: text_model and vision_model online", online, h.json);
  if (!online) {
    skipped += 1;
    console.log("  SKIP  phase 3 model checks (offline)");
    return;
  }

  section("phase 3: every §4.11 route needs a session and 18+ (age_required)");
  {
    const X = "01M00000000000000000000000";
    const routes: [string, string, unknown?][] = [
      ["POST", "/api/coach/scan/physique", { front: "x" }], ["POST", "/api/coach/scan/food", {}], ["POST", "/api/coach/scan/posture", {}], ["POST", "/api/coach/scan/outfit", {}],
      ["GET", "/api/coach/scans"], ["GET", `/api/coach/scans/${X}`], ["DELETE", `/api/coach/scans/${X}`], ["POST", `/api/coach/scans/${X}/save`], ["GET", `/api/coach/scans/${X}/photos/${X}`],
      ["GET", "/api/coach/voice/prompt"], ["POST", "/api/coach/voice", {}], ["GET", "/api/coach/voice"],
      ["POST", "/api/coach/threads", {}], ["GET", "/api/coach/threads"], ["GET", `/api/coach/threads/${X}/messages`], ["POST", `/api/coach/threads/${X}/messages`, { content: "hi" }], ["GET", "/api/coach/suggestions"],
      ["POST", "/api/coach/recipes", {}], ["POST", `/api/coach/recipes/${X}/save`], ["GET", "/api/coach/recipes"], ["GET", "/api/usage"],
      ["POST", "/api/meals", {}], ["GET", "/api/meals"], ["DELETE", `/api/meals/${X}`],
    ];
    const c = await signIn(EMAIL_C);
    if (c) live.push({ email: EMAIL_C, token: c.token });
    let noSession = 0;
    let gated = 0;
    const bad: string[] = [];
    for (const [m, p, b] of routes) {
      const r1 = await call(m, p, { body: b });
      if (isErr(r1, 401, "unauthorized")) noSession++;
      else bad.push(`${m} ${p} no session → ${r1.status}`);
      const r2 = await call(m, p, { token: c?.token, body: b });
      if (isErr(r2, 403, "age_required")) gated++;
      else bad.push(`${m} ${p} under-18 → ${r2.status}`);
    }
    check(`all ${routes.length} coach routes → 401 without a session`, noSession === routes.length, bad);
    check(`all ${routes.length} coach routes → 403 age_required before confirm-age (user C)`, gated === routes.length, bad);
    if (c) {
      const d = await call("DELETE", "/api/account", { token: c.token, body: { confirm: "DELETE" } });
      check("user C deleted", d.status === 200, d.json);
      if (d.status === 200) live[live.length - 1]!.token = undefined;
    }
  }

  section("phase 3: bad input is refused before any model call (400/413)");
  {
    const bads: [string, string, unknown, number, string][] = [
      ["physique {}", "/api/coach/scan/physique", {}, 400, "validation_failed"],
      ["physique, broken base64", "/api/coach/scan/physique", { front: "%%%not base64%%%" }, 400, "bad_photo"],
      ["physique, not an image", "/api/coach/scan/physique", { front: b64(new TextEncoder().encode("this is plain text, not a photo")) }, 400, "bad_photo"],
      ["physique, unknown field", "/api/coach/scan/physique", { front: fx("physique-1.jpg"), back: "x" }, 400, "validation_failed"],
      ["posture, 1.6 MB", "/api/coach/scan/posture", { side: b64(fakeJpeg(1_600_000)) }, 413, "photo_too_large"],
      ["food, no image and no text", "/api/coach/scan/food", {}, 400, "validation_failed"],
      ["outfit, no occasion", "/api/coach/scan/outfit", { image: fx("outfit-1.jpg") }, 400, "validation_failed"],
      ["voice, unknown prompt_key", "/api/coach/voice", { prompt_key: "nope", transcript: "hello", duration_s: 10 }, 400, "validation_failed"],
      ["voice, duration 0", "/api/coach/voice", { prompt_key: "story_01", transcript: "hello", duration_s: 0 }, 400, "validation_failed"],
      ["recipes, goal 'shred'", "/api/coach/recipes", { ingredients: "rice", goal: "shred" }, 400, "validation_failed"],
      ["recipes, no ingredients and no photo", "/api/coach/recipes", { goal: "cut" }, 400, "validation_failed"],
    ];
    for (const [label, p, b, st, code] of bads) {
      const r = await call("POST", p, { ...A, body: b });
      check(`${label} → ${st} ${code}`, isErr(r, st, code), r.json);
    }
    const u = await call("GET", "/api/usage", A);
    check("GET /api/usage → nothing spent by refused input; limits 10/60/5/1/5", u.status === 200 && u.json?.usage?.scan?.used === 0 && u.json?.usage?.voice?.used === 0 && u.json?.usage?.scan?.limit === 10 && u.json?.usage?.chat?.limit === 60 && u.json?.usage?.voice?.limit === 5 && u.json?.usage?.plan_regen?.limit === 1 && u.json?.usage?.recipe?.limit === 5, u.json);
  }

  section("phase 3: moderation pre-check (§5.1): wrong photo → 400 wrong_photo");
  {
    // Start from an empty cache so the first check really asks the model.
    try {
      d1Query(TEST_DB, "DELETE FROM moderation_cache", true);
    } catch (err) {
      check("moderation cache cleared in the test D1", false, String(err).slice(0, 200));
    }
    let t0 = Date.now();
    let r = await call("POST", "/api/coach/scan/outfit", { ...A, body: { image: fx("food-1.jpg"), occasion: "job interview" } });
    check(`food photo sent to the outfit scan → 400 wrong_photo, category food (${secs(t0)})`, isErr(r, 400, "wrong_photo") && r.json?.error?.category === "food", r.json);
    t0 = Date.now();
    r = await call("POST", "/api/coach/scan/physique", { ...A, body: { front: fx("food-2.jpg") } });
    check(`food photo sent to the physique scan → 400 wrong_photo (${secs(t0)})`, isErr(r, 400, "wrong_photo"), r.json);
    t0 = Date.now();
    r = await call("POST", "/api/coach/scan/outfit", { ...A, body: { image: fx("food-1.jpg"), occasion: "job interview" } });
    check(`same photo again → wrong_photo from the 1 h cache (${secs(t0)})`, isErr(r, 400, "wrong_photo"), r.json);
  }

  section("phase 3: the four scans, on the Spark (one result JSON per kind)");
  const scanIds: Record<string, string> = {};
  {
    let t0 = Date.now();
    let r = await call("POST", "/api/coach/scan/physique", { ...A, body: { front: fx("physique-2.jpg"), save: false } });
    printResult("physique result", r, t0);
    const p = r.json?.result;
    check("physique → { scan_id, result: overall 1–10, body_fat_range 'a–b%', strengths ×3, priorities ×3, four_week_focus, disclaimer }", r.status === 200 && typeof r.json?.scan_id === "string" && inRange(p?.overall, 1, 10) && /^\d{1,2}–\d{1,2}%$/.test(p?.body_fat_range ?? "") && strs(p?.strengths, 3) && strs(p?.priorities, 3) && typeof p?.four_week_focus === "string" && p?.disclaimer === DISCLAIMER, r.json);
    check("physique: save false → saved false, no photos", r.json?.saved === false && Array.isArray(r.json?.photos) && r.json.photos.length === 0, r.json?.photos);
    check("physique: first scan of the day pays 15 XP", r.json?.xp_awarded === 15, r.json?.xp_awarded);
    scanIds.physique = r.json?.scan_id;
    try {
      check("test D1: 0 scan photos stored for A after a save:false scan", scanPhotos() === 0);
    } catch (err) {
      check("photos query ran", false, String(err).slice(0, 200));
    }

    t0 = Date.now();
    r = await call("POST", "/api/coach/scan/posture", { ...A, body: { side: fx("posture-5.jpg") } });
    printResult("posture result", r, t0);
    const q = r.json?.result;
    check("posture → { issues[{ name, severity mild|moderate|marked, likely_causes[] }], exercises ×3 { name, reps_or_time, how }, daily_habit, disclaimer }", r.status === 200 && Array.isArray(q?.issues) && q.issues.every((i: any) => i.name && ["mild", "moderate", "marked"].includes(i.severity) && strs(i.likely_causes)) && q?.exercises?.length === 3 && q.exercises.every((e: any) => e.name && e.reps_or_time && e.how) && typeof q?.daily_habit === "string" && q?.disclaimer === DISCLAIMER, r.json);
    scanIds.posture = r.json?.scan_id;

    t0 = Date.now();
    r = await call("POST", "/api/coach/scan/outfit", { ...A, body: { image: fx("outfit-2.jpg"), occasion: "job interview" } });
    printResult("outfit result", r, t0);
    const o = r.json?.result;
    const part = (x: any, nullable = false) => x && typeof x.note === "string" && (inRange(x.score, 1, 10) || (nullable && x.score === null));
    check("outfit → { score /10, fit, colour, proportion, footwear { score, note }, changes ×3, keep, disclaimer }", r.status === 200 && inRange(o?.score, 1, 10) && part(o?.fit) && part(o?.colour) && part(o?.proportion) && part(o?.footwear, true) && strs(o?.changes, 3) && typeof o?.keep === "string" && o?.occasion === "job interview" && o?.disclaimer === DISCLAIMER, r.json);
    scanIds.outfit = r.json?.scan_id;

    t0 = Date.now();
    r = await call("POST", "/api/coach/scan/food", { ...A, body: { image: fx("food-3.jpg"), save: true } });
    printResult("food result (photo, save: true)", r, t0);
    const f = r.json?.result;
    const foodOk = (x: any) => Array.isArray(x?.items) && x.items.length >= 1 && x.items.every((i: any) => i.name && Number.isInteger(i.grams) && Number.isInteger(i.calories)) && Number.isInteger(x?.calories) && [x?.protein_g, x?.carbs_g, x?.fat_g].every((n) => typeof n === "number") && ["low", "medium", "high"].includes(x?.confidence) && typeof x?.tip === "string" && x?.disclaimer === DISCLAIMER;
    check("food (photo) → { items[{ name, grams, calories }], calories, protein_g, carbs_g, fat_g, confidence, tip, disclaimer }", r.status === 200 && foodOk(f), r.json);
    const photo = r.json?.photos?.[0];
    check("food save: true → saved, one photo id", r.json?.saved === true && r.json?.photos?.length === 1 && typeof photo?.url === "string", r.json?.photos);
    scanIds.foodPhoto = r.json?.scan_id;
    const g = await call("GET", photo?.url ?? "/api/nope", A);
    check("GET the saved scan photo → the same bytes, image/jpeg", g.status === 200 && g.headers.get("content-type") === "image/jpeg" && sameBytes(g.bytes, fxBytes("food-3.jpg")), { status: g.status, len: g.bytes.length });
    const gb = await call("GET", photo?.url ?? "/api/nope", B);
    check("B cannot get A's scan photo → 404", isErr(gb, 404, "not_found"), gb.json);
    try {
      check("test D1: exactly 1 scan photo stored for A (the save:true one)", scanPhotos() === 1);
    } catch (err) {
      check("photos query ran", false, String(err).slice(0, 200));
    }

    t0 = Date.now();
    r = await call("POST", "/api/coach/scan/food", { ...A, body: { text: "two scrambled eggs on two slices of buttered toast and a latte" } });
    printResult("food result (text only, gpt-oss-20b)", r, t0);
    check("food (text only) → the same shape, from the text model", r.status === 200 && foodOk(r.json?.result) && r.json?.model === "gpt-oss-20b", r.json);
    check("food (text only) with save: true would have no photo: saved false", r.json?.saved === false);
    scanIds.foodText = r.json?.scan_id;
    check("scan XP only for the first 3 scans of the day (4th and 5th pay 0)", r.json?.xp_awarded === 0, r.json?.xp_awarded);
  }

  section("phase 3: scan history, save, delete (§4.11)");
  {
    let r = await call("GET", "/api/coach/scans", A);
    const items = r.json?.items ?? [];
    check("GET /api/coach/scans → the 5 scans (refused photos are not stored), newest first", r.status === 200 && items.length === 5 && items[0].id === scanIds.foodText && items.every((s: any) => s.result && s.summary && s.kind), items.map((s: any) => s.kind));
    r = await call("GET", "/api/coach/scans?kind=food", A);
    check("?kind=food → 2", r.status === 200 && r.json?.items?.length === 2 && r.json.items.every((s: any) => s.kind === "food"), r.json?.items?.length);
    r = await call("GET", "/api/coach/scans?limit=2", A);
    const r2 = await call("GET", `/api/coach/scans?limit=2&cursor=${r.json?.next_cursor}`, A);
    check("paging: limit 2 → next_cursor → the next 2", r.json?.items?.length === 2 && typeof r.json?.next_cursor === "string" && r2.json?.items?.length === 2 && r2.json.items[0].id !== r.json.items[0].id, [r.json?.next_cursor, r2.json?.items?.length]);
    r = await call("GET", "/api/coach/scans?kind=selfie", A);
    check("?kind=selfie → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", `/api/coach/scans/${scanIds.physique}`, A);
    check("GET /api/coach/scans/:id → the scan with its result", r.status === 200 && r.json?.scan?.id === scanIds.physique && r.json?.scan?.kind === "physique" && typeof r.json?.scan?.result?.overall === "number", r.json);
    r = await call("GET", `/api/coach/scans/${scanIds.physique}`, B);
    check("B cannot read A's scan → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/coach/scans/${scanIds.physique}/save`, A);
    check("POST /api/coach/scans/:id/save → saved true", r.status === 200 && r.json?.scan?.saved === true, r.json);
    r = await call("DELETE", `/api/coach/scans/${scanIds.foodPhoto}`, B);
    check("B cannot delete A's scan → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("DELETE", `/api/coach/scans/${scanIds.foodPhoto}`, A);
    check("DELETE the saved food scan → deleted, 1 photo deleted", r.status === 200 && r.json?.deleted === true && r.json?.photos_deleted === 1, r.json);
    r = await call("GET", `/api/coach/scans/${scanIds.foodPhoto}`, A);
    check("the deleted scan → 404", isErr(r, 404, "not_found"), r.json);
    try {
      check("test D1: 0 scan photos left for A after the delete", scanPhotos() === 0);
    } catch (err) {
      check("photos query ran", false, String(err).slice(0, 200));
    }
  }

  section("phase 3: meals (§4.11)");
  {
    let r = await call("POST", "/api/meals", { ...A, body: { scan_id: scanIds.foodText } });
    const m1 = r.json?.meal;
    check("POST /api/meals { scan_id } → 201, macros from the scan", r.status === 201 && m1?.scan_id === scanIds.foodText && Number.isInteger(m1?.calories) && Array.isArray(m1?.items), r.json);
    r = await call("POST", "/api/meals", { ...A, body: { scan_id: scanIds.physique } });
    check("POST /api/meals with a physique scan → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/meals", { ...A, body: { name: "Protein shake", calories: 220, protein_g: 30, carbs_g: 12, fat_g: 4.5 } });
    const m2 = r.json?.meal;
    check("POST /api/meals manual → 201", r.status === 201 && m2?.name === "Protein shake" && m2?.scan_id === null, r.json);
    r = await call("POST", "/api/meals", { ...A, body: { name: "x", calories: -5, protein_g: 0, carbs_g: 0, fat_g: 0 } });
    check("POST /api/meals calories -5 → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", "/api/meals", A);
    const t = r.json?.totals;
    check("GET /api/meals → today's 2 meals and their totals", r.status === 200 && r.json?.items?.length === 2 && t?.calories === (m1?.calories ?? 0) + 220 && Math.abs(t?.protein_g - ((m1?.protein_g ?? 0) + 30)) < 0.11, r.json);
    r = await call("GET", "/api/meals?date=21-09-2026", A);
    check("GET /api/meals?date=bad → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("DELETE", `/api/meals/${m2?.id}`, B);
    check("B cannot delete A's meal → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("DELETE", `/api/meals/${m2?.id}`, A);
    check("DELETE /api/meals/:id → deleted", r.status === 200 && r.json?.deleted === true, r.json);
    r = await call("GET", "/api/meals", B);
    check("B's meals are empty", r.status === 200 && r.json?.items?.length === 0, r.json);
  }

  section("phase 3: voice coach (§4.11, §5.5)");
  {
    let r = await call("GET", "/api/coach/voice/prompt", A);
    const p = r.json;
    check("GET /api/coach/voice/prompt → { key, text, seconds 30|45|60 }", r.status === 200 && typeof p?.key === "string" && typeof p?.text === "string" && [30, 45, 60].includes(p?.seconds), p);
    const transcript =
      "Um, so, I think the most overrated advice is, like, that you should always follow your passion. " +
      "Basically, I, uh, followed mine for a while and it was, you know, fine, but what actually made me happy " +
      "was getting good at something useful. Once I got good at it, the passion came. So, um, my advice is: get good first.";
    const expectWpm = voiceMetrics.paceWpm(transcript, 45);
    const expectFill = voiceMetrics.countFillers(transcript);
    const t0 = Date.now();
    // A fixed prompt that matches the transcript ("What is the most overrated piece of advice…").
    r = await call("POST", "/api/coach/voice", { ...A, body: { prompt_key: "opinion_04", transcript, duration_s: 45 } });
    printResult("voice feedback", r, t0);
    const v = r.json?.result;
    check("POST /api/coach/voice → { session_id, result: clarity, pace_wpm, filler_count, fillers, confidence, fixes ×3, better_version }", r.status === 200 && typeof r.json?.session_id === "string" && inRange(v?.clarity, 1, 10) && inRange(v?.confidence, 1, 10) && strs(v?.fixes, 3) && typeof v?.better_version === "string" && Array.isArray(v?.fillers), r.json);
    check(`voice: pace ${expectWpm} wpm and ${expectFill.filler_count} fillers counted in code (§5.5)`, v?.pace_wpm === expectWpm && v?.filler_count === expectFill.filler_count && JSON.stringify(v?.fillers) === JSON.stringify(expectFill.fillers), v);
    r = await call("GET", "/api/coach/voice?limit=5", A);
    check("GET /api/coach/voice → history with the transcript and result", r.status === 200 && r.json?.items?.length === 1 && r.json.items[0].transcript === transcript && r.json.items[0].result?.pace_wpm === expectWpm, r.json?.items?.length);
  }

  section("phase 3: recipes (§4.11, §5.5)");
  {
    let t0 = Date.now();
    let r = await call("POST", "/api/coach/recipes", { ...A, body: { ingredients: "chicken breast, rice, broccoli, garlic, lemon", goal: "cut" } });
    const recipeOk = (x: any) => x?.recipes?.length === 3 && x.recipes.every((k: any) => k.name && Number.isInteger(k.minutes) && strs(k.ingredients) && strs(k.steps) && Number.isInteger(k.calories) && [k.protein_g, k.carbs_g, k.fat_g].every((n) => typeof n === "number"));
    console.log(`  ..    3 recipes, goal cut (${secs(t0)}):`);
    for (const k of r.json?.result?.recipes ?? []) console.log(`  ..      ${k.name}: ${k.minutes} min, ${k.calories} kcal, P ${k.protein_g} g / C ${k.carbs_g} g / F ${k.fat_g} g, ${k.ingredients.length} ingredients, ${k.steps.length} steps`);
    check("POST /api/coach/recipes (text) → { recipe_id, result: { recipes ×3 { name, minutes, ingredients, steps, calories, protein_g, carbs_g, fat_g } } }", r.status === 200 && typeof r.json?.recipe_id === "string" && recipeOk(r.json?.result), r.json);
    const rid = r.json?.recipe_id;
    t0 = Date.now();
    r = await call("POST", "/api/coach/recipes", { ...A, body: { ingredients: "", goal: "bulk", image: fx("ingredients-1.jpg") } });
    console.log(`  ..    recipes from a photo of ingredients (${secs(t0)}): saw ${JSON.stringify(r.json?.ingredients_seen)}; ${(r.json?.result?.recipes ?? []).map((k: any) => k.name).join(" | ")}`);
    check("POST /api/coach/recipes (photo) → vision lists the ingredients, then 3 recipes", r.status === 200 && strs(r.json?.ingredients_seen) && r.json.ingredients_seen.length >= 1 && recipeOk(r.json?.result), r.json);
    r = await call("POST", `/api/coach/recipes/${rid}/save`, B);
    check("B cannot save A's recipe → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/coach/recipes/${rid}/save`, A);
    check("POST /api/coach/recipes/:id/save → saved", r.status === 200 && r.json?.saved === true, r.json);
    r = await call("GET", "/api/coach/recipes?saved=1", A);
    const all = await call("GET", "/api/coach/recipes", A);
    check("GET /api/coach/recipes?saved=1 → the saved one; without the filter → 2", r.json?.items?.length === 1 && r.json.items[0].id === rid && r.json.items[0].saved === true && all.json?.items?.length === 2, [r.json?.items?.length, all.json?.items?.length]);
  }

  section("phase 3: coach chat, streamed (SSE, §4.11, §5.4)");
  {
    let r = await call("GET", "/api/coach/suggestions", A);
    check("GET /api/coach/suggestions → 6 chips", r.status === 200 && strs(r.json?.items, 6), r.json);
    r = await call("POST", "/api/coach/threads", { ...A, body: {} });
    const th = r.json?.thread;
    check("POST /api/coach/threads → 201 thread", r.status === 201 && typeof th?.id === "string", r.json);
    r = await call("POST", `/api/coach/threads/${th?.id}/messages`, { ...A, body: { content: "" } });
    check("empty message → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", `/api/coach/threads/${th?.id}/messages`, { ...B, body: { content: "hi" } });
    check("B cannot post in A's thread → 404", isErr(r, 404, "not_found"), r.json);
    const q = "I have a job interview on Friday. Give me two quick ways to feel more confident walking in.";
    const s = await sse(`/api/coach/threads/${th?.id}/messages`, tokenA, { content: q });
    const deltas = s.events.filter((e) => e.event === "delta");
    const done = s.events.find((e) => e.event === "done");
    const joined = deltas.map((d) => d.data?.text ?? "").join("");
    console.log(`  ..    chat stream: status ${s.status}, first bytes after ${s.firstMs} ms, ${deltas.length} deltas, done after ${s.ms} ms`);
    console.log(`  ..    coach said: ${JSON.stringify(joined).slice(0, 600)}`);
    check("POST /api/coach/threads/:id/messages → 200 text/event-stream", s.status === 200 && s.type.startsWith("text/event-stream"), { status: s.status, type: s.type, json: s.json });
    check("the stream has ≥ 1 delta and ends with done", deltas.length >= 1 && !!done && s.events[s.events.length - 1]?.event === "done", s.events.map((e) => e.event).slice(-3));
    check("done carries the whole reply (= the deltas joined) and the stored message id", done?.data?.content === joined && joined.trim().length > 0 && typeof done?.data?.message_id === "string", done?.data);
    r = await call("GET", `/api/coach/threads/${th?.id}/messages`, A);
    const msgs = r.json?.items ?? [];
    check("GET messages → the question and the reply were stored when done", r.status === 200 && msgs.length === 2 && msgs[0].role === "user" && msgs[0].content === q && msgs[1].role === "assistant" && msgs[1].content === joined && msgs[1].id === done?.data?.message_id, msgs.map((m: any) => m.role));
    r = await call("GET", "/api/coach/threads", A);
    check("GET /api/coach/threads → titled from the first message", r.status === 200 && r.json?.items?.[0]?.id === th?.id && typeof r.json.items[0].title === "string" && r.json.items[0].title.length > 0 && r.json.items[0].last_message_at, r.json?.items?.[0]);
  }

  section("phase 3: limits, concurrency guard, model_calls log");
  {
    let r = await call("GET", "/api/usage", A);
    const used = r.json?.usage;
    check("GET /api/usage → scan 8 (3 refused photos count), chat 1, voice 1, recipe 2", used?.scan?.used === 8 && used?.chat?.used === 1 && used?.voice?.used === 1 && used?.recipe?.used === 2 && used?.scan?.left === 2, used);
    // §5.1: fill the 4 vision slots in the TEST D1, then ask for a scan.
    const exp = new Date(Date.now() + 60_000).toISOString();
    try {
      d1Query(TEST_DB, `INSERT INTO inflight (id, kind, expires_at, created_at) VALUES ${[1, 2, 3, 4].map((i) => `('TESTBUSY${RUN}${i}', 'vision', '${exp}', '${new Date().toISOString()}')`).join(", ")}`, true);
      r = await call("POST", "/api/coach/scan/physique", { ...A, body: { front: fx("physique-1.jpg") } });
      check("4 vision calls in flight → 429 busy, retry_after_seconds 10", isErr(r, 429, "busy") && r.json?.error?.retry_after_seconds === 10, r.json);
      r = await call("GET", "/api/usage", A);
      check("a busy scan is given back (scan used still 8)", r.json?.usage?.scan?.used === 8, r.json?.usage?.scan);
    } catch (err) {
      check("inflight rows written", false, String(err).slice(0, 200));
    } finally {
      try { d1Query(TEST_DB, `DELETE FROM inflight WHERE id LIKE 'TESTBUSY${RUN}%'`, true); } catch { /* reported below if it matters */ }
    }
    // Over the daily limit, without spending the Spark: set A's counter in the TEST D1.
    try {
      const today = (await call("GET", "/api/usage", A)).json?.date;
      d1Query(TEST_DB, `UPDATE usage_counters SET count = 10 WHERE user_id = '${idA}' AND metric = 'scan' AND date = '${today}'`, true);
      const before = Number(d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM model_calls WHERE user_id = '${idA}'`, true)[0]?.n ?? -1);
      r = await call("POST", "/api/coach/scan/physique", { ...A, body: { front: fx("physique-1.jpg") } });
      check("scan number 11 → 429 limit_reached, metric scan, limit 10, retry_after_seconds", isErr(r, 429, "limit_reached") && r.json?.error?.metric === "scan" && r.json?.error?.limit === 10 && r.json?.error?.retry_after_seconds > 0, r.json);
      const after = Number(d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM model_calls WHERE user_id = '${idA}'`, true)[0]?.n ?? -2);
      check("the refused scan made no model call", before === after && before > 0, { before, after });
      const rows = d1Query(TEST_DB, `SELECT kind, ok, COUNT(*) AS n, MAX(ms) AS max_ms FROM model_calls WHERE user_id = '${idA}' AND kind IN ('moderation','scan_physique','scan_food','scan_food_text','scan_posture','scan_outfit','voice','recipes','recipe_ingredients','chat') GROUP BY kind, ok`, true);
      console.log(`  ..    model_calls for A: ${rows.map((x: any) => `${x.kind}${x.ok ? "" : "(failed)"}×${x.n} max ${x.max_ms} ms`).join(", ")}`);
      const kinds = new Set(rows.filter((x: any) => x.ok === 1).map((x: any) => x.kind));
      check("model_calls logged every kind: moderation, 4 scans, text food, voice, recipes, ingredients, chat", ["moderation", "scan_physique", "scan_food", "scan_food_text", "scan_posture", "scan_outfit", "voice", "recipes", "recipe_ingredients", "chat"].every((k) => kinds.has(k)), [...kinds]);
      const busy = d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM model_calls WHERE user_id = '${idA}' AND error = 'busy'`, true);
      check("the busy refusal is logged in model_calls", Number(busy[0]?.n) >= 1, busy);
      const xp = d1Query(TEST_DB, `SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS xp FROM xp_events WHERE user_id = '${idA}' AND kind = 'scan'`, true)[0] ?? {};
      check("scan XP: exactly 3 × 15 today", xp.n === 3 && xp.xp === 45, xp);
      const left = d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM inflight WHERE id LIKE 'TESTBUSY${RUN}%'`, true);
      check("the test's inflight rows are gone", Number(left[0]?.n) === 0, left);
    } catch (err) {
      check("limit test D1 queries ran", false, String(err).slice(0, 200));
    }
  }

  section("phase 3: export covers the new tables");
  {
    const r = await call("GET", "/api/export", A);
    const t = r.json?.tables ?? {};
    const want = ["scans", "meals", "recipes", "coach_threads", "coach_messages", "voice_sessions"];
    check("export has scans, meals, recipes, coach_threads, coach_messages, voice_sessions (A's rows)", want.every((k) => Array.isArray(t[k]) && t[k].length > 0 && t[k].every((x: any) => x.user_id === userA?.id)), Object.fromEntries(want.map((k) => [k, t[k]?.length])));
  }
}

// ------------------------------------------------------------------ Phase 4 (§4.9 workout, §4.10 focus + breathing, §4.13 stats)

const EMAIL_D = `p1-${RUN}-d@test.invalid`;
const TEST_SESSION_SECRET = secret("test-session-secret");
const hmac = (text: string) => createHmac("sha256", TEST_SESSION_SECRET).update(text).digest("hex");
const nowMinus = (s: number) => `strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${s} seconds')`;
/** Fix round (8.33): moves a row's start (or end) back in the TEST D1, so a 5-minute rule is met without waiting. */
function shiftBack(table: "workouts" | "focus_sessions", id: unknown, seconds: number, label: string) {
  try {
    d1Query(TEST_DB, `UPDATE ${table} SET started_at = ${nowMinus(seconds)} WHERE id = '${String(id).replace(/[^A-Z0-9]/g, "")}'`, true);
  } catch (err) {
    check(`test D1 shift written (${label})`, false, String(err).slice(0, 200));
  }
}
/** Fix round (8.33): the previous breathing session ended `seconds` ago (TEST D1), so the next one may be that long. */
function breathingEndedAgo(userId: string, seconds: number) {
  try {
    d1Query(TEST_DB, `UPDATE breathing_sessions SET ended_at = ${nowMinus(seconds)}, started_at = ${nowMinus(seconds + 60)} WHERE user_id = '${userId.replace(/[^A-Z0-9]/g, "")}'`, true);
  } catch (err) {
    check("test D1 breathing shift written", false, String(err).slice(0, 200));
  }
}
const allTasks = (j: any) => [...(j?.slots?.morning ?? []), ...(j?.slots?.afternoon ?? []), ...(j?.slots?.evening ?? [])];

async function phase4(tokenA: string, cookieB: string, userA: any) {
  const A = { token: tokenA };
  const B = { cookie: cookieB };
  const idA = String(userA?.id ?? "-").replace(/[^A-Z0-9]/g, "");
  const q1 = (sql: string) => d1Query(TEST_DB, sql, true)[0] ?? {};

  section("phase 4: every §4.9, §4.10, §4.13 route needs a session and 18+ (age_required)");
  {
    const X = "01M00000000000000000000000";
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/exercises"], ["GET", "/api/routines"], ["POST", "/api/routines", {}], ["GET", `/api/routines/${X}`], ["PATCH", `/api/routines/${X}`, { name: "x" }], ["DELETE", `/api/routines/${X}`],
      ["POST", "/api/workouts", {}], ["POST", `/api/workouts/${X}/sets`, {}], ["DELETE", `/api/workouts/${X}/sets/${X}`], ["POST", `/api/workouts/${X}/finish`, {}], ["DELETE", `/api/workouts/${X}`],
      ["GET", "/api/workouts"], ["GET", `/api/workouts/${X}`], ["GET", "/api/workouts/calendar"], ["GET", "/api/workouts/stats"],
      ["GET", "/api/bodyweight"], ["POST", "/api/bodyweight", {}], ["POST", "/api/progress-photos", {}], ["GET", "/api/progress-photos"], ["DELETE", `/api/progress-photos/${X}`],
      ["GET", "/api/focus/settings"], ["PATCH", "/api/focus/settings", {}], ["GET", "/api/focus/journey"], ["POST", "/api/focus/sessions", {}], ["GET", "/api/focus/sessions"],
      ["POST", `/api/focus/sessions/${X}/heartbeat`, { visible: true }], ["POST", `/api/focus/sessions/${X}/finish`], ["POST", `/api/focus/sessions/${X}/abandon`], ["POST", `/api/focus/sessions/${X}/breaks`, {}],
      ["POST", "/api/breathing/sessions", {}], ["GET", "/api/breathing/sessions"], ["GET", "/api/stats/overview"],
    ];
    const d = await signIn(EMAIL_D);
    if (d) live.push({ email: EMAIL_D, token: d.token });
    let noSession = 0;
    let gated = 0;
    const bad: string[] = [];
    for (const [m, p, b] of routes) {
      const r1 = await call(m, p, { body: b });
      if (isErr(r1, 401, "unauthorized")) noSession++;
      else bad.push(`${m} ${p} no session → ${r1.status}`);
      const r2 = await call(m, p, { token: d?.token, body: b });
      if (isErr(r2, 403, "age_required")) gated++;
      else bad.push(`${m} ${p} under-18 → ${r2.status}`);
    }
    check(`all ${routes.length} phase 4 routes → 401 without a session`, noSession === routes.length, bad);
    check(`all ${routes.length} phase 4 routes → 403 age_required before confirm-age (user D)`, gated === routes.length, bad);
    if (d) {
      const del = await call("DELETE", "/api/account", { token: d.token, body: { confirm: "DELETE" } });
      check("user D deleted", del.status === 200, del.json);
      if (del.status === 200) live[live.length - 1]!.token = undefined;
    }
  }

  section("phase 4: exercises (§4.9, 200 seeded)");
  {
    let r = await call("GET", "/api/exercises", A);
    const items = r.json?.items ?? [];
    check("GET /api/exercises → all 200", r.status === 200 && items.length === 200 && r.json?.total === 200, { status: r.status, n: items.length });
    check("exercise shape { key, name, muscle_group, secondary_muscles[], equipment, kind, bodyweight }", items.every((e: any) => e.key && e.name && e.muscle_group && Array.isArray(e.secondary_muscles) && e.equipment && ["reps", "time", "distance"].includes(e.kind) && typeof e.bodyweight === "boolean"), items[0]);
    r = await call("GET", "/api/exercises?muscle=chest", A);
    check("?muscle=chest → only chest work (main or secondary)", r.status === 200 && r.json.items.length >= 10 && r.json.items.every((e: any) => e.muscle_group === "chest" || e.secondary_muscles.includes("chest")), r.json?.items?.length);
    r = await call("GET", "/api/exercises?equipment=kettlebell", A);
    check("?equipment=kettlebell → only kettlebell", r.status === 200 && r.json.items.length >= 5 && r.json.items.every((e: any) => e.equipment === "kettlebell"), r.json?.items?.length);
    r = await call("GET", "/api/exercises?q=squat&equipment=barbell", A);
    check("?q=squat&equipment=barbell → barbell squats only", r.status === 200 && r.json.items.length >= 2 && r.json.items.every((e: any) => /squat/i.test(e.name) && e.equipment === "barbell"), r.json?.items?.map((e: any) => e.name));
    r = await call("GET", "/api/exercises?muscle=wings", A);
    check("?muscle=wings → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", "/api/exercises?equipment=spoon", A);
    check("?equipment=spoon → 400", isErr(r, 400, "validation_failed"), r.json);
    try {
      const t = q1("SELECT COUNT(*) AS n, COUNT(DISTINCT key) AS k FROM exercises");
      check("test D1: exercises table seeded by the migration, 200 unique keys", t.n === 200 && t.k === 200, t);
      const l = d1Query(LIVE_DB, "SELECT COUNT(*) AS n FROM exercises", false)[0] ?? {};
      check("live D1: exercises table seeded, 200 (read only)", l.n === 200, l);
    } catch (err) {
      check("exercise count queries ran", false, String(err).slice(0, 200));
    }
  }

  section("phase 4: routines (§4.9)");
  let routine: any = null;
  {
    let r = await call("POST", "/api/routines", { ...A, body: { name: "Bad", exercises: [{ exercise_key: "moon_lift", target_sets: 3, target_reps: 8 }] } });
    check("routine with an unknown exercise_key → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/routines", { ...A, body: { name: "Empty", exercises: [] } });
    check("routine with no exercises → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/routines", { ...A, body: { name: "Push day", exercises: [{ exercise_key: "barbell_bench_press", target_sets: 3, target_reps: 8, target_weight_kg: 60 }, { exercise_key: "push_up", target_sets: 3, target_reps: 15 }] } });
    routine = r.json?.routine;
    check("POST /api/routines → 201 with its exercises in order, rest 90 by default", r.status === 201 && routine?.name === "Push day" && routine?.exercises?.length === 2 && routine.exercises[0].exercise_key === "barbell_bench_press" && routine.exercises[0].target_weight_kg === 60 && routine.exercises[0].name === "Barbell Bench Press" && routine.exercises[1].position === 1 && routine.exercises.every((x: any) => x.rest_seconds === 90), r.json);
    r = await call("GET", "/api/routines", A);
    check("GET /api/routines → lists it", r.status === 200 && r.json?.items?.some((x: any) => x.id === routine?.id && x.exercises.length === 2), r.json?.items?.length);
    r = await call("PATCH", `/api/routines/${routine?.id}`, { ...A, body: { name: "Push day A", exercises: [{ exercise_key: "overhead_press", target_sets: 3, target_reps: 5, target_weight_kg: 40, rest_seconds: 120 }, { exercise_key: "barbell_bench_press", target_sets: 3, target_reps: 8, target_weight_kg: 60 }, { exercise_key: "tricep_dip", target_sets: 2, target_reps: 10 }] } });
    check("PATCH name + exercises → replaced, new order", r.status === 200 && r.json?.routine?.name === "Push day A" && r.json.routine.exercises.map((x: any) => x.exercise_key).join() === "overhead_press,barbell_bench_press,tricep_dip" && r.json.routine.exercises[0].rest_seconds === 120, r.json);
    r = await call("PATCH", `/api/routines/${routine?.id}`, { ...A, body: {} });
    check("PATCH with nothing → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", `/api/routines/${routine?.id}`, A);
    check("GET /api/routines/:id → the edited routine", r.status === 200 && r.json?.routine?.exercises?.length === 3, r.json);
    const [bg, bp, bd] = [await call("GET", `/api/routines/${routine?.id}`, B), await call("PATCH", `/api/routines/${routine?.id}`, { ...B, body: { name: "mine" } }), await call("DELETE", `/api/routines/${routine?.id}`, B)];
    check("B cannot read, edit or delete A's routine → 404 ×3", isErr(bg, 404, "not_found") && isErr(bp, 404, "not_found") && isErr(bd, 404, "not_found"), [bg.status, bp.status, bd.status]);
    r = await call("POST", "/api/routines", { ...A, body: { name: "Legs", notes: "Slow reps", exercises: [{ exercise_key: "back_squat", target_sets: 5, target_reps: 5, target_weight_kg: 100 }] } });
    const legs = r.json?.routine;
    r = await call("DELETE", `/api/routines/${legs?.id}`, A);
    check("DELETE /api/routines/:id → deleted", r.status === 200 && r.json?.deleted === true, r.json);
    r = await call("GET", `/api/routines/${legs?.id}`, A);
    check("the deleted routine → 404", isErr(r, 404, "not_found"), r.json);
  }

  section("phase 4: quests set up for workouts, focus sessions and breathing");
  const qBefore: Record<string, { key: string; progress: number; target: number }[]> = {};
  {
    const want: Record<string, string> = { workouts: "workouts_2", focus_sessions: "focus_sessions_2", breathing: "breathing_2" };
    let r = await call("GET", "/api/quests", A);
    let items: any[] = r.json?.items ?? [];
    const need = Object.keys(want).filter((m) => !items.some((q: any) => q.metric === m));
    for (const q of items.filter((q: any) => !(q.metric in want))) {
      if (items.length + need.length <= 6) break;
      await call("DELETE", `/api/quests/${q.key}`, A);
      items = items.filter((x: any) => x.key !== q.key);
    }
    for (const m of need) await call("POST", "/api/quests", { ...A, body: { quest_key: want[m] } });
    r = await call("GET", "/api/quests", A);
    items = r.json?.items ?? [];
    for (const m of Object.keys(want)) qBefore[m] = items.filter((q: any) => q.metric === m).map((q: any) => ({ key: q.key, progress: q.progress, target: q.target }));
    check("A has an active quest for workouts, focus_sessions and breathing", Object.keys(want).every((m) => qBefore[m]!.length > 0), items.map((q: any) => `${q.key}:${q.progress}/${q.target}`));
  }

  section("phase 4: workouts, sets, finish, PRs, XP 40, quest, badges (§4.9)");
  let today = "";
  const w: string[] = [];
  {
    let r = await call("POST", "/api/workouts", { ...A, body: { routine_id: "01NOSUCHROUTINE00000000000" } });
    check("start with an unknown routine → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", "/api/workouts", { ...A, body: { routine_id: routine?.id } });
    const w1 = r.json?.workout;
    today = w1?.date ?? "";
    w.push(w1?.id);
    check("POST /api/workouts { routine_id } → 201 open, with the routine's targets", r.status === 201 && w1?.status === "open" && w1?.routine_id === routine?.id && r.json?.routine?.exercises?.length === 3 && /^\d{4}-\d{2}-\d{2}$/.test(today), r.json);
    r = await call("POST", "/api/workouts", { ...A, body: {} });
    check("a second open workout → 409 with the open one's id", isErr(r, 409, "conflict") && r.json?.error?.workout_id === w1?.id, r.json);
    r = await call("GET", `/api/routines/${routine?.id}`, A);
    check("starting from the routine stamps its last_used_at", typeof r.json?.routine?.last_used_at === "string", r.json?.routine?.last_used_at);

    const set = (b: unknown, who: any = A) => call("POST", `/api/workouts/${w1?.id}/sets`, { ...who, body: b });
    const s1 = await set({ exercise_key: "barbell_bench_press", set_number: 1, reps: 8, weight_kg: 60 });
    const s2 = await set({ exercise_key: "barbell_bench_press", set_number: 2, reps: 8, weight_kg: 62.5 });
    const s3 = await set({ exercise_key: "push_up", set_number: 1, reps: 15 });
    check("POST …/sets ×3 → 201 each (push-ups without weight = 0 kg)", s1.status === 201 && s2.status === 201 && s3.status === 201 && s3.json?.set?.weight_kg === 0 && s1.json?.set?.name === "Barbell Bench Press", [s1.status, s2.status, s3.status, s3.json]);
    r = await set({ exercise_key: "barbell_bench_press", set_number: 2, reps: 8, weight_kg: 65 });
    check("same exercise + set number again → upsert (same id, 65 kg now)", r.status === 201 && r.json?.set?.id === s2.json?.set?.id && r.json?.set?.weight_kg === 65, r.json);
    const bads: [string, unknown][] = [
      ["unknown exercise", { exercise_key: "moon_lift", set_number: 1, reps: 5 }],
      ["no reps and no seconds", { exercise_key: "push_up", set_number: 2, reps: 0 }],
      ["negative weight", { exercise_key: "barbell_bench_press", set_number: 3, reps: 5, weight_kg: -5 }],
      ["set_number 0", { exercise_key: "barbell_bench_press", set_number: 0, reps: 5 }],
      ["unknown field", { exercise_key: "push_up", set_number: 2, reps: 5, rpe: 8 }],
    ];
    for (const [label, b] of bads) {
      r = await set(b);
      check(`set with ${label} → 400`, isErr(r, 400, "validation_failed"), r.json);
    }
    r = await set({ exercise_key: "push_up", set_number: 2, reps: 5 }, B);
    check("B cannot log a set on A's workout → 404", isErr(r, 404, "not_found"), r.json);
    const extra = await set({ exercise_key: "barbell_bench_press", set_number: 3, reps: 5, weight_kg: 50 });
    r = await call("DELETE", `/api/workouts/${w1?.id}/sets/${extra.json?.set?.id}`, A);
    check("DELETE a set → deleted", r.status === 200 && r.json?.deleted === true, r.json);
    r = await call("DELETE", `/api/workouts/${w1?.id}/sets/${extra.json?.set?.id}`, A);
    check("DELETE it again → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("GET", `/api/workouts/${w1?.id}`, A);
    check("GET /api/workouts/:id → 3 sets, open", r.status === 200 && r.json?.sets?.length === 3 && r.json?.workout?.status === "open", r.json?.sets?.length);

    // 8.33: a workout pays only after 5 minutes: its start moves back 6 minutes (TEST D1).
    shiftBack("workouts", w1?.id, 360, "w1");
    r = await call("POST", `/api/workouts/${w1?.id}/finish`, { ...A, body: { notes: "Felt strong" } });
    let j = r.json ?? {};
    check("finish → 200 totals { volume 1000 kg, 3 sets, 2 exercises }, finished, notes kept", r.status === 200 && j.totals?.volume_kg === 1000 && j.totals?.sets === 3 && j.totals?.exercises === 2 && j.workout?.status === "finished" && j.workout?.notes === "Felt strong" && j.workout?.total_volume_kg === 1000 && j.workout?.total_sets === 3, j);
    check("finish pays workout XP 40", j.xp_breakdown?.workout === 40, j.xp_breakdown);
    check("first workout: no PRs yet (nothing to beat)", Array.isArray(j.prs) && j.prs.length === 0, j.prs);
    check("…and earns the 'First Workout' badge (+50)", (j.badges_earned ?? []).some((b: any) => b.key === "first_workout" && b.xp_awarded === 50), j.badges_earned);
    check("…and moves every active 'workouts' quest by one", qBefore.workouts!.every((q) => (j.quests_advanced ?? []).some((a: any) => a.key === q.key && a.progress === q.progress + 1)), j.quests_advanced);
    check("finish response has xp_total, rank, level_up", typeof j.xp_total === "number" && j.rank?.rank_name && typeof j.level_up === "boolean", j);
    r = await call("POST", `/api/workouts/${w1?.id}/finish`, { ...A, body: {} });
    check("finish again → 200, same totals, xp_awarded 0", r.status === 200 && r.json?.xp_awarded === 0 && r.json?.totals?.volume_kg === 1000, r.json);
    r = await set({ exercise_key: "push_up", set_number: 2, reps: 5 });
    check("a set on a finished workout → 409", isErr(r, 409, "conflict"), r.json);
    try {
      const x = q1(`SELECT COUNT(*) AS n, SUM(amount) AS xp FROM xp_events WHERE user_id = '${idA}' AND kind = 'workout' AND ref_id = '${String(w1?.id).replace(/[^A-Z0-9]/g, "")}'`);
      check("test D1: one xp_event 'workout' of 40 for this workout", x.n === 1 && x.xp === 40, x);
    } catch (err) {
      check("xp query ran", false, String(err).slice(0, 200));
    }

    // Ten workouts: 8 placeholder workout events (0 XP) in the TEST D1, then a real one → count 10.
    try {
      const now = new Date().toISOString();
      d1Query(TEST_DB, `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES ${Array.from({ length: 8 }, (_, i) => `('TESTWX${RUN}A${i}', '${idA}', 0, 'workout', 'TESTFAKE${RUN}A${i}', '${now}', '${now}')`).join(", ")}`, true);
    } catch (err) {
      check("placeholder workout events written", false, String(err).slice(0, 200));
    }
    r = await call("POST", "/api/workouts", { ...A, body: {} });
    const w2 = r.json?.workout;
    w.push(w2?.id);
    check("start a workout without a routine → 201", r.status === 201 && w2?.routine_id === null, r.json);
    await call("POST", `/api/workouts/${w2?.id}/sets`, { ...A, body: { exercise_key: "barbell_bench_press", set_number: 1, reps: 8, weight_kg: 70 } });
    await call("POST", `/api/workouts/${w2?.id}/sets`, { ...A, body: { exercise_key: "push_up", set_number: 1, reps: 20 } });
    await call("POST", `/api/workouts/${w2?.id}/sets`, { ...A, body: { exercise_key: "plank", set_number: 1, reps: 0, seconds: 60 } });
    shiftBack("workouts", w2?.id, 360, "w2");
    r = await call("POST", `/api/workouts/${w2?.id}/finish`, { ...A, body: {} });
    j = r.json ?? {};
    const prKeys = (j.prs ?? []).map((p: any) => p.exercise_key).sort().join();
    check("second workout: PRs on bench (70 > 65 kg) and push-ups (20 > 15 reps), not on the first plank", r.status === 200 && prKeys === "barbell_bench_press,push_up" && j.prs.find((p: any) => p.exercise_key === "barbell_bench_press")?.previous?.weight_kg === 65, j.prs);
    check("…and the 10th workout earns 'Ten Workouts'", (j.badges_earned ?? []).some((b: any) => b.key === "workouts_10"), j.badges_earned);
    r = await call("GET", `/api/workouts/${w2?.id}`, A);
    check("GET the workout → is_pr set on the PR sets only", r.status === 200 && r.json.sets.filter((s: any) => s.is_pr).map((s: any) => s.exercise_key).sort().join() === "barbell_bench_press,push_up", r.json?.sets);

    // Fifty: 39 more placeholders (0 XP), then a real one.
    try {
      const now = new Date().toISOString();
      d1Query(TEST_DB, `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES ${Array.from({ length: 39 }, (_, i) => `('TESTWX${RUN}B${i}', '${idA}', 0, 'workout', 'TESTFAKE${RUN}B${i}', '${now}', '${now}')`).join(", ")}`, true);
    } catch (err) {
      check("placeholder workout events written", false, String(err).slice(0, 200));
    }
    r = await call("POST", "/api/workouts", { ...A, body: {} });
    const w3 = r.json?.workout;
    w.push(w3?.id);
    await call("POST", `/api/workouts/${w3?.id}/sets`, { ...A, body: { exercise_key: "back_squat", set_number: 1, reps: 5, weight_kg: 100 } });
    // w1 and w2 took today's two paying slots (8.33, tested on its own in the fix-round
    // section): the slots are freed in the TEST D1 so this checks the badge rule alone.
    shiftBack("workouts", w3?.id, 360, "w3");
    try {
      d1Query(TEST_DB, `DELETE FROM xp_caps WHERE user_id = '${idA}' AND kind = 'workout'`, true);
    } catch (err) {
      check("test D1 workout slots freed", false, String(err).slice(0, 200));
    }
    r = await call("POST", `/api/workouts/${w3?.id}/finish`, { ...A, body: {} });
    check("the 50th workout earns 'Fifty Workouts'", r.status === 200 && (r.json?.badges_earned ?? []).some((b: any) => b.key === "workouts_50") && r.json?.totals?.volume_kg === 500, r.json?.badges_earned);
    r = await call("GET", "/api/badges", A);
    const earned = new Set((r.json?.items ?? []).filter((b: any) => b.earned_at).map((b: any) => b.key));
    check("GET /api/badges: all three workout badges earned", ["first_workout", "workouts_10", "workouts_50"].every((k) => earned.has(k)), [...earned]);

    // Delete a workout; an empty one cannot be finished.
    r = await call("POST", "/api/workouts", { ...A, body: {} });
    const w4 = r.json?.workout;
    r = await call("POST", `/api/workouts/${w4?.id}/finish`, { ...A, body: {} });
    check("finish a workout with no sets → 400", isErr(r, 400, "validation_failed"), r.json);
    await call("POST", `/api/workouts/${w4?.id}/sets`, { ...A, body: { exercise_key: "push_up", set_number: 1, reps: 10 } });
    r = await call("DELETE", `/api/workouts/${w4?.id}`, B);
    check("B cannot delete A's workout → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("DELETE", `/api/workouts/${w4?.id}`, A);
    check("DELETE /api/workouts/:id → deleted", r.status === 200 && r.json?.deleted === true, r.json);
    r = await call("GET", `/api/workouts/${w4?.id}`, A);
    check("the deleted workout → 404 (and its sets are gone)", isErr(r, 404, "not_found") && Number(q1(`SELECT COUNT(*) AS n FROM workout_sets WHERE workout_id = '${String(w4?.id).replace(/[^A-Z0-9]/g, "")}'`).n) === 0, r.json);

    r = await call("GET", "/api/workouts?limit=2", A);
    const p1 = r.json?.items ?? [];
    check("GET /api/workouts?limit=2 → newest first + next_cursor", r.status === 200 && p1.length === 2 && p1[0].id === w3?.id && p1[1].id === w2?.id && typeof r.json?.next_cursor === "string", p1.map((x: any) => x.id));
    r = await call("GET", `/api/workouts?limit=2&cursor=${r.json?.next_cursor}`, A);
    check("next page → the first workout, no more pages", r.status === 200 && r.json?.items?.length === 1 && r.json.items[0].id === w1?.id && r.json?.next_cursor === null, r.json);
    r = await call("GET", "/api/workouts?limit=500", A);
    check("limit 500 → 400", isErr(r, 400, "validation_failed"), r.json);

    r = await call("GET", "/api/workouts/calendar", A);
    const day = (r.json?.days ?? []).find((d: any) => d.date === today);
    check("GET /api/workouts/calendar → today: 3 workouts, 2060 kg", r.status === 200 && r.json?.month === today.slice(0, 7) && day?.workouts === 3 && day?.volume_kg === 2060, r.json);
    r = await call("GET", "/api/workouts/calendar?month=2026-13", A);
    check("calendar?month=2026-13 → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", "/api/workouts/stats", A);
    const st = r.json ?? {};
    const lastWeek = st.weekly_volume?.[11];
    check("GET /api/workouts/stats → 12 weeks, this week last: 2060 kg, 3 workouts, 7 sets", r.status === 200 && st.weekly_volume?.length === 12 && lastWeek?.volume_kg === 2060 && lastWeek?.workouts === 3 && lastWeek?.sets === 7, st.weekly_volume?.slice(-2));
    check("stats by_muscle: chest 5 sets, quads 1, abs 1", st.by_muscle?.chest?.sets === 5 && st.by_muscle?.quads?.sets === 1 && st.by_muscle?.abs?.sets === 1, st.by_muscle);
    check("stats bests: bench 70 kg × 8, squat 100 kg × 5", st.bests?.some((b: any) => b.exercise_key === "barbell_bench_press" && b.weight_kg === 70 && b.reps === 8) && st.bests?.some((b: any) => b.exercise_key === "back_squat" && b.weight_kg === 100 && b.reps === 5), st.bests);
    r = await call("GET", "/api/plan/today", A);
    check("R2: week_totals.workouts_done = 3 (the three finished workouts; the deleted one does not count), goal 2 from the quiz", r.json?.week_totals?.workouts_done === 3 && r.json?.week_totals?.workouts_goal === 2, r.json?.week_totals);
  }

  section("phase 4: bodyweight (§4.9)");
  {
    let r = await call("POST", "/api/bodyweight", { ...A, body: { date: today, weight_kg: 75.2 } });
    const id1 = r.json?.entry?.id;
    check("POST /api/bodyweight → 201 entry", r.status === 201 && r.json?.entry?.weight_kg === 75.2 && r.json?.entry?.date === today, r.json);
    r = await call("POST", "/api/bodyweight", { ...A, body: { date: today, weight_kg: 75 } });
    check("same day again → upsert (same id, 75 kg)", r.status === 201 && r.json?.entry?.id === id1 && r.json?.entry?.weight_kg === 75, r.json);
    await call("POST", "/api/bodyweight", { ...A, body: { date: addDaysT(today, -1), weight_kg: 75.6 } });
    r = await call("POST", "/api/bodyweight", { ...A, body: { date: addDaysT(today, 1), weight_kg: 75 } });
    check("a day that has not come → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/bodyweight", { ...A, body: { date: today, weight_kg: 5 } });
    check("5 kg → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", "/api/bodyweight", A);
    check("GET /api/bodyweight → 2 entries oldest first, latest 75", r.status === 200 && r.json?.items?.length === 2 && r.json.items[0].weight_kg === 75.6 && r.json?.latest?.weight_kg === 75, r.json);
    r = await call("GET", "/api/bodyweight", B);
    check("B sees none of A's entries", r.status === 200 && r.json?.items?.length === 0, r.json);
  }

  section("phase 4: progress photos in D1, signed links for 1 h (§4.9, no R2)");
  {
    const img = fxBytes("physique-1.jpg");
    let r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "physique", taken_on: today, note: "Week 1", image: b64(img) } });
    const p1 = r.json?.item;
    const exp1 = Number(new URL(p1?.url ?? "/x", BASE).searchParams.get("exp"));
    check("POST /api/progress-photos (drawn figure) → 201 { id, kind, taken_on, url, expires_at }", r.status === 201 && p1?.kind === "physique" && p1?.note === "Week 1" && p1?.bytes === img.length && typeof p1?.url === "string" && p1.url.startsWith("/api/signed/progress-photos/"), r.json);
    check("the link expires in 1 h", Math.abs(exp1 * 1000 - (Date.now() + 3600_000)) < 120_000 && Math.abs(Date.parse(p1?.expires_at) - exp1 * 1000) < 1000, { exp1, expires_at: p1?.expires_at });
    r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "physique", taken_on: today, image: b64(fakeJpeg(1_600_000)) } });
    check("1.6 MB → 413 photo_too_large", isErr(r, 413, "photo_too_large"), r.json);
    r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "physique", taken_on: today, image: b64(fakeJpeg(401 * 1024)) } });
    check("R10: 401 KB → 413 photo_too_large (photos ≤ 400 KB after the client's resize)", isErr(r, 413, "photo_too_large") && r.json?.error?.max_bytes === 400 * 1024, r.json);
    r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "selfie", taken_on: today, image: b64(img) } });
    check("kind 'selfie' → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "posture", taken_on: today, image: b64(new TextEncoder().encode("not a photo")) } });
    check("not an image → 400 bad_photo", isErr(r, 400, "bad_photo"), r.json);
    r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "posture", taken_on: addDaysT(today, 2), image: b64(img) } });
    check("taken_on in the future → 400", isErr(r, 400, "validation_failed"), r.json);
    const img2 = fxBytes("posture-1.jpg");
    r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "posture", taken_on: addDaysT(today, -3), image: `data:image/jpeg;base64,${b64(img2)}` } });
    const p2 = r.json?.item;
    check("POST a posture photo as a data: URL → 201", r.status === 201 && p2?.kind === "posture", r.json);

    r = await call("GET", "/api/progress-photos?kind=physique", A);
    check("GET ?kind=physique → just that one", r.status === 200 && r.json?.items?.length === 1 && r.json.items[0].id === p1?.id, r.json?.items);
    r = await call("GET", "/api/progress-photos", A);
    const listed = r.json?.items ?? [];
    check("GET /api/progress-photos → both, newest taken_on first, each with a fresh link", r.status === 200 && listed.length === 2 && listed[0].id === p1?.id && listed.every((x: any) => x.url && x.expires_at), listed.map((x: any) => x.kind));
    r = await call("GET", "/api/progress-photos?kind=selfie", A);
    check("GET ?kind=selfie → 400", isErr(r, 400, "validation_failed"), r.json);

    r = await call("GET", p1?.url ?? "/x");
    check("the signed link works with no session → the same bytes, image/jpeg", r.status === 200 && r.headers.get("content-type") === "image/jpeg" && sameBytes(r.bytes, img), { status: r.status, type: r.headers.get("content-type"), len: r.bytes.length });
    const u1 = new URL(p1?.url ?? "/x", BASE);
    const sig = u1.searchParams.get("sig") ?? "";
    const flipped = sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0");
    r = await call("GET", `${u1.pathname}?exp=${exp1}&sig=${flipped}`);
    check("tampered signature → 403 bad_link", isErr(r, 403, "bad_link"), r.json);
    r = await call("GET", `${u1.pathname}?exp=${exp1 + 86400}&sig=${sig}`);
    check("stretched expiry with the old signature → 403 bad_link", isErr(r, 403, "bad_link"), r.json);
    r = await call("GET", `/api/signed/progress-photos/${p2?.id}?exp=${exp1}&sig=${sig}`);
    check("photo 1's signature on photo 2 → 403 bad_link", isErr(r, 403, "bad_link"), r.json);
    r = await call("GET", u1.pathname);
    check("no signature at all → 403 bad_link", isErr(r, 403, "bad_link"), r.json);
    const past = Math.floor(Date.now() / 1000) - 10;
    r = await call("GET", `${u1.pathname}?exp=${past}&sig=${hmac(`progress-photo:${p1?.id}:${past}`)}`);
    check("a correctly signed link that expired 10 s ago → 403 link_expired", isErr(r, 403, "link_expired"), r.json);
    const soon = Math.floor(Date.now() / 1000) + 600;
    r = await call("GET", `${u1.pathname}?exp=${soon}&sig=${hmac(`progress-photo:${p1?.id}:${soon}`)}`);
    check("…and the same scheme with a future expiry → 200 (so expiry, not the signature, refused it)", r.status === 200 && sameBytes(r.bytes, img), r.status);

    try {
      const ph = d1Query(TEST_DB, `SELECT kind, COUNT(*) AS n, MAX(length(bytes)) AS len FROM photos WHERE user_id = '${idA}' AND kind IN ('physique','posture','outfit') GROUP BY kind ORDER BY kind`, true);
      check("test D1 photos table: one physique and one posture row, bytes stored", ph.length === 2 && ph[0].kind === "physique" && ph[0].len === img.length && ph[1].kind === "posture" && ph[1].len === img2.length, ph);
    } catch (err) {
      check("photos query ran", false, String(err).slice(0, 200));
    }
    // R10: at most 24 progress photos. 22 small placeholders in the TEST D1 (A has 2 real ones), then the 25th is refused.
    try {
      const now = new Date().toISOString();
      const ids = Array.from({ length: 22 }, (_, i) => `TESTPP${RUN}${String(i).padStart(2, "0")}`);
      d1Query(TEST_DB, [
        `INSERT INTO photos (id, user_id, kind, mime, bytes, created_at, updated_at) VALUES ${ids.map((id) => `('${id}', '${idA}', 'outfit', 'image/jpeg', x'ffd8ff00', '${now}', '${now}')`).join(", ")}`,
        `INSERT INTO progress_photos (id, user_id, photo_id, kind, taken_on, note, scan_id, created_at, updated_at) VALUES ${ids.map((id) => `('${id}P', '${idA}', '${id}', 'outfit', '${today}', NULL, NULL, '${now}', '${now}')`).join(", ")}`,
      ].join("; "), true);
      r = await call("POST", "/api/progress-photos", { ...A, body: { kind: "outfit", taken_on: today, image: b64(img) } });
      const n = Number(q1(`SELECT COUNT(*) AS n FROM progress_photos WHERE user_id = '${idA}'`).n);
      check("R10: with 24 progress photos kept, the 25th → 409 photo_limit (nothing stored, nothing deleted)", isErr(r, 409, "photo_limit") && r.json?.error?.limit === 24 && n === 24, { body: r.json, n });
    } catch (err) {
      check("R10 placeholder photos written", false, String(err).slice(0, 200));
    } finally {
      try {
        d1Query(TEST_DB, `DELETE FROM progress_photos WHERE id LIKE 'TESTPP${RUN}%'; DELETE FROM photos WHERE id LIKE 'TESTPP${RUN}%'`, true);
      } catch { /* the leftover checks would show it */ }
    }
    r = await call("GET", "/api/progress-photos", B);
    check("B lists none of A's photos", r.status === 200 && r.json?.items?.length === 0, r.json);
    r = await call("DELETE", `/api/progress-photos/${p1?.id}`, B);
    check("B cannot delete A's photo → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("DELETE", `/api/progress-photos/${p2?.id}`, A);
    check("DELETE /api/progress-photos/:id → deleted", r.status === 200 && r.json?.deleted === true, r.json);
    r = await call("GET", p2?.url ?? "/x");
    check("its (still signed) link → 404, the bytes are gone", isErr(r, 404, "not_found"), r.json);
    check("test D1: the posture photo row is gone", Number(q1(`SELECT COUNT(*) AS n FROM photos WHERE user_id = '${idA}' AND kind = 'posture'`).n) === 0);
  }

  section("phase 4: focus settings and sessions (§4.10)");
  const focusIds: string[] = [];
  const focusBefore = (await call("GET", "/api/plan/today", A)).json?.week_totals?.focus_minutes;
  {
    let r = await call("GET", "/api/focus/settings", A);
    check("GET /api/focus/settings → defaults 6 a day, 25 min", r.status === 200 && r.json?.settings?.daily_goal === 6 && r.json?.settings?.default_length === 25, r.json);
    r = await call("PATCH", "/api/focus/settings", { ...A, body: { daily_goal: 4 } });
    check("PATCH { daily_goal: 4 } → saved, length kept", r.status === 200 && r.json?.settings?.daily_goal === 4 && r.json?.settings?.default_length === 25, r.json);
    r = await call("PATCH", "/api/focus/settings", { ...A, body: { default_length: 30 } });
    check("PATCH default_length 30 (not 25|50|90) → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("PATCH", "/api/focus/settings", { ...A, body: {} });
    check("PATCH {} → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("PATCH", "/api/focus/settings", { ...A, body: { default_length: 50 } });
    r = await call("GET", "/api/focus/settings", A);
    check("GET reads back { 4, 50 }", r.json?.settings?.daily_goal === 4 && r.json?.settings?.default_length === 50, r.json);

    r = await call("POST", "/api/focus/sessions", { ...A, body: { length_min: 30 } });
    check("start with length 30 → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/focus/sessions", { ...A, body: {} });
    const s1 = r.json?.session;
    check("POST /api/focus/sessions {} → 201 running, the default 50 min", r.status === 201 && s1?.status === "running" && s1?.length_min === 50 && s1?.visible_seconds === 0, r.json);
    r = await call("POST", "/api/focus/sessions", { ...A, body: { length_min: 25 } });
    check("a second one while running → 409 with the running id", isErr(r, 409, "conflict") && r.json?.error?.session_id === s1?.id, r.json);
    await sleep(3200);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/heartbeat`, { ...A, body: { visible: true } });
    const v1 = r.json?.session?.visible_seconds;
    check("heartbeat { visible: true } after ~3 s → counts those seconds", r.status === 200 && r.json?.counted_seconds >= 2 && r.json?.counted_seconds <= 10 && v1 === r.json?.counted_seconds, r.json);
    await sleep(2200);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/heartbeat`, { ...A, body: { visible: false } });
    check("heartbeat { visible: false } → counts nothing", r.status === 200 && r.json?.counted_seconds === 0 && r.json?.session?.visible_seconds === v1, r.json);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/heartbeat`, { ...A, body: { visible: "yes" } });
    check("heartbeat with a bad body → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/heartbeat`, { ...B, body: { visible: true } });
    check("B cannot heartbeat A's session → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/finish`, A);
    check("finish after ~6 s of 50 min → failed (too_short), xp 0", r.status === 200 && r.json?.result === "failed" && r.json?.reason === "too_short" && r.json?.xp_awarded === 0 && r.json?.session?.status === "failed", r.json);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/finish`, A);
    check("finish again → same answer, xp 0", r.status === 200 && r.json?.result === "failed" && r.json?.xp_awarded === 0, r.json);
    r = await call("POST", `/api/focus/sessions/${s1?.id}/heartbeat`, { ...A, body: { visible: true } });
    check("heartbeat on a finished session → 409", isErr(r, 409, "conflict"), r.json);

    // The finish rule without waiting 25 minutes: move started_at back in the TEST D1 only.
    const cases: { label: string; back: number; visible: number; hb: number; lastVisible: 0 | 1; want: "done" | "failed"; reason: string | null; pct?: number }[] = [
      { label: "25 min, 96 % visible → done", back: 1500, visible: 1440, hb: 5, lastVisible: 0, want: "done", reason: null, pct: 96 },
      { label: "25 min, 80 % visible → failed (not_visible)", back: 1500, visible: 1200, hb: 5, lastVisible: 0, want: "failed", reason: "not_visible", pct: 80 },
      { label: "length − 55 s, all visible → done (inside the 60 s grace)", back: 1445, visible: 1445, hb: 5, lastVisible: 0, want: "done", reason: null },
      { label: "length − 90 s, all visible → failed (too_short)", back: 1410, visible: 1410, hb: 5, lastVisible: 0, want: "failed", reason: "too_short" },
      { label: "88 % + the last 30 s since a visible heartbeat → 90 % → done", back: 1500, visible: 1320, hb: 30, lastVisible: 1, want: "done", reason: null },
      { label: "88 % and the last heartbeat said hidden → failed", back: 1500, visible: 1320, hb: 30, lastVisible: 0, want: "failed", reason: "not_visible" },
    ];
    let focusXp = 0;
    let doneCount = 0;
    for (const k of cases) {
      r = await call("POST", "/api/focus/sessions", { ...A, body: { length_min: 25 } });
      const s = r.json?.session;
      focusIds.push(s?.id);
      try {
        d1Query(TEST_DB, `UPDATE focus_sessions SET started_at = ${nowMinus(k.back)}, last_heartbeat_at = ${nowMinus(k.hb)}, visible_seconds = ${k.visible}, last_visible = ${k.lastVisible} WHERE id = '${String(s?.id).replace(/[^A-Z0-9]/g, "")}' AND user_id = '${idA}'`, true);
      } catch (err) {
        check("test D1 focus time shift written", false, String(err).slice(0, 200));
      }
      r = await call("POST", `/api/focus/sessions/${s?.id}/finish`, A);
      const j = r.json ?? {};
      const ok = r.status === 200 && j.result === k.want && j.reason === k.reason && j.session?.status === k.want && (k.pct === undefined || j.session?.visible_pct === k.pct) && (k.want === "done" ? j.xp_breakdown?.focus === 30 : j.xp_awarded === 0);
      check(`focus rule: ${k.label}${k.want === "done" ? ", xp 30" : ", xp 0"}`, ok, { result: j.result, reason: j.reason, pct: j.session?.visible_pct, elapsed: j.session?.elapsed_seconds, vis: j.session?.visible_seconds, xp: j.xp_breakdown });
      if (k.want === "done") {
        focusXp += j.xp_breakdown?.focus ?? 0;
        if (doneCount === 0) {
          check("…the first done session earns 'Locked In' (first_focus)", (j.badges_earned ?? []).some((b: any) => b.key === "first_focus"), j.badges_earned);
          check("…and moves every active 'focus_sessions' quest by one", qBefore.focus_sessions!.every((q) => (j.quests_advanced ?? []).some((a: any) => a.key === q.key && a.progress === q.progress + 1)), j.quests_advanced);
        }
        doneCount++;
      }
    }
    check("three sessions done → 90 focus XP", focusXp === 90 && doneCount === 3, { focusXp, doneCount });

    // A session left running for hours is closed as failed when the next one starts.
    r = await call("POST", "/api/focus/sessions", { ...A, body: { length_min: 25 } });
    const stale = r.json?.session;
    try {
      d1Query(TEST_DB, `UPDATE focus_sessions SET started_at = ${nowMinus(3 * 3600)} WHERE id = '${String(stale?.id).replace(/[^A-Z0-9]/g, "")}' AND user_id = '${idA}'`, true);
    } catch (err) {
      check("test D1 stale shift written", false, String(err).slice(0, 200));
    }
    r = await call("POST", "/api/focus/sessions", { ...A, body: { length_min: 25 } });
    const s9 = r.json?.session;
    check("a session left running 3 h is closed (failed) and a new one starts → 201", r.status === 201 && r.json?.closed_stale === stale?.id && s9?.status === "running", r.json);
    r = await call("POST", `/api/focus/sessions/${s9?.id}/abandon`, A);
    check("abandon → failed, no XP", r.status === 200 && r.json?.session?.status === "failed" && r.json?.session?.xp_awarded === 0, r.json);
    r = await call("POST", `/api/focus/sessions/${s9?.id}/abandon`, A);
    check("abandon again → 409", isErr(r, 409, "conflict"), r.json);

    r = await call("POST", "/api/focus/sessions", { ...A, body: { length_min: 90 } });
    const s10 = r.json?.session;
    r = await call("POST", `/api/focus/sessions/${s10?.id}/breaks`, { ...A, body: { kind: "pushups" } });
    check("break { pushups } without reps → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", `/api/focus/sessions/${s10?.id}/breaks`, { ...A, body: { kind: "yoga", reps: 5 } });
    check("break kind 'yoga' → 400", isErr(r, 400, "validation_failed"), r.json);
    // 8.33: a break pays after 5 minutes of focus: the session's start moves back 6 minutes.
    shiftBack("focus_sessions", s10?.id, 360, "s10");
    const t0 = Date.now();
    r = await call("POST", `/api/focus/sessions/${s10?.id}/breaks`, { ...A, body: { kind: "pushups", reps: 20 } });
    const j = r.json ?? {};
    check("POST …/breaks { pushups, 20 } → 201 break row, xp 10, session broken, exercises_done 1", r.status === 201 && j.break?.kind === "pushups" && j.break?.reps === 20 && j.break?.xp_awarded === 10 && j.session?.status === "broken" && j.session?.exercises_done === 1 && typeof j.session?.ended_at === "string", j);
    check("…break_until = now + 15 min", Math.abs(Date.parse(j.break_until) - (t0 + 15 * 60_000)) < 60_000, j.break_until);
    check("…a broken session counts for the 'focus_sessions' quest (4th: 3 done + this one)", qBefore.focus_sessions!.every((q) => q.progress + 3 >= q.target || (j.quests_advanced ?? []).some((a: any) => a.key === q.key && a.progress === q.progress + 4)), { advanced: j.quests_advanced, before: qBefore.focus_sessions });
    r = await call("POST", `/api/focus/sessions/${s10?.id}/breaks`, { ...A, body: { kind: "breathing", seconds: 60 } });
    check("a second break on a broken session → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("GET", "/api/focus/sessions?limit=50", A);
    const statuses = (r.json?.items ?? []).map((x: any) => x.status);
    check("GET /api/focus/sessions → 10 sessions: 3 done, 1 broken, 6 failed", r.status === 200 && statuses.length === 10 && statuses.filter((s: string) => s === "done").length === 3 && statuses.filter((s: string) => s === "broken").length === 1 && statuses.filter((s: string) => s === "failed").length === 6, statuses);
    // Phase A (R4): each item carries `result` for the "Past sessions" table.
    const items = r.json?.items ?? [];
    for (const [st, want] of [["done", "done"], ["failed", "left_early"], ["broken", "break"]] as const) {
      const of = items.filter((x: any) => x.status === st);
      check(`R4: every ${st} session has result '${want}'`, of.length > 0 && of.every((x: any) => x.result === want), of.map((x: any) => x.result));
    }
    const pt = await call("GET", "/api/plan/today", A);
    const fm = pt.json?.week_totals?.focus_minutes;
    check("R2: week_totals.focus_minutes went from 0 to the done + break minutes (25 + 24 + 25 + ~6 ≈ 80; the break session ran 6 minutes, 8.33)", focusBefore === 0 && typeof fm === "number" && fm >= 79 && fm <= 82, { focusBefore, fm });
    try {
      const x = d1Query(TEST_DB, `SELECT kind, COUNT(*) AS n, SUM(amount) AS xp FROM xp_events WHERE user_id = '${idA}' AND kind IN ('focus','focus_break') GROUP BY kind ORDER BY kind`, true);
      check("test D1: xp_events focus 3 × 30, focus_break 1 × 10", x.length === 2 && x[0].kind === "focus" && x[0].n === 3 && x[0].xp === 90 && x[1].n === 1 && x[1].xp === 10, x);
    } catch (err) {
      check("focus xp query ran", false, String(err).slice(0, 200));
    }
    r = await call("GET", "/api/focus/journey", A);
    check("GET /api/focus/journey → today 1 exercise of goal 4, total 1, streak 1 day", r.status === 200 && r.json?.today_exercises === 1 && r.json?.goal === 4 && r.json?.total_exercises === 1 && r.json?.streak_days === 1 && typeof r.json?.last_exercise_at === "string" && r.json?.encouragement?.includes("3 more"), r.json);
  }

  section("phase 4: breathing (§4.10): XP 10, or completes a plan task and pays its XP");
  {
    let r = await call("POST", "/api/breathing/sessions", { ...A, body: { pattern: "square", minutes: 3 } });
    check("pattern 'square' → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/breathing/sessions", { ...A, body: { pattern: "box", minutes: 0 } });
    check("0 minutes → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/breathing/sessions", { ...A, body: { pattern: "box", minutes: 3 } });
    check("POST /api/breathing/sessions { box, 3 } → 201, xp 10, no task", r.status === 201 && r.json?.session?.pattern === "box" && r.json?.session?.xp_awarded === 10 && r.json?.xp_breakdown?.breathing === 10 && r.json?.task === null, r.json);
    check("…moves every active 'breathing' quest by one", qBefore.breathing!.every((q) => q.progress + 1 > q.target || (r.json?.quests_advanced ?? []).some((a: any) => a.key === q.key && a.progress === q.progress + 1)), r.json?.quests_advanced);

    r = await call("POST", "/api/tasks", { ...A, body: { title: "Box breathing, 5 minutes", minutes: 5, slot: "morning", xp: 20, date: today, recurrence: "none" } });
    const task = r.json?.task;
    check("A adds a breathing task for today → 201", r.status === 201 && task?.id, r.json);
    r = await call("POST", "/api/breathing/sessions", { ...B, body: { pattern: "478", minutes: 5, plan_task_id: task?.id } });
    check("B cannot complete A's task with a breathing session → 404", isErr(r, 404, "not_found"), r.json);
    const qb = (await call("GET", "/api/quests", A)).json?.items ?? [];
    // 8.33: a session may not be longer than the time since the last one: the last one ended 10 minutes ago (TEST D1).
    breathingEndedAgo(idA, 600);
    r = await call("POST", "/api/breathing/sessions", { ...A, body: { pattern: "478", minutes: 5, plan_task_id: task?.id } });
    const j = r.json ?? {};
    check("breathing with plan_task_id → 201, the task is done, XP = the task's 20 (no extra 10)", r.status === 201 && j.task?.id === task?.id && j.task?.status === "done" && j.xp_breakdown?.task === 20 && j.xp_breakdown?.breathing === 0 && j.session?.plan_task_id === task?.id, j);
    const qa = (await call("GET", "/api/quests", A)).json?.items ?? [];
    const moved = (m: string) => qa.filter((q: any) => q.metric === m).map((q: any) => q.progress - (qb.find((x: any) => x.key === q.key)?.progress ?? 0));
    check("…the breathing quest moved exactly once, the tasks quest by the task", moved("breathing").every((d: number, i: number) => d === 1 || qa.filter((q: any) => q.metric === "breathing")[i].progress === qa.filter((q: any) => q.metric === "breathing")[i].target) && moved("tasks").every((d: number) => d <= 1), { breathing: moved("breathing"), tasks: moved("tasks") });
    r = await call("GET", "/api/plan/today", A);
    check("GET /api/plan/today shows the breathing task done", allTasks(r.json).find((t: any) => t.id === task?.id)?.status === "done");
    breathingEndedAgo(idA, 600);
    r = await call("POST", "/api/breathing/sessions", { ...A, body: { pattern: "coherence", minutes: 2, plan_task_id: task?.id } });
    check("again on the same (done) task → the task pays 0, the session pays 10", r.status === 201 && r.json?.xp_breakdown?.task === 0 && r.json?.xp_breakdown?.breathing === 10, r.json?.xp_breakdown);
    r = await call("GET", "/api/breathing/sessions", A);
    check("GET /api/breathing/sessions → 3, newest first", r.status === 200 && r.json?.items?.length === 3 && r.json.items[0].pattern === "coherence", r.json?.items?.map((x: any) => x.pattern));
    r = await call("GET", "/api/focus/journey", A);
    check("journey: breathing counts as a focus exercise → 4 today = goal hit", r.status === 200 && r.json?.today_exercises === 4 && r.json?.total_exercises === 4 && r.json?.encouragement?.startsWith("Goal hit"), r.json);
  }

  section("phase 4: quests after all of it (§6.3)");
  {
    const r = await call("GET", "/api/quests", A);
    const items = r.json?.items ?? [];
    const expect: Record<string, number> = { workouts: 3, focus_sessions: 4, breathing: 3 };
    const got = Object.keys(expect).map((m) => ({ m, qs: items.filter((q: any) => q.metric === m).map((q: any) => ({ key: q.key, progress: q.progress, target: q.target, done: !!q.completed_at })) }));
    const ok = got.every(({ m, qs }) => qs.every((q: any) => {
      const before = qBefore[m]!.find((b) => b.key === q.key)?.progress ?? 0;
      const want = Math.min(q.target, before + expect[m]!);
      return q.progress === want && q.done === (want >= q.target);
    }));
    check("workouts +3, focus_sessions +4 (3 done + 1 broken), breathing +3; completed where the target was reached", ok, got);
  }

  section("phase 4: stats overview with real rows (§4.13: 12 weeks, 30 days)");
  {
    let r = await call("GET", "/api/stats/overview", A);
    const weeks: string[] = r.json?.weeks ?? [];
    const thisMonday = weeks[11] ?? "";
    check("GET /api/stats/overview → 12 weeks, Mondays 7 days apart, this week last", r.status === 200 && weeks.length === 12 && r.json?.today === today && thisMonday <= today && addDaysT(thisMonday, 7) > today && weeks.every((w, i) => i === 0 || addDaysT(weeks[i - 1]!, 7) === w), weeks);
    // Rows from earlier weeks, written straight into the TEST D1 for A.
    const wk3 = addDaysT(thisMonday, -21 + 2);
    const day10 = addDaysT(today, -10);
    const wk4 = addDaysT(thisMonday, -28);
    try {
      d1Query(TEST_DB, [
        `INSERT INTO workouts (id, user_id, routine_id, date, started_at, ended_at, notes, total_volume_kg, total_sets, created_at, updated_at) VALUES ('TESTSTATW${RUN}', '${idA}', NULL, '${wk3}', '${wk3}T12:00:00.000Z', '${wk3}T13:00:00.000Z', NULL, 500, 5, '${wk3}T12:00:00.000Z', '${wk3}T13:00:00.000Z')`,
        `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES ('TESTSTATX${RUN}', '${idA}', 77, 'streak', 'TESTSTATX${RUN}', '${wk3}T12:00:00.000Z', '${wk3}T12:00:00.000Z')`,
        `INSERT INTO meals (id, user_id, date, scan_id, name, calories, protein_g, carbs_g, fat_g, items, logged_at, created_at, updated_at) VALUES ('TESTSTATM${RUN}', '${idA}', '${day10}', NULL, 'Test meal', 640, 30, 60, 20, NULL, '${day10}T12:00:00.000Z', '${day10}T12:00:00.000Z', '${day10}T12:00:00.000Z')`,
        `INSERT INTO confidence_history (id, user_id, week_start, score, social, fitness, mindset, completion_pct, created_at, updated_at) VALUES ('TESTSTATC${RUN}', '${idA}', '${wk4}', 55, 50, 60, 55, 40, '${wk4}T12:00:00.000Z', '${wk4}T12:00:00.000Z')`,
      ].join("; "), true);
    } catch (err) {
      check("past rows written to the test D1", false, String(err).slice(0, 200));
    }
    r = await call("GET", "/api/stats/overview", A);
    const s = r.json ?? {};
    const xpTotalNow = (await call("GET", "/api/xp", A)).json?.total;
    const xpw = (s.xp_per_week ?? []).map((x: any) => x.xp);
    check("xp_per_week: 12 weeks; 77 three weeks ago; this week = all the rest", s.xp_per_week?.length === 12 && xpw[8] === 77 && xpw[11] === xpTotalNow - 77 && xpw.reduce((a: number, b: number) => a + b, 0) === xpTotalNow && s.xp_per_week[11].week_start === thisMonday, { xpw, xpTotalNow });
    const wpw = (s.workouts_per_week ?? []).map((x: any) => x.count);
    check("workouts_per_week: 3 this week, 1 three weeks ago, 0 elsewhere", wpw.length === 12 && wpw[11] === 3 && wpw[8] === 1 && wpw.reduce((a: number, b: number) => a + b, 0) === 4, wpw);
    const meals = (await call("GET", "/api/meals", A)).json?.totals?.calories ?? -1;
    const cpd = s.calories_per_day ?? [];
    check("calories_per_day: 30 days ending today; today = today's meals; 640 ten days ago", cpd.length === 30 && cpd[29]?.date === today && cpd[29]?.calories === meals && cpd[19]?.date === day10 && cpd[19]?.calories === 640 && cpd[0]?.date === addDaysT(today, -29), { first: cpd[0], d10: cpd[19], last: cpd[29], meals });
    // This week's row was written by the quiz (the weekly cron already moved the profile's score on to next week).
    let quizScore: unknown = null;
    try {
      quizScore = q1(`SELECT score FROM confidence_history WHERE user_id = '${idA}' AND week_start = '${thisMonday}'`).score;
    } catch (err) {
      check("confidence_history query ran", false, String(err).slice(0, 200));
    }
    const conf = s.confidence ?? [];
    check("confidence: this week's stored score and the 55 four weeks ago, oldest first, nothing from next week", conf.length === 2 && conf[0].week_start === wk4 && conf[0].score === 55 && conf[1].week_start === thisMonday && conf[1].score === quizScore, { conf, quizScore });
    const week = (await call("GET", "/api/plan/week", A)).json?.days ?? [];
    const upTo = flat(week.filter((d: any) => d.date <= today));
    const pct = upTo.length ? Math.round((upTo.filter((t: any) => t.status === "done").length / upTo.length) * 100) : null;
    const cp = s.completion_pct ?? [];
    check("completion_pct: this week = done / tasks up to today; weeks with no plan are null", cp.length === 12 && cp[11]?.pct === pct && cp.slice(0, 11).every((x: any) => x.pct === null), { this_week: cp[11], pct, earlier: cp.slice(0, 11).map((x: any) => x.pct) });
    try {
      const n = Number(q1(`SELECT COUNT(*) AS n FROM scans WHERE user_id = '${idA}' AND deleted_at IS NULL`).n);
      check(`scans: A's ${n} scans of the last 30 days, each { id, kind, created_at, score }`, Array.isArray(s.scans) && s.scans.length === n && s.scans.every((x: any) => x.id && ["physique", "food", "posture", "outfit"].includes(x.kind) && x.created_at && (x.kind !== "physique" || (typeof x.score === "number" && x.score >= 1 && x.score <= 10))), s.scans);
    } catch (err) {
      check("scan count query ran", false, String(err).slice(0, 200));
    }
    r = await call("GET", "/api/workouts/stats", A);
    check("workouts/stats now shows the 500 kg three weeks ago too", r.json?.weekly_volume?.[8]?.volume_kg === 500 && r.json?.weekly_volume?.[8]?.workouts === 1, r.json?.weekly_volume?.[8]);
    r = await call("GET", "/api/stats/overview", B);
    check("B's overview has none of A's rows", r.status === 200 && r.json?.workouts_per_week?.every((x: any) => x.count === 0) && r.json?.calories_per_day?.every((x: any) => x.calories === 0) && r.json?.scans?.length === 0, r.json?.workouts_per_week);
  }

  section("phase 4: export covers the new tables");
  {
    const r = await call("GET", "/api/export", A);
    const t = r.json?.tables ?? {};
    const want = ["workouts", "workout_sets", "routines", "routine_exercises", "bodyweight_log", "progress_photos", "focus_sessions", "focus_breaks", "focus_settings", "breathing_sessions"];
    check("export has workouts, sets, routines, bodyweight, progress photos, focus sessions/breaks/settings, breathing (A's rows)", want.every((k) => Array.isArray(t[k]) && t[k].length > 0 && t[k].every((x: any) => x.user_id === userA?.id)), Object.fromEntries(want.map((k) => [k, t[k]?.length])));
    check("export lists the progress photo by id, size and a signed URL, without its bytes (R12)", (t.photos ?? []).some((p: any) => p.kind === "physique" && !("bytes" in p) && p.size_bytes > 1000 && String(p.url).startsWith("/api/signed/progress-photos/")), (t.photos ?? []).map((p: any) => ({ kind: p.kind, url: p.url })));
  }
}

// ------------------------------------------------------------------ Phase 5 (§4.12, §4.14, §4.15, hourly cron)

const EMAIL_E = `p1-${RUN}-e@test.invalid`;
const EMAIL_F = `p1-${RUN}-f@test.invalid`;
const EMAIL_G = `p1-${RUN}-g@test.invalid`;
const USERNAME_B = `b_${RUN}`.slice(0, 20);
const USERNAME_E = `e_${RUN}`.slice(0, 20);
const VAPID_PUBLIC = secret("vapid-public-key");
const sinkIds: string[] = [];
const createdCodes: string[] = [];
/** Original TEST D1 settings rows the admin checks change; put back at the end (also after a crash). */
const savedSettings: Record<string, { saved: boolean; value: string | null }> = {};

function sqlStr(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}
function saveSetting(key: string) {
  if (savedSettings[key]?.saved) return;
  const rows = d1Query(TEST_DB, `SELECT value FROM settings WHERE key = ${sqlStr(key)}`, true);
  savedSettings[key] = { saved: true, value: rows[0]?.value ?? null };
}
function restoreSettings() {
  for (const [key, v] of Object.entries(savedSettings)) {
    if (!v.saved) continue;
    const sql = v.value === null
      ? `DELETE FROM settings WHERE key = ${sqlStr(key)}`
      : `INSERT INTO settings (key, value, updated_at) VALUES (${sqlStr(key)}, ${sqlStr(v.value)}, '${new Date().toISOString()}') ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`;
    d1Query(TEST_DB, sql, true);
    v.saved = false;
  }
}

const newSink = (label: string) => {
  const id = `${label}-${RUN}-${Math.random().toString(36).slice(2, 8)}`;
  sinkIds.push(id);
  return id;
};
const sinkUrl = (id: string) => `${BASE}/api/test/push-sink/${id}`;
async function readSink(id: string): Promise<any[]> {
  const r = await call("GET", `/api/test/push-sink/${id}`, { headers: { "x-test-bypass": BYPASS } });
  return r.json?.items ?? [];
}
/** Push is sent in the background (waitUntil): poll until `n` messages arrived. */
async function waitSink(id: string, n: number, ms = 15_000): Promise<any[]> {
  const until = Date.now() + ms;
  let items = await readSink(id);
  while (items.length < n && Date.now() < until) {
    await sleep(1000);
    items = await readSink(id);
  }
  return items;
}
function openPush(item: any, keys: FakeBrowser): { text: string; payload: any; vapidOk: boolean; vapidErr?: string } {
  let payload: any = null;
  let text = "";
  try {
    text = decryptPush(Buffer.from(item.body_b64, "base64"), keys);
    payload = JSON.parse(text);
  } catch (err) {
    text = `decrypt failed: ${String(err)}`;
  }
  try {
    checkVapid(item.headers?.authorization ?? "", VAPID_PUBLIC, new URL(BASE).origin);
    return { text, payload, vapidOk: true };
  } catch (err) {
    return { text, payload, vapidOk: false, vapidErr: String(err) };
  }
}
/** An IANA "Etc/GMT±N" zone where the local hour is `hour` right now. */
function zoneWithHour(hour: number): string {
  let off = (((hour - new Date().getUTCHours()) % 24) + 24) % 24;
  if (off > 12) off -= 24;
  return off === 0 ? "Etc/GMT" : off > 0 ? `Etc/GMT-${off}` : `Etc/GMT+${-off}`;
}
const localNow = (tz: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")) % 24 };
};
const hh = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, "0")}:00`;
/** The hourly rules look at the clock: never start a step in the last 3 minutes of an hour. */
async function awayFromHourEdge() {
  const m = new Date().getUTCMinutes();
  if (m >= 57) {
    const ms = ((60 - m) * 60 - new Date().getUTCSeconds() + 20) * 1000;
    console.log(`  ..    waiting ${Math.ceil(ms / 1000)} s so the hourly checks do not straddle an hour`);
    await sleep(ms);
  }
}
const ADMIN_H = { authorization: `Bearer ${ADMIN}` };
const hourly = (weekly = false) => call("POST", "/api/ops/cron/hourly", { headers: ADMIN_H, body: { weekly } });

async function phase5(tokenA: string, cookieB: string, userA: any, userB: any) {
  const A = { token: tokenA };
  const B = { cookie: cookieB };
  const clean = (s: unknown) => String(s ?? "-").replace(/[^A-Z0-9]/g, "");
  const idA = clean(userA?.id);
  const idB = clean(userB?.id);
  const q1 = (sql: string) => d1Query(TEST_DB, sql, true)[0] ?? {};
  try {
    d1Query(TEST_DB, "CREATE TABLE IF NOT EXISTS test_push_inbox (id TEXT PRIMARY KEY, sink_id TEXT NOT NULL, status INTEGER NOT NULL, vapid TEXT NOT NULL, headers TEXT NOT NULL, body BLOB, created_at TEXT NOT NULL)", true);
  } catch (err) {
    check("test D1: fake push inbox table ready", false, String(err).slice(0, 200));
  }

  section("phase 5: every §4.12 and §4.14 route needs a session and 18+ (age_required)");
  {
    const X = "01AAAAAAAAAAAAAAAAAAAAAAAA";
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/invite"], ["POST", "/api/invite/redeem", { code: "TEST-OPEN" }],
      ["GET", "/api/friends"], ["POST", "/api/friends/request", { username: "x" }], ["POST", `/api/friends/${X}/accept`], ["POST", `/api/friends/${X}/decline`],
      ["DELETE", `/api/friends/${X}`], ["POST", `/api/friends/${X}/block`],
      ["GET", "/api/leaderboard/friends"], ["GET", "/api/leaderboard/global"],
      ["POST", "/api/challenges", { opponent_id: X, quest_key: "tasks_10" }], ["POST", `/api/challenges/${X}/accept`], ["POST", `/api/challenges/${X}/decline`], ["GET", "/api/challenges"],
      ["GET", "/api/push/vapid-public-key"], ["POST", "/api/push/subscribe", {}], ["DELETE", "/api/push/subscribe", {}], ["POST", "/api/push/test"],
    ];
    const g = await signIn(EMAIL_G);
    if (g) live.push({ email: EMAIL_G, token: g.token });
    let noSession = 0;
    let gated = 0;
    const bad: string[] = [];
    for (const [m, p, b] of routes) {
      const r1 = await call(m, p, { body: b });
      if (isErr(r1, 401, "unauthorized")) noSession++;
      else bad.push(`${m} ${p} no session → ${r1.status}`);
      const r2 = await call(m, p, { token: g?.token, body: b });
      if (isErr(r2, 403, "age_required")) gated++;
      else bad.push(`${m} ${p} under-18 → ${r2.status}`);
    }
    check(`all ${routes.length} phase 5 user routes → 401 without a session`, noSession === routes.length, bad);
    check(`all ${routes.length} phase 5 user routes → 403 age_required before confirm-age (user G)`, gated === routes.length, bad);
    if (g) {
      const del = await call("DELETE", "/api/account", { token: g.token, body: { confirm: "DELETE" } });
      check("user G deleted", del.status === 200, del.json);
      if (del.status === 200) live[live.length - 1]!.token = undefined;
    }
  }

  section("phase 5: invite codes (§4.12): my code, sign-up with it = friends, redeem");
  let codeA = "";
  let tokenE = "";
  let userE: any = null;
  {
    let r = await call("GET", "/api/invite", A);
    codeA = r.json?.code ?? "";
    check("GET /api/invite → my code + link, 10 uses", r.status === 200 && /^[A-Z0-9]{8}$/.test(codeA) && r.json?.link === `${BASE}/?invite=${codeA}` && r.json?.max_uses === 10 && r.json?.uses === 0, r.json);
    r = await call("GET", "/api/invite", A);
    check("GET /api/invite again → the same code", r.json?.code === codeA, r.json);
    const e = await signIn(EMAIL_E, codeA.toLowerCase());
    tokenE = e?.token ?? "";
    userE = e?.res.json?.user ?? null;
    if (e) live.push({ email: EMAIL_E, token: tokenE });
    check("a new user E signs up through A's friend invite link (code on the sign-in link)", !!tokenE && !!userE?.id, e?.res.json);
    r = await call("POST", "/api/auth/confirm-age", { token: tokenE, body: { confirmed: true } });
    r = await call("PATCH", "/api/profile", { token: tokenE, body: { username: USERNAME_E } });
    check("E confirms age and picks a username", r.status === 200, r.json);
    r = await call("GET", "/api/invite", A);
    check("A's code now shows 1 use", r.json?.uses === 1, r.json);
    r = await call("GET", "/api/friends", { token: tokenE });
    check("signing up with A's code made E and A friends (E's side)", r.status === 200 && r.json?.friends?.length === 1 && r.json.friends[0].id === userA?.id && r.json.friends[0].username === USERNAME_A, r.json);
    r = await call("GET", "/api/friends", A);
    check("… and A's side", r.json?.friends?.some((f: any) => f.id === userE?.id), r.json);
    r = await call("PATCH", "/api/profile", { ...B, body: { username: USERNAME_B } });
    check("B picks a username", r.status === 200, r.json);
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: codeA } });
    check("B redeems A's code → friends at once", r.status === 200 && r.json?.redeemed === true && r.json?.already_friends === false && r.json?.friend?.id === userA?.id, r.json);
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: codeA } });
    check("redeem again → already friends", r.status === 200 && r.json?.already_friends === true, r.json);
    const codeB = (await call("GET", "/api/invite", B)).json?.code ?? "";
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: codeB } });
    check("redeem my own code → 400", isErr(r, 400, "bad_request"), r.json);
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: "NO-SUCH-CODE" } });
    check("redeem an unknown code → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: "TEST-OPEN" } });
    check("redeem an admin-made code → ok, no friend", r.status === 200 && r.json?.redeemed === true && r.json?.friend === null, r.json);
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: "" } });
    check("redeem with an empty code → 400", isErr(r, 400, "validation_failed"), r.json);
  }
  const E = { token: tokenE };
  const idE = clean(userE?.id);

  section("phase 5: push subscriptions (§4.14), VAPID key, validation");
  const keysE = newBrowserKeys();
  const sinkE = newSink("e");
  {
    let r = await call("GET", "/api/push/vapid-public-key", E);
    check("GET /api/push/vapid-public-key → the Worker's VAPID public key (65-byte point)", r.status === 200 && r.json?.public_key === VAPID_PUBLIC && Buffer.from(VAPID_PUBLIC, "base64url").length === 65);
    const good = { endpoint: sinkUrl(sinkE), keys: { p256dh: keysE.p256dh, auth: keysE.auth } };
    const bads: [string, unknown][] = [
      // --local: the sink itself is http (the local copy's own origin, allowed), so an http push host stands in.
      ["http endpoint", { ...good, endpoint: LOCAL ? `http://fcm.googleapis.com/fcm/send/${sinkE}` : sinkUrl(sinkE).replace("https:", "http:") }],
      ["not a push service", { ...good, endpoint: "https://example.com/push/abc" }],
      ["look-alike host", { ...good, endpoint: "https://fcm.googleapis.com.example.com/x" }],
      ["short p256dh", { ...good, keys: { ...good.keys, p256dh: keysE.p256dh.slice(0, 40) } }],
      ["auth not 16 bytes", { ...good, keys: { ...good.keys, auth: Buffer.alloc(10).toString("base64url") } }],
      ["unknown field", { ...good, extra: 1 }],
      ["no keys", { endpoint: good.endpoint }],
    ];
    for (const [label, b] of bads) {
      r = await call("POST", "/api/push/subscribe", { ...E, body: b });
      check(`subscribe with ${label} → 400`, isErr(r, 400, "validation_failed"), r.json);
    }
    r = await call("POST", "/api/push/subscribe", { ...E, body: { ...good, expirationTime: null } });
    check("E subscribes (endpoint = the test Worker's fake push service) → 201", r.status === 201 && r.json?.subscribed === true, r.json);
    r = await call("POST", "/api/push/subscribe", { ...E, body: good });
    check("same endpoint again → upsert, still one row", r.status === 201 && q1(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = '${idE}'`).n === 1, r.json);
    r = await call("DELETE", "/api/push/subscribe", { ...B, body: { endpoint: good.endpoint } });
    check("B cannot unsubscribe E's endpoint → 404", isErr(r, 404, "not_found"), r.json);
  }

  section("phase 5: Web Push end to end (RFC 8291 + VAPID): the text arrives intact");
  {
    let r = await call("POST", "/api/push/test", E);
    check("POST /api/push/test → sent by push", r.status === 200 && r.json?.sent === true && r.json?.channel === "push" && r.json?.push?.[0]?.status === 201, r.json);
    const items = await waitSink(sinkE, 1);
    const it = items[0];
    const o = it ? openPush(it, keysE) : null;
    check("the fake push service got one message and its own VAPID check passed", items.length === 1 && it.status === 201 && it.vapid === "ok", items.map((x) => ({ s: x.status, v: x.vapid })));
    check("independent VAPID check (node:crypto ES256, aud = push service origin, k = our key)", !!o?.vapidOk, o?.vapidErr);
    check("headers: Content-Encoding aes128gcm, TTL, Urgency", it?.headers?.["content-encoding"] === "aes128gcm" && Number(it?.headers?.ttl) > 0 && it?.headers?.urgency === "normal", it?.headers);
    check("decrypted with the test's own keys (node:crypto): the text is intact", o?.payload?.body === "Test notification: it works." && o?.payload?.title === "Confidence" && o?.payload?.kind === "test", o?.text);
    check("R17: the decrypted push carries path '/app' (a front-end route the service worker opens)", o?.payload?.path === "/app" && o?.payload?.url === `${BASE}/app`, o?.payload);
    const n = q1(`SELECT channel, sent_at, error FROM notifications WHERE user_id = '${idE}' AND kind = 'test'`);
    check("logged in notifications: channel push, sent_at set, no error", n.channel === "push" && !!n.sent_at && n.error === null, n);

    // A dead subscription (push service says 410) is removed; the good one still gets it.
    const gone = newSink("gone");
    await call("POST", "/api/push/subscribe", { ...E, body: { endpoint: sinkUrl(gone), keys: { p256dh: keysE.p256dh, auth: keysE.auth } } });
    r = await call("POST", "/api/push/test", E);
    check("with one live and one dead (410) subscription → still sent by push", r.json?.sent === true && r.json?.channel === "push" && r.json?.push?.some((p: any) => p.status === 410), r.json);
    const left = q1(`SELECT COUNT(*) AS n, SUM(endpoint LIKE '%/gone-%') AS gone FROM push_subscriptions WHERE user_id = '${idE}'`);
    check("the 410 subscription was deleted, the live one kept", left.n === 1 && left.gone === 0, left);
    r = await call("POST", "/api/push/test", E);
    r = await call("POST", "/api/push/test", E);
    check("a 4th test in 10 minutes → 429 limit_reached", isErr(r, 429, "limit_reached") && r.json?.error?.retry_after_seconds > 0, r.json);

    // Push that keeps failing: each failure counts; at 3 the Worker stops trying and emails.
    const keysB = newBrowserKeys();
    const fail = newSink("fail");
    await call("POST", "/api/push/subscribe", { ...B, body: { endpoint: sinkUrl(fail), keys: { p256dh: keysB.p256dh, auth: keysB.auth } } });
    r = await call("POST", "/api/push/test", B);
    check("push service answers 500 → email fallback (test Worker has no mail key: logged, not sent)", r.json?.sent === false && r.json?.channel === "email" && String(r.json?.error).includes("push_failed") && String(r.json?.error).includes("no_resend_key"), r.json);
    check("failed_count = 1", q1(`SELECT failed_count FROM push_subscriptions WHERE user_id = '${idB}'`).failed_count === 1);
    d1Query(TEST_DB, `UPDATE push_subscriptions SET failed_count = 3 WHERE user_id = '${idB}'`, true);
    const before = (await readSink(fail)).length;
    r = await call("POST", "/api/push/test", B);
    check("after 3 failures → no push tried, straight to email", r.json?.channel === "email" && String(r.json?.error).startsWith("push_disabled_after_failures") && (r.json?.push ?? []).length === 0, r.json);
    check("… and the fake push service got nothing new", (await readSink(fail)).length === before);
    r = await call("DELETE", "/api/push/subscribe", { ...B, body: { endpoint: sinkUrl(fail) } });
    check("DELETE /api/push/subscribe → 200, gone", r.status === 200 && q1(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = '${idB}'`).n === 0, r.json);
    r = await call("DELETE", "/api/push/subscribe", { ...B, body: { endpoint: sinkUrl(fail) } });
    check("again → 404", isErr(r, 404, "not_found"), r.json);
    const lp = await fetch(`${LIVE_URL}/api/test/push-sink/${sinkE}`, { method: "POST", body: "x" });
    const lg = await fetch(`${LIVE_URL}/api/test/push-sink/${sinkE}`);
    check("the fake push service does not exist on the live Worker (404)", lp.status === 404 && lg.status === 404, [lp.status, lg.status]);
    const noBypass = await call("GET", `/api/test/push-sink/${sinkE}`);
    check("reading the fake inbox needs the test bypass header → 403", isErr(noBypass, 403, "forbidden"), noBypass.json);
  }

  section("phase 5: friend requests, accept, decline, block (§4.12)");
  let pushSeen = (await readSink(sinkE)).length;
  {
    let r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_E.toUpperCase() } });
    check("B asks E by username (any case) → 201 pending", r.status === 201 && r.json?.status === "pending" && r.json?.friend?.id === userE?.id, r.json);
    const items = await waitSink(sinkE, pushSeen + 1);
    const o = items.length > pushSeen ? openPush(items[items.length - 1], keysE) : null;
    check("E gets a 'friend' push: '<B> wants to be your friend.'", o?.payload?.kind === "friend" && o?.payload?.body === `${USERNAME_B} wants to be your friend.` && o.vapidOk, o?.text);
    pushSeen = items.length;
    r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_E } });
    check("asking again → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_B } });
    check("asking yourself → 400", isErr(r, 400, "bad_request"), r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: { username: "nobody_here_x" } });
    check("unknown username → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_E, code: codeA } });
    check("both username and code → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: {} });
    check("neither → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("GET", "/api/friends", B);
    check("B: pending_out has E; friends has A", r.json?.pending_out?.some((x: any) => x.id === userE?.id && x.username === USERNAME_E) && r.json?.friends?.some((x: any) => x.id === userA?.id), r.json);
    r = await call("GET", "/api/friends", E);
    check("E: pending_in has B", r.json?.pending_in?.some((x: any) => x.id === userB?.id), r.json);
    r = await call("POST", `/api/friends/${userE?.id}/accept`, B);
    check("the one who asked cannot accept → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/friends/${userB?.id}/decline`, E);
    check("E declines → both rows gone", r.status === 200 && r.json?.status === "declined" && q1(`SELECT COUNT(*) AS n FROM friendships WHERE (user_id = '${idB}' AND friend_id = '${idE}') OR (user_id = '${idE}' AND friend_id = '${idB}')`).n === 0, r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_E } });
    check("B asks again → pending", r.status === 201, r.json);
    pushSeen = (await waitSink(sinkE, pushSeen + 1)).length;
    r = await call("POST", `/api/friends/${userB?.id}/accept`, E);
    check("E accepts → accepted (both sides)", r.status === 200 && r.json?.status === "accepted" && q1(`SELECT COUNT(*) AS n FROM friendships WHERE status = 'accepted' AND ((user_id = '${idB}' AND friend_id = '${idE}') OR (user_id = '${idE}' AND friend_id = '${idB}'))`).n === 2, r.json);
    r = await call("GET", "/api/badges", E);
    check("E earned the 'first friend' badge", !!(r.json?.items ?? []).find((b: any) => b.key === "first_friend")?.earned_at, (r.json?.items ?? []).find((b: any) => b.key === "first_friend"));
    const codeB = (await call("GET", "/api/invite", B)).json?.code ?? "";
    r = await call("POST", "/api/friends/request", { ...E, body: { code: codeB } });
    check("asking by invite code when already friends → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("GET", "/api/friends", E);
    const fr = r.json?.friends ?? [];
    check("E's friends: A and B, each { id, username, rank_name, xp_week }", fr.length === 2 && fr.every((f: any) => typeof f.id === "string" && typeof f.username === "string" && typeof f.rank_name === "string" && typeof f.xp_week === "number"), fr);

    // Block
    r = await call("POST", `/api/friends/${userB?.id}/block`, E);
    check("E blocks B → blocked", r.status === 200 && r.json?.status === "blocked", r.json);
    r = await call("GET", "/api/friends", B);
    check("B no longer sees E at all", !JSON.stringify(r.json ?? {}).includes(userE?.id ?? "no-id"), r.json);
    r = await call("GET", "/api/friends", E);
    check("E's list shows B under blocked only", r.json?.blocked?.some((x: any) => x.id === userB?.id) && !r.json?.friends?.some((x: any) => x.id === userB?.id), r.json);
    const codeE = (await call("GET", "/api/invite", E)).json?.code ?? "";
    r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_E } });
    check("blocked: B cannot ask E again by username → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: { code: codeE } });
    check("blocked: B cannot ask by E's code → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/invite/redeem", { ...B, body: { code: codeE } });
    check("blocked: B cannot redeem E's code → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/friends/request", { ...E, body: { username: USERNAME_B } });
    check("E (the blocker) cannot ask B while blocking → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/challenges", { ...B, body: { opponent_id: userE?.id, quest_key: "tasks_10" } });
    check("blocked: B cannot challenge E → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("DELETE", `/api/friends/${userB?.id}`, E);
    check("E lifts the block (DELETE) → removed", r.status === 200 && r.json?.was === "blocked", r.json);
    r = await call("POST", "/api/friends/request", { ...B, body: { username: USERNAME_E } });
    check("after unblock B may ask again → 201", r.status === 201, r.json);
    pushSeen = (await waitSink(sinkE, pushSeen + 1)).length;
    r = await call("DELETE", `/api/friends/${userE?.id}`, B);
    check("B withdraws the request (DELETE) → removed", r.status === 200 && r.json?.was === "pending", r.json);
    r = await call("POST", `/api/friends/NOT-AN-ID!/block`, E);
    check("block with a bad id → 404", isErr(r, 404, "not_found"), r.json);
  }

  section("phase 5: leaderboards (§4.12): friends by week XP, global shows only username, rank, xp");
  {
    let r = await call("GET", "/api/leaderboard/global", E);
    const items = r.json?.items ?? [];
    check("GET /api/leaderboard/global → items, sorted by xp", r.status === 200 && items.length >= 1 && items.every((x: any, i: number) => i === 0 || items[i - 1].xp >= x.xp), items.slice(0, 5));
    check("every row is exactly { username, rank_name, xp }", items.every((x: any) => JSON.stringify(Object.keys(x).sort()) === '["rank_name","username","xp"]'), items.slice(0, 3));
    check("no email and no user id anywhere in the global board", !r.text.includes("@") && ![userA?.id, userB?.id, userE?.id].some((id) => id && r.text.includes(id)) && !/[0-9A-HJKMNP-TV-Z]{26}/.test(r.text));
    const xpA = (await call("GET", "/api/xp", A)).json?.total;
    const rowA = items.find((x: any) => x.username === USERNAME_A);
    check("A is on it with A's all-time XP and rank", rowA?.xp === xpA && typeof rowA?.rank_name === "string", { rowA, xpA });
    r = await call("GET", "/api/leaderboard/friends", A);
    const f = r.json?.items ?? [];
    check("GET /api/leaderboard/friends → me + friends (A, B, E), positions 1..n, sorted by xp_week", r.status === 200 && f.length === 3 && f.some((x: any) => x.me && x.id === userA?.id) && f.some((x: any) => x.id === userB?.id) && f.some((x: any) => x.id === userE?.id) && f.every((x: any, i: number) => x.position === i + 1 && (i === 0 || f[i - 1].xp_week >= x.xp_week)), f);
    const past = addDaysT(r.json?.week_start ?? "2026-09-21", -70);
    r = await call("GET", `/api/leaderboard/friends?week_start=${past}`, A);
    check("a week ten weeks ago → E (new) has 0", r.status === 200 && r.json?.week_start === past && r.json?.items?.find((x: any) => x.id === userE?.id)?.xp_week === 0, r.json);
    r = await call("GET", "/api/leaderboard/friends?week_start=2026-09-23", A);
    check("week_start not a Monday → 400", isErr(r, 400, "validation_failed"), r.json);
  }

  section("phase 5: challenges (§4.12): create, accept/decline, progress, settle (winner 100 XP, ties none)");
  const ch: Record<string, string> = {};
  {
    let r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userE?.id, quest_key: "tasks_10" } });
    ch.win = r.json?.challenge?.id ?? "";
    check("A challenges E on tasks_10 → 201 pending, sent", r.status === 201 && r.json?.challenge?.status === "pending" && r.json.challenge.direction === "sent" && r.json.challenge.opponent?.id === userE?.id && r.json.challenge.target === 10, r.json);
    const items = await waitSink(sinkE, pushSeen + 1);
    const o = items.length > pushSeen ? openPush(items[items.length - 1], keysE) : null;
    check("E gets a 'challenge' push", o?.payload?.kind === "challenge" && String(o?.payload?.body).startsWith(`${USERNAME_A} challenged you:`), o?.text);
    pushSeen = items.length;
    r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userE?.id, quest_key: "tasks_10" } });
    check("same challenge again this week → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userE?.id, quest_key: "no_such_quest" } });
    check("unknown quest → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userA?.id, quest_key: "tasks_10" } });
    check("challenge yourself → 400", isErr(r, 400, "bad_request"), r.json);
    r = await call("POST", "/api/challenges", { ...B, body: { opponent_id: userE?.id, quest_key: "tasks_10" } });
    check("challenge someone who is not a friend → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userE?.id } });
    check("no quest_key → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", `/api/challenges/${ch.win}/accept`, A);
    check("the creator cannot accept → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", `/api/challenges/${ch.win}/accept`, B);
    check("someone else cannot see it → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/challenges/${ch.win}/accept`, E);
    check("E accepts → active", r.status === 200 && r.json?.challenge?.status === "active" && r.json.challenge.direction === "received", r.json);
    r = await call("POST", `/api/challenges/${ch.win}/accept`, E);
    check("accept twice → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userE?.id, quest_key: "conversations_3" } });
    ch.declined = r.json?.challenge?.id ?? "";
    r = await call("POST", `/api/challenges/${ch.declined}/decline`, E);
    check("E declines a second one → declined", r.status === 200 && r.json?.challenge?.status === "declined", r.json);
    r = await call("POST", "/api/challenges", { ...E, body: { opponent_id: userA?.id, quest_key: "workouts_2" } });
    ch.tie = r.json?.challenge?.id ?? "";
    r = await call("POST", `/api/challenges/${ch.tie}/accept`, A);
    check("E challenges A on workouts_2, A accepts → active", r.status === 200 && r.json?.challenge?.status === "active", r.json);
    r = await call("POST", "/api/challenges", { ...A, body: { opponent_id: userE?.id, quest_key: "scans_1" } });
    ch.pending = r.json?.challenge?.id ?? "";
    check("a fourth one E never answers (stays pending)", r.status === 201, r.json);

    // Progress moves from the same events as quests: A does a task today.
    const today = (await call("GET", "/api/plan/today", A)).json?.date;
    r = await call("POST", "/api/tasks", { ...A, body: { title: "Challenge task", minutes: 5, slot: "afternoon", xp: 10, date: today, recurrence: "none" } });
    const tid = r.json?.task?.id;
    r = await call("POST", `/api/tasks/${tid}/complete`, { ...A, body: {} });
    check("A completes a task (metric 'tasks')", r.status === 200 && r.json?.xp_awarded >= 10, r.json);
    r = await call("GET", "/api/challenges", A);
    const act = (r.json?.active ?? []).find((x: any) => x.id === ch.win);
    check("GET /api/challenges (A): active tasks_10 shows me 1, opponent 0", act?.me?.progress === 1 && act?.opponent?.progress === 0 && act?.opponent?.username === USERNAME_E, r.json);
    check("… pending has the unanswered one, history the declined one", (r.json?.pending ?? []).some((x: any) => x.id === ch.pending) && (r.json?.history ?? []).some((x: any) => x.id === ch.declined && x.status === "declined"), r.json);
    r = await call("GET", "/api/challenges", E);
    const actE = (r.json?.active ?? []).find((x: any) => x.id === ch.win);
    check("E sees the same race from the other side (me 0, opponent 1)", actE?.me?.progress === 0 && actE?.opponent?.progress === 1, actE);
    const tieRow = (r.json?.active ?? []).find((x: any) => x.id === ch.tie);
    check("the workouts race has not moved (nobody did a workout)", tieRow?.me?.progress === 0 && tieRow?.opponent?.progress === 0, tieRow);

    // Settle: move the three open challenges two weeks back (TEST D1 only), run the hourly cron.
    const old = addDaysT(today, -14 - ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    d1Query(TEST_DB, `UPDATE challenges SET week_start = '${old}' WHERE id IN ('${clean(ch.win)}', '${clean(ch.tie)}', '${clean(ch.pending)}')`, true);
    const xpBefore = (await call("GET", "/api/xp", A)).json?.total;
    r = await call("POST", "/api/ops/cron/hourly", { body: {} });
    check("ops hourly without the admin token → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/ops/cron/hourly", { ...A, body: {} });
    check("ops hourly with a user session → 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/ops/cron/hourly", { headers: ADMIN_H, body: { now: "2030-01-01" } });
    check("ops hourly takes no time override (unknown field → 400)", isErr(r, 400, "validation_failed"), r.json);
    r = await hourly(false);
    check("POST /api/ops/cron/hourly → 200 with every step reported", r.status === 200 && ["cleanup", "challenges", "streak", "weekly", "notifications"].every((k) => r.json?.[k] && !("error" in r.json[k])), r.json);
    const settled = d1Query(TEST_DB, `SELECT id, status, winner_id, xp_awarded, settled_at FROM challenges WHERE id IN ('${clean(ch.win)}', '${clean(ch.tie)}', '${clean(ch.pending)}')`, true);
    const byId = Object.fromEntries(settled.map((x: any) => [x.id, x]));
    check("the finished race: done, winner A, 100 XP", byId[ch.win]?.status === "done" && byId[ch.win]?.winner_id === userA?.id && byId[ch.win]?.xp_awarded === 100 && !!byId[ch.win]?.settled_at, byId[ch.win]);
    check("the 0–0 race: done, a tie, no winner, 0 XP", byId[ch.tie]?.status === "done" && byId[ch.tie]?.winner_id === null && byId[ch.tie]?.xp_awarded === 0, byId[ch.tie]);
    check("the never-accepted one: declined when its week ended", byId[ch.pending]?.status === "declined", byId[ch.pending]);
    const xpAfter = (await call("GET", "/api/xp", A)).json?.total;
    check("A's XP went up by exactly 100", xpAfter === xpBefore + 100, { xpBefore, xpAfter });
    await hourly(false);
    const ev = q1(`SELECT COUNT(*) AS n, SUM(amount) AS xp FROM xp_events WHERE kind = 'challenge' AND ref_id IN ('${clean(ch.win)}', '${clean(ch.tie)}')`);
    check("hourly again → the win is still paid once (1 event, 100 XP), the tie never", ev.n === 1 && ev.xp === 100, ev);
    r = await call("GET", "/api/challenges", A);
    const hw = (r.json?.history ?? []).find((x: any) => x.id === ch.win);
    const ht = (r.json?.history ?? []).find((x: any) => x.id === ch.tie);
    check("A's history: the win (winner 'me', 100) and the tie", hw?.winner === "me" && hw?.xp_awarded === 100 && ht?.winner === "tie" && ht?.xp_awarded === 0, { hw, ht });
    r = await call("GET", "/api/challenges", E);
    check("E's history: the loss (winner 'opponent', 0 XP)", (r.json?.history ?? []).find((x: any) => x.id === ch.win)?.winner === "opponent", r.json?.history);
    r = await call("POST", `/api/challenges/${ch.pending}/accept`, E);
    check("accepting a challenge whose week ended → 409", isErr(r, 409, "conflict"), r.json);
  }

  section("phase 5: hourly cron — clean-up (expired sessions, counter rollover)");
  {
    const oldDay = addDaysT(new Date().toISOString().slice(0, 10), -40);
    d1Query(TEST_DB, `INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent, created_at, updated_at) VALUES ('P5OLD${idA.slice(0, 20)}', '${idA}', 'p5-expired-${RUN}', '2026-01-01T00:00:00.000Z', NULL, NULL, '2025-12-01T00:00:00.000Z', '2025-12-01T00:00:00.000Z')`, true);
    d1Query(TEST_DB, `INSERT INTO usage_counters (id, user_id, date, metric, count, created_at, updated_at) VALUES ('P5USE${idA.slice(0, 20)}', '${idA}', '${oldDay}', 'scan', 3, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`, true);
    const r = await hourly(false);
    const left = q1(`SELECT (SELECT COUNT(*) FROM sessions WHERE token_hash = 'p5-expired-${RUN}') AS s, (SELECT COUNT(*) FROM usage_counters WHERE user_id = '${idA}' AND date = '${oldDay}') AS u`);
    check("hourly deleted the expired session and the 40-day-old usage counter", r.status === 200 && left.s === 0 && left.u === 0 && r.json?.cleanup?.sessions_expired >= 1 && r.json?.cleanup?.usage_counters_old >= 1, { left, cleanup: r.json?.cleanup });
    const me = await call("GET", "/api/auth/me", A);
    check("A's live session still works", me.status === 200, me.status);
  }

  section("phase 5: hourly cron — weekly work for users the Monday run missed, morning + plan_ready by push");
  {
    await awayFromHourEdge();
    const la = localNow("America/Los_Angeles");
    // E is the user seen last, so the weekly step (1 user an hour) picks E first.
    d1Query(TEST_DB, `UPDATE users SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 minute') WHERE id = '${idE}'`, true);
    let r = await call("PATCH", "/api/profile", { ...E, body: { timezone: "America/Los_Angeles", notify_morning: `${hh(la.hour).slice(0, 2)}:30`, notify_evening: hh(la.hour + 3) } });
    check("E: morning notification set to this hour", r.status === 200, r.json);
    const planBefore = q1(`SELECT COUNT(*) AS n FROM plans WHERE user_id = '${idE}'`).n;
    console.log("  ..    hourly run with the weekly step (asks the Spark for E's plan) …");
    const t0 = Date.now();
    r = await hourly(true);
    const w = r.json?.weekly;
    console.log(`  ..    hourly took ${((Date.now() - t0) / 1000).toFixed(1)} s: weekly=${JSON.stringify(w?.users ?? w)}`);
    const plan = q1(`SELECT source, week_start FROM plans WHERE user_id = '${idE}' ORDER BY week_start DESC LIMIT 1`);
    check("the hourly run did the weekly work: E (no plan before) now has this week's plan from the Spark (or fallback)", r.status === 200 && planBefore === 0 && ["model", "fallback"].includes(plan.source) && Array.isArray(w?.users) && w.users.some((u: any) => u.user_id === userE?.id), { planBefore, plan, w });
    const todayE = (await call("GET", "/api/plan/today", E)).json;
    const nToday = ["morning", "afternoon", "evening"].reduce((s, k) => s + (todayE?.slots?.[k]?.length ?? 0), 0);
    const items = await waitSink(sinkE, pushSeen + 2, 5000);
    const got = items.slice(pushSeen).map((x) => openPush(x, keysE));
    pushSeen = items.length;
    const morning = got.find((g) => g.payload?.kind === "morning");
    const ready = got.find((g) => g.payload?.kind === "plan_ready");
    check(`E's morning push arrived intact: "Your plan is ready: ${nToday} tasks"`, morning?.payload?.body === `Your plan is ready: ${nToday} tasks` && morning.vapidOk, got.map((g) => g.text));
    check("E's plan_ready push arrived: 'Your plan for this week is ready.'", ready?.payload?.body === "Your plan for this week is ready." && ready.vapidOk, got.map((g) => g.text));
    const rows = d1Query(TEST_DB, `SELECT kind, channel, sent_at, error, body FROM notifications WHERE user_id = '${idE}' AND kind IN ('morning', 'plan_ready')`, true);
    check("both logged in notifications: channel push, sent", rows.length === 2 && rows.every((x: any) => x.channel === "push" && x.sent_at && x.error === null), rows);
    const muted = q1(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = '${idA}' AND kind IN ('morning', 'evening', 'streak_risk', 'plan_ready')`);
    check("A is muted (set in Phase 1): no scheduled notification for A", muted.n === 0, muted);
    r = await hourly(false);
    const again = q1(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = '${idE}' AND kind IN ('morning', 'plan_ready')`);
    const items2 = await readSink(sinkE);
    check("hourly again in the same hour → nothing sent twice", again.n === 2 && items2.length === pushSeen, { again, sink: items2.length, pushSeen });
  }

  section("phase 5: hourly cron — email fallback when there is no push subscription");
  {
    await awayFromHourEdge();
    const la = localNow("America/Los_Angeles");
    let r = await call("PATCH", "/api/profile", { ...B, body: { timezone: "America/Los_Angeles", muted: false, notify_evening: `${hh(la.hour).slice(0, 2)}:15`, notify_morning: hh(la.hour + 5) } });
    r = await hourly(false);
    const row = q1(`SELECT kind, channel, sent_at, error, body FROM notifications WHERE user_id = '${idB}' AND kind IN ('evening', 'streak_risk') ORDER BY created_at DESC LIMIT 1`);
    check("B (no subscription) → evening review by email: logged channel email, not sent on the test Worker (no mail key)", r.status === 200 && row.channel === "email" && row.sent_at === null && String(row.error) === "no_subscription; no_resend_key" && (row.kind === "streak_risk" || /^Evening review: /.test(row.body)), row);

    // Phase A (R9): with the weekly-plan switch off, a fresh model/fallback plan sends no plan_ready.
    await call("PATCH", "/api/profile", { ...B, body: { notify_plan_ready: false } });
    const gen = await call("POST", "/api/plan/generate", { ...B, body: { fallback: true } });
    r = await hourly(false);
    const pr = q1(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = '${idB}' AND kind = 'plan_ready'`);
    check("R9: notify_plan_ready off → B's new plan (source fallback) gets no plan_ready from the hourly run", gen.status === 200 && gen.json?.source === "fallback" && r.status === 200 && pr.n === 0, { gen: gen.json?.source ?? gen.json, pr });
  }

  section("phase 5: hourly cron — §6.2 streak day at local midnight, streak_risk at 20:00");
  {
    await awayFromHourEdge();
    // Midnight: E's local hour is 0; a done task yesterday that was never paid is paid now, once.
    const tz0 = zoneWithHour(0);
    let r = await call("PATCH", "/api/profile", { ...E, body: { timezone: tz0, notify_morning: "06:00", notify_evening: "21:00" } });
    const yesterday = addDaysT(localNow(tz0).date, -1);
    const pt = q1(`SELECT id FROM plan_tasks WHERE user_id = '${idE}' LIMIT 1`).id;
    d1Query(TEST_DB, `INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at) VALUES ('P5TC${idE.slice(0, 22)}', '${clean(pt)}', '${idE}', '${yesterday}', 'done', '${yesterday}T12:00:00Z', '${yesterday}T12:00:00Z', '${yesterday}T12:00:00Z')`, true);
    r = await hourly(false);
    const ev = () => q1(`SELECT COUNT(*) AS n, SUM(amount) AS xp FROM xp_events WHERE user_id = '${idE}' AND kind = 'streak' AND ref_id = '${yesterday}'`);
    const e1 = ev();
    const st = q1(`SELECT current, last_active_date FROM streaks WHERE user_id = '${idE}'`);
    check(`local midnight (${tz0}): yesterday's streak day paid by the cron, 20 XP, streak moved`, r.status === 200 && e1.n === 1 && e1.xp === 20 && st.last_active_date === yesterday && st.current >= 1 && (r.json?.streak?.paid ?? []).some((p: any) => p.user_id === userE?.id), { e1, st, streak: r.json?.streak });
    await hourly(false);
    check("hourly again → still paid once", ev().n === 1, ev());

    // 20:00 local, nothing done today, streak alive through yesterday → streak_risk.
    await awayFromHourEdge();
    const tz20 = zoneWithHour(20);
    r = await call("PATCH", "/api/profile", { ...E, body: { timezone: tz20, notify_morning: "06:00", notify_evening: "21:00" } });
    const d20 = localNow(tz20).date;
    d1Query(TEST_DB, `UPDATE streaks SET current = 3, last_active_date = '${addDaysT(d20, -1)}' WHERE user_id = '${idE}'`, true);
    d1Query(TEST_DB, `DELETE FROM task_completions WHERE user_id = '${idE}' AND date = '${d20}'`, true);
    // Phase A (R9): with the streak-at-risk switch off, the same hour sends no streak_risk.
    await call("PATCH", "/api/profile", { ...E, body: { notify_streak_risk: false } });
    r = await hourly(false);
    const riskOff = q1(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = '${idE}' AND kind = 'streak_risk'`);
    check("R9: notify_streak_risk off → the hourly run at 20:00 local sends no streak_risk", r.status === 200 && riskOff.n === 0, { riskOff, sent: r.json?.notifications?.sent });
    await call("PATCH", "/api/profile", { ...E, body: { notify_streak_risk: true } });
    d1Query(TEST_DB, `DELETE FROM notifications WHERE user_id = '${idE}' AND kind = 'evening'`, true);
    r = await hourly(false);
    const items = await waitSink(sinkE, pushSeen + 1, 5000);
    const got = items.slice(pushSeen).map((x) => openPush(x, keysE));
    pushSeen = items.length;
    const risk = got.find((g) => g.payload?.kind === "streak_risk");
    check(`20:00 local (${tz20}), nothing done today → streak_risk push: "Your 3-day streak ends tonight…"`, risk?.payload?.body === "Your 3-day streak ends tonight. One task keeps it alive." && risk.vapidOk, got.map((g) => g.text));
  }

  section("phase 5: admin (§4.15): token or admin session; 401/403 for everyone else");
  {
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/admin/overview"], ["POST", "/api/admin/invites", { max_uses: 1 }], ["GET", "/api/admin/invites"],
      ["GET", "/api/admin/limits"], ["PUT", "/api/admin/limits", {}], ["GET", "/api/admin/users"], ["POST", `/api/admin/users/${userA?.id}/admin`, {}],
      ["POST", "/api/admin/notifications/test-email", { to: EMAIL_A }],
    ];
    const bad: string[] = [];
    let n401 = 0;
    let n403 = 0;
    for (const [m, p, b] of routes) {
      const r1 = await call(m, p, { body: b });
      if (isErr(r1, 401, "unauthorized")) n401++;
      else bad.push(`${m} ${p} none → ${r1.status}`);
      const r2 = await call(m, p, { ...A, body: b });
      if (isErr(r2, 403, "forbidden")) n403++;
      else bad.push(`${m} ${p} user → ${r2.status}`);
    }
    check(`all ${routes.length} admin routes → 401 without a session or token`, n401 === routes.length, bad);
    check(`all ${routes.length} admin routes → 403 for a normal user`, n403 === routes.length, bad);
    let r = await call("GET", "/api/admin/overview", { headers: { authorization: "Bearer not-the-admin-token" } });
    check("a wrong bearer token → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("GET", "/api/admin/overview", { headers: ADMIN_H });
    const o = r.json ?? {};
    check("GET /api/admin/overview (ADMIN_TOKEN) → users, signups_7d, active_today, scans_today, chat_today, model_calls_24h, models; no invite-only field (Part B)", r.status === 200 && o.users >= 3 && o.signups_7d >= 3 && o.active_today >= 1 && typeof o.scans_today === "number" && typeof o.chat_today === "number" && o.model_calls_24h?.ok >= 1 && typeof o.model_calls_24h?.failed === "number" && typeof o.model_calls_24h?.p50_ms === "number" && o.text_model === "online" && o.vision_model === "online" && !Object.keys(o).some((k) => k.startsWith("invite")), o);
    const sto = o.storage ?? {};
    const phot = q1("SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS u, COALESCE(SUM(length(bytes)), 0) AS b FROM photos");
    check("R10: overview.storage { photos_mb, photos_count, users_with_photos, budget_mb: 400 } = the photos table", JSON.stringify(Object.keys(sto)) === '["photos_mb","photos_count","users_with_photos","budget_mb"]' && sto.budget_mb === 400 && sto.photos_count === phot.n && sto.users_with_photos === phot.u && Math.abs(sto.photos_mb - phot.b / 1048576) < 0.01, { sto, phot });
    r = await call("POST", `/api/admin/users/${userB?.id}/admin`, { headers: ADMIN_H, body: { admin: "yes" } });
    check("make admin with a bad body → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/admin/users/01NOSUCHUSER0000000000000A/admin", { headers: ADMIN_H, body: {} });
    check("make an unknown user admin → 404", isErr(r, 404, "not_found"), r.json);
    r = await call("POST", `/api/admin/users/${userB?.id}/admin`, { headers: ADMIN_H });
    check("POST /api/admin/users/:id/admin (no body) → B is admin", r.status === 200 && r.json?.is_admin === true, r.json);
    r = await call("GET", "/api/admin/overview", B);
    check("B's own session now opens the admin routes (is_admin session)", r.status === 200 && typeof r.json?.users === "number", r.status);
    r = await call("GET", "/api/auth/me", B);
    check("me shows B is_admin true", r.json?.user?.is_admin === true, r.json?.user);
    r = await call("POST", `/api/admin/users/${userB?.id}/admin`, { ...B, body: { admin: false } });
    check("B removes own admin → 200", r.status === 200 && r.json?.is_admin === false, r.json);
    r = await call("GET", "/api/admin/overview", B);
    check("B is a normal user again → 403", isErr(r, 403, "forbidden"), r.json);

    r = await call("GET", `/api/admin/users?q=${encodeURIComponent(`p1-${RUN}`)}`, { headers: ADMIN_H });
    const us = r.json?.items ?? [];
    const xpA = (await call("GET", "/api/xp", A)).json?.total;
    check("GET /api/admin/users?q= → this run's users with id, email, username, created_at, last_seen_at, xp", r.status === 200 && us.length === 3 && us.every((u: any) => typeof u.id === "string" && u.email.startsWith(`p1-${RUN}`) && "username" in u && typeof u.created_at === "string" && "last_seen_at" in u && typeof u.xp === "number") && us.find((u: any) => u.id === userA?.id)?.xp === xpA, us);
    r = await call("GET", "/api/admin/users?q=%25", { headers: ADMIN_H });
    check("q is matched literally (a lone % finds nobody)", r.status === 200 && r.json?.items?.length === 0, r.json?.items?.length);
  }

  section("owner dashboard (8.37): unlock, the adm cookie, lock, the Users rows");
  {
    // The right password comes ONLY from the environment (DASHBOARD_PASSWORD), never a file;
    // without it those checks are skipped with the reason printed. The other cookie checks
    // sign cookies with the TEST Worker's own SESSION_SECRET (secrets/test-session-secret).
    const PW = process.env.DASHBOARD_PASSWORD ?? "";
    const admFor = (exp: number) => `adm=${exp}.${hmac(`adm:${exp}`)}`;
    const good = admFor(Math.floor(Date.now() / 1000) + 3600);
    const expired = admFor(Math.floor(Date.now() / 1000) - 60);
    const tampered = good.replace(/.$/, (ch) => (ch === "0" ? "1" : "0"));
    const admSet = (r: Res) => r.cookies.find((x) => x.startsWith("adm="));

    let t0 = Date.now();
    let r = await call("POST", "/api/admin/unlock", { body: { password: `wrong-${RUN}` } });
    const wrongMs = Date.now() - t0;
    check(`unlock, wrong password → 401 invalid_login "That password is wrong." after ≥ 1 s (${wrongMs} ms), no cookie`, isErr(r, 401, "invalid_login") && r.json?.error?.message === "That password is wrong." && wrongMs >= 1000 && !admSet(r), { status: r.status, json: r.json, wrongMs });
    r = await call("POST", "/api/admin/unlock", { body: {} });
    check("unlock without a password → 400 validation_failed", isErr(r, 400, "validation_failed"), r.json);
    if (PW) {
      r = await call("POST", "/api/admin/unlock", { body: { password: PW } });
      const set = admSet(r) ?? "";
      check("unlock, right password → 200 { ok: true } + adm cookie (HttpOnly, Secure, SameSite=Strict, Path=/api/admin, Max-Age 43200)", r.status === 200 && r.json?.ok === true && /^adm=\d+\.[0-9a-f]{64};/.test(set) && /HttpOnly/i.test(set) && /Secure/i.test(set) && /SameSite=Strict/i.test(set) && /Path=\/api\/admin(;|$)/.test(set) && /Max-Age=43200/.test(set), { status: r.status, set: set.replace(/=[^;]+/, "=<value>") });
      const real = set.split(";")[0]!;
      r = await call("GET", "/api/admin/overview", { cookie: real });
      check("the unlocked cookie opens GET /api/admin/overview", r.status === 200 && typeof r.json?.users_total === "number", r.status);
      r = await call("GET", "/api/admin/users", { cookie: real });
      check("the unlocked cookie opens GET /api/admin/users", r.status === 200 && Array.isArray(r.json?.items), r.status);
    } else {
      skipped += 3;
      console.log("  skip  unlock with the right password, and its cookie on overview and users: DASHBOARD_PASSWORD is not set (the manager runs these with it)");
    }

    r = await call("GET", "/api/admin/overview", { cookie: good });
    const o = r.json ?? {};
    check("a valid adm cookie (no session) opens GET /api/admin/overview: users_total, new_week, active_today, active_week", r.status === 200 && o.users_total === o.users && o.new_week === o.signups_7d && typeof o.active_today === "number" && typeof o.active_week === "number" && o.active_week >= o.active_today && o.active_today >= 1, o);
    r = await call("GET", `/api/admin/users?q=${encodeURIComponent(`p1-${RUN}`)}`, { cookie: good });
    const rows = r.json?.items ?? [];
    const rowA = rows.find((u: any) => u.id === userA?.id) ?? {};
    const dA = q1(`SELECT
        (SELECT COUNT(*) FROM task_completions WHERE user_id = '${userA?.id}' AND status = 'done' AND completed_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')) AS tasks,
        (SELECT COUNT(*) FROM workouts WHERE user_id = '${userA?.id}' AND ended_at IS NOT NULL AND started_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')) AS workouts,
        (SELECT COUNT(*) FROM scans WHERE user_id = '${userA?.id}' AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')) AS scans,
        (SELECT COUNT(*) FROM focus_sessions WHERE user_id = '${userA?.id}' AND ended_at IS NOT NULL AND started_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')) AS focus`);
    check("the adm cookie opens GET /api/admin/users; rows carry last_active, tasks_7d, workouts_7d, scans_7d, focus_7d, next_cursor", r.status === 200 && rows.length === 3 && rows.every((u: any) => ["tasks_7d", "workouts_7d", "scans_7d", "focus_7d"].every((k) => typeof u[k] === "number") && "last_active" in u) && "next_cursor" in (r.json ?? {}), rows);
    check(`A's 7-day counts = the TEST D1 (tasks ${dA.tasks}, workouts ${dA.workouts}, scans ${dA.scans}, focus ${dA.focus}), last_active set`, rowA.tasks_7d === dA.tasks && rowA.workouts_7d === dA.workouts && rowA.scans_7d === dA.scans && rowA.focus_7d === dA.focus && typeof rowA.last_active === "string" && rowA.last_active >= (rowA.last_seen_at ?? ""), { rowA, dA });
    r = await call("GET", `/api/admin/users?q=${encodeURIComponent(`p1-${RUN}`)}&limit=2`, { headers: ADMIN_H });
    const p1 = r.json?.items ?? [];
    const cur = r.json?.next_cursor;
    r = await call("GET", `/api/admin/users?q=${encodeURIComponent(`p1-${RUN}`)}&limit=2&cursor=${cur}`, { headers: ADMIN_H });
    const p2 = r.json?.items ?? [];
    check("users paging: limit 2 + next_cursor walks the 3 users once, newest first; the last page's next_cursor is null", p1.length === 2 && typeof cur === "string" && p2.length === 1 && r.json?.next_cursor === null && [...p1, ...p2].map((u: any) => u.id).join() === rows.map((u: any) => u.id).join(), { p1: p1.length, cur, p2: p2.length });
    r = await call("GET", "/api/admin/users?limit=101", { headers: ADMIN_H });
    check("users limit 101 → 400 (≤ 100)", isErr(r, 400, "validation_failed"), r.json);

    for (const [label, cookie] of [["expired", expired], ["tampered", tampered]] as const) {
      r = await call("GET", "/api/admin/overview", { cookie });
      check(`an ${label} adm cookie, no session → 401`, isErr(r, 401, "unauthorized"), r.json);
      r = await call("GET", "/api/admin/users", { ...A, cookie });
      check(`an ${label} adm cookie with a normal user's session → 403`, isErr(r, 403, "forbidden"), r.json);
    }
    r = await call("GET", "/api/admin/users", A);
    check("a normal user's session alone → still 403", isErr(r, 403, "forbidden"), r.json);
    r = await call("GET", "/api/admin/users", { ...A, cookie: good });
    check("a normal user's session plus a valid adm cookie → 200", r.status === 200, r.status);
    r = await call("POST", "/api/admin/lock", { cookie: good });
    const cleared = admSet(r) ?? "";
    check("POST /api/admin/lock → 200, clears the cookie (adm=; Max-Age=0; Path=/api/admin)", r.status === 200 && r.json?.ok === true && /^adm=;/.test(cleared) && /Max-Age=0/.test(cleared) && /Path=\/api\/admin(;|$)/.test(cleared), cleared);

    // Last, so the right-password check above is not locked out: 5 tries a minute per IP.
    // In memory per isolate (best effort): up to 8 tries must meet one 429.
    let limited: Res | null = null;
    for (let i = 0; i < 8 && !limited; i++) {
      const x = await call("POST", "/api/admin/unlock", { body: { password: `wrong-${RUN}-${i}` }, noPace: true });
      if (x.status === 429) limited = x;
    }
    check("unlock: over 5 tries a minute → 429 rate_limited with retry_after_seconds and Retry-After", !!limited && isErr(limited, 429, "rate_limited") && limited.json?.error?.retry_after_seconds >= 1 && Number(limited.headers.get("retry-after")) >= 1, limited?.json);
  }

  section("Part B: no invite-only switch; sign-up is open");
  {
    const before = q1("SELECT value, updated_at FROM settings WHERE key = 'invite_only'");
    let r = await call("PATCH", "/api/admin/settings", { headers: ADMIN_H, body: { invite_only: false } });
    check("Part B: PATCH /api/admin/settings { invite-only: false } → 404 not_found (the switch is gone)", isErr(r, 404, "not_found"), r.json);
    r = await call("PATCH", "/api/admin/settings", { headers: ADMIN_H, body: { invite_only: true } });
    check("Part B: PATCH /api/admin/settings { invite-only: true } → 404 not_found (cannot turn a gate back on)", isErr(r, 404, "not_found"), r.json);
    const after = q1("SELECT value, updated_at FROM settings WHERE key = 'invite_only'");
    check("Part B: the test D1 settings row was not touched by those calls", JSON.stringify(before) === JSON.stringify(after), { before, after });
    const sf = await sendCode(EMAIL_F);
    check("Part B: a stranger gets a sign-in code without an invite code", sf.res.status === 200 && !!sf.code, sf.res.json);
  }

  section("phase 5: admin limits override (D1 settings), restored afterwards");
  try {
    saveSetting("limits");
    let r = await call("GET", "/api/admin/limits", { headers: ADMIN_H });
    const base = JSON.parse(readFileSync(join(APP_DIR, "limits.json"), "utf8"));
    check("GET /api/admin/limits → limits.json values when no override", r.status === 200 && JSON.stringify(r.json?.limits) === JSON.stringify(base) && JSON.stringify(r.json?.overrides) === "{}", r.json);
    r = await call("PUT", "/api/admin/limits", { headers: ADMIN_H, body: { voice: -1 } });
    check("PUT limits { voice: -1 } → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("PUT", "/api/admin/limits", { headers: ADMIN_H, body: { selfies: 3 } });
    check("PUT limits with an unknown metric → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("PUT", "/api/admin/limits", { headers: ADMIN_H, body: { voice: 7, recipe: 2 } });
    check("PUT /api/admin/limits { voice: 7, recipe: 2 } → overrides", r.status === 200 && r.json?.limits?.voice === 7 && r.json?.limits?.recipe === 2 && r.json?.limits?.scan === base.scan && JSON.stringify(r.json?.overrides) === '{"voice":7,"recipe":2}', r.json);
    r = await call("GET", "/api/usage", A);
    check("a user's /api/usage uses the new limits at once", r.json?.usage?.voice?.limit === 7 && r.json?.usage?.recipe?.limit === 2, r.json?.usage);
    r = await call("PUT", "/api/admin/limits", { headers: ADMIN_H, body: { voice: null, recipe: null } });
    check("PUT { voice: null, recipe: null } → back to limits.json", r.status === 200 && r.json?.limits?.voice === base.voice && JSON.stringify(r.json?.overrides) === "{}", r.json);
  } finally {
    try {
      restoreSettings();
      const now = q1("SELECT value FROM settings WHERE key = 'limits'");
      check("test D1: limits put back to what they were before the run", (now.value ?? null) === (savedSettings.limits?.value ?? null), { now, was: savedSettings.limits });
    } catch (err) {
      check("limits restored", false, String(err).slice(0, 200));
    }
  }

  section("phase 5: admin invites (§4.15)");
  {
    const code = `P5-${RUN}`.toUpperCase().slice(0, 32);
    let r = await call("POST", "/api/admin/invites", { headers: ADMIN_H, body: { max_uses: 2, code } });
    if (r.status === 201) createdCodes.push(code);
    check("POST /api/admin/invites { max_uses: 2 } → 201 code + link", r.status === 201 && r.json?.invite?.code === code && r.json?.invite?.max_uses === 2 && r.json?.link?.endsWith(`?invite=${code}`), r.json);
    r = await call("POST", "/api/admin/invites", { headers: ADMIN_H, body: { max_uses: 2, code } });
    check("the same code again → 409", isErr(r, 409, "conflict"), r.json);
    r = await call("POST", "/api/admin/invites", { headers: ADMIN_H, body: { max_uses: 5, expires_at: "2020-01-01T00:00:00Z" } });
    check("expires_at in the past → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/admin/invites", { headers: ADMIN_H, body: { max_uses: 0 } });
    check("max_uses 0 → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/admin/invites", { headers: ADMIN_H, body: { max_uses: null, expires_at: new Date(Date.now() + 86_400_000).toISOString() } });
    if (r.status === 201) createdCodes.push(r.json.invite.code);
    check("unlimited code with an expiry → 201 (10-character code made up)", r.status === 201 && /^[A-Z0-9]{10}$/.test(r.json?.invite?.code ?? "") && r.json?.invite?.max_uses === null && typeof r.json?.invite?.expires_at === "string", r.json);
    r = await call("GET", "/api/admin/invites", { headers: ADMIN_H });
    const list = r.json?.items ?? [];
    check("GET /api/admin/invites lists admin codes and users' own codes (A's with its owner)", r.status === 200 && list.some((i: any) => i.code === code && i.owner_user_id === null) && list.some((i: any) => i.code === codeA && i.owner_user_id === userA?.id && i.owner_username === USERNAME_A), list.length);
    const sf = await sendCode(EMAIL_F, { invite_code: code.toLowerCase() });
    check("the new admin code opens sign-up", sf.res.status === 200 && !!sf.code, sf.res.json);
  }

  section("phase 5: export covers friendships, challenges, push subscriptions, notifications");
  {
    let r = await call("GET", "/api/export", A);
    let t = r.json?.tables ?? {};
    check("export A: friendships (A's side only), challenges (both directions), notifications", Array.isArray(t.friendships) && t.friendships.length >= 1 && t.friendships.every((x: any) => x.user_id === userA?.id) && Array.isArray(t.challenges) && t.challenges.length === 4 && t.challenges.some((x: any) => x.creator_id === userE?.id) && Array.isArray(t.notifications), { f: t.friendships?.length, c: t.challenges?.length, n: t.notifications?.length });
    r = await call("GET", "/api/export", E);
    t = r.json?.tables ?? {};
    check("export E: push_subscriptions with the endpoint, notifications with the pushes", t.push_subscriptions?.length === 1 && t.push_subscriptions[0].endpoint === sinkUrl(sinkE) && t.notifications?.some((x: any) => x.kind === "friend") && t.notifications?.some((x: any) => x.kind === "morning"), { p: t.push_subscriptions?.length, n: t.notifications?.map((x: any) => x.kind) });
  }

  section("phase 5: deleting E removes both sides of E's friendships and challenges");
  {
    const r = await call("DELETE", "/api/account", { ...E, body: { confirm: "DELETE" } });
    check("DELETE /api/account E → 200", r.status === 200 && r.json?.deleted === true, r.json);
    const i = live.findIndex((x) => x.email === EMAIL_E);
    if (r.status === 200 && i >= 0) live[i]!.token = undefined;
    const c = q1(`SELECT (SELECT COUNT(*) FROM friendships WHERE user_id = '${idE}' OR friend_id = '${idE}') AS f, (SELECT COUNT(*) FROM challenges WHERE creator_id = '${idE}' OR opponent_id = '${idE}') AS c, (SELECT COUNT(*) FROM push_subscriptions WHERE user_id = '${idE}') AS p, (SELECT COUNT(*) FROM notifications WHERE user_id = '${idE}') AS n, (SELECT COUNT(*) FROM invite_codes WHERE owner_user_id = '${idE}') AS i`);
    check("test D1: 0 friendships (either side), challenges, subscriptions, notifications, invite codes of E", c.f === 0 && c.c === 0 && c.p === 0 && c.n === 0 && c.i === 0, c);
    const f = await call("GET", "/api/friends", A);
    check("A's friends list no longer has E", f.status === 200 && !f.json?.friends?.some((x: any) => x.id === userE?.id), f.json);
  }
}

/** Test-only rows that no account delete removes: the fake push inbox, admin-made codes, F's links. */
// ------------------------------------------------------------------ Fix round, 24 Sep 2026 (FIX-SPEC-2026-09-24, 8.33–8.36)

const EMAIL_X = `p1-${RUN}-x@test.invalid`;
/** Sign-in emails for the per-email limit (BH-12): no user is ever made for it; its codes are removed at the end. */
const EMAIL_M = `fx-${RUN}-m@test.invalid`;

async function fixRound(tokenA: string, cookieB: string, userB: any) {
  const B = { cookie: cookieB };
  const clean = (s: unknown) => String(s ?? "-").replace(/[^A-Z0-9]/g, "");

  section("fix round: user X (the XP caps are tested on a user of their own)");
  const x = await signIn(EMAIL_X);
  const X = { token: x?.token ?? "" };
  const idX = clean(x?.res.json?.user?.id);
  if (x) live.push({ email: EMAIL_X, token: x.token });
  let r = await call("POST", "/api/auth/confirm-age", { ...X, body: { confirmed: true } });
  r = await call("POST", "/api/programs/mindset-reset/start", X);
  check("X signs up, confirms age and starts Mindset Reset", !!x && r.status === 200, r.json);
  r = await call("GET", "/api/plan/today", X);
  const todayX: string = r.json?.date ?? "";
  const planned = allTasks(r.json).filter((t: any) => !t.custom);
  check("X has today's plan", r.status === 200 && !!todayX && planned.length >= 3, { status: r.status, n: planned.length });

  section("fix round (BH-01, 8.33): a custom quest pays 150 XP once per week and metric, target 3 to 100");
  {
    r = await call("POST", "/api/quests", { ...X, body: { custom_title: "Three tasks", metric: "tasks", target: 101 } });
    check("BH-01: target 101 → 400 validation_failed on target", isErr(r, 400, "validation_failed") && (r.json?.error?.fields ?? []).includes("target"), r.json);
    r = await call("POST", "/api/quests", { ...X, body: { custom_title: "Three tasks", metric: "tasks", target: 1 } });
    check("BH-01: target 1 → 400 validation_failed on target", isErr(r, 400, "validation_failed") && (r.json?.error?.fields ?? []).includes("target"), r.json);
    const addAndFinish = async (label: string) => {
      const a = await call("POST", "/api/quests", { ...X, body: { custom_title: "Three tasks", metric: "tasks", target: 3 } });
      const key = a.json?.item?.key;
      try {
        d1Query(TEST_DB, `UPDATE quest_progress SET progress = 2 WHERE user_id = '${idX}' AND quest_key = '${String(key).replace(/[^a-z0-9_]/g, "")}'`, true);
      } catch (err) {
        check(`test D1 quest progress set (${label})`, false, String(err).slice(0, 200));
      }
      const t = planned.shift();
      const c = await call("POST", `/api/tasks/${t?.id}/complete`, { ...X, body: {} });
      return { add: a, key, qa: (c.json?.quests_advanced ?? []).find((q: any) => q.key === key) };
    };
    const first = await addAndFinish("first");
    check("BH-01: a custom quest (target 3) completes → 150 XP", first.add.status === 201 && first.qa?.completed === true && first.qa?.xp_awarded === 150, first.qa);
    r = await call("DELETE", `/api/quests/${first.key}`, X);
    const again = await addAndFinish("again");
    check("BH-01: removed and made again, same week and metric → completes, 0 XP", r.status === 200 && again.add.status === 201 && again.qa?.completed === true && again.qa?.xp_awarded === 0, again.qa);
    try {
      const q = d1Query(TEST_DB, `SELECT ref_id, amount FROM xp_events WHERE user_id = '${idX}' AND kind = 'quest'`, true);
      check("BH-01: test D1: one quest XP event, ref custom:<week>:tasks, 150", q.length === 1 && /^custom:\d{4}-\d{2}-\d{2}:tasks$/.test(q[0]?.ref_id) && q[0]?.amount === 150, q);
    } catch (err) {
      check("quest xp query ran", false, String(err).slice(0, 200));
    }
  }

  section("fix round (BH-01, BH-06, 8.33): breathing: 3 paying sessions a day, no longer than the time since the last");
  {
    r = await call("POST", "/api/quests", { ...X, body: { custom_title: "Breathe five times", metric: "breathing", target: 5 } });
    const bq = r.json?.item?.key;
    r = await call("POST", "/api/breathing/sessions", { ...X, body: { pattern: "box", minutes: 1 } });
    check("BH-01: the first session → 201, xp 10", r.status === 201 && r.json?.session?.xp_awarded === 10, r.json?.session);
    r = await call("POST", "/api/breathing/sessions", { ...X, body: { pattern: "box", minutes: 60 } });
    check("BH-01: 60 minutes right after the last one → 409 conflict with the sentence", isErr(r, 409, "conflict") && r.json?.error?.message === "That session is longer than the time since your last one.", r.json);
    const xps: number[] = [];
    for (let i = 0; i < 3; i++) {
      breathingEndedAgo(idX, 600);
      r = await call("POST", "/api/breathing/sessions", { ...X, body: { pattern: "coherence", minutes: 5 } });
      xps.push(r.status === 201 ? r.json?.session?.xp_awarded : -r.status);
      if (i === 2) {
        check("BH-01: the 4th session of the day → 201, xp_awarded 0, breathing 0, no quest moved", r.status === 201 && r.json?.session?.xp_awarded === 0 && r.json?.xp_breakdown?.breathing === 0 && r.json?.xp_awarded === 0 && (r.json?.quests_advanced ?? []).length === 0, r.json);
      }
    }
    check("BH-01: sessions 2 and 3 pay 10 each, the 4th 0", JSON.stringify(xps) === "[10,10,0]", xps);
    r = await call("GET", "/api/quests", X);
    check("BH-01: the breathing quest counted 3 (the 4th session does not count)", r.json?.items?.find((q: any) => q.key === bq)?.progress === 3, r.json?.items?.find((q: any) => q.key === bq));
  }

  section("fix round (BH-06, 8.33): a focus break pays only after 5 minutes of focus");
  {
    r = await call("POST", "/api/focus/sessions", { ...X, body: { length_min: 25 } });
    const s1 = r.json?.session;
    r = await call("POST", `/api/focus/sessions/${s1?.id}/breaks`, { ...X, body: { kind: "pushups", reps: 10 } });
    check("BH-06: a break 1 s in → 201, session broken, xp 0, no quest or badge", r.status === 201 && r.json?.session?.status === "broken" && r.json?.break?.xp_awarded === 0 && r.json?.xp_awarded === 0 && (r.json?.quests_advanced ?? []).length === 0, r.json);
    r = await call("POST", "/api/focus/sessions", { ...X, body: { length_min: 25 } });
    const s2 = r.json?.session;
    shiftBack("focus_sessions", s2?.id, 360, "X s2");
    r = await call("POST", `/api/focus/sessions/${s2?.id}/breaks`, { ...X, body: { kind: "pushups", reps: 10 } });
    check("BH-06: a break after 6 minutes → xp 10", r.status === 201 && r.json?.break?.xp_awarded === 10, r.json?.break);
  }

  section("fix round (BH-06, 8.33): workouts pay with a set, after 5 minutes, 2 a day");
  {
    const workout = async (shift: boolean) => {
      const w = (await call("POST", "/api/workouts", { ...X, body: {} })).json?.workout;
      await call("POST", `/api/workouts/${w?.id}/sets`, { ...X, body: { exercise_key: "push_up", set_number: 1, reps: 10 } });
      if (shift) shiftBack("workouts", w?.id, 360, "X workout");
      return call("POST", `/api/workouts/${w?.id}/finish`, { ...X, body: {} });
    };
    r = await workout(false);
    check("BH-06: finished at once → 200, finished, xp_breakdown.workout 0", r.status === 200 && r.json?.workout?.status === "finished" && r.json?.xp_breakdown?.workout === 0 && r.json?.xp_awarded === 0, r.json?.xp_breakdown);
    const paid: number[] = [];
    for (let i = 0; i < 3; i++) paid.push((await workout(true)).json?.xp_breakdown?.workout ?? -1);
    check("BH-06: three 6-minute workouts in a day → 40, 40, 0", JSON.stringify(paid) === "[40,40,0]", paid);
  }

  section("fix round (BH-06, 8.33): user-made tasks pay XP for 5 a day");
  {
    const made: any[] = [];
    for (let i = 0; i < 6; i++) {
      const t = (await call("POST", "/api/tasks", { ...X, body: { title: `Own task ${i + 1}`, minutes: 5, slot: "evening", xp: 10, date: todayX, recurrence: "none" } })).json?.task;
      made.push(t);
    }
    const xps: number[] = [];
    for (const t of made) xps.push((await call("POST", `/api/tasks/${t?.id}/complete`, { ...X, body: {} })).json?.xp_breakdown?.task ?? -1);
    check("BH-06: six user-made tasks done today → 10 × 5, then 0", JSON.stringify(xps) === "[10,10,10,10,10,0]", xps);
    await call("DELETE", `/api/tasks/${made[0]?.id}`, X);
    const t7 = (await call("POST", "/api/tasks", { ...X, body: { title: "Own task 7", minutes: 5, slot: "evening", xp: 10, date: todayX, recurrence: "none" } })).json?.task;
    r = await call("POST", `/api/tasks/${t7?.id}/complete`, { ...X, body: {} });
    check("BH-06: deleting a paid task gives no slot back → the next one pays 0", r.status === 200 && r.json?.xp_breakdown?.task === 0 && r.json?.task?.status === "done", r.json?.xp_breakdown);
  }

  section("calendar K: tick, untick and skip on the task's own day only (BH-13's late ticks are closed)");
  {
    r = await call("GET", "/api/streak", X);
    const before = r.json;
    const mk = async (date: string) =>
      (await call("POST", "/api/tasks", { ...X, body: { title: `Late task ${date}`, minutes: 5, slot: "morning", xp: 10, date, recurrence: "none" } })).json?.task;
    const d2 = await mk(addDaysT(todayX, -2));
    const d1 = await mk(addDaysT(todayX, -1));
    for (const [label, t] of [["the day before yesterday", d2], ["yesterday", d1]] as const) {
      r = await call("POST", `/api/tasks/${t?.id}/complete`, { ...X, body: {} });
      check(`K: tick ${label}'s task → 400 validation_failed "That day is over"`, !!t?.id && isErr(r, 400, "validation_failed") && /That day is over/.test(r.json?.error?.message ?? ""), r.json);
      r = await call("POST", `/api/tasks/${t?.id}/uncomplete`, X);
      check(`K: untick ${label}'s task → 400`, isErr(r, 400, "validation_failed"), r.json);
      r = await call("POST", `/api/tasks/${t?.id}/skip`, X);
      check(`K: skip ${label}'s task → 400`, isErr(r, 400, "validation_failed"), r.json);
    }
    const week = (await call("GET", "/api/plan/week", X)).json;
    const later = (week?.days ?? []).filter((d: any) => d.date > todayX).flatMap((d: any) => d.tasks ?? [])[0];
    if (later) {
      r = await call("POST", `/api/tasks/${later.id}/complete`, { ...X, body: {} });
      check(`K: tick a later day's task (${later.date}) → 400 "has not come yet"`, isErr(r, 400, "validation_failed") && /has not come yet/.test(r.json?.error?.message ?? ""), r.json);
    } else {
      console.log("  ..    K: today is the week's last day: no later task of this week's plan to try");
    }
    r = await call("GET", "/api/streak", X);
    check("K: GET /api/streak unchanged by the refused ticks", r.json?.current === before?.current && r.json?.longest === before?.longest && r.json?.last_active_date === before?.last_active_date, { before, after: r.json });

    section("calendar K: GET /api/plan/day (read only, own data, range)");
    r = await call("GET", "/api/plan/today", X);
    const todayJ = r.json;
    const todayIds = allTasks(todayJ).map((t: any) => t.id);
    check("K: plan/today week entries carry tasks and done; joined_on is X's first day (today)", r.status === 200 && todayJ?.joined_on === todayX && (todayJ?.week ?? []).length === 7 && todayJ.week.every((d: any) => typeof d.tasks === "number" && typeof d.done === "number") && todayJ.week.find((d: any) => d.date === todayX)?.tasks === todayIds.length, { joined_on: todayJ?.joined_on, week: todayJ?.week });
    r = await call("GET", "/api/plan/day", X);
    const dj = r.json;
    check("K: GET /api/plan/day (no date) → today: when today, 7 week days, the same tasks as plan/today", r.status === 200 && dj?.date === todayX && dj?.today === todayX && dj?.when === "today" && dj?.week?.length === 7 && allTasks(dj).length === todayIds.length && allTasks(dj).every((t: any) => todayIds.includes(t.id) && ["done", "skipped", "todo"].includes(t.status) && typeof t.xp_earned === "number"), dj);
    const doneToday = allTasks(dj).filter((t: any) => t.status === "done");
    check("K: today's summary counts today (done, XP earned = the done tasks' XP events)", dj?.summary?.tasks === todayIds.length && dj?.summary?.done === doneToday.length && dj?.summary?.xp_earned === doneToday.reduce((n: number, t: any) => n + t.xp_earned, 0) && dj?.summary?.missed === 0, dj?.summary);
    r = await call("GET", `/api/plan/day?date=${addDaysT(todayX, -1)}`, X);
    const yj = r.json;
    const late = allTasks(yj).find((t: any) => t.id === d1?.id);
    check("K: yesterday → when past, before X joined, the refused task shows missed with 0 XP", r.status === 200 && yj?.when === "past" && yj?.before_joined === true && late?.status === "missed" && late?.xp_earned === 0 && yj?.summary?.missed >= 1, yj);
    r = await call("GET", `/api/plan/day?date=${addDaysT(todayX, -1)}`, B);
    check("K: another user's data never comes back (B asks X's day: none of X's tasks)", r.status === 200 && !allTasks(r.json).some((t: any) => t.id === d1?.id || todayIds.includes(t.id)) && !r.text.includes(`Late task ${addDaysT(todayX, -1)}`), r.json);
    r = await call("GET", `/api/plan/day?date=${todayX}`, B);
    check("K: B's today has B's tasks only", r.status === 200 && !allTasks(r.json).some((t: any) => todayIds.includes(t.id)), r.json);
    const nextMon = addDaysT(todayJ?.week_start ?? todayX, 7);
    const plansOfX = () => (d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM plans WHERE user_id = '${idX}'`, true)[0] ?? {}).n;
    const nPlans = plansOfX();
    r = await call("GET", `/api/plan/day?date=${addDaysT(nextMon, 14)}`, X);
    check("K: a week ahead with no plan → 200, plan null, no tasks, all days future", r.status === 200 && r.json?.plan === null && allTasks(r.json).length === 0 && (r.json?.week ?? []).every((d: any) => d.when === "future" && d.tasks === 0), r.json);
    check("K: read only: no plan was made for that week", typeof nPlans === "number" && plansOfX() === nPlans, { before: nPlans });
    for (const bad of ["2026-13-01", "2026-02-30", "yesterday", "20260921"]) {
      r = await call("GET", `/api/plan/day?date=${bad}`, X);
      check(`K: date=${bad} → 400 validation_failed`, isErr(r, 400, "validation_failed"), r.json);
    }
    const range = dj?.range ?? { from: addDaysT(todayX, -364), to: addDaysT(todayX, 28) };
    for (const out of [addDaysT(range.to, 1), addDaysT(range.from, -1)]) {
      r = await call("GET", `/api/plan/day?date=${out}`, X);
      check(`K: date ${out} outside ${range.from}..${range.to} → 400 validation_failed`, isErr(r, 400, "validation_failed"), r.json);
    }
    r = await call("GET", `/api/plan/day?date=${range.to}`, X);
    check(`K: the last day in range (${range.to}) → 200`, r.status === 200, r.json);
    r = await call("GET", `/api/plan/day?date=${todayX}`);
    check("K: no session → 401", isErr(r, 401, "unauthorized"), r.json);
  }

  section("fix round (BH-29): a meal cannot be logged for a day that has not come");
  {
    r = await call("POST", "/api/meals", { ...X, body: { name: "Rice", calories: 300, protein_g: 6, carbs_g: 60, fat_g: 2, date: "2099-01-01" } });
    check("BH-29: meal dated 2099-01-01 → 400 validation_failed on date", isErr(r, 400, "validation_failed") && (r.json?.error?.fields ?? []).includes("date"), r.json);
    r = await call("POST", "/api/meals", { ...X, body: { name: "Rice", calories: 300, protein_g: 6, carbs_g: 60, fat_g: 2, date: addDaysT(todayX, 1) } });
    check("BH-29: meal dated tomorrow → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/meals", { ...X, body: { name: "Rice", calories: 300, protein_g: 6, carbs_g: 60, fat_g: 2, date: todayX } });
    check("BH-29: meal dated today → 201", r.status === 201, r.json);
  }

  section("fix round (BH-10): a used-up invite code is replaced by a fresh one");
  {
    r = await call("GET", "/api/invite", X);
    const code = r.json?.code;
    try {
      d1Query(TEST_DB, `UPDATE invite_codes SET uses = max_uses WHERE code = '${String(code).replace(/[^A-Z0-9]/g, "")}'`, true);
    } catch (err) {
      check("test D1 invite code used up", false, String(err).slice(0, 200));
    }
    r = await call("GET", "/api/invite", X);
    check("BH-10: GET /api/invite after 10 of 10 uses → a new code, 0 of 10", r.status === 200 && typeof r.json?.code === "string" && r.json.code !== code && r.json?.uses === 0 && r.json?.max_uses === 10, { old: code, now: r.json });
  }

  section("fix round (BH-32): unfriending ends open challenges; accepting needs a friendship");
  {
    const codeB = (await call("GET", "/api/invite", B)).json?.code;
    r = await call("POST", "/api/invite/redeem", { ...X, body: { code: codeB } });
    const idB = String(userB?.id ?? "");
    check("X and B become friends through B's code", r.status === 200 && r.json?.friend?.id === idB, r.json);
    const quest = (await call("GET", "/api/quests", X)).json?.items?.find((q: any) => !q.custom)?.key;
    r = await call("POST", "/api/challenges", { ...X, body: { opponent_id: idB, quest_key: quest } });
    const ch1 = r.json?.challenge?.id;
    check("X challenges B → 201 pending", r.status === 201 && r.json?.challenge?.status === "pending", r.json);
    try {
      d1Query(TEST_DB, `DELETE FROM friendships WHERE (user_id = '${idX}' AND friend_id = '${clean(idB)}') OR (user_id = '${clean(idB)}' AND friend_id = '${idX}')`, true);
    } catch (err) {
      check("test D1 friendship removed", false, String(err).slice(0, 200));
    }
    r = await call("POST", `/api/challenges/${ch1}/accept`, B);
    check("BH-32: accepting a challenge from someone who is no longer a friend → 403 forbidden", isErr(r, 403, "forbidden"), r.json);
    r = await call("POST", "/api/invite/redeem", { ...X, body: { code: codeB } });
    r = await call("DELETE", `/api/friends/${idB}`, X);
    check("X and B friends again, then X removes B → 200", r.status === 200 && r.json?.removed === true, r.json);
    r = await call("GET", "/api/challenges", B);
    const h = [...(r.json?.history ?? []), ...(r.json?.pending ?? []), ...(r.json?.active ?? [])].find((c: any) => c.id === ch1);
    check("BH-32: the open challenge ended with the friendship (declined)", h?.status === "declined", h);
  }

  section("fix round (BH-12): at most 3 sign-in emails per address in 15 minutes");
  {
    // Six auth-bucket calls in a row, unpaced (a 429 here must not be retried): a fresh
    // window first if this minute's is short. Part A: the first send is a real one (no
    // bypass); the next ones are test sends told to count as real emails
    // (x-test-count-email: 1) and to skip the 60 s wait, so this takes seconds, not minutes.
    await pace("auth", 6);
    const counted = { ...TEST_CODE, "x-test-count-email": "1" };
    const codes: number[] = [];
    let last: Res | null = null;
    for (let i = 0; i < 4; i++) {
      last = await call("POST", "/api/auth/code", { body: { email: EMAIL_M }, headers: i === 0 ? {} : counted, noPace: true });
      codes.push(last.status);
    }
    check("BH-12: three sign-in emails to one address (the first a real send) → 200 each", JSON.stringify(codes.slice(0, 3)) === "[200,200,200]", codes);
    check("BH-12: the 4th in 15 minutes → 429 rate_limited with retry_after_seconds (≤ 900), Retry-After, the email words", !!last && isErr(last, 429, "rate_limited") && Number(last.json?.error?.retry_after_seconds) > 0 && Number(last.json?.error?.retry_after_seconds) <= 900 && Number(last.headers.get("retry-after")) > 0 && /Too many sign-in emails/.test(last.json?.error?.message ?? ""), last?.json);
    r = await call("POST", "/api/auth/code", { body: { email: EMAIL_M }, headers: TEST_CODE, noPace: true });
    check("BH-12: a test code (no mail sent) is not counted → 200 with the code", r.status === 200 && /^\d{6}$/.test(r.json?.code ?? ""), r.json);
    r = await call("POST", "/api/auth/code", { body: { email: `fx-${RUN}-n@test.invalid` }, noPace: true });
    check("BH-12: another address is not affected → 200", r.status === 200, r.json);
    try {
      d1Query(TEST_DB, `DELETE FROM sign_in_codes WHERE email LIKE 'fx-${RUN}-%'`, true);
      const left = d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM sign_in_codes WHERE email LIKE 'fx-${RUN}-%'`, true)[0]?.n;
      check("the per-email test's codes are removed from the TEST D1", left === 0, left);
    } catch (err) {
      check("test D1 sign-in codes removed", false, String(err).slice(0, 200));
    }
  }

  section("fix round 1 (R1-2): sign-in emails a day, for the whole app and per connection");
  {
    // The test Worker counts a send toward the day's caps only when it asks with
    // x-test-mail-caps "<name> <perDay> <perIp>" (counters of its own, small caps), so this
    // never touches another run's counts. The live caps are 80 a day and 10 per IP.
    await pace("auth", 5);
    const all = { ...TEST_CODE, "x-test-mail-caps": `r1a${RUN} 2 50` };
    const st: Res[] = [];
    for (let i = 0; i < 3; i++) st.push(await call("POST", "/api/auth/code", { body: { email: `fx-${RUN}-d${i}@test.invalid` }, headers: all, noPace: true }));
    check("R1-2: a cap of 2 a day across addresses → 200, 200, then 429 email_day_limit (reason all) with plain words and Retry-After", st[0]!.status === 200 && st[1]!.status === 200 && isErr(st[2]!, 429, "email_day_limit") && st[2]!.json?.error?.reason === "all" && /all the sign-in emails we can for today/.test(st[2]!.json?.error?.message ?? "") && Number(st[2]!.headers.get("retry-after")) > 0 && Number(st[2]!.json?.error?.retry_after_seconds) <= 86_400, st.map((x) => x.json));
    const one = { ...TEST_CODE, "x-test-mail-caps": `r1b${RUN} 50 1` };
    const p1 = await call("POST", "/api/auth/code", { body: { email: `fx-${RUN}-e0@test.invalid` }, headers: one, noPace: true });
    const p2 = await call("POST", "/api/auth/code", { body: { email: `fx-${RUN}-e1@test.invalid` }, headers: one, noPace: true });
    check("R1-2: a cap of 1 per connection → 200, then 429 email_day_limit (reason connection)", p1.status === 200 && isErr(p2, 429, "email_day_limit") && p2.json?.error?.reason === "connection" && /from this connection today/.test(p2.json?.error?.message ?? ""), [p1.json, p2.json]);
    // R2-4 (final fixes 3/5): an hourly cap per connection (live: 4), as a 4th number.
    const hr = { ...TEST_CODE, "x-test-mail-caps": `r1c${RUN} 50 50 1` };
    const h1 = await call("POST", "/api/auth/code", { body: { email: `fx-${RUN}-h0@test.invalid` }, headers: hr, noPace: true });
    const h2 = await call("POST", "/api/auth/code", { body: { email: `fx-${RUN}-h1@test.invalid` }, headers: hr, noPace: true });
    check("R2-4: a cap of 1 an hour per connection → 200, then 429 email_day_limit (reason connection_hour) that says when to try again", h1.status === 200 && isErr(h2, 429, "email_day_limit") && h2.json?.error?.reason === "connection_hour" && /this hour\. Try again in (an hour|\d+ minutes?)\./.test(h2.json?.error?.message ?? ""), { s1: h1.status, s2: h2.status, err: h2.json?.error });
    try {
      d1Query(TEST_DB, `DELETE FROM sign_in_codes WHERE email LIKE 'fx-${RUN}-%'`, true);
      d1Query(TEST_DB, `DELETE FROM rate_limits WHERE key LIKE 'day:mail%:t:r1_${RUN}:%'`, true);
    } catch (err) {
      check("test D1: R1-2 rows removed", false, String(err).slice(0, 200));
    }
  }

  section("fix round (BH-40): the in-memory limit is per user when signed in (240/min), per IP otherwise (120/min)");
  {
    r = await call("GET", "/api/xp", X);
    const h = await call("GET", "/api/health");
    check("BH-40: signed in → X-RateLimit-Limit 240; signed out → 120", r.status === 200 && r.headers.get("x-ratelimit-limit") === "240" && h.headers.get("x-ratelimit-limit") === "120", [r.headers.get("x-ratelimit-limit"), h.headers.get("x-ratelimit-limit")]);
  }

  section("fix round (BH-34): missing files under /assets/ answer 404; /robots.txt is a real file");
  {
    const page = await call("GET", "/", { headers: { accept: "text/html" } });
    const js = /src="(\/assets\/[^"]+\.js)"/.exec(page.text)?.[1];
    r = await call("GET", js ?? "/assets/none.js");
    check("BH-34: a real /assets/ file → 200 JavaScript", !!js && r.status === 200 && (r.headers.get("content-type") ?? "").includes("javascript"), { js, status: r.status, type: r.headers.get("content-type") });
    for (const p of [`/assets/nope-${RUN}.js`, `${js ?? "/assets/x.js"}.map`]) {
      r = await call("GET", p);
      check(`BH-34: GET ${p.replace(RUN, "…")} → 404, not the page`, r.status === 404 && !(r.headers.get("content-type") ?? "").startsWith("text/html"), { status: r.status, type: r.headers.get("content-type") });
    }
    r = await call("GET", "/robots.txt");
    check("BH-34: GET /robots.txt → 200 text/plain, User-agent: * / Allow: /", r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/plain") && r.text.includes("User-agent: *") && r.text.includes("Allow: /"), { status: r.status, type: r.headers.get("content-type"), text: r.text.slice(0, 40) });
  }

  section("fix round 1 (R1-5, R1-6, R1-7, R1-14, R1-28): XP once, limits a time zone cannot reset, one focus session, the invite name, no framing");
  {
    // R1-28: the Worker's answers and the pages (web/public/_headers) forbid framing.
    r = await call("GET", "/api/health");
    check("R1-28: /api/health → X-Frame-Options DENY, CSP frame-ancestors 'none'", r.headers.get("x-frame-options") === "DENY" && r.headers.get("content-security-policy") === "frame-ancestors 'none'", Object.fromEntries(r.headers));
    const pg = await call("GET", "/", { headers: { accept: "text/html" } });
    check("R1-28: the page (a static asset, _headers) → X-Frame-Options DENY, CSP frame-ancestors 'none'", pg.headers.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(pg.headers.get("content-security-policy") ?? ""), Object.fromEntries(pg.headers));

    // R1-14: the invite link names its owner, with no session. X has no first name and no
    // username yet (Release 2's first run found the check assumed one): valid, no name; the
    // landing page then shows no line. Then X picks a username, and the answer names it.
    const inv = await call("GET", "/api/invite", X);
    const invCode = encodeURIComponent(String(inv.json?.code ?? "").toLowerCase());
    let prof = (await call("GET", "/api/profile", X)).json?.profile;
    r = await call("GET", `/api/auth/invite?code=${invCode}`);
    check("R1-14: an owner with no first name or username yet → valid, name null, no email", r.status === 200 && r.json?.valid === true && r.json?.name === null && !prof?.name && !prof?.username && !r.text.includes("@"), { json: r.json, name: prof?.name, username: prof?.username });
    r = await call("PATCH", "/api/profile", { ...X, body: { username: `x_${RUN}`.slice(0, 20) } });
    prof = (await call("GET", "/api/profile", X)).json?.profile;
    r = await call("GET", `/api/auth/invite?code=${invCode}`);
    check("R1-14: GET /api/auth/invite?code= (no session) → valid, the owner's name or username, no email", r.status === 200 && r.json?.valid === true && typeof r.json?.name === "string" && [prof?.name, prof?.username, `${prof?.name} (${prof?.username})`].includes(r.json?.name) && !r.text.includes("@") && Object.keys(r.json ?? {}).join() === "valid,name", r.json);
    r = await call("GET", `/api/auth/invite?code=NOPE${RUN.slice(0, 4).toUpperCase()}`);
    check("R1-14: an unknown code → { valid: false, name: null }", r.status === 200 && r.json?.valid === false && r.json?.name === null, r.json);

    // R1-7: four starts at once → one running session.
    const listed = (await call("GET", "/api/focus/sessions", X)).json?.items ?? [];
    for (const s of listed.filter((s: any) => s.status === "running")) await call("POST", `/api/focus/sessions/${s.id}/finish`, X);
    const starts = await Promise.all([0, 1, 2, 3].map(() => call("POST", "/api/focus/sessions", { ...X, body: { length_min: 25 } })));
    const running = ((await call("GET", "/api/focus/sessions", X)).json?.items ?? []).filter((s: any) => s.status === "running");
    check("R1-7: 4 focus starts at once → one 201, three 409, one running session", JSON.stringify(starts.map((x) => x.status).sort()) === "[201,409,409,409]" && running.length === 1, { statuses: starts.map((x) => x.status), running: running.length });
    for (const s of running) await call("POST", `/api/focus/sessions/${s.id}/finish`, X);

    // R1-5: tick, untick, plan again (fallback): the task keeps its id and is never paid twice.
    // R2-7 (27 Sep 2026): the untick takes back what the tick paid, so the second tick pays again,
    // once: after tick, untick, tick the total is what one tick gives.
    const t = allTasks((await call("GET", "/api/plan/today", X)).json).find((x: any) => x.task_key && x.status !== "done");
    const t1 = await call("POST", `/api/tasks/${t?.id}/complete`, { ...X, body: {} });
    const u1 = await call("POST", `/api/tasks/${t?.id}/uncomplete`, X);
    const g1 = await call("POST", "/api/plan/generate", { ...X, body: { fallback: true } });
    const same = allTasks((await call("GET", "/api/plan/today", X)).json).filter((x: any) => x.task_key === t?.task_key);
    const t2 = await call("POST", `/api/tasks/${t?.id}/complete`, { ...X, body: {} });
    check("R1-5 + R2-7: untick takes the tick's XP back; plan again; tick again → the same task (same id), paid once more, total as after one tick", !!t && t1.json?.xp_breakdown?.task > 0 && u1.status === 200 && u1.json?.xp_taken_back >= t1.json?.xp_breakdown?.task && u1.json?.xp_total === t1.json?.xp_total - u1.json?.xp_taken_back && (g1.status === 200 || isErr(g1, 429, "limit_reached")) && same.length === 1 && same[0]?.id === t?.id && t2.status === 200 && t2.json?.xp_breakdown?.task === t1.json?.xp_breakdown?.task && t2.json?.xp_total === t1.json?.xp_total, { first: t1.json?.xp_breakdown, firstTotal: t1.json?.xp_total, takenBack: u1.json?.xp_taken_back, untickTotal: u1.json?.xp_total, gen: g1.status, same: same.map((x: any) => x.id), second: t2.json?.xp_breakdown, secondTotal: t2.json?.xp_total });

    // R1-6: the day's plan change is used; a new time zone gives no fresh one.
    const tz0 = prof?.timezone ?? "America/Los_Angeles";
    const g2 = await call("POST", "/api/plan/generate", { ...X, body: { fallback: true } });
    const after: number[] = [];
    for (const tz of ["Etc/GMT+12", "Pacific/Kiritimati"]) {
      await call("PATCH", "/api/profile", { ...X, body: { timezone: tz } });
      after.push((await call("POST", "/api/plan/generate", { ...X, body: { fallback: true } })).status);
    }
    await call("PATCH", "/api/profile", { ...X, body: { timezone: tz0 } });
    check("R1-6: plan change used (429), then UTC-12 and UTC+14 → still 429 (limits carried to the new day)", isErr(g2, 429, "limit_reached") && JSON.stringify(after) === "[429,429]", { g2: g2.status, after });
  }

  section("fix round: user X deleted");
  {
    const del = await call("DELETE", "/api/account", { ...X, body: { confirm: "DELETE" } });
    check("user X deleted (xp_caps rows go with the account)", del.status === 200, del.json);
    if (del.status === 200) {
      const i = live.findIndex((l) => l.email === EMAIL_X);
      if (i >= 0) live[i]!.token = undefined;
    }
    try {
      const n = d1Query(TEST_DB, `SELECT COUNT(*) AS n FROM xp_caps WHERE user_id = '${idX}'`, true)[0]?.n;
      check("test D1: no xp_caps rows left for X", n === 0, n);
    } catch (err) {
      check("xp_caps query ran", false, String(err).slice(0, 200));
    }
  }
}

function phase5Leftovers() {
  if (sinkIds.length) d1Query(TEST_DB, `DELETE FROM test_push_inbox WHERE sink_id IN (${sinkIds.map(sqlStr).join(", ")})`, true);
  if (createdCodes.length) d1Query(TEST_DB, `DELETE FROM invite_codes WHERE owner_user_id IS NULL AND code IN (${createdCodes.map(sqlStr).join(", ")})`, true);
  d1Query(TEST_DB, `DELETE FROM sign_in_codes WHERE email = ${sqlStr(EMAIL_F)} OR email LIKE 'pa-${RUN}-%'`, true);
}

// ------------------------------------------------------------------ cleanup on a crash

async function cleanup() {
  try {
    restoreSettings();
    phase5Leftovers();
  } catch (err) {
    console.log(`  ..    cleanup: could not restore test settings: ${String(err).slice(0, 200)}`);
  }
  for (const u of live) {
    let token = u.token;
    let cookie = u.cookie;
    if (!token && !cookie) continue;
    const r = await call("DELETE", "/api/account", { token, cookie, body: { confirm: "DELETE" } }).catch(() => null);
    if (r?.status !== 200) {
      // Session may be dead: sign in again (existing users need no invite) and delete.
      const s = await signIn(u.email).catch(() => null);
      if (s) await call("DELETE", "/api/account", { token: s.token, body: { confirm: "DELETE" } }).catch(() => null);
    }
    console.log(`  ..    cleanup: deleted leftover account ${u.email.split("@")[0]}`);
  }
}

// ------------------------------------------------------------------ green runs in a row (Phase 6)
// A recorded run counts toward the streak only if every check passed AND the
// code is byte-for-byte the code of the previous green run (a hash of src/,
// test/, migrations/ and the config files; PROGRESS.md, API.md, README.md and
// log/ are left out because runs and docs write them) AND the check count is
// the same. Anything else starts the count again. Kept in log/green-streak.json.

const STREAK_NEEDED = 3;
const STREAK_FILE = join(APP_DIR, "log", "green-streak.json");

function codeFingerprint(): string {
  const h = createHash("sha256");
  const files: string[] = [];
  const walk = (rel: string) => {
    const abs = join(APP_DIR, rel);
    if (!existsSync(abs)) return;
    if (statSync(abs).isDirectory()) for (const f of readdirSync(abs).sort()) walk(join(rel, f));
    else files.push(rel);
  };
  for (const r of ["src", "test", "migrations", "ops", "wrangler.toml", "package.json", "package-lock.json", "limits.json", "admin.json", "tsconfig.json"]) walk(r);
  for (const f of files) h.update(f).update("\0").update(readFileSync(join(APP_DIR, f))).update("\0");
  return h.digest("hex");
}

function countStreak(green: boolean, checks: number, at: string): { count: number; fingerprint: string; note?: string } {
  const fingerprint = codeFingerprint();
  let prev: { fingerprint?: string; count?: number; checks?: number } = {};
  try {
    prev = JSON.parse(readFileSync(STREAK_FILE, "utf8"));
  } catch {
    prev = {};
  }
  let count = 0;
  let note: string | undefined;
  if (green) {
    const same = prev.fingerprint === fingerprint && prev.checks === checks && (prev.count ?? 0) > 0;
    count = same ? (prev.count ?? 0) + 1 : 1;
    if (!same && (prev.count ?? 0) > 0) note = prev.fingerprint !== fingerprint ? "code changed since the last green run, count starts again" : "check count changed, count starts again";
  } else note = "this run was not green";
  try {
    writeFileSync(STREAK_FILE, JSON.stringify({ fingerprint, count, checks, at }, null, 1));
  } catch {
    note = "could not write log/green-streak.json";
  }
  return { count, fingerprint, note };
}

// ------------------------------------------------------------------ main

async function main() {
  console.log(`API suite, Phase ${PHASE}, against ${BASE}`);
  const started = Date.now();
  try {
    await suite();
  } catch (err) {
    check("suite ran to the end", false, String(err instanceof Error ? err.stack : err).slice(0, 400));
    await cleanup();
  }

  const line = `Phase ${PHASE}: ${passed} checks passed, ${failed} failed, ${skipped} skipped`;
  console.log(`\n${line}   (${Math.round((Date.now() - started) / 1000)} s)`);
  if (failures.length) console.log(`failed: ${failures.join(" | ")}`);
  writeExamples();

  if (WRITE) {
    const stamp = new Date().toISOString();
    const streak = countStreak(failed === 0 && skipped === 0 && passed > 0, passed, stamp);
    const statusLine = streak.count >= STREAK_NEEDED ? `Phase ${PHASE}: all checks passed (${passed} checks, ${streak.count} runs in a row)` : streak.count > 0 ? `${line} (green run ${streak.count} of ${STREAK_NEEDED} in a row)` : line;
    console.log(`green runs in a row with this code: ${streak.count}${streak.note ? ` (${streak.note})` : ""}`);
    appendFileSync(join(APP_DIR, "PROGRESS.md"), `\n- ${stamp} test run against ${new URL(BASE).host}: ${line} — green run ${streak.count} in a row (code ${streak.fingerprint.slice(0, 12)})\n`);
    console.log("wrote the line to PROGRESS.md");
    // R1-12: the line carries the --phase text, so it goes in as an escaped SQL string.
    const sqlText = (v: string) => `'${v.replace(/'/g, "''")}'`;
    const sql = `INSERT INTO settings (key, value, updated_at) VALUES ('status_line', ${sqlText(statusLine)}, ${sqlText(stamp)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`;
    try {
      d1Query(LIVE_DB, sql, false);
      d1Query(TEST_DB, sql, true);
      const s = await fetch(LIVE_URL + "/status").then((r) => r.text());
      console.log(`live /status now says: ${s.trim()}`);
      if (s.trim() !== statusLine) {
        console.log("live /status does NOT show this run's line");
        process.exitCode = 1;
      }
    } catch (err) {
      console.log(`could not write /status: ${String(err).slice(0, 200)}`);
      process.exitCode = 1;
    }
  }
  if (failed > 0) process.exitCode = 1;
}

await main();
