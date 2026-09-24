// Owner dashboard (8.37, DASHBOARD-SPEC-2026-09-24) against the TEST Worker. Signed out:
// /admin is the one lock tile (390 and 1440), and a wrong password shows the Check line.
// Nothing here signs up or writes to D1: the unlock route writes nothing.
// With DASHBOARD_PASSWORD set in the environment (never in a file), the right password
// opens the dashboard (8 facts, the Users table), a reload keeps it open, and Lock
// brings the tile back. Without it, that part is skipped with the reason printed.
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { shot, size, watch } from "./watch.ts";

const OUT = "shots/dashboard";

test("owner dashboard: the lock tile, a wrong password, and (with DASHBOARD_PASSWORD) open and lock", async ({ browser, baseURL }) => {
  test.setTimeout(5 * 60_000);
  const origin = new URL(baseURL!).origin;
  mkdirSync(OUT, { recursive: true });
  const problems: string[] = [];
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  watch(page, origin, problems);
  const log = (s: string) => console.log(`dashboard: ${s}`);
  const tile = async () => {
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".ad-lock .mono").first()).toHaveText(/owner/i);
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open dashboard" })).toBeVisible();
  };
  try {
    await page.goto("/admin");
    await tile();
    expect(new URL(page.url()).pathname, "not sent to /signin").toBe("/admin");
    await expect(page.locator(".tile")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Open dashboard" })).toBeDisabled();
    for (const w of [390, 1440]) {
      await size(page, w);
      await shot(page, OUT, `lock-${w}`, problems);
    }
    await size(page, 390);
    log("signed out: /admin is the one lock tile (OWNER, Dashboard, Password, Open dashboard)");

    await page.getByLabel("Password").fill(`not-the-password-${Date.now()}`);
    await page.getByRole("button", { name: "Open dashboard" }).click();
    await expect(page.getByText("Check: That password is wrong.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Open dashboard" })).toBeEnabled();
    expect((await ctx.cookies()).some((c) => c.name === "adm"), "no adm cookie after a wrong password").toBe(false);
    for (const w of [390, 1440]) {
      await size(page, w);
      await shot(page, OUT, `wrong-${w}`, problems);
    }
    await size(page, 390);
    log('wrong password: "Check: That password is wrong." under the input, no cookie');

    const pw = process.env.DASHBOARD_PASSWORD ?? "";
    if (!pw) {
      log("SKIPPED the right-password part: DASHBOARD_PASSWORD is not set (the manager runs it with it set)");
    } else {
      await page.getByLabel("Password").fill(pw);
      await page.getByRole("button", { name: "Open dashboard" }).click();
      await expect(page.getByRole("heading", { name: "Admin", level: 1 })).toBeVisible({ timeout: 60_000 });
      await expect(page.locator(".facts .f")).toHaveCount(8);
      await expect(page.getByRole("table", { name: "Users" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Lock" })).toBeVisible();
      const adm = (await ctx.cookies()).find((c) => c.name === "adm");
      expect(adm?.httpOnly && adm?.secure && adm?.sameSite === "Strict" && adm?.path === "/api/admin", "adm cookie attributes").toBe(true);
      for (const w of [390, 1440]) {
        await size(page, w);
        await shot(page, OUT, `open-${w}`, problems);
      }
      await size(page, 390);
      await page.reload();
      await expect(page.locator(".facts .f")).toHaveCount(8, { timeout: 60_000 });
      await page.getByRole("button", { name: "Lock" }).click();
      await tile();
      expect((await ctx.cookies()).some((c) => c.name === "adm"), "Lock clears the cookie").toBe(false);
      await page.reload();
      await tile();
      log("right password: the dashboard (8 facts, Users), kept on reload; Lock brings the tile back and clears the cookie");
    }
  } finally {
    await ctx.close();
  }
  // Chromium logs the expected 401s (the signed-out overview, the wrong password) as console errors.
  const real = problems.filter((p) => !(/status of 401/.test(p) && /\/admin/.test(p)));
  expect(real, real.join("\n")).toEqual([]);
});
