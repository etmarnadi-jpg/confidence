// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md): the shared harness of the
// fix-round-1-*.test.ts files (not a test file itself). The whole Worker app runs in node on
// an in-memory D1 (fake-d1.ts) with the network faked: only a fake Gmail script answers.
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { APP_DIR } from "../../ops/route-table.ts";
import { fakeD1 } from "./fake-d1.ts";

export { APP_DIR, fakeD1 };

/** Bundles the app and a few helpers into log/<name>.bundle.mjs (one file per test file: they run at once). */
export async function load(name: string): Promise<any> {
  const outfile = join(APP_DIR, "log", `${name}.bundle.mjs`);
  await build({
    stdin: {
      contents: `export { app } from "./src/app.ts";
        export { addDays, localDate, mondayOf } from "./src/lib/dates.ts";
        export { MAIL_DAY, WRONG_CODES, takeMailDay, connectionOf, inMinutes } from "./src/lib/ratelimit.ts";
        export { knobsFor, testMailCaps, REAL_KNOBS, codeHash } from "./src/lib/signin-code.ts";
        export { modelFocus, focusShare } from "./src/lib/plan-shape.ts";
        export { joinWeekTarget } from "./src/lib/quest-pick.ts";
        export { QUESTS } from "./src/lib/seed.ts";`,
      resolveDir: APP_DIR,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile,
    logLevel: "error",
  });
  return import(pathToFileURL(outfile).href + `?t=${Date.now()}`);
}

export const SECRET = "unit-test-session-secret-0123456789";
export const PEPPER = "unit-test-pepper-not-a-real-one";
export const BYPASS = "unit-test-bypass-value";
export const ADMIN = "unit-test-admin-token";
const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} };

/** A fake clock (Date.now and `new Date()`; the app reads both); `clock.set(null)` puts the real one back. */
const RealDate = Date;
export const clock = {
  set(ms: number | null) {
    if (ms === null) {
      globalThis.Date = RealDate;
      return;
    }
    class FakeDate extends RealDate {
      constructor(...a: unknown[]) {
        if (a.length === 0) super(ms);
        else super(...(a as [string]));
      }
      static now() {
        return ms as number;
      }
    }
    globalThis.Date = FakeDate as DateConstructor;
  },
};

/** The fake Gmail script: how many times it was called, and what it says is left today. */
export const script = { calls: 0, left: (n: number) => 100 - n };
globalThis.fetch = (async (input: unknown) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.startsWith("https://script.google.com/")) {
    script.calls++;
    return new Response(JSON.stringify({ ok: true, left: script.left(script.calls) }), { status: 200 });
  }
  throw new Error("no network in unit tests");
}) as typeof fetch;
const realLog = console.log;
console.log = () => undefined;
process.on("exit", () => {
  console.log = realLog;
});

/** The test Worker's env (the bypass on). */
export function testEnv(d1: unknown) {
  return { DB: d1, SESSION_SECRET: SECRET, CODE_PEPPER: PEPPER, TEST_MAGIC_BYPASS: BYPASS, ADMIN_TOKEN: ADMIN, APP_ORIGIN: "https://example.test", LLM_BASE_URL: "", FROM_EMAIL: "x@example.test", LLM_API_KEY: "x" };
}
/** The live Worker's env: no bypass, the Gmail script set, no Resend key. */
export function liveEnv(d1: unknown) {
  return {
    DB: d1,
    SESSION_SECRET: SECRET,
    CODE_PEPPER: PEPPER,
    APP_ORIGIN: "https://example.test",
    LLM_BASE_URL: "",
    FROM_EMAIL: "x@example.test",
    LLM_API_KEY: "x",
    GMAIL_SCRIPT_URL: "https://script.google.com/macros/s/fake/exec",
    GMAIL_SCRIPT_SECRET: "fake-script-secret",
  };
}

let ipN = 0;
const nextIp = () => `10.9.${Math.floor(++ipN / 250)}.${ipN % 250}`;

/** One request to the app. The test bypass headers go on unless `bypass: false`. */
export async function req(
  m: any,
  env: unknown,
  method: string,
  path: string,
  o: { body?: unknown; token?: string; ip?: string; headers?: Record<string, string>; bypass?: boolean } = {},
) {
  const headers: Record<string, string> = { "cf-connecting-ip": o.ip ?? nextIp(), ...(o.bypass === false ? {} : { "x-test-bypass": BYPASS, "x-test-resend-after": "0" }), ...(o.headers ?? {}) };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  if (o.body !== undefined) headers["content-type"] = "application/json";
  const res: Response = await m.app.fetch(new Request(`https://example.test${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), env, ctx);
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}

/** A user made through the real sign-in code route (test bypass), 18+ confirmed, in UTC. */
export async function signUp(m: any, env: unknown, db: any, email: string, extra: { invite_code?: string } = {}) {
  const s = await req(m, env, "POST", "/api/auth/code", { body: { email, ...extra } });
  assert.equal(s.status, 200, s.text);
  const v = await req(m, env, "POST", "/api/auth/code/verify", { body: { email, code: s.json.code } });
  assert.equal(v.status, 200, v.text);
  const token = v.json.session_token as string;
  const id = v.json.user.id as string;
  assert.equal((await req(m, env, "POST", "/api/auth/confirm-age", { token, body: { confirmed: true } })).status, 200);
  db.prepare("UPDATE users SET timezone = 'UTC' WHERE id = ?").run(id);
  return { token, id };
}

let seq = 0;
export const nextSeq = () => ++seq;
const stamp = "2026-01-01T00:00:00.000Z";
export { stamp };
export function addPlan(db: any, userId: string, weekStart: string): string {
  const id = `PLAN${String(++seq).padStart(22, "0")}`;
  db.prepare("INSERT INTO plans (id, user_id, week_start, source, created_at, updated_at) VALUES (?, ?, ?, 'program', ?, ?)").run(id, userId, weekStart, stamp, stamp);
  return id;
}
export function addTask(db: any, userId: string, planId: string, date: string, goal: string, done: boolean): string {
  const id = `TASK${String(++seq).padStart(22, "0")}`;
  db.prepare(
    "INSERT INTO plan_tasks (id, plan_id, user_id, date, slot, position, title, minutes, xp, kind, goal, custom, created_at, updated_at) VALUES (?, ?, ?, ?, 'morning', ?, ?, 5, 20, 'do', ?, 0, ?, ?)",
  ).run(id, planId, userId, date, seq, `Task ${seq}`, goal, stamp, stamp);
  if (done) {
    db.prepare("INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'done', ?, ?, ?)").run(`TC${String(++seq).padStart(24, "0")}`, id, userId, date, stamp, stamp, stamp);
  }
  return id;
}
export const flat = (slots: any) => [...slots.morning, ...slots.afternoon, ...slots.evening];
export const count = (db: any, sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
