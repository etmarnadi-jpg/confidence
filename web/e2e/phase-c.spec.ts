// Phase C check (FULL-BUILD-SPEC §4 Phase C), end to end against the TEST Worker:
// 1. A new email walks quiz → result → account; e2e/code.ts catches the page's own
//    sign-in code (the answers ride on it; Part A replaced the link). The code is typed
//    on the code screen, the page goes to /?signed_in=1, and the next GET /api/auth/me
//    carries the sid cookie.
//    "Save the plan" runs; the page lands on /app with the Spark's plan and a username.
// 2. Frozen day, through the browser context's own request API (same cookie): a task
//    dated today − 2 is added; ticking it is refused (calendar K: own day only, 400), so
//    its completion and the streak alive through that day are written in the TEST D1;
//    then POST /api/streak/freeze answers 200, and
//    /app/ranks shows yesterday as a frozen day (§8.23). This runs BEFORE any task of
//    today is ticked: a freeze covers yesterday only when the last active day is
//    today − 2 (a tick today would make it "nothing to freeze").
// 3. Ticking a task on /app moves the summary strip, today's week bar and the XP line.
// 4. The same flow with a second new email up to the code; then a second, fresh browser
//    context (no local storage) signs in with that email on /signin (a new code, which
//    keeps the answers the first code carried): the server-side answers path. The 18+
//    tick is local, so that browser shows /age first, then lands on /app.
// Every user made here is deleted at the end (DELETE /api/account).
import { expect, test, type BrowserContext } from "@playwright/test";
import { pageCode } from "./code.ts";
import { testD1 } from "./d1.ts";
import { addDays, dayLabel, deleteUser, email, enterCode, expectCodeInput, quizToCode } from "./flow.ts";

test("Phase C: quiz → code → /app, frozen day, tick, second browser", async ({ browser }) => {
  // Contexts to clean up; `user` marks the ones that end up signed in as a new user.
  const made: Array<{ ctx: BrowserContext; user: boolean }> = [];
  const ctxA = await browser.newContext();
  made.push({ ctx: ctxA, user: true });
  try {
    // ---------------------------------------------------------------- 1. new user A
    const page = await ctxA.newPage();
    const toA = email("a");
    const code = await quizToCode(page, "Sam", toA);
    const meReq = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/auth/me" && r.method() === "GET");
    await enterCode(page, "#acc-code", code);
    const req = await meReq;
    expect(new URL(req.frame().url()).search).toContain("signed_in=1");
    const headers = await req.allHeaders();
    expect(headers.cookie ?? "").toMatch(/(^|;\s*)sid=/);
    await page.waitForURL(/\/app$/, { timeout: 180_000 });
    await expect(page.locator(".td-plan table")).toBeVisible({ timeout: 60_000 });

    const me = await (await ctxA.request.get("/api/auth/me")).json();
    expect(me.onboarding.has_score).toBe(true);
    expect(me.profile.username).toMatch(/^sam_\d{4}$/);
    const plan = await (await ctxA.request.get("/api/plan/today")).json();
    expect(plan.source).toBe("model");
    expect(await page.evaluate(() => localStorage.getItem("pending_quiz"))).toBeNull();

    // ---------------------------------------------------------------- 2. frozen day
    const today: string = plan.date;
    const twoAgo = addDays(today, -2);
    const yesterday = addDays(today, -1);
    const add = await ctxA.request.post("/api/tasks", { data: { title: "Stretch for five minutes", minutes: 5, slot: "morning", xp: 10, date: twoAgo, recurrence: "none" } });
    expect(add.status()).toBe(201);
    const taskId: string = (await add.json()).task.id;
    const done = await ctxA.request.post(`/api/tasks/${taskId}/complete`, { data: {} });
    // Calendar K (26 Sep 2026): a task can be ticked only on its own day.
    expect(done.status()).toBe(400);
    expect((await done.json()).error.message).toMatch(/That day is over/);
    const uid = String(me.user.id).replace(/[^A-Z0-9]/g, "");
    const tid = taskId.replace(/[^A-Z0-9]/g, "");
    testD1(
      `INSERT INTO task_completions (id, plan_task_id, user_id, date, status, completed_at, created_at, updated_at) VALUES ('KCTC${uid.slice(0, 22)}', '${tid}', '${uid}', '${twoAgo}', 'done', '${twoAgo}T12:00:00Z', '${twoAgo}T12:00:00Z', '${twoAgo}T12:00:00Z'); ` +
        `INSERT INTO streaks (id, user_id, current, longest, last_active_date, freeze_available_week, freezes_used, created_at, updated_at) VALUES ('KCST${uid.slice(0, 22)}', '${uid}', 1, 1, '${twoAgo}', NULL, 0, '${twoAgo}T12:00:00Z', '${twoAgo}T12:00:00Z') ON CONFLICT(user_id) DO UPDATE SET current = 1, longest = 1, last_active_date = excluded.last_active_date`,
    );
    const fz = await ctxA.request.post("/api/streak/freeze");
    expect(fz.status()).toBe(200);
    expect((await fz.json()).frozen_date).toBe(yesterday);
    await page.goto("/app/ranks");
    if (yesterday.slice(0, 7) !== today.slice(0, 7)) await page.getByRole("button", { name: "Prev" }).click();
    const day = page.locator(`.cal-d[aria-label="${dayLabel(yesterday)}, frozen"]`);
    await expect(day).toBeVisible();
    await expect(day).toHaveClass(/\bfz\b/);

    // ---------------------------------------------------------------- 3. tick a task
    await page.goto("/app");
    await expect(page.locator(".td-plan table")).toBeVisible();
    const sum0 = await page.locator(".td-plan .sum").innerText();
    const bar = page.locator("svg.wb > rect.td");
    const h0 = (await bar.count()) ? Number(await bar.getAttribute("height")) : 0;
    const xp0 = await page.locator(".td-xp").innerText();
    await page.locator(".td-plan tr.tap:not(.done) td.cbx").first().click();
    await expect(page.locator(".td-plan .sum")).not.toHaveText(sum0);
    await expect(page.locator(".td-xp")).not.toHaveText(xp0);
    await expect(bar).toHaveCount(1);
    expect(Number(await bar.getAttribute("height"))).toBeGreaterThan(h0);

    // ---------------------------------------------------------------- 4. second browser
    const ctxC = await browser.newContext();
    made.push({ ctx: ctxC, user: false });
    const toB = email("b");
    await quizToCode(await ctxC.newPage(), "Maya", toB);
    const ctxB = await browser.newContext();
    made.push({ ctx: ctxB, user: true });
    const pageB = await ctxB.newPage();
    await pageB.goto("/signin");
    await pageB.locator("#si-email").fill(toB);
    const codeB = await pageCode(pageB, () => pageB.getByRole("button", { name: "Send my code" }).click());
    await expectCodeInput(pageB, "#si-code");
    await enterCode(pageB, "#si-code", codeB);
    await pageB.waitForURL(/\/(age|app)$/, { timeout: 60_000 });
    expect(await pageB.evaluate(() => localStorage.getItem("pending_quiz"))).toBeNull();
    if (pageB.url().endsWith("/age")) {
      await pageB.getByText("I am 18 or older.").click();
      await pageB.getByRole("button", { name: "Continue" }).click();
    }
    await pageB.waitForURL(/\/app$/, { timeout: 180_000 });
    await expect(pageB.locator(".td-plan table")).toBeVisible({ timeout: 60_000 });
    const meB = await (await ctxB.request.get("/api/auth/me")).json();
    expect(meB.onboarding.has_score).toBe(true);
    expect(meB.profile.username).toMatch(/^maya_\d{4}$/);
  } finally {
    const statuses: number[] = [];
    for (const m of made) {
      statuses.push(m.user ? await deleteUser(m.ctx).catch(() => 0) : 0);
      await m.ctx.close();
    }
    // Every new user is gone: DELETE /api/account answered 200 for each.
    expect(made.map((m, i) => (m.user ? statuses[i] : 200))).toEqual(made.map(() => 200));
  }
});
