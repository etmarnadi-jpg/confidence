// Calendar K (CALENDAR-SPEC-2026-09-26, "Done when": e2e). Against the TEST Worker:
// Today: a new user signs up (quiz → emailed code, the test bypass; quizToCode waits for a fresh
// auth minute itself, Fix 1), lands on Today with
// today picked in the day row; ticks a task today (the row, the strip and the day's label
// move); moves to tomorrow (look only: no tick boxes, "You can tick these off on the day.",
// or "Next week's plan is made on Monday." when tomorrow is next week) and a tick there is
// refused by the Worker (400); back to today (the tick is still there); to yesterday
// ("Before you joined"); Next and Prev move a whole week; arrow keys move between days.
// Screenshots at 390, 360 and 1440 into shots/k-live (today, tomorrow, yesterday), no
// sideways scroll, seven days on one row, each at least 40 x 44. The user is deleted.
// The landing sample's day row: e2e/calendar-landing.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { addDays, deleteUser, email, enterCode, landOnApp, quizToCode } from "./flow.ts";
import { watch } from "./watch.ts";
import { outDir, rowChecks, selectedTab, snap, weekLabel, WIDTHS } from "./calendar-days.ts";

/** Clicks the day's cell, moving the row a week first when the day is not on show. */
async function pick(page: Page, date: string) {
  const cell = page.locator(`#day-${date}`);
  if (!(await cell.count())) {
    const shown = (await page.locator('[role="tab"]').first().getAttribute("id"))!.slice(4);
    await page.getByRole("button", { name: date < shown ? "Previous week" : "Next week" }).click();
  }
  await page.locator(`#day-${date}`).click();
  await expect(page.locator(`#day-${date}`)).toHaveAttribute("aria-selected", "true");
}

test("Calendar K: Today's day row: tick today, tomorrow look only, back, yesterday before joining, weeks", async ({ browser, baseURL }) => {
  outDir();
  const problems: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let signedUp = false;
  try {
    const page = await ctx.newPage();
    watch(page, new URL(baseURL!).origin, problems);
    const code = await quizToCode(page, "Kai", email("cal"));
    await enterCode(page, "#acc-code", code);
    await landOnApp(page);
    signedUp = true;
    await expect(page.locator("tr.tap").first()).toBeVisible({ timeout: 60_000 });

    const plan = await (await ctx.request.get("/api/plan/today")).json();
    const today: string = plan.date;
    const tomorrow = addDays(today, 1);
    const yesterday = addDays(today, -1);
    expect(plan.joined_on, "plan/today carries the join day").toBe(today);

    // On open: today picked and marked.
    await expect(page.locator('[role="tablist"] [role="tab"]')).toHaveCount(7);
    await expect(selectedTab(page)).toHaveAttribute("id", `day-${today}`);
    await expect(selectedTab(page)).toHaveAttribute("aria-label", /, today, 0 of \d+ done$/);
    await expect(page.locator(".dr-wk")).toContainText(weekLabel(plan.week_start));

    // Tick a task today (its tick box). Only the day's own table: the quests table below is made of tap rows too
    // (Release 2's first run: 3 tasks + 3 quests counted as 6).
    const rows = page.locator('[role="tabpanel"] tr.tap');
    const n = await rows.count();
    const tick = page.waitForResponse((r) => /\/api\/tasks\/[^/]+\/complete$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
    await rows.first().locator("td.cbx").click(); // R2-7 (final fixes 1): only the tick box ticks; the row opens the task
    expect((await tick).status()).toBe(200);
    await expect(rows.first().locator("td").last()).toHaveText("Done");
    await expect(page.locator('[role="tabpanel"] .sum span').first()).toHaveText(`1 of ${n} done · ${Math.round(100 / n)}%`);
    await expect(selectedTab(page)).toHaveAttribute("aria-label", new RegExp(`, today, 1 of ${n} done$`));
    await expect(page.locator(`#day-${today} .dr-c`)).toHaveText(`1/${n}`);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
      await rowChecks(page, "", `today ${w}`);
      await snap(page, `today-${w}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });

    // Tomorrow: look only.
    await pick(page, tomorrow);
    const tDay = await (await ctx.request.get(`/api/plan/day?date=${tomorrow}`)).json();
    expect(tDay.when).toBe("future");
    const tTasks = [...tDay.slots.morning, ...tDay.slots.afternoon, ...tDay.slots.evening];
    if (tTasks.length) {
      await expect(page.locator(".dt-note")).toHaveText("You can tick these off on the day.");
      await expect(page.locator('[role="tabpanel"] td.cbx')).toHaveCount(0);
      await expect(page.locator('[role="tabpanel"] thead')).not.toContainText("Status");
      await expect(page.locator('[role="tabpanel"] .sum span').first()).toHaveText(`${tTasks.length} ${tTasks.length === 1 ? "task" : "tasks"} planned`);
      // Tapping a row does nothing; the Worker refuses a tick on another day.
      let posted = 0;
      page.on("request", (r) => r.method() === "POST" && /\/api\/tasks\//.test(r.url()) && posted++);
      await page.locator('[role="tabpanel"] tbody tr:not(.grp)').first().click();
      await page.waitForTimeout(500);
      expect(posted, "no tick from a future day").toBe(0);
      const refused = await ctx.request.post(`/api/tasks/${tTasks[0].id}/complete`, { data: {} });
      expect(refused.status()).toBe(400);
      expect((await refused.json()).error.message).toMatch(/has not come yet/);
    } else {
      await expect(page.locator(".dt-empty")).toContainText("No plan yet");
      await expect(page.locator(".dt-empty")).toContainText("Next week's plan is made on Monday.");
    }
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
      await rowChecks(page, "", `tomorrow ${w}`);
      await snap(page, `tomorrow-${w}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });

    // Back to today: the live list, the tick still there.
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(selectedTab(page)).toHaveAttribute("id", `day-${today}`);
    await expect(page.locator('[role="tabpanel"] td.cbx')).toHaveCount(n);
    await expect(page.locator('[role="tabpanel"] tr.tap').first().locator("td").last()).toHaveText("Done");

    // Yesterday: before this user joined.
    await pick(page, yesterday);
    await expect(page.locator(".dt-empty")).toContainText("Before you joined");
    await expect(selectedTab(page)).toHaveAttribute("aria-label", /, before you joined$/);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
      await rowChecks(page, "", `yesterday ${w}`);
      await snap(page, `yesterday-${w}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });

    // Next and Prev: a whole week, the same weekday picked.
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await page.getByRole("button", { name: "Next week" }).click();
    await expect(selectedTab(page)).toHaveAttribute("id", `day-${addDays(today, 7)}`);
    await expect(page.locator(".dr-wk")).toContainText(weekLabel(addDays(plan.week_start, 7)));
    await expect(page.locator('[role="tabpanel"] td.cbx')).toHaveCount(0);
    await page.getByRole("button", { name: "Previous week" }).click();
    await expect(selectedTab(page)).toHaveAttribute("id", `day-${today}`);
    await expect(page.locator('[role="tabpanel"] td.cbx')).toHaveCount(n);
    await page.getByRole("button", { name: "Previous week" }).click();
    await expect(selectedTab(page)).toHaveAttribute("id", `day-${addDays(today, -7)}`);
    await expect(page.locator(".dt-empty")).toContainText("Before you joined");
    await page.getByRole("button", { name: "Today", exact: true }).click();

    // Arrow keys move between days and pick them.
    const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
    const key = dow === 6 ? "ArrowLeft" : "ArrowRight";
    const to = addDays(today, dow === 6 ? -1 : 1);
    await page.locator(`#day-${today}`).focus();
    await page.keyboard.press(key);
    await expect(page.locator(`#day-${to}`)).toBeFocused();
    await expect(page.locator(`#day-${to}`)).toHaveAttribute("aria-selected", "true");

    // The read route: own data only, and a bad date is refused.
    expect((await ctx.request.get("/api/plan/day?date=2026-13-01")).status()).toBe(400);
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    if (signedUp) expect(await deleteUser(ctx)).toBe(200);
    await ctx.close();
  }
});
