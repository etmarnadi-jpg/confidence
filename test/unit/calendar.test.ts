// Calendar K (CALENDAR-SPEC-2026-09-26 section 2): GET /api/plan/day, the day row's read
// route, and tick / untick / skip on the task's own day only. The whole Worker app runs on an
// in-memory D1 (fake-d1.ts), so these run without the network. The API suite
// (test/api.test.ts, section "calendar K") checks the same on the test Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { APP_DIR } from "../../ops/route-table.ts";
import { fakeD1 } from "./fake-d1.ts";

const outfile = join(APP_DIR, "log", "calendar.bundle.mjs");
await build({
  stdin: {
    contents: `export { app } from "./src/app.ts";
      export { DAY_RANGE, dayRange, dayStatus, earned, joinedOn, summarize, whenOf } from "./src/lib/calendar.ts";
      export { addDays, localDate, mondayOf } from "./src/lib/dates.ts";`,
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
const T = { "x-test-bypass": BYPASS, "x-test-resend-after": "0" };

globalThis.fetch = (async () => {
  throw new Error("no network in unit tests");
}) as typeof fetch;
const realLog = console.log;
console.log = () => undefined;
process.on("exit", () => {
  console.log = realLog;
});

function testEnv(d1: unknown) {
  return { DB: d1, SESSION_SECRET: SECRET, CODE_PEPPER: PEPPER, TEST_MAGIC_BYPASS: BYPASS, APP_ORIGIN: "https://example.test", LLM_BASE_URL: "", FROM_EMAIL: "x@example.test", LLM_API_KEY: "x" };
}

let ipN = 0;
async function req(env: unknown, method: string, path: string, o: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "cf-connecting-ip": `10.7.${Math.floor(++ipN / 250)}.${ipN % 250}`, ...T };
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
  return { status: res.status, json, text };
}

/** A user made through the real sign-in code route, 18+ confirmed, in UTC. */
async function signUp(env: unknown, db: any, email: string, opts: { age?: boolean } = {}) {
  const s = await req(env, "POST", "/api/auth/code", { body: { email } });
  assert.equal(s.status, 200, s.text);
  const v = await req(env, "POST", "/api/auth/code/verify", { body: { email, code: s.json.code } });
  assert.equal(v.status, 200, v.text);
  const token = v.json.session_token as string;
  const id = v.json.user.id as string;
  if (opts.age !== false) assert.equal((await req(env, "POST", "/api/auth/confirm-age", { token, body: { confirmed: true } })).status, 200);
  db.prepare("UPDATE users SET timezone = 'UTC' WHERE id = ?").run(id);
  return { token, id };
}

let seq = 0;
const now = "2026-01-01T00:00:00.000Z";
function addPlan(db: any, userId: string, weekStart: string): string {
  const id = `PLAN${String(++seq).padStart(22, "0")}`;
  db.prepare("INSERT INTO plans (id, user_id, week_start, source, created_at, updated_at) VALUES (?, ?, ?, 'program', ?, ?)").run(id, userId, weekStart, now, now);
  return id;
}
function addTask(db: any, userId: string, planId: string, date: string, slot: string, title: string, xp: number, custom = 0): string {
  const id = `TASK${String(++seq).padStart(22, "0")}`;
  db.prepare(
    "INSERT INTO plan_tasks (id, plan_id, user_id, date, slot, position, title, minutes, xp, kind, custom, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 5, ?, 'do', ?, ?, ?)",
  ).run(id, planId, userId, date, slot, seq, title, xp, custom, now, now);
  return id;
}
/** A completion row as the tick route writes it, and (when paid) its task XP event. */
function mark(db: any, userId: string, taskId: string, date: string, status: "done" | "skipped" | "removed", paid: number | null) {
  const id = `TC${String(++seq).padStart(24, "0")}`;
  db.prepare("INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    id,
    taskId,
    userId,
    date,
    status,
    status === "done" ? now : null,
    now,
    now,
  );
  if (paid !== null) db.prepare("INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at) VALUES (?, ?, ?, 'task', ?, ?, ?)").run(`XP${String(++seq).padStart(24, "0")}`, userId, paid, id, now, now);
}

const flat = (slots: any) => [...slots.morning, ...slots.afternoon, ...slots.evening];

// ---------------------------------------------------------------- pure helpers

test("K: dayStatus: past days are the record, today is live, future days are only planned", () => {
  assert.equal(m.dayStatus("done", "past"), "done");
  assert.equal(m.dayStatus("skipped", "past"), "skipped");
  assert.equal(m.dayStatus(null, "past"), "missed");
  assert.equal(m.dayStatus("removed", "past"), "missed", "ticked then unticked: not done");
  assert.equal(m.dayStatus(null, "today"), "todo");
  assert.equal(m.dayStatus("done", "today"), "done");
  assert.equal(m.dayStatus("done", "future"), "planned");
  assert.equal(m.dayStatus(null, "future"), "planned");
  assert.equal(m.whenOf("2026-09-25", "2026-09-26"), "past");
  assert.equal(m.whenOf("2026-09-26", "2026-09-26"), "today");
  assert.equal(m.whenOf("2026-09-27", "2026-09-26"), "future");
});

test("K: summarize counts one day: done over tasks (%), XP planned and XP earned", () => {
  const s = m.summarize([
    { status: "done", xp: 15, xp_earned: 15 },
    { status: "done", xp: 40, xp_earned: 40 },
    { status: "done", xp: 30, xp_earned: 0 },
    { status: "skipped", xp: 25, xp_earned: 0 },
    { status: "missed", xp: 25, xp_earned: 0 },
    { status: "missed", xp: 20, xp_earned: 0 },
  ]);
  assert.deepEqual(s, { tasks: 6, done: 3, skipped: 1, missed: 2, xp_planned: 155, xp_earned: 55, done_pct: 50 });
  assert.deepEqual(m.summarize([]), { tasks: 0, done: 0, skipped: 0, missed: 0, xp_planned: 0, xp_earned: 0, done_pct: 0 });
  assert.equal(m.earned("done", 20), 20);
  assert.equal(m.earned("done", null), 0, "a capped user-made task is done with 0");
  assert.equal(m.earned("missed", 20), 0, "unticked later: the event stays, the day shows 0");
});

test("K: the range is whole weeks: 52 back, 4 ahead; joinedOn is the local day", () => {
  assert.deepEqual(m.DAY_RANGE, { weeksBack: 52, weeksAhead: 4 });
  const r = m.dayRange("2026-09-26"); // a Saturday; its Monday is 21 Sep
  assert.equal(r.from, m.addDays("2026-09-21", -364));
  assert.equal(r.to, "2026-10-25", "the Sunday four weeks after this week");
  assert.equal(m.mondayOf(r.from), r.from);
  assert.equal(m.joinedOn("2026-09-26T03:00:00.000Z", "America/Los_Angeles"), "2026-09-25");
  assert.equal(m.joinedOn("2026-09-26T03:00:00.000Z", "UTC"), "2026-09-26");
  assert.equal(m.joinedOn(null, "UTC"), null);
});

// ---------------------------------------------------------------- the route

test("K: GET /api/plan/day: past day = the record (done, skipped, missed, XP earned); summary and week agree", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(env, db, "cal-a@example.test");
  const today = m.localDate("UTC");
  const yesterday = m.addDays(today, -1);
  db.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(`${m.addDays(today, -10)}T09:00:00.000Z`, a.id);
  const plan = addPlan(db, a.id, m.mondayOf(yesterday));
  const t1 = addTask(db, a.id, plan, yesterday, "morning", "Wake at the Same Time", 15);
  const t2 = addTask(db, a.id, plan, yesterday, "morning", "Home Workout", 40);
  const t3 = addTask(db, a.id, plan, yesterday, "afternoon", "Ask One Question", 25);
  const t4 = addTask(db, a.id, plan, yesterday, "afternoon", "Casual Conversation", 30);
  const t5 = addTask(db, a.id, plan, yesterday, "evening", "My own task", 20, 1);
  const t6 = addTask(db, a.id, plan, yesterday, "evening", "Evening Review", 20);
  mark(db, a.id, t1, yesterday, "done", 15);
  mark(db, a.id, t2, yesterday, "done", 40);
  mark(db, a.id, t3, yesterday, "skipped", null);
  mark(db, a.id, t5, yesterday, "done", null); // a sixth user-made task that day: done, 0 XP (8.33)
  mark(db, a.id, t6, yesterday, "removed", 20); // ticked, then unticked: the event stays

  const r = await req(env, "GET", `/api/plan/day?date=${yesterday}`, { token: a.token });
  assert.equal(r.status, 200, r.text);
  const j = r.json;
  assert.equal(j.date, yesterday);
  assert.equal(j.today, today);
  assert.equal(j.when, "past");
  assert.equal(j.before_joined, false);
  assert.equal(j.joined_on, m.addDays(today, -10));
  assert.equal(j.week_start, m.mondayOf(yesterday));
  assert.equal(j.plan.id, plan);
  const byId = new Map(flat(j.slots).map((t: any) => [t.id, t]));
  assert.deepEqual(
    [t1, t2, t3, t4, t5, t6].map((id) => [byId.get(id)?.status, byId.get(id)?.xp_earned]),
    [["done", 15], ["done", 40], ["skipped", 0], ["missed", 0], ["done", 0], ["missed", 0]],
  );
  assert.deepEqual(j.slots.morning.map((t: any) => t.id), [t1, t2], "grouped Morning, Afternoon, Evening");
  assert.deepEqual(j.summary, { tasks: 6, done: 3, skipped: 1, missed: 2, xp_planned: 150, xp_earned: 55, done_pct: 50 });
  const wd = j.week.find((d: any) => d.date === yesterday);
  assert.equal(j.week.length, 7);
  assert.equal(j.week[0].date, j.week_start);
  assert.deepEqual({ ...wd, date: undefined, when: undefined, before_joined: undefined }, { ...j.summary, date: undefined, when: undefined, before_joined: undefined });
  assert.equal(wd.when, "past");
});

test("K: today is live, a future day is planned only, a week with no plan says so; nothing is written", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(env, db, "cal-b@example.test");
  const today = m.localDate("UTC");
  const tomorrow = m.addDays(today, 1);
  // GET /api/plan/today makes this week's plan (the program plan, no model).
  const pt = await req(env, "GET", "/api/plan/today", { token: a.token });
  assert.equal(pt.status, 200, pt.text);
  assert.equal(pt.json.joined_on, today, "plan/today carries the join day");
  assert.ok(pt.json.week.every((d: any) => typeof d.tasks === "number" && typeof d.done === "number" && typeof d.done_pct === "number"), "plan/today week entries carry tasks and done");
  const todays = flat(pt.json.slots);
  assert.ok(todays.length >= 3);
  assert.equal(pt.json.week.find((d: any) => d.date === today).tasks, todays.length);

  const tick = await req(env, "POST", `/api/tasks/${todays[0].id}/complete`, { token: a.token, body: {} });
  assert.equal(tick.status, 200, tick.text);
  const d0 = await req(env, "GET", "/api/plan/day", { token: a.token });
  assert.equal(d0.status, 200, d0.text);
  assert.equal(d0.json.date, today, "no date = today");
  assert.equal(d0.json.when, "today");
  const mine = flat(d0.json.slots);
  assert.equal(mine.find((t: any) => t.id === todays[0].id).status, "done");
  assert.equal(mine.find((t: any) => t.id === todays[0].id).xp_earned, todays[0].xp);
  assert.ok(mine.filter((t: any) => t.id !== todays[0].id).every((t: any) => t.status === "todo"), "today's open tasks are todo, not missed");
  assert.equal(d0.json.summary.missed, 0);
  assert.equal(d0.json.summary.done, 1);

  if (m.mondayOf(tomorrow) === m.mondayOf(today)) {
    const f = await req(env, "GET", `/api/plan/day?date=${tomorrow}`, { token: a.token });
    assert.equal(f.status, 200, f.text);
    assert.equal(f.json.when, "future");
    assert.ok(flat(f.json.slots).length >= 3, "the week's plan already has tomorrow's tasks");
    assert.ok(flat(f.json.slots).every((t: any) => t.status === "planned" && t.xp_earned === 0));
    assert.equal(f.json.summary.done, 0);
  }

  const plansBefore = (db.prepare("SELECT COUNT(*) AS n FROM plans").get() as any).n;
  const tasksBefore = (db.prepare("SELECT COUNT(*) AS n FROM plan_tasks").get() as any).n;
  const nextMonday = m.addDays(m.mondayOf(today), 7);
  const n = await req(env, "GET", `/api/plan/day?date=${m.addDays(nextMonday, 2)}`, { token: a.token });
  assert.equal(n.status, 200, n.text);
  assert.equal(n.json.plan, null, "next week has no plan yet");
  assert.equal(n.json.when, "future");
  assert.equal(flat(n.json.slots).length, 0);
  assert.ok(n.json.week.every((d: any) => d.when === "future" && d.tasks === 0));
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM plans").get() as any).n, plansBefore, "read only: no plan made");
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM plan_tasks").get() as any).n, tasksBefore, "read only: no task made");

  // Before the account was made.
  const b = await req(env, "GET", `/api/plan/day?date=${m.addDays(today, -1)}`, { token: a.token });
  assert.equal(b.status, 200, b.text);
  assert.equal(b.json.before_joined, true);
  assert.equal(b.json.when, "past");
  assert.equal(b.json.week.find((d: any) => d.date === m.addDays(today, -1)).before_joined, true);
  // Release 4: on a Monday, yesterday's week ends before today, so today is not in it.
  const todayRow = b.json.week.find((d: any) => d.date === today);
  if (todayRow) assert.equal(todayRow.before_joined, false);
});

test("K: GET /api/plan/day: a bad date or one out of range → 400; no session → 401; no 18+ → 403", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(env, db, "cal-c@example.test");
  const today = m.localDate("UTC");
  const r0 = m.dayRange(today);
  for (const bad of ["2026-13-01", "2026-02-30", "yesterday", "20260921", ""]) {
    const r = await req(env, "GET", `/api/plan/day?date=${encodeURIComponent(bad)}`, { token: a.token });
    assert.equal(r.status, 400, `${bad}: ${r.text}`);
    assert.equal(r.json.error.code, "validation_failed");
  }
  for (const out of [m.addDays(r0.to, 1), m.addDays(r0.from, -1), "1999-01-01", "2099-01-01"]) {
    const r = await req(env, "GET", `/api/plan/day?date=${out}`, { token: a.token });
    assert.equal(r.status, 400, `${out}: ${r.text}`);
    assert.equal(r.json.error.code, "validation_failed");
    assert.match(r.json.error.message, /year back to four weeks ahead/);
  }
  for (const edge of [r0.from, r0.to]) assert.equal((await req(env, "GET", `/api/plan/day?date=${edge}`, { token: a.token })).status, 200, edge);
  assert.equal((await req(env, "GET", `/api/plan/day?date=${today}`)).status, 401);
  const young = await signUp(env, db, "cal-d@example.test", { age: false });
  const r = await req(env, "GET", `/api/plan/day?date=${today}`, { token: young.token });
  assert.equal(r.status, 403);
  assert.equal(r.json.error.code, "age_required");
});

test("K: GET /api/plan/day returns the user's own data only: another user's tasks never come back", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(env, db, "cal-e@example.test");
  const b = await signUp(env, db, "cal-f@example.test");
  const yesterday = m.addDays(m.localDate("UTC"), -1);
  const planB = addPlan(db, b.id, m.mondayOf(yesterday));
  const tb = addTask(db, b.id, planB, yesterday, "morning", "B's secret task", 20);
  mark(db, b.id, tb, yesterday, "done", 20);
  const ra = await req(env, "GET", `/api/plan/day?date=${yesterday}`, { token: a.token });
  assert.equal(ra.status, 200, ra.text);
  assert.equal(flat(ra.json.slots).length, 0);
  assert.equal(ra.json.plan, null, "B's plan is not A's");
  assert.ok(!ra.text.includes("secret") && !ra.text.includes(tb), "no trace of B's task");
  assert.ok(ra.json.week.every((d: any) => d.tasks === 0 && d.xp_earned === 0));
  const rb = await req(env, "GET", `/api/plan/day?date=${yesterday}`, { token: b.token });
  assert.equal(flat(rb.json.slots)[0]?.id, tb, "B sees B's own task");
  // A cannot tick B's task either (404, as before).
  assert.equal((await req(env, "POST", `/api/tasks/${tb}/complete`, { token: a.token, body: {} })).status, 404);
});

test("K: tick, untick and skip work on the task's own day only; other days → 400 with a plain message", async () => {
  const { d1, db } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const a = await signUp(env, db, "cal-g@example.test");
  const today = m.localDate("UTC");
  const plan = addPlan(db, a.id, m.mondayOf(m.addDays(today, -1)));
  const planNext = m.mondayOf(m.addDays(today, 1)) === m.mondayOf(m.addDays(today, -1)) ? plan : addPlan(db, a.id, m.mondayOf(m.addDays(today, 1)));
  const past = addTask(db, a.id, plan, m.addDays(today, -1), "morning", "Yesterday's task", 20);
  const future = addTask(db, a.id, planNext, m.addDays(today, 1), "morning", "Tomorrow's task", 20);
  const xpBefore = (db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM xp_events WHERE user_id = ?").get(a.id) as any).n;
  for (const [id, words] of [
    [past, /That day is over/],
    [future, /has not come yet/],
  ] as const) {
    for (const action of ["complete", "uncomplete", "skip"]) {
      const r = await req(env, "POST", `/api/tasks/${id}/${action}`, { token: a.token, body: action === "complete" ? {} : undefined });
      assert.equal(r.status, 400, `${action}: ${r.text}`);
      assert.equal(r.json.error.code, "validation_failed");
      assert.match(r.json.error.message, words);
    }
  }
  const br = await req(env, "POST", "/api/breathing/sessions", { token: a.token, body: { pattern: "box", minutes: 1, plan_task_id: past } });
  assert.equal(br.status, 400, `breathing with yesterday's task: ${br.text}`);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM task_completions WHERE user_id = ?").get(a.id) as any).n, 0, "nothing was saved");
  assert.equal((db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM xp_events WHERE user_id = ?").get(a.id) as any).n, xpBefore, "no XP paid");
  // Today still ticks, unticks and skips.
  const planToday = m.mondayOf(today) === m.mondayOf(m.addDays(today, -1)) ? plan : planNext;
  const t = { id: addTask(db, a.id, planToday, today, "morning", "Today's task", 20) };
  assert.equal((await req(env, "POST", `/api/tasks/${t.id}/complete`, { token: a.token, body: {} })).status, 200);
  assert.equal((await req(env, "POST", `/api/tasks/${t.id}/uncomplete`, { token: a.token })).status, 200);
  assert.equal((await req(env, "POST", `/api/tasks/${t.id}/skip`, { token: a.token })).status, 200);
});
