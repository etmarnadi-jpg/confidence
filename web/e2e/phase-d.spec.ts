// Phase D check (FULL-BUILD-SPEC §4 Phase D), the fast part, against the TEST Worker.
// One new user (@test.invalid, TEST-OPEN) through the Phase C flow, then:
// 1. Workout: on /app/train a routine with a bodyweight exercise (Push-Up) and a time
//    exercise (Plank) is built in the routine sheet with the picker (chunks of 40), then
//    started; Push-Up has Set | Reps | Done (no weight column), Plank Set | Sec | Done
//    (§8.18). One set of each is logged and the workout finished: the finish answer has
//    xp_breakdown.workout 40, and the XP line on Today rises by its xp_awarded.
// 2. Break: a focus session ended by a break (10 push-ups) shows the BREAK countdown
//    and "+10 XP."; /app/focus lists it as "Break" with "+10"; the API says result
//    "break", xp 10.
// 3. Breathing from a task: a breathing task on Today opens /app/breathe?task=<id>; one
//    minute of box breathing posts plan_task_id and the task is done.
// 4. Train extras: bodyweight logged in the user's unit, a progress photo resized and
//    uploaded, compared and deleted.
// 5. Screenshots into web/shots/phase-d: Train, live workout, Focus, focus live
//    (running, break), Breathing at the seven widths; the picker, finish and break
//    sheets at 390 and 1440; the six ?state= views of Train and Focus at 390 and 1440.
//    Fails on sideways scroll, console output or a request to another origin.
// The user is deleted at the end.
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deleteUser, email } from "./flow.ts";
import { newUser, shot, size, STATES, watch, WIDTHS, xpOnToday } from "./watch.ts";
import { startedAgo } from "./d1.ts";

const OUT = "shots/phase-d";
const PHOTO = fileURLToPath(new URL("../../test/fixtures/physique-1.jpg", import.meta.url));

test("Phase D: workout, break, breathing from a task, Train extras, screenshots", async ({ browser, baseURL }) => {
  test.setTimeout(25 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const { ctx, page } = await newUser(browser, "Theo", "d", email);
  watch(page, origin, problems);
  const dlg = page.getByRole("dialog");
  try {
    // ------------------------------------------------------------ 1. workout
    const xp0 = await xpOnToday(page);
    await page.goto("/app/train");
    await expect(page.getByRole("heading", { name: "Train", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "New routine" }).click();
    await dlg.locator("#rt-name").fill("Core and push");
    await dlg.getByRole("button", { name: "Add exercise" }).click();
    await expect(dlg.getByRole("heading", { name: "Add exercise" })).toBeVisible();
    // Chunks of 40: 40 rows first, 80 after scrolling to the end of the list.
    await expect(dlg.locator("tbody tr")).toHaveCount(40);
    await shot(page, OUT, "sheet-picker-390", problems);
    await dlg.locator("tbody tr").last().scrollIntoViewIfNeeded();
    await expect(dlg.locator("tbody tr")).toHaveCount(80);
    await dlg.locator("#pk-q").fill("push-up");
    await dlg.getByRole("row", { name: "Add Push-Up", exact: true }).click();
    await dlg.getByRole("button", { name: "Add exercise" }).click();
    await dlg.locator("#pk-q").fill("plank");
    await dlg.getByRole("row", { name: "Add Plank", exact: true }).click();
    await expect(dlg.getByRole("heading", { name: "New routine" })).toBeVisible();
    const saved = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/routines" && r.request().method() === "POST");
    await dlg.getByRole("button", { name: "Save routine" }).click();
    const routine = (await (await saved).json()).routine;
    expect(routine.exercises.map((x: { exercise_key: string }) => x.exercise_key)).toEqual(["push_up", "plank"]);
    await expect(dlg).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Start Core and push" })).toBeVisible();

    await page.getByRole("link", { name: "Start Core and push" }).click();
    await page.waitForURL(/\/app\/train\/live\?workout=/);
    const push = page.getByRole("region", { name: "Push-Up" });
    const plank = page.getByRole("region", { name: "Plank" });
    await expect(push.locator("th")).toHaveText(["Set", "Reps", "Done"]);
    await expect(plank.locator("th")).toHaveText(["Set", "Sec", "Done"]);
    const set1 = page.waitForResponse((r) => /\/api\/workouts\/[^/]+\/sets$/.test(new URL(r.url()).pathname));
    await push.getByRole("checkbox", { name: "Push-Up, set 1 done" }).click();
    const b1 = (await set1).request().postDataJSON();
    expect(b1).toEqual({ exercise_key: "push_up", set_number: 1, reps: 10 });
    await expect(page.locator(".wo-top .tm")).toBeVisible(); // the rest timer
    await plank.getByLabel("Plank, set 1: seconds").fill("45");
    const set2 = page.waitForResponse((r) => /\/api\/workouts\/[^/]+\/sets$/.test(new URL(r.url()).pathname));
    await plank.getByRole("checkbox", { name: "Plank, set 1 done" }).click();
    expect((await set2).request().postDataJSON()).toEqual({ exercise_key: "plank", set_number: 1, reps: 0, seconds: 45 });
    await shot(page, OUT, "workout-live-rest-390", problems);
    await page.getByRole("button", { name: "Finish workout" }).click();
    await expect(dlg.getByRole("heading", { name: "Finish workout" })).toBeVisible();
    // 8.33 on the sheet (24 Sep follow-up): under 5 minutes the XP reads 0 with the reason.
    await expect(dlg.getByText("Workouts under 5 minutes earn no XP.")).toBeVisible();
    await expect(dlg.getByText("+40")).toHaveCount(0);
    await shot(page, OUT, "sheet-finish-under5-390", problems);
    await dlg.getByRole("button", { name: "Close" }).click();
    // Fix round (8.33): a workout pays 40 XP only after 5 minutes: its start moves back 6 (TEST D1),
    // and the page is loaded again so the sheet sees the new start.
    startedAgo("workouts", new URL(page.url()).searchParams.get("workout") ?? "", 360);
    await page.reload();
    await expect(push.getByRole("checkbox", { name: "Push-Up, set 1 done" })).toBeChecked({ timeout: 60_000 });
    await page.getByRole("button", { name: "Finish workout" }).click();
    await expect(dlg.getByRole("heading", { name: "Finish workout" })).toBeVisible();
    await expect(dlg.getByText("+40")).toBeVisible();
    await expect(dlg.getByText("Workouts under 5 minutes earn no XP.")).toHaveCount(0);
    await shot(page, OUT, "sheet-finish-390", problems);
    await size(page, 1440);
    await shot(page, OUT, "sheet-finish-1440", problems);
    await size(page, 390);
    const fin = page.waitForResponse((r) => /\/api\/workouts\/[^/]+\/finish$/.test(new URL(r.url()).pathname));
    await dlg.getByRole("button", { name: "Save workout" }).click();
    const finish = await (await fin).json();
    expect(finish.xp_breakdown.workout).toBe(40);
    await page.waitForURL(/\/app\/train$/);
    await expect(page.locator(".tr-top .note")).toHaveText(`Workout saved. +${finish.xp_awarded.toLocaleString("en-US")} XP.`);
    const xp1 = await xpOnToday(page);
    expect(xp1 - xp0).toBe(finish.xp_awarded);
    console.log(`workout: xp_breakdown.workout ${finish.xp_breakdown.workout}, xp_awarded ${finish.xp_awarded}, Today XP ${xp0} → ${xp1}`);

    // ------------------------------------------------------------ 2. focus break
    await page.goto("/app/focus");
    const started = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/focus/sessions" && r.request().method() === "POST");
    await page.locator(".fc-top").getByRole("link", { name: "Start session" }).click();
    await page.waitForURL(/\/app\/focus\/live/);
    const focusId: string = (await (await started).json()).session.id;
    await expect(page.getByRole("button", { name: "Take a break" })).toBeVisible();
    await page.getByRole("button", { name: "Take a break" }).click();
    await expect(dlg.getByRole("heading", { name: "Take a break" })).toBeVisible();
    await shot(page, OUT, "sheet-break-390", problems);
    await size(page, 1440);
    await shot(page, OUT, "sheet-break-1440", problems);
    await size(page, 390);
    await dlg.getByRole("radio", { name: /10 push-ups/ }).click();
    await expect(page.getByRole("heading", { name: "10 push-ups" })).toBeVisible();
    await shot(page, OUT, "focus-live-pushups-390", problems);
    // Fix round (8.33): a break pays 10 XP only after 5 minutes of focus: the start moves back 6 (TEST D1).
    startedAgo("focus_sessions", focusId, 360);
    const brk = page.waitForResponse((r) => /\/api\/focus\/sessions\/[^/]+\/breaks$/.test(new URL(r.url()).pathname));
    await page.getByRole("button", { name: "Mark done" }).click();
    const br = await brk;
    expect(br.status()).toBe(201);
    expect((await br.json()).xp_awarded).toBeGreaterThanOrEqual(10);
    await expect(page.locator(".tm .mono")).toHaveText("Break");
    await expect(page.locator(".tm-n")).toHaveText(/^1[45]:\d\d$/);
    await expect(page.locator(".fl-tile .note")).toHaveText("+10 XP.");
    for (const w of WIDTHS) {
      await size(page, w);
      await shot(page, OUT, `focus-live-break-${w}`, problems);
    }
    await size(page, 390);
    await page.goto("/app/focus");
    const row = page.locator('section[aria-labelledby="past-h"] tbody tr').first();
    await expect(row).toContainText("Break");
    await expect(row).toContainText("+10");
    const sessions = await (await ctx.request.get("/api/focus/sessions")).json();
    expect(sessions.items[0]).toMatchObject({ result: "break", xp_awarded: 10 });

    // ------------------------------------------------------------ 3. breathing from a task
    const plan = await (await ctx.request.get("/api/plan/today")).json();
    const add = await ctx.request.post("/api/tasks", { data: { title: "Box breathing", minutes: 1, slot: "evening", xp: 15, date: plan.date, recurrence: "none", kind: "breathing" } });
    expect(add.status()).toBe(201);
    const taskId: string = (await add.json()).task.id;
    await page.goto("/app");
    await page.locator(".td-plan button.tt", { hasText: "Box breathing" }).click();
    await page.waitForURL(new RegExp(`/app/breathe\\?task=${taskId}$`));
    await expect(page.getByRole("radio", { name: "Box" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("radio", { name: "1 min" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".bt-round .mono")).toHaveText("Round 1 of 4");
    for (const w of WIDTHS) {
      await size(page, w);
      await shot(page, OUT, `breathe-${w}`, problems);
    }
    await size(page, 390);
    const breath = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/breathing/sessions" && r.request().method() === "POST", { timeout: 120_000 });
    await page.getByRole("button", { name: "Begin" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await page.waitForTimeout(6000);
    await shot(page, OUT, "breathe-running-390", problems);
    const bres = await breath;
    expect(bres.status()).toBe(201);
    expect(bres.request().postDataJSON()).toEqual({ pattern: "box", minutes: 1, plan_task_id: taskId });
    const bj = await bres.json();
    expect(bj.task).toMatchObject({ id: taskId, status: "done" });
    await expect(page.locator(".bt-act .note")).toContainText("Box breathing is ticked.");
    const plan2 = await (await ctx.request.get("/api/plan/today")).json();
    const t2 = ["morning", "afternoon", "evening"].flatMap((s) => plan2.slots[s] ?? []).find((t: { id: string }) => t.id === taskId);
    expect(t2.status).toBe("done");
    await page.goto("/app");
    await expect(page.locator(".td-plan tr.done", { hasText: "Box breathing" })).toBeVisible();

    // ------------------------------------------------------------ 4. Train extras
    await page.goto("/app/train");
    const units = (await (await ctx.request.get("/api/profile")).json()).profile.units as string;
    await page.getByRole("button", { name: "Log weight" }).click();
    await page.locator("#bw-in").fill(units === "imperial" ? "172" : "78.2");
    const bw = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/bodyweight" && r.request().method() === "POST");
    await dlg.getByRole("button", { name: "Save" }).click();
    const bwBody = (await bw).request().postDataJSON();
    expect(bwBody.weight_kg).toBeCloseTo(units === "imperial" ? 172 * 0.45359237 : 78.2, 2);
    await expect(dlg).toHaveCount(0);
    await expect(page.locator(".tr-bw tbody tr").first()).toContainText(units === "imperial" ? "172" : "78.2");
    await page.getByRole("button", { name: "Add photo" }).click();
    await page.locator("#pp-file").setInputFiles(PHOTO);
    const up = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/progress-photos" && r.request().method() === "POST");
    await dlg.getByRole("button", { name: "Save photo" }).click();
    const upRes = await up;
    expect(upRes.status()).toBe(201);
    const sent = upRes.request().postDataJSON();
    expect(sent.kind).toBe("physique");
    expect(Buffer.from(sent.image, "base64").subarray(0, 3).toString("hex")).toBe("ffd8ff"); // JPEG
    await expect(page.locator(".pc img")).toHaveCount(1);
    await expect(page.locator(".pc img")).toHaveJSProperty("complete", true);
    await page.getByRole("button", { name: "Add photo" }).click();
    await page.locator("#pp-file").setInputFiles(fileURLToPath(new URL("../../test/fixtures/physique-2.jpg", import.meta.url)));
    await dlg.getByRole("radio", { name: /Posture/ }).click();
    await dlg.getByRole("button", { name: "Save photo" }).click();
    await expect(page.locator(".pc img")).toHaveCount(2);
    for (const w of WIDTHS) {
      await size(page, w);
      await page.goto("/app/train");
      await expect(page.getByRole("heading", { name: "Train", level: 1 })).toBeVisible();
      await expect(page.locator(".pc img").first()).toBeVisible();
      await shot(page, OUT, `train-${w}`, problems);
    }
    await size(page, 390);
    await page.locator(".pc").first().getByRole("button", { name: "Delete" }).click();
    await dlg.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator(".pc img")).toHaveCount(1);
    const photos = await (await ctx.request.get("/api/progress-photos")).json();
    expect(photos.items.length).toBe(1);

    // ------------------------------------------------------------ 5. screens
    // The live workout (an empty session, then deleted) at every width.
    await page.goto("/app/train");
    await page.locator(".tr-top").getByRole("link", { name: "Empty session" }).click();
    await page.waitForURL(/\/app\/train\/live\?workout=/);
    await page.getByRole("button", { name: "Add exercise" }).click();
    await dlg.locator("#pk-q").fill("bench");
    await size(page, 1440);
    await shot(page, OUT, "sheet-picker-1440", problems);
    await size(page, 390);
    await dlg.getByRole("row", { name: "Add Barbell Bench Press", exact: true }).click();
    await expect(page.getByRole("region", { name: "Barbell Bench Press" }).locator("th")).toHaveText(["Set", units === "imperial" ? "LB" : "KG", "Reps", "Done"]);
    for (const w of WIDTHS) {
      await size(page, w);
      await shot(page, OUT, `workout-live-${w}`, problems);
    }
    await size(page, 390);
    await page.getByRole("button", { name: "Finish workout" }).click();
    await dlg.getByRole("button", { name: "Delete workout" }).click();
    const delW = page.waitForResponse((r) => /\/api\/workouts\/[^/]+$/.test(new URL(r.url()).pathname) && r.request().method() === "DELETE");
    await dlg.getByRole("button", { name: "Delete" }).click();
    expect((await delW).status()).toBe(200);
    await page.waitForURL(/\/app\/train$/);

    // Focus and a running focus session at every width (then ended with End).
    for (const w of WIDTHS) {
      await size(page, w);
      await page.goto("/app/focus");
      await expect(page.getByRole("heading", { name: "Focus", level: 1 })).toBeVisible();
      await shot(page, OUT, `focus-${w}`, problems);
    }
    await size(page, 390);
    await page.goto("/app/focus/live?length=25");
    await expect(page.getByRole("button", { name: "Take a break" })).toBeVisible();
    for (const w of WIDTHS) {
      await size(page, w);
      await shot(page, OUT, `focus-live-running-${w}`, problems);
    }
    await size(page, 390);
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("heading", { name: "Session ended early" })).toBeVisible();
    await shot(page, OUT, "focus-live-ended-390", problems);
    // The Setup sheets (§8.27): daily goal 6 → 7, saved.
    await page.goto("/app/focus");
    await page.getByRole("row", { name: /Daily goal set/ }).click();
    await dlg.getByRole("button", { name: "Exercises a day: more" }).click();
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("row", { name: /Daily goal set/ })).toContainText("7 a day");
    expect((await (await ctx.request.get("/api/focus/settings")).json()).settings.daily_goal).toBe(7);

    // 00:00 without waiting 25 minutes: a page with a fake clock runs a session to its end.
    // The heartbeat timer (every 30 s from the start) fires at 25:00 too, the same moment as
    // finish: no request may reach the API after the session has ended (no 409), and
    // finish is sent once.
    {
      const fast = await ctx.newPage();
      watch(fast, origin, problems);
      const sent: string[] = [];
      // Real (Node) times: when each focus request left and when its answer came back.
      const open = new Set<unknown>();
      let openAtFinish = -1;
      fast.on("request", (r) => {
        const p = new URL(r.url()).pathname;
        if (!p.startsWith("/api/focus/sessions")) return;
        const name = `${r.method()} ${p.replace(/\/sessions\/[^/]+/, "/sessions/:id")}`;
        if (name.endsWith("/finish")) openAtFinish = open.size;
        sent.push(name);
        open.add(r);
      });
      fast.on("requestfinished", (r) => open.delete(r));
      fast.on("requestfailed", (r) => open.delete(r));
      await fast.clock.install();
      await fast.goto("/app/focus/live?length=25");
      await expect(fast.getByRole("button", { name: "Take a break" })).toBeVisible();
      const fin = fast.waitForResponse((r) => /\/api\/focus\/sessions\/[^/]+\/finish$/.test(new URL(r.url()).pathname));
      await fast.clock.runFor(1500_000);
      expect((await fin).status()).toBe(200);
      await expect(fast.getByRole("heading", { name: /Session (done|ended early)/ })).toBeVisible();
      await fast.clock.runFor(120_000);
      await fast.waitForTimeout(3000);
      const at = sent.indexOf("POST /api/focus/sessions/:id/finish");
      console.log(`fake-clock session: ${sent.filter((x) => x.endsWith("heartbeat")).length} heartbeats, finish at request ${at + 1} of ${sent.length}, focus requests still open when finish left: ${openAtFinish}`);
      expect(sent.filter((x) => x.endsWith("/finish")).length).toBe(1);
      expect(sent.slice(at + 1)).toEqual([]);
      // Finish goes out only after every earlier focus request has its answer (no racing beat).
      expect(openAtFinish).toBe(0);
      await fast.close();
    }

    // The six states of Train and Focus.
    for (const w of [390, 1440]) {
      await size(page, w);
      for (const s of STATES) {
        await page.goto(`/app/train?state=${s}`);
        await shot(page, OUT, `train-state-${s}-${w}`, problems);
        await page.goto(`/app/focus?state=${s}`);
        await shot(page, OUT, `focus-state-${s}-${w}`, problems);
      }
    }
  } finally {
    const st = await deleteUser(ctx).catch(() => 0);
    await ctx.close();
    expect(st).toBe(200);
  }
  expect(problems).toEqual([]);
});
