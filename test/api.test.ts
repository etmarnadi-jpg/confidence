// API suite for BACKEND-SPEC.md §7. Runs against a deployed TEST Worker:
//   npm test -- --url https://confidence-test.etmarnadi.workers.dev
// It needs the test Worker's TEST_MAGIC_BYPASS (read from the secrets folder,
// never printed). It creates two users, walks every Phase 1 route, deletes
// both accounts, checks nothing was left behind, then prints
//   "Phase N: <passed> checks passed, <failed> failed, <skipped> skipped"
// and writes that line to PROGRESS.md and to /status on the LIVE Worker.
//
// Plain Node 22 (type stripping). No dependencies.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ------------------------------------------------------------------ config

const PHASE = 1;
const LIVE_URL = "https://confidence.etmarnadi.workers.dev";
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
const WRITE = !process.argv.includes("--no-write");
if (!BASE) {
  console.error("usage: npm test -- --url https://confidence-test.etmarnadi.workers.dev");
  process.exit(2);
}
if (new URL(BASE).host === new URL(LIVE_URL).host) {
  // The live Worker has no bypass: every magic link there would be real mail.
  console.error("Refusing to run the API suite against the live Worker. Use the test Worker.");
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

const AUTH_ROUTES = new Set(["POST /api/auth/magic-link", "GET /api/auth/verify", "POST /api/auth/login"]);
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
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text, bytes, cookies: res.headers.getSetCookie() };
}

const isErr = (r: Res, status: number, code: string) =>
  r.status === status && r.json?.error?.code === code && typeof r.json?.error?.message === "string";

// ------------------------------------------------------------------ fixtures

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const EMAIL_A = `p1-${RUN}-a@test.invalid`;
const EMAIL_B = `p1-${RUN}-b@test.invalid`;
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

async function signIn(email: string, invite?: string): Promise<{ token: string; res: Res } | null> {
  const ml = await call("POST", "/api/auth/magic-link", {
    body: invite ? { email, invite_code: invite } : { email },
    headers: { "x-test-bypass": BYPASS },
  });
  if (ml.status !== 200 || typeof ml.json?.verify_url !== "string") {
    check(`sign-in link for ${email.split("@")[0]}`, false, { status: ml.status, body: ml.json });
    return null;
  }
  const u = new URL(ml.json.verify_url);
  const v = await call("GET", u.pathname + u.search);
  if (v.status !== 200 || typeof v.json?.session_token !== "string") {
    check(`verify link for ${email.split("@")[0]}`, false, { status: v.status, body: v.json });
    return null;
  }
  return { token: v.json.session_token, res: v };
}

// ------------------------------------------------------------------ wrangler helpers (test DB + live /status)

function wrangler(args: string[]): string {
  const env = { ...process.env };
  if (!env.CLOUDFLARE_API_TOKEN) env.CLOUDFLARE_API_TOKEN = secret("cloudflare-api-token");
  return execFileSync(join(APP_DIR, "node_modules", ".bin", "wrangler"), args, {
    cwd: APP_DIR,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
}

function d1Query(db: string, sql: string, testEnv: boolean): any[] {
  const out = wrangler(["d1", "execute", db, "--remote", ...(testEnv ? ["--env", "test"] : []), "--json", "--command", sql]);
  const parsed = JSON.parse(out.slice(out.indexOf("[")));
  return parsed[0]?.results ?? [];
}

// ------------------------------------------------------------------ the suite

async function suite() {
  section("health and plumbing");
  {
    const h = await call("GET", "/api/health");
    check("GET /api/health → 200", h.status === 200, h.status);
    check("health: db ok, r2 not_used, invite_only true, version", h.json?.db === "ok" && h.json?.r2 === "not_used" && h.json?.invite_only === true && typeof h.json?.version === "string", h.json);
    check("health: model fields are online|offline", ["online", "offline"].includes(h.json?.text_model) && ["online", "offline"].includes(h.json?.vision_model), h.json);
    check("rate-limit headers on every response", h.headers.get("x-ratelimit-limit") === "120" && h.headers.get("x-ratelimit-remaining") !== null, Object.fromEntries(h.headers));
    const s = await call("GET", "/status");
    check("GET /status → 200 plain text", s.status === 200 && (s.headers.get("content-type") ?? "").startsWith("text/plain") && !s.text.includes("<"), s.text);
    const nf = await call("GET", "/api/nope");
    check("unknown route → 404 not_found (error shape)", isErr(nf, 404, "not_found"), nf.json);
    const bad = await call("POST", "/api/auth/magic-link", { body: "{not json" });
    check("magic-link with broken JSON → 400 validation_failed", isErr(bad, 400, "validation_failed"), bad.json);
  }

  section("magic link: validation and invite codes");
  {
    let r = await call("POST", "/api/auth/magic-link", { body: { email: "not-an-email" } });
    check("bad email → 400 validation_failed", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_A, extra: 1 } });
    check("unknown field → 400 validation_failed", isErr(r, 400, "validation_failed"), r.json);
    r = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_A } });
    check("new email, no invite code → 403 invite_required", isErr(r, 403, "invite_required"), r.json);
    for (const code of ["TEST-OFF", "TEST-FULL", "TEST-OLD", "NO-SUCH-CODE"]) {
      r = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_A, invite_code: code } });
      check(`invite ${code} (disabled/used up/expired/unknown) → 403 invite_required`, isErr(r, 403, "invite_required"), r.json);
    }
    // Wrong bypass value: must behave like the real thing (no link in the body).
    // The test Worker has no Resend key, so no mail can leave it.
    r = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_A, invite_code: "TEST-OPEN" }, headers: { "x-test-bypass": "wrong" } });
    check("wrong bypass value → 200 { sent: true } and no link in the body", r.status === 200 && r.json?.sent === true && !("verify_url" in (r.json ?? {})), r.json);
  }

  section("sign-in: user A (JSON), user B (cookie + redirect)");
  let tokenA = "";
  let cookieB = "";
  {
    const ml = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_A.toUpperCase(), invite_code: "test-open" }, headers: { "x-test-bypass": BYPASS } });
    check("magic-link A with bypass → 200 { sent, verify_url }", ml.status === 200 && ml.json?.sent === true && typeof ml.json?.verify_url === "string", ml.json);
    const vu = new URL(ml.json?.verify_url ?? `${BASE}/x`);
    check("verify_url points at this Worker's /api/auth/verify", vu.origin === new URL(BASE).origin && vu.pathname === "/api/auth/verify" && (vu.searchParams.get("token") ?? "").length >= 40, vu.pathname);

    let r = await call("GET", "/api/auth/verify?token=" + "x".repeat(43));
    check("verify, unknown token (JSON) → 400 invalid_link", isErr(r, 400, "invalid_link"), r.json);
    r = await call("GET", "/api/auth/verify?token=" + "x".repeat(43), { headers: { accept: "text/html" } });
    check("verify, unknown token (browser) → 302 to /?signed_in=0", r.status === 302 && (r.headers.get("location") ?? "").includes("signed_in=0"), r.headers.get("location"));
    r = await call("GET", "/api/auth/verify");
    check("verify, no token → 400 invalid_link", isErr(r, 400, "invalid_link"), r.json);

    const v = await call("GET", vu.pathname + vu.search);
    const u = v.json?.user;
    check("verify A (JSON) → 200 { session_token, user }", v.status === 200 && typeof v.json?.session_token === "string" && typeof u?.id === "string", v.json?.error ?? v.status);
    check("new user: email lowercased, age_confirmed false, not admin, username null", u?.email === EMAIL_A && u?.age_confirmed === false && u?.is_admin === false && u?.username === null && typeof u?.created_at === "string", u);
    check("user id is a ULID", /^[0-9A-HJKMNP-TV-Z]{26}$/.test(u?.id ?? ""), u?.id);
    tokenA = v.json?.session_token ?? "";
    live.push({ email: EMAIL_A, token: tokenA });
    r = await call("GET", vu.pathname + vu.search);
    check("same link twice → 400 invalid_link (single use)", isErr(r, 400, "invalid_link"), r.json);

    const mlB = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_B, invite_code: "TEST-OPEN" }, headers: { "x-test-bypass": BYPASS } });
    const vb = new URL(mlB.json?.verify_url ?? `${BASE}/x`);
    const rb = await call("GET", vb.pathname + vb.search, { headers: { accept: "text/html" } });
    const loc = rb.headers.get("location") ?? "";
    check("verify B (browser) → 302 to APP_ORIGIN/?signed_in=1", rb.status === 302 && loc.endsWith("/?signed_in=1"), { status: rb.status, loc });
    const sid = rb.cookies.find((c) => c.startsWith("sid="));
    check("cookie sid: HttpOnly, Secure, SameSite=Lax, 30 days", !!sid && /HttpOnly/i.test(sid) && /Secure/i.test(sid) && /SameSite=Lax/i.test(sid) && /Max-Age=2592000/i.test(sid), sid?.replace(/sid=[^;]+/, "sid=…"));
    cookieB = sid ? sid.split(";")[0]! : "";
    live.push({ email: EMAIL_B, cookie: cookieB });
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
    check("me: user has exactly id,email,username,age_confirmed,is_admin,created_at", JSON.stringify(Object.keys(userA ?? {}).sort()) === JSON.stringify(["age_confirmed", "created_at", "email", "id", "is_admin", "username"]), Object.keys(userA ?? {}));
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
    const big = fakeJpeg(1_450_000);
    r = await call("PUT", "/api/profile/avatar", { token: tokenA, body: { image: `data:image/jpeg;base64,${b64(big)}` } });
    check("PUT avatar 1.45 MB as a data: URL → 200 (fits in one D1 row)", r.status === 200 && r.json?.bytes === big.length, r.json);
    r = await call("GET", "/api/profile/avatar", { token: tokenA });
    check("GET the 1.45 MB avatar back byte-for-byte", r.status === 200 && sameBytes(r.bytes, big), r.bytes.length);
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
    r = await call("GET", "/api/export", { token: tokenA });
    const t = r.json?.tables ?? {};
    check("GET /api/export → 200 JSON download", r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("application/json") && (r.headers.get("content-disposition") ?? "").startsWith("attachment"), { status: r.status, cd: r.headers.get("content-disposition") });
    check("export has users, profiles, sessions, photos, magic_links, invite_codes", ["users", "profiles", "sessions", "photos", "magic_links", "invite_codes"].every((k) => Array.isArray(t[k])), Object.keys(t));
    check("export users: A only, no password_hash", t.users?.length === 1 && t.users[0].id === userA?.id && !("password_hash" in t.users[0]) && t.users[0].age_confirmed_at, t.users);
    check("export sessions: A's, no token_hash", t.sessions?.length >= 1 && t.sessions.every((s: any) => s.user_id === userA?.id && !("token_hash" in s)), t.sessions?.map((s: any) => Object.keys(s)));
    check("export magic_links: A's email only, no token_hash", t.magic_links?.length >= 1 && t.magic_links.every((m: any) => m.email === EMAIL_A && !("token_hash" in m)), t.magic_links?.length);
    check("export profiles: A's saved values", t.profiles?.length === 1 && t.profiles[0].units === "metric" && t.profiles[0].user_id === userA?.id, t.profiles);
    const ph = t.photos ?? [];
    check("export photos: exactly one (old avatars were removed), bytes as base64 match", ph.length === 1 && ph[0].kind === "avatar" && typeof ph[0].bytes === "string" && sameBytes(new Uint8Array(Buffer.from(ph[0].bytes, "base64")), lastAvatar), ph.map((p: any) => ({ id: p.id, len: p.bytes?.length })));
    check("export never contains B's rows", !r.text.includes(userB?.id ?? "no-id") && !r.text.includes(EMAIL_B));
    r = await call("GET", "/api/export", { cookie: cookieB });
    check("export B: B's rows only, no photos left after delete", r.status === 200 && r.json?.tables?.users?.[0]?.id === userB?.id && r.json?.tables?.photos?.length === 0 && !r.text.includes(userA?.id ?? "no-id"), r.json?.tables?.photos);
  }

  section("logout everywhere");
  {
    const again = await signIn(EMAIL_A); // existing user: no invite code needed
    check("existing user gets a link without an invite code", !!again);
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

  section("delete account");
  {
    let r = await call("DELETE", "/api/account", { token: tokenA, body: { confirm: "delete" } });
    check('DELETE /api/account { confirm: "delete" } → 400', isErr(r, 400, "validation_failed"), r.json);
    r = await call("DELETE", "/api/account", { token: tokenA, body: {} });
    check("DELETE /api/account {} → 400", isErr(r, 400, "validation_failed"), r.json);
    r = await call("DELETE", "/api/account", { body: { confirm: "DELETE" } });
    check("DELETE /api/account without session → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("DELETE", "/api/account", { token: tokenA, body: { confirm: "DELETE" } });
    check("DELETE /api/account A → 200 { deleted, rows_deleted, photos_deleted: 1 }", r.status === 200 && r.json?.deleted === true && r.json?.rows_deleted >= 5 && r.json?.photos_deleted === 1, r.json);
    if (r.status === 200) live[0]!.token = undefined;
    r = await call("GET", "/api/auth/me", { token: tokenA });
    check("A's session is gone → 401", isErr(r, 401, "unauthorized"), r.json);
    r = await call("POST", "/api/auth/login", { body: { email: EMAIL_A, password: "long enough 123" } });
    check("A's password no longer logs in → 401", isErr(r, 401, "invalid_login"), r.json);
    r = await call("POST", "/api/auth/magic-link", { body: { email: EMAIL_A } });
    check("A's email is a stranger again → 403 invite_required", isErr(r, 403, "invite_required"), r.json);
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
    const rows = d1Query(TEST_DB, `SELECT (SELECT COUNT(*) FROM users WHERE email LIKE 'p1-${RUN}-%') AS users, (SELECT COUNT(*) FROM magic_links WHERE email LIKE 'p1-${RUN}-%') AS links, (SELECT COUNT(*) FROM photos WHERE user_id IN ('${userA?.id ?? "-"}','${userB?.id ?? "-"}')) AS photos, (SELECT COUNT(*) FROM sessions WHERE user_id IN ('${userA?.id ?? "-"}','${userB?.id ?? "-"}')) AS sessions, (SELECT COUNT(*) FROM profiles WHERE user_id IN ('${userA?.id ?? "-"}','${userB?.id ?? "-"}')) AS profiles`, true);
    const c = rows[0] ?? {};
    check("test D1: 0 users, links, photos, sessions, profiles left from this run", c.users === 0 && c.links === 0 && c.photos === 0 && c.sessions === 0 && c.profiles === 0, c);
    const del = d1Query(TEST_DB, "SELECT COUNT(*) AS n FROM deletions WHERE completed_at > datetime('now','-1 hour')", true);
    check("test D1: deletions log has the two deletes (hashes only)", (del[0]?.n ?? 0) >= 2, del);
  } catch (err) {
    check("test D1 leftover query ran", false, String(err).slice(0, 200));
  }

  section("live Worker (read-only, no mail)");
  {
    const h = await fetch(LIVE_URL + "/api/health").then(async (r) => ({ status: r.status, json: (await r.json().catch(() => null)) as any }));
    check("live /api/health → 200, db ok, r2 not_used", h.status === 200 && h.json?.db === "ok" && h.json?.r2 === "not_used", h.json);
    try {
      const out = wrangler(["secret", "list"]);
      check("live Worker has no TEST_MAGIC_BYPASS secret", out.includes("SESSION_SECRET") && !out.includes("TEST_MAGIC_BYPASS"));
      const outT = wrangler(["secret", "list", "--env", "test"]);
      check("test Worker has no RESEND_API_KEY (cannot send mail)", outT.includes("TEST_MAGIC_BYPASS") && !outT.includes("RESEND_API_KEY"));
    } catch (err) {
      check("wrangler secret list ran", false, String(err).slice(0, 200));
    }
  }
}

// ------------------------------------------------------------------ cleanup on a crash

async function cleanup() {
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

  if (WRITE) {
    const stamp = new Date().toISOString();
    appendFileSync(join(APP_DIR, "PROGRESS.md"), `\n- ${stamp} test run against ${new URL(BASE).host}: ${line}\n`);
    console.log("wrote the line to PROGRESS.md");
    const sql = `INSERT INTO settings (key, value, updated_at) VALUES ('status_line', '${line}', '${stamp}') ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`;
    try {
      d1Query(LIVE_DB, sql, false);
      d1Query(TEST_DB, sql, true);
      const s = await fetch(LIVE_URL + "/status").then((r) => r.text());
      console.log(`live /status now says: ${s.trim()}`);
      if (s.trim() !== line) {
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
