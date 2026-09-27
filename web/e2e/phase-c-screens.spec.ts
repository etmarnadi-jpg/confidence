// Phase C screens against the TEST Worker (beside the Check in phase-c.spec.ts):
// - the task sheet on the live API: view, edit + save, move down, delete, add a
//   daily task and delete it "every time", a journal task marked done with text,
//   skip today; §8.30: add a quest and remove it, one "Make a new plan" (200 with a
//   plan, or the plan-change limit sentence); the badge filter on /app/ranks;
// - screenshots of every Phase C screen at the design spec §5 widths, the six
//   ?state= views of Today and Ranks and the four sheet modes at 390 and 1440, into
//   web/shots/phase-c/live, failing on sideways scroll, console output or a request
//   to another origin.
// The user it makes is deleted at the end.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { deleteUser, email, enterCode, quizToCode, reachApp } from "./flow.ts";

const OUT = "shots/phase-c/live";
const WIDTHS = [320, 360, 390, 768, 1024, 1440, 1920];
const STATES = ["loading", "empty", "error", "limit", "offline", "coach"];

type Plan = { date: string; slots: Record<string, Array<{ id: string; title: string; kind: string; status: string; position: number; slot: string }>> };

function watch(page: Page, origin: string, problems: string[]) {
  page.on("console", (m) => {
    // The one expected line: Chromium's own network log for the 401 of the signed-out
    // "am I signed in" probe on /start/account (FULL-BUILD-SPEC §1.4, §1.5).
    if (/\/start\/account$/.test(page.url()) && /status of 401/.test(m.text())) return;
    problems.push(`console ${m.type()}: ${m.text()} @ ${page.url()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
  });
}

async function shot(page: Page, name: string, problems: string[]) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (r.sw > r.iw) problems.push(`sideways scroll ${r.sw} > ${r.iw}: ${name}`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

async function plan(page: Page): Promise<Plan> {
  return (await page.request.get("/api/plan/today")).json() as Promise<Plan>;
}
const all = (p: Plan) => ["morning", "afternoon", "evening"].flatMap((s) => p.slots[s] ?? []);

test("Phase C screens: task sheet on the live API and screenshots", async ({ browser, baseURL }) => {
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const ctx = await browser.newContext();
  let signedIn = false;
  try {
    const page = await ctx.newPage();
    watch(page, origin, problems);
    const code = await quizToCode(page, "Leo", email("s"));
    await enterCode(page, "#acc-code", code);
    await reachApp(page);
    signedIn = true;
    await expect(page.locator(".td-plan table")).toBeVisible({ timeout: 60_000 });
    const dlg = page.getByRole("dialog");

    // View → edit: the first task of the first slot with two or more tasks.
    let p = await plan(page);
    // (A breathing task's title opens /app/breathe since Phase D, not the sheet.)
    // Release 3 check (27 Sep 2026): the model's plan does not always put a non-breathing task
    // first in a slot, so take the first non-breathing task that is not last in its slot.
    const sorted = (s: string) => [...(p.slots[s] ?? [])].sort((a, b) => a.position - b.position);
    let slot = "";
    let idx = -1;
    for (const s of ["morning", "afternoon", "evening"]) {
      const i = sorted(s).findIndex((t, j, arr) => j < arr.length - 1 && t.kind !== "breathing");
      if (i >= 0) { slot = s; idx = i; break; }
    }
    const shape = ["morning", "afternoon", "evening"].map((s) => `${s}: ${sorted(s).map((t) => t.kind).join(",")}`).join("; ");
    expect(idx, `a non-breathing task that can move down (${shape})`).toBeGreaterThanOrEqual(0);
    const first = sorted(slot)[idx]!;
    await page.locator(".td-plan button.tt", { hasText: first.title }).first().click();
    await expect(dlg.getByRole("heading", { name: first.title })).toBeVisible();
    await shot(page, "sheet-view-390", problems);
    await dlg.getByRole("button", { name: "Edit" }).click();
    if (idx === 0) await expect(dlg.getByRole("button", { name: "Move up" })).toBeDisabled();
    else await expect(dlg.getByRole("button", { name: "Move up" })).toBeEnabled();
    await shot(page, "sheet-edit-390", problems);
    await dlg.getByRole("button", { name: "Move down" }).click();
    await expect(dlg.getByRole("button", { name: "Move up" })).toBeEnabled();
    p = await plan(page);
    expect(sorted(slot)[idx + 1]!.id).toBe(first.id);
    await dlg.locator("#ts-title").fill("Renamed in the sheet");
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(dlg.getByRole("heading", { name: "Renamed in the sheet" })).toBeVisible();
    await expect(dlg.getByRole("button", { name: "Edit" })).toBeVisible();
    p = await plan(page);
    expect(all(p).find((t) => t.id === first.id)!.title).toBe("Renamed in the sheet");

    // Delete it (a once task: one "Delete").
    await dlg.getByRole("button", { name: "Edit" }).click();
    await dlg.getByRole("button", { name: "Delete" }).click();
    await expect(dlg.getByRole("heading", { name: "Delete this task" })).toBeVisible();
    await shot(page, "sheet-delete-390", problems);
    await dlg.getByRole("button", { name: "Delete" }).click();
    await expect(dlg).toHaveCount(0);
    p = await plan(page);
    expect(all(p).some((t) => t.id === first.id)).toBe(false);

    // Add a daily task, then delete it every time.
    await page.getByRole("button", { name: "Add a task" }).click();
    await expect(dlg.getByRole("heading", { name: "Add a task" })).toBeVisible();
    await dlg.locator("#ts-title").fill("Text one old friend");
    await dlg.getByRole("radio", { name: /Evening/ }).click();
    await dlg.getByRole("radio", { name: "25", exact: true }).click();
    await dlg.getByRole("radio", { name: /Every day/ }).click();
    await shot(page, "sheet-new-390", problems);
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page.locator(".td-plan button.tt", { hasText: "Text one old friend" })).toBeVisible();
    p = await plan(page);
    const added = all(p).find((t) => t.title === "Text one old friend")!;
    expect(added.slot).toBe("evening");
    await page.locator(".td-plan button.tt", { hasText: "Text one old friend" }).click();
    await dlg.getByRole("button", { name: "Edit" }).click();
    await dlg.getByRole("button", { name: "Delete" }).click();
    await expect(dlg.getByRole("button", { name: "This one" })).toBeVisible();
    await dlg.getByRole("button", { name: "Every time" }).click();
    await expect(dlg).toHaveCount(0);
    const week = await (await page.request.get("/api/plan/week")).json();
    const left = (week.days as Array<{ date: string; tasks: Array<{ title: string }> }>).filter((d) => d.date >= p.date).flatMap((d) => d.tasks).filter((t) => t.title === "Text one old friend");
    expect(left.length).toBe(0);

    // A journal task: text in the sheet, Mark done; the entry is saved.
    p = await plan(page);
    const journal = all(p).find((t) => t.kind === "journal" && t.status === "todo");
    if (journal) {
      await page.locator(".td-plan button.tt", { hasText: journal.title }).first().click();
      await dlg.locator("#ts-journal").fill("Said hello first to the barista.");
      await dlg.getByRole("button", { name: "Mark done" }).click();
      await expect(dlg).toHaveCount(0);
      const j = await (await page.request.get(`/api/journal?from=${p.date}&to=${p.date}`)).json();
      expect((j.items as Array<{ plan_task_id: string; body: string }>).find((i) => i.plan_task_id === journal.id)?.body).toBe("Said hello first to the barista.");
    } else problems.push("no open journal task in the plan to test");

    // Skip today.
    p = await plan(page);
    const open = all(p).find((t) => t.status === "todo" && t.kind !== "breathing")!;
    await page.locator(".td-plan button.tt", { hasText: open.title }).first().click();
    await dlg.getByRole("button", { name: "Skip today" }).click();
    await expect(dlg).toHaveCount(0);
    p = await plan(page);
    expect(all(p).find((t) => t.id === open.id)!.status).toBe("skipped");

    // §8.30 quests: add one (it appears in the table), then remove it (gone).
    await page.getByRole("button", { name: "Add a quest" }).click();
    await expect(dlg.getByRole("heading", { name: "Add a quest" })).toBeVisible();
    await dlg.locator("#qs-title").fill("Two long walks");
    await dlg.getByRole("radio", { name: /Workouts/ }).click();
    // 8.33 (fix round): the target is 3 to 100, so "less" is off at the default 3; one "more" → 4.
    await expect(dlg.getByRole("button", { name: "Target: less" })).toBeDisabled();
    await dlg.getByRole("button", { name: "Target: more" }).click();
    await shot(page, "sheet-quest-add-390", problems);
    await dlg.getByRole("button", { name: "Add quest" }).click();
    await expect(dlg).toHaveCount(0);
    const questRow = page.locator('section[aria-labelledby="quests-h"] tr.tap', { hasText: "Two long walks" });
    await expect(questRow).toBeVisible();
    const qs = await (await page.request.get("/api/quests")).json();
    const mine = (qs.items as Array<{ key: string; title: string; metric: string; target: number; custom: boolean }>).find((q) => q.title === "Two long walks");
    expect(mine).toMatchObject({ metric: "workouts", target: 4, custom: true });
    await questRow.click();
    await expect(dlg.getByRole("heading", { name: "Two long walks" })).toBeVisible();
    await shot(page, "sheet-quest-view-390", problems);
    await dlg.getByRole("button", { name: "Remove this quest" }).click();
    await expect(dlg.getByText("This quest is removed from this week.")).toBeVisible();
    await shot(page, "sheet-quest-remove-390", problems);
    await dlg.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(dlg).toHaveCount(0);
    await expect(questRow).toHaveCount(0);
    const qs2 = await (await page.request.get("/api/quests")).json();
    expect((qs2.items as Array<{ key: string }>).some((q) => q.key === mine!.key)).toBe(false);

    // §8.30 New plan: the note is saved and one new plan is asked for. The API answers
    // 200 with a plan, or 429 limit_reached if today's plan change was already used.
    await page.getByRole("button", { name: "New plan" }).click();
    await expect(dlg.getByRole("heading", { name: "Plan this week again" })).toBeVisible();
    await dlg.locator("#ps-note").fill("Busy week at work, keep it light.");
    await shot(page, "sheet-plan-390", problems);
    const gen = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/plan/generate", { timeout: 150_000 });
    await dlg.getByRole("button", { name: "Make a new plan" }).click();
    await expect(dlg.getByRole("button", { name: "Planning" })).toBeVisible();
    const genRes = await gen;
    expect([200, 429]).toContain(genRes.status());
    if (genRes.status() === 200) {
      const body = await genRes.json();
      expect(body.plan.note).toBe("Busy week at work, keep it light.");
      await expect(dlg).toHaveCount(0, { timeout: 60_000 });
      await expect(page.locator(".td-plan table")).toBeVisible();
    } else {
      expect((await genRes.json()).error.code).toBe("limit_reached");
      await expect(dlg.getByText("Plan changes reset at midnight.")).toBeVisible();
      await shot(page, "sheet-plan-limit-390", problems);
      await page.keyboard.press("Escape");
    }
    const wk = await (await page.request.get("/api/plan/week")).json();
    expect(wk.plan.note).toBe("Busy week at work, keep it light.");
    console.log(`plan/generate answered ${genRes.status()}`);

    // Ranks: the badge filter.
    await page.goto("/app/ranks");
    await expect(page.locator(".bdg")).toHaveCount(24);
    await page.getByRole("button", { name: "Social" }).click();
    await expect(page.locator(".bdg")).toHaveCount(8);

    // Sheets at 1440.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/app");
    await expect(page.locator(".td-plan table")).toBeVisible();
    const notBreathing = all(await plan(page)).find((t) => t.kind !== "breathing")!;
    await page.locator(".td-plan button.tt", { hasText: notBreathing.title }).first().click();
    await shot(page, "sheet-view-1440", problems);
    await dlg.getByRole("button", { name: "Edit" }).click();
    await shot(page, "sheet-edit-1440", problems);
    await dlg.getByRole("button", { name: "Delete" }).click();
    await shot(page, "sheet-delete-1440", problems);
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await page.getByRole("button", { name: "Add a task" }).click();
    await shot(page, "sheet-new-1440", problems);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Add a quest" }).click();
    await shot(page, "sheet-quest-add-1440", problems);
    await page.keyboard.press("Escape");
    await page.locator('section[aria-labelledby="quests-h"] tr.tap').first().click();
    await shot(page, "sheet-quest-view-1440", problems);
    await dlg.getByRole("button", { name: "Remove this quest" }).click();
    await shot(page, "sheet-quest-remove-1440", problems);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "New plan" }).click();
    await expect(dlg.locator("#ps-note")).toHaveValue("Busy week at work, keep it light.");
    await shot(page, "sheet-plan-1440", problems);
    await page.keyboard.press("Escape");

    // Every Phase C app screen at every width (signed in).
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
      for (const [path, name] of [
        ["/app", "today"],
        ["/app/ranks", "ranks"],
        ["/start/account", "account-signed-in"],
      ] as const) {
        await page.goto(path);
        if (path !== "/start/account") await expect(page.locator(".td-plan table, .rk-top").first()).toBeVisible();
        else await expect(page.getByRole("button", { name: "Save my plan" })).toBeVisible();
        await shot(page, `${name}-${w}`, problems);
      }
    }
    // The six states of Today and Ranks.
    for (const w of [390, 1440]) {
      await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
      for (const s of STATES) {
        await page.goto(`/app?state=${s}`);
        await shot(page, `today-state-${s}-${w}`, problems);
        await page.goto(`/app/ranks?state=${s}`);
        await shot(page, `ranks-state-${s}-${w}`, problems);
      }
    }
  } finally {
    const status = signedIn ? await deleteUser(ctx).catch(() => 0) : 200;
    await ctx.close();
    expect(status).toBe(200);
  }

  // Signed-out screens: the quiz, the result (answers in local storage), the account
  // tile, sign in, and the `/?signed_in=0` note.
  const out = await browser.newContext();
  try {
    const page = await out.newPage();
    watch(page, origin, problems);
    await page.goto("/");
    await page.evaluate(() => {
      localStorage.setItem(
        "pending_quiz",
        JSON.stringify({ age_band: "18_plus", goals: ["social", "fitness"], confidence_now: 5, speaking_confidence: 4, gym_days: 3, sleep_hours: 7, posture: ["rounded_shoulders"], style_confidence: 6, phone_hours: 4, minutes_per_day: 30, name: "Sam", program: "foundation-fitness" }),
      );
      localStorage.setItem("pending_invite", "TEST-OPEN");
    });
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
      for (const [path, name] of [
        ["/start/1", "quiz-1-boolean"],
        ["/start/3", "quiz-3-scale"],
        ["/start/4", "quiz-4-multi"],
        ["/start/7", "quiz-7-stepper"],
        ["/start/11", "quiz-11-height-weight"],
        ["/start/19", "quiz-19-text"],
        ["/start/result", "result"],
        ["/start/account", "account"],
        ["/signin", "signin"],
      ] as const) {
        await page.goto(path);
        await expect(page.locator("main h1").first()).toBeVisible();
        await shot(page, `${name}-${w}`, problems);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    // Part A: the magic link's "That link has expired" page is retired (the code screens
    // are shot by part-a.spec.ts into shots/a).
    await page.goto("/start/1");
    // Final fixes 2/5: question 1 is "How old are you?"; "Under 13" shows the note (Next then
    // leads to the kind stop screen, tested in final-fixes-2.spec.ts).
    await page.getByRole("radio", { name: /^Under 13/ }).click({ timeout: 20_000 });
    await expect(page.getByText("Confidence is for ages 13 and up.")).toBeVisible();
    await shot(page, "quiz-1-no-390", problems);
  } finally {
    await out.close();
  }
  expect(problems).toEqual([]);
});
