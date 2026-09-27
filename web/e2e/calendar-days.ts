// Calendar K: steps shared by e2e/calendar.spec.ts (Today) and e2e/calendar-landing.spec.ts.
import { expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { addDays } from "./flow.ts";

export const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "shots", "k-live");
export const WIDTHS = [390, 360, 1440] as const;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function outDir() {
  mkdirSync(OUT, { recursive: true });
  return OUT;
}

/** The `auth` bucket (10 a minute per IP, fixed minutes): start the sign-up in a fresh minute. */
export async function freshAuthMinute() {
  await sleep(60_000 - (Date.now() % 60_000) + 1500);
}

export async function landOnApp(page: Page) {
  await page.waitForURL(/\/(age|app)$/, { timeout: 180_000 });
  if (page.url().endsWith("/age")) {
    await page.getByText("I am 18 or older.").click();
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await page.waitForURL(/\/app$/, { timeout: 180_000 });
}

/** "21-27 Sep" / "28 Sep-4 Oct" (lib/days.ts weekLabel). */
export function weekLabel(monday: string): string {
  const sun = addDays(monday, 6);
  const [, m1, d1] = monday.split("-").map(Number) as [number, number, number];
  const [, m2, d2] = sun.split("-").map(Number) as [number, number, number];
  return m1 === m2 ? `${d1}-${d2} ${MON[m2 - 1]}` : `${d1} ${MON[m1 - 1]}-${d2} ${MON[m2 - 1]}`;
}

/** Seven days on one row, fingertip-sized, inside the screen; no sideways page scroll. */
export async function rowChecks(page: Page, scope: string, what: string) {
  const r = await page.evaluate((scope) => {
    const doc = document.documentElement;
    const cells = [...document.querySelectorAll(`${scope} [role="tab"]`)].map((b) => b.getBoundingClientRect());
    return {
      sw: doc.scrollWidth,
      cw: doc.clientWidth,
      n: cells.length,
      rows: new Set(cells.map((c) => Math.round(c.top))).size,
      minW: Math.min(...cells.map((c) => c.width)),
      minH: Math.min(...cells.map((c) => c.height)),
      out: cells.some((c) => c.left < 0 || c.right > doc.clientWidth),
    };
  }, scope);
  expect(r.sw, `${what}: sideways scroll`).toBeLessThanOrEqual(r.cw);
  expect(r.n, `${what}: seven days`).toBe(7);
  expect(r.rows, `${what}: one row`).toBe(1);
  expect(r.minW, `${what}: each day at least 40 px wide`).toBeGreaterThanOrEqual(40);
  expect(r.minH, `${what}: each day at least 44 px tall`).toBeGreaterThanOrEqual(44);
  expect(r.out, `${what}: days inside the screen`).toBe(false);
}

export async function snap(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(outDir(), `${name}.png`), fullPage: true });
}

export const selectedTab = (page: Page, scope = "") => page.locator(`${scope} [role="tab"][aria-selected="true"]`);
