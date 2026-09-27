// Calendar K (CALENDAR-SPEC-2026-09-26 section 3, "Done when": e2e): the landing sample's
// day row, on the page as served by the TEST Worker (static; no sign-in, no API). Today (the
// browser's date) picked on open; another day changes the table and the strip; earlier days
// show Done or Missed, later days no status; nothing to tick; seven days on one row at 390,
// 360 and 1440 (screenshots in shots/k-live). Run once on the real date and once with the
// browser clock on Wednesday 23 September 2026 (so both earlier and later days exist).
import { expect, test } from "@playwright/test";
import { watch } from "./watch.ts";
import { outDir, rowChecks, selectedTab, snap, WIDTHS } from "./calendar-days.ts";

test("Calendar K: the landing sample's day row", async ({ browser, baseURL }) => {
  outDir();
  const problems: string[] = [];
  for (const [label, fixed] of [
    ["now", null],
    ["wed", "2026-09-23T12:00:00"],
  ] as const) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const page = await ctx.newPage();
      if (fixed) await page.clock.setFixedTime(new Date(fixed));
      watch(page, new URL(baseURL!).origin, problems);
      await page.goto("/");
      const day = page.locator("#day");
      await day.scrollIntoViewIfNeeded();
      await expect(day.getByText("Example: what your day looks like")).toBeVisible();
      const today = await page.evaluate(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      });
      await expect(day.locator('[role="tab"]')).toHaveCount(7);
      await expect(selectedTab(page, "#day")).toHaveAttribute("id", `day-${today}`);
      await expect(selectedTab(page, "#day")).toHaveAttribute("aria-label", /, today, 4 of 6 done$/);
      await expect(day.locator(".sum span").first()).toHaveText("4 of 6 done · 67%");
      await expect(day.locator(".sum span").last()).toHaveText("110 / 155 XP");
      await expect(day.locator("td.cbx, [role='checkbox'], input")).toHaveCount(0);
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
        await rowChecks(page, "#day", `landing ${label} today ${w}`);
        await snap(page, `landing-${label}-today-${w}`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
      const tabs = day.locator('[role="tab"]');
      // An earlier day: the record, Done or Missed only.
      if (dow > 0) {
        await tabs.nth(0).click();
        await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
        await expect(day.locator("thead")).toContainText("Earned");
        const words = await day.locator("tbody tr:not(.grp) td:last-child").allInnerTexts();
        expect(words.length).toBeGreaterThan(0);
        expect(words.every((x) => x === "Done" || x === "Missed"), words.join(",")).toBe(true);
        await expect(day.locator(".sum span").first()).toHaveText("6 of 6 done · 100%");
        for (const w of WIDTHS) {
          await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
          await snap(page, `landing-${label}-monday-${w}`);
        }
        await page.setViewportSize({ width: 390, height: 844 });
      }
      // A later day: the plan only, no status.
      if (dow < 6) {
        await tabs.nth(6).click();
        await expect(day.locator(".dt-note")).toHaveText("You can tick these off on the day.");
        await expect(day.locator("thead")).not.toContainText("Status");
        await expect(day.locator(".sum span").first()).toHaveText("6 tasks planned");
      }
      // The weekly numbers stay the week so far.
      if (label === "wed") await expect(page.locator(".wk4")).toContainText("395");
    } finally {
      await ctx.close();
    }
  }
  expect(problems, problems.join("\n")).toEqual([]);
});
