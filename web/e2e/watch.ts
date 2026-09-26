// Page checks shared by the Phase D specs: console output, page errors, requests
// to another origin, sideways scroll, and full-page screenshots.
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { enterCode, quizToCode } from "./flow.ts";

export const WIDTHS = [320, 360, 390, 768, 1024, 1440, 1920];
export const STATES = ["loading", "empty", "error", "limit", "offline", "coach"];

export function watch(page: Page, origin: string, problems: string[]) {
  page.on("console", (m) => {
    // Chromium's own network log for the expected 401 of the signed-out probe on /start/account.
    if (/\/start\/account$/.test(page.url()) && /status of 401/.test(m.text())) return;
    problems.push(`console ${m.type()}: ${m.text()} @ ${page.url()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
  });
  // No focus request may fail (a 409 means the page talked to a session that had already ended).
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/focus/") && r.status() >= 400) problems.push(`focus ${r.status()}: ${r.request().method()} ${path} ${r.request().postData() ?? ""} @ ${new Date().toISOString()}`);
  });
}

export async function shot(page: Page, dir: string, name: string, problems: string[]) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (r.sw > r.iw) problems.push(`sideways scroll ${r.sw} > ${r.iw}: ${name}`);
  // A sheet is fixed to the view: shoot the view, not the whole page under it.
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: !name.startsWith("sheet-") });
}

export async function size(page: Page, w: number) {
  await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
}

/** A new test user (@test.invalid, no invite code) through the Phase C flow, landed on /app. */
export async function newUser(browser: Browser, name: string, tag: string, email: (t: string) => string, init?: () => void, made?: BrowserContext[]): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext();
  made?.push(ctx);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const code = await quizToCode(page, name, email(tag));
  await enterCode(page, "#acc-code", code);
  await page.waitForURL(/\/(age|app)$/, { timeout: 180_000 });
  if (page.url().endsWith("/age")) {
    await page.getByText("I am 18 or older.").click();
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await page.waitForURL(/\/app$/, { timeout: 180_000 });
  await expect(page.locator(".td-plan table, .td-empty").first()).toBeVisible({ timeout: 60_000 });
  return { ctx, page };
}

/** The XP total on Today's XP line ("Rookie · 1,280 XP"). */
export async function xpOnToday(page: Page): Promise<number> {
  await page.goto("/app");
  const text = await page.locator(".td-xp").innerText({ timeout: 60_000 });
  const m = /([\d,]+) XP/.exec(text);
  if (!m) throw new Error(`no XP on the XP line: ${text}`);
  return Number(m[1]!.replace(/,/g, ""));
}
