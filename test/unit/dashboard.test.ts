// Owner dashboard (DASHBOARD-SPEC-2026-09-24, FULL-BUILD-SPEC 8.37): the unlock route,
// the `adm` cookie, lock, and the admin routes' new fields, run through the real Hono
// app against an in-memory SQLite database built from migrations/ (node:sqlite behind
// a small D1-shaped adapter). The password here is a made-up one hashed inside this
// test; the real one is never in any file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";
import { APP_DIR } from "../../ops/route-table.ts";
import { hashPassword, hmacHex } from "../../src/lib/crypto.ts";
import { ADM_TTL_S, checkAdm, signAdm } from "../../src/lib/signed.ts";

const outfile = join(APP_DIR, "log", "dashboard.bundle.mjs");
await build({
  stdin: {
    contents: `export { app } from "./src/app.ts";
      export { UNLOCK_PER_MIN, UNLOCK_WRONG_DELAY_MS, ADMIN_USERS_PAGE } from "./src/routes/admin.ts";
      export { takeUnlock, unlockVerdict } from "./src/lib/ratelimit.ts";`,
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

// ---------------------------------------------------------------- a D1-shaped SQLite

const WRITES = /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i;

function fakeD1() {
  // Foreign keys off: the seed below skips the plan and plan-task rows a completion points at.
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  const dir = join(APP_DIR, "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(join(dir, f), "utf8"));
  const log = { writes: [] as string[], statements: 0 };
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() {
      log.statements++;
      if (WRITES.test(sql)) log.writes.push(sql);
      return { results: db.prepare(sql).all(...(args as never[])), success: true, meta: {} };
    },
    async first(col?: string) {
      log.statements++;
      if (WRITES.test(sql)) log.writes.push(sql);
      const row = db.prepare(sql).get(...(args as never[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      return col === undefined ? row : row[col];
    },
    async run() {
      log.statements++;
      if (WRITES.test(sql)) log.writes.push(sql);
      const r = db.prepare(sql).run(...(args as never[]));
      return { success: true, meta: { changes: Number(r.changes) } };
    },
    async raw() {
      log.statements++;
      return db.prepare(sql).all(...(args as never[])).map((r) => Object.values(r as object));
    },
  });
  const d1 = { prepare: (sql: string) => stmt(sql), batch: async (s: Array<{ run(): Promise<unknown> }>) => Promise.all(s.map((x) => x.run())), exec: async (q: string) => db.exec(q) };
  return { db, d1, log };
}

const SECRET = "unit-test-session-secret-0123456789";
const PW = "made-up unit test password";
const HASH = await hashPassword(PW, 1000);

function envFor(d1: unknown, extra: Record<string, unknown> = {}) {
  return { DB: d1, SESSION_SECRET: SECRET, ADMIN_DASHBOARD_HASH: HASH, ADMIN_TOKEN: "unit-admin-token", APP_ORIGIN: "https://example.test", LLM_BASE_URL: "", FROM_EMAIL: "x", LLM_API_KEY: "x", ...extra };
}
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} };

let ipN = 0;
async function req(env: unknown, method: string, path: string, o: { body?: unknown; cookie?: string; ip?: string; token?: string } = {}) {
  const headers: Record<string, string> = { "cf-connecting-ip": o.ip ?? `10.0.0.${++ipN}` };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.cookie) headers.cookie = o.cookie;
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const t0 = Date.now();
  const res: Response = await m.app.fetch(new Request(`https://example.test${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), env, ctx);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, cookies: res.headers.getSetCookie(), headers: res.headers, ms: Date.now() - t0 };
}

// The models are never reached: no LLM base URL, and fetch refuses anyway.
globalThis.fetch = (async () => {
  throw new Error("no network in unit tests");
}) as typeof fetch;

// ---------------------------------------------------------------- the cookie

test("8.37 adm cookie: <expiry>.<hmac of 'adm:'+expiry>, 12 hours; expired, tampered, malformed and other-secret refused", async () => {
  const now = Date.UTC(2026, 8, 24, 10, 0, 0);
  const { value, exp } = await signAdm(SECRET, now);
  assert.equal(exp, now / 1000 + 12 * 3600);
  assert.equal(ADM_TTL_S, 43_200);
  assert.equal(value, `${exp}.${await hmacHex(SECRET, `adm:${exp}`)}`);
  assert.equal(await checkAdm(SECRET, value, now), "ok");
  assert.equal(await checkAdm(SECRET, value, exp * 1000), "expired");
  assert.equal(await checkAdm("another secret", value, now), "bad");
  const [e, sig] = value.split(".");
  assert.equal(await checkAdm(SECRET, `${Number(e) + 3600}.${sig}`, now), "bad", "a later expiry with the old signature");
  assert.equal(await checkAdm(SECRET, `${e}.${sig!.slice(0, -1)}${sig!.endsWith("0") ? "1" : "0"}`, now), "bad");
  for (const v of [undefined, "", "abc", `${e}`, `${e}.`, `x.${sig}`, `${e}.${sig}.x`]) assert.equal(await checkAdm(SECRET, v, now), "bad", String(v));
});

// ---------------------------------------------------------------- unlock, lock

test("8.37 unlock: right → 200 + adm cookie (HttpOnly, Secure, SameSite=Strict, Path=/api/admin, 12 h); wrong → 401 after 1 s; D1 writes only the try count", async () => {
  const { d1, log } = fakeD1();
  const env = envFor(d1);
  let r = await req(env, "POST", "/api/admin/unlock", { body: { password: PW } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  const set = r.cookies.find((c) => c.startsWith("adm="));
  assert.ok(set, "adm cookie set");
  assert.match(set!, /^adm=\d+\.[0-9a-f]{64};/);
  for (const a of [/Max-Age=43200/, /Path=\/api\/admin(;|$)/, /HttpOnly/, /Secure/, /SameSite=Strict/]) assert.match(set!, a);
  const value = set!.slice(4, set!.indexOf(";"));
  assert.equal(await checkAdm(SECRET, value), "ok");

  r = await req(env, "POST", "/api/admin/unlock", { body: { password: "not it" } });
  assert.equal(r.status, 401);
  assert.equal(r.json?.error?.code, "invalid_login");
  assert.equal(r.json?.error?.message, "That password is wrong.");
  assert.ok(r.ms >= m.UNLOCK_WRONG_DELAY_MS - 5, `answered after ${r.ms} ms`);
  assert.equal(r.cookies.filter((c) => c.startsWith("adm=")).length, 0);

  r = await req(env, "POST", "/api/admin/unlock", { body: {} });
  assert.equal(r.status, 400);
  assert.equal(r.json?.error?.code, "validation_failed");
  r = await req(env, "POST", "/api/admin/unlock", { body: { password: PW, other: 1 } });
  assert.equal(r.status, 400);

  // No secret on the Worker: every password is wrong.
  r = await req(envFor(d1, { ADMIN_DASHBOARD_HASH: undefined }), "POST", "/api/admin/unlock", { body: { password: PW } });
  assert.equal(r.status, 401);

  r = await req(env, "POST", "/api/admin/lock", { cookie: `adm=${value}` });
  assert.equal(r.status, 200);
  const cleared = r.cookies.find((c) => c.startsWith("adm="));
  assert.ok(cleared, "lock sends a cookie");
  assert.match(cleared!, /^adm=;/);
  assert.match(cleared!, /Max-Age=0/);
  assert.match(cleared!, /Path=\/api\/admin(;|$)/);
  // Each of the 5 unlock tries above counts once in rate_limits (one write) and reads last
  // minute's count (one read); lock runs none.
  assert.equal(log.writes.length, 5, log.writes.join(" | "));
  assert.ok(log.writes.every((w) => /INSERT INTO rate_limits/.test(w)), "the only write is the try count");
  assert.equal(log.statements, 10, "two D1 statements per unlock try, none for lock");
});

test("8.37 unlock: 5 tries a minute per IP, then 429 rate_limited with Retry-After (counted in D1, key unlock:<ip>)", async () => {
  const { db, d1 } = fakeD1();
  const env = envFor(d1);
  const ip = "10.9.9.9";
  const got: number[] = [];
  for (let i = 0; i < m.UNLOCK_PER_MIN; i++) got.push((await req(env, "POST", "/api/admin/unlock", { ip, body: { password: i === 0 ? PW : "wrong" } })).status);
  assert.deepEqual(got, [200, 401, 401, 401, 401]);
  const r = await req(env, "POST", "/api/admin/unlock", { ip, body: { password: PW } });
  assert.equal(r.status, 429);
  assert.equal(r.json?.error?.code, "rate_limited");
  assert.ok(r.json?.error?.retry_after_seconds >= 1);
  assert.ok(r.ms < 500, "a limited try does not wait the 1 s");
  assert.ok(Number(r.headers.get("retry-after")) >= 1, "Retry-After header");
  // Another IP is not limited.
  assert.equal((await req(env, "POST", "/api/admin/unlock", { ip: "10.9.9.10", body: { password: PW } })).status, 200);
  // The count lives in D1 (shared by every isolate), not only in this isolate's memory.
  const row = db.prepare("SELECT SUM(count) AS count FROM rate_limits WHERE key LIKE ?").get("unlock:10.9.9.9:%") as { count: number } | undefined;
  assert.equal(row?.count, m.UNLOCK_PER_MIN + 1);
  // The limit comes from that D1 row, not from this isolate's memory: the same IP against
  // an empty database (no row yet) gets in at once.
  const fresh = await req(envFor(fakeD1().d1), "POST", "/api/admin/unlock", { ip, body: { password: PW } });
  assert.equal(fresh.status, 200);
});

test("8.37 unlock: a burst over a minute boundary is still limited (sliding window over this and last minute in D1)", async () => {
  const { d1 } = fakeD1();
  const W = Date.UTC(2026, 8, 24, 21, 0, 0); // a minute start
  const ip = "10.7.7.7";
  const at = async (ms: number) => (await m.takeUnlock(d1, ip, 5, W + ms)).ok;
  // 3 tries in the last 3 s of one minute, then the next ones just after the boundary:
  // a fixed window would allow 5 more; the sliding window stops the burst at the 6th.
  assert.deepEqual([await at(57_000), await at(58_000), await at(59_000)], [true, true, true]);
  assert.deepEqual([await at(60_500), await at(61_500)], [true, true], "3 + 2 = 5 in the past minute");
  const r = await m.takeUnlock(d1, ip, 5, W + 62_500);
  assert.equal(r.ok, false, "the 6th try within a minute is refused across the boundary");
  assert.ok(r.retryAfter >= 1 && r.retryAfter <= 120, String(r.retryAfter));
  // A minute and more later the old tries no longer count.
  assert.equal(await at(3 * 60_000), true);
  // The verdict itself: allowed while this minute + last minute × (share still inside the past 60 s) ≤ max.
  assert.deepEqual(m.unlockVerdict(5, 0, 5, 0.5), { ok: true, retryAfter: 0, counter: "D1" });
  assert.equal(m.unlockVerdict(6, 0, 5, 0.5).ok, false);
  assert.equal(m.unlockVerdict(1, 5, 5, 0.1).ok, false, "1 + 5 × 0.9 = 5.5 > 5");
  assert.equal(m.unlockVerdict(1, 5, 5, 0.3).ok, true, "1 + 5 × 0.7 = 4.5");
  // Retry-After lands where the next try is allowed: at f = 0.1 with cur 1, prev 5, the next
  // try (cur 2) is allowed once 2 + 5 × (1 − f) ≤ 5, i.e. f ≥ 0.4 → 18 s later.
  assert.equal(m.unlockVerdict(1, 5, 5, 0.1).retryAfter, 18);
});

test("8.37 unlock: when D1 fails (e.g. the daily write limit), the in-memory bucket counts instead; the owner still gets in, the 1 s wait stays", async () => {
  const { d1, log } = fakeD1();
  const broken = {
    ...d1,
    prepare: (sql: string) => {
      if (!/rate_limits/.test(sql)) return d1.prepare(sql);
      const failing: any = {
        bind: () => failing,
        first: async () => {
          log.statements++;
          throw new Error("D1_ERROR: Exceeded maximum daily row writes");
        },
      };
      return failing;
    },
  };
  const env = envFor(broken);
  const ip = "10.8.8.8";
  let r = await req(env, "POST", "/api/admin/unlock", { ip, body: { password: PW } });
  assert.equal(r.status, 200, "D1 down does not lock the owner out");
  assert.ok(r.cookies.some((c) => c.startsWith("adm=")));
  r = await req(env, "POST", "/api/admin/unlock", { ip, body: { password: "wrong" } });
  assert.equal(r.status, 401);
  assert.ok(r.ms >= m.UNLOCK_WRONG_DELAY_MS - 5, `wrong still waits: ${r.ms} ms`);
  for (let i = 2; i < m.UNLOCK_PER_MIN; i++) assert.equal((await req(env, "POST", "/api/admin/unlock", { ip, body: { password: "wrong" } })).status, 401);
  r = await req(env, "POST", "/api/admin/unlock", { ip, body: { password: PW } });
  assert.equal(r.status, 429, "the 6th try in the minute is limited by the in-memory bucket");
  assert.equal(r.json?.error?.code, "rate_limited");
  assert.ok(r.json?.error?.retry_after_seconds >= 1);
  assert.ok(Number(r.headers.get("retry-after")) >= 1);
  assert.deepEqual(log.writes, [], "nothing was written (D1 refused)");
});

// ---------------------------------------------------------------- the admin routes with the cookie

const DAY = 86_400_000;
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();

function seed(db: DatabaseSync) {
  const add = (sql: string, ...a: unknown[]) => db.prepare(sql).run(...(a as never[]));
  const user = (id: string, email: string, username: string | null, created: string, seen: string | null) =>
    add("INSERT INTO users (id, email, username, created_at, updated_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)", id, email, username, created, created, seen);
  // Newest first: U3 (made today, never seen), U2 (active through a scan 1 h ago), U1 (old, seen 10 days ago).
  user("01T1000000000000000000000A", "one@example.com", "one", iso(30 * DAY), iso(10 * DAY));
  user("01T2000000000000000000000B", "two@example.com", null, iso(3 * DAY), iso(2 * DAY));
  user("01T3000000000000000000000C", "three@example.com", "three", iso(60_000), null);
  user("01T4000000000000000000000D", "gone@example.com", "gone", iso(DAY), iso(1000));
  add("UPDATE users SET deleted_at = ? WHERE id = '01T4000000000000000000000D'", iso(1000));
  add("INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES ('x1', '01T2000000000000000000000B', 40, 'workout', 'w1', ?1, ?1), ('x2', '01T2000000000000000000000B', 15, 'task', 't1', ?1, ?1)", iso(DAY));
  for (const [id, ago, status] of [["t1", DAY, "done"], ["t2", 2 * DAY, "done"], ["t3", 9 * DAY, "done"], ["t4", DAY, "removed"]] as const) {
    add("INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at) VALUES (?, ?, '01T2000000000000000000000B', '2026-09-22', ?, ?, ?, ?)", `c${id}`, id, status, iso(ago), iso(ago), iso(ago));
  }
  // Workouts: one finished 2 days ago, one open (not counted), one finished 8 days ago (not counted).
  add("INSERT INTO workouts (id, user_id, date, started_at, ended_at, created_at, updated_at) VALUES ('w1', '01T2000000000000000000000B', '2026-09-22', ?1, ?2, ?1, ?1)", iso(2 * DAY), iso(2 * DAY - 3_600_000));
  add("INSERT INTO workouts (id, user_id, date, started_at, ended_at, created_at, updated_at) VALUES ('w2', '01T2000000000000000000000B', '2026-09-23', ?1, NULL, ?1, ?1)", iso(DAY));
  add("INSERT INTO workouts (id, user_id, date, started_at, ended_at, created_at, updated_at) VALUES ('w3', '01T2000000000000000000000B', '2026-09-16', ?1, ?1, ?1, ?1)", iso(8 * DAY));
  add("INSERT INTO scans (id, user_id, kind, result, created_at, updated_at) VALUES ('s1', '01T2000000000000000000000B', 'food', '{}', ?1, ?1)", iso(3_600_000));
  add("INSERT INTO scans (id, user_id, kind, result, created_at, updated_at, deleted_at) VALUES ('s2', '01T2000000000000000000000B', 'food', '{}', ?1, ?1, ?1)", iso(DAY));
  add("INSERT INTO focus_sessions (id, user_id, length_min, date, started_at, ended_at, status, created_at, updated_at) VALUES ('f1', '01T2000000000000000000000B', 25, '2026-09-22', ?1, ?1, 'done', ?1, ?1)", iso(2 * DAY));
  add("INSERT INTO focus_sessions (id, user_id, length_min, date, started_at, ended_at, status, created_at, updated_at) VALUES ('f2', '01T2000000000000000000000B', 25, '2026-09-23', ?1, NULL, 'running', ?1, ?1)", iso(DAY));
  add("INSERT INTO coach_threads (id, user_id, created_at, updated_at) VALUES ('h1', '01T1000000000000000000000A', ?1, ?1)", iso(5 * DAY));
  add("INSERT INTO coach_messages (id, thread_id, user_id, role, content, created_at, updated_at) VALUES ('m1', 'h1', '01T1000000000000000000000A', 'user', 'hi', ?1, ?1)", iso(5 * DAY));
}

test("8.37 the adm cookie opens /api/admin/overview and /api/admin/users (new fields), reads only; expired / tampered → 401", async () => {
  const { db, d1, log } = fakeD1();
  seed(db);
  const env = envFor(d1);
  const good = `adm=${(await signAdm(SECRET)).value}`;

  let r = await req(env, "GET", "/api/admin/overview", { cookie: good });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = r.json;
  assert.equal(o.users_total, 3);
  assert.equal(o.users, 3);
  assert.equal(o.new_week, 2, "U2 (3 days) and U3 (today); the deleted one is not counted");
  assert.equal(o.signups_7d, 2);
  assert.equal(o.active_week, 2, "U2 (seen, tasks, scan) and U1 (chat 5 days ago); U3 never did anything");
  const todayStart = new Date().toISOString().slice(0, 10) + "T00:00:00.000Z";
  assert.equal(o.active_today, iso(3_600_000) >= todayStart ? 1 : 0, "U2's scan an hour ago, when that is still today (UTC)");
  assert.equal(o.text_model, "offline");

  r = await req(env, "GET", "/api/admin/users", { cookie: good });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.next_cursor, null);
  const items = r.json.items as any[];
  assert.deepEqual(
    items.map((u) => u.id),
    ["01T3000000000000000000000C", "01T2000000000000000000000B", "01T1000000000000000000000A"],
  );
  const [u3, u2, u1] = items;
  assert.deepEqual(Object.keys(u2).sort(), ["created_at", "email", "focus_7d", "id", "is_admin", "last_active", "last_seen_at", "rank_name", "scans_7d", "tasks_7d", "username", "workouts_7d", "xp"]);
  assert.deepEqual([u2.tasks_7d, u2.workouts_7d, u2.scans_7d, u2.focus_7d, u2.xp, u2.username], [2, 1, 2, 1, 55, null]);
  assert.ok(Date.now() - Date.parse(u2.last_active) < 3_600_000 + 60_000, "U2's latest is the scan an hour ago");
  assert.ok(Math.abs(Date.parse(u1.last_active) - (Date.now() - 5 * DAY)) < 60_000, "U1's latest is the chat 5 days ago, not last seen 10 days ago");
  assert.deepEqual([u3.last_active, u3.tasks_7d, u3.workouts_7d, u3.scans_7d, u3.focus_7d, u3.xp], [null, 0, 0, 0, 0, 0]);
  assert.deepEqual([u1.tasks_7d, u1.workouts_7d, u1.scans_7d, u1.focus_7d], [0, 0, 0, 0]);

  // Paging: 1 a page walks all three, newest first; limit over 100 → 400; a bad cursor → 400.
  const seen: string[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 4; i++) {
    r = await req(env, "GET", `/api/admin/users?limit=1${cursor ? `&cursor=${cursor}` : ""}`, { cookie: good });
    assert.equal(r.status, 200);
    seen.push(...r.json.items.map((u: any) => u.id));
    cursor = r.json.next_cursor;
    if (!cursor) break;
  }
  assert.deepEqual(seen, items.map((u) => u.id));
  assert.equal((await req(env, "GET", "/api/admin/users?limit=101", { cookie: good })).status, 400);
  assert.equal((await req(env, "GET", `/api/admin/users?limit=${m.ADMIN_USERS_PAGE}`, { cookie: good })).status, 200);
  assert.equal((await req(env, "GET", "/api/admin/users?cursor=nope", { cookie: good })).status, 400);
  // q still works.
  r = await req(env, "GET", "/api/admin/users?q=two", { cookie: good });
  assert.deepEqual(r.json.items.map((u: any) => u.id), ["01T2000000000000000000000B"]);

  assert.deepEqual(log.writes, [], "no D1 write on the cookie path");
  assert.ok(log.statements <= 20, `${log.statements} statements`);

  const exp = Math.floor(Date.now() / 1000) - 1;
  const expired = `adm=${exp}.${await hmacHex(SECRET, `adm:${exp}`)}`;
  const tampered = good.replace(/.$/, (c) => (c === "0" ? "1" : "0"));
  for (const cookie of [expired, tampered, "adm=", "adm=garbage"]) {
    r = await req(env, "GET", "/api/admin/overview", { cookie });
    assert.equal(r.status, 401, cookie);
    assert.equal(r.json?.error?.code, "unauthorized");
  }
  // The Bearer ADMIN_TOKEN keeps working.
  assert.equal((await req(env, "GET", "/api/admin/users", { token: "unit-admin-token" })).status, 200);
});

test("8.37 unlock and lock need no session; the other admin routes still do (route table)", async () => {
  const { routeTable } = await import("../../ops/route-table.ts");
  const rs = await routeTable();
  const auth = (k: string) => rs.find((r) => `${r.method} ${r.path}` === k)?.auth;
  assert.equal(auth("POST /api/admin/unlock"), "none");
  assert.equal(auth("POST /api/admin/lock"), "none");
  for (const r of rs.filter((x) => x.path.startsWith("/api/admin/") && !/unlock|lock$/.test(x.path))) assert.match(r.auth, /^admin/, `${r.method} ${r.path}`);
});
