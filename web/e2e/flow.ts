// Shared steps for the e2e specs: the quiz walk to the sign-in link, dates, cleanup.
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { quizResult } from "../src/score.ts";
import { magicLink } from "./magic.ts";

type Step = { step: number; key: string; type: string; required: boolean; options?: Array<string | number> };

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return `${DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MON[m - 1]}`;
}
export const email = (tag: string) => `c-${tag}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}@test.invalid`;

/** Walks /start to /start/account and sends the sign-in link; returns verify_url. */
export async function quizToLink(page: Page, name: string, to: string): Promise<string> {
  const steps = ((await (await page.request.get("/api/quiz")).json()) as { steps: Step[] }).steps;
  expect(steps.length).toBe(20);
  await page.goto("/start");
  await page.waitForURL(/\/start\/(invite|1)$/);
  if (page.url().endsWith("/start/invite")) {
    await page.locator("#invite-code").fill("TEST-OPEN");
    await page.getByRole("button", { name: "Next" }).click();
  }
  for (const s of steps) {
    await page.waitForURL(new RegExp(`/start/${s.step}$`));
    const tile = page.locator(".qz-q");
    let next = true;
    if (s.type === "boolean") await tile.getByRole("radio", { name: "Yes" }).click();
    else if (s.type === "multi" || s.type === "single") await tile.locator(".ch").first().click();
    else if (s.type === "scale") await tile.getByRole("radio", { name: "6", exact: true }).click();
    else if (s.type === "text" && s.key === "name") await page.locator("#q-name").fill(name);
    else if (s.type === "text" || s.type === "height_weight") {
      await tile.getByRole("button", { name: "Skip" }).click();
      next = false;
    }
    if (next) await tile.getByRole("button", { name: "Next" }).click();
  }
  await page.waitForURL(/\/start\/result$/);
  // The result is the local preview of the backend formula for these answers.
  const pending = await page.evaluate(() => JSON.parse(localStorage.getItem("pending_quiz") ?? "{}") as Record<string, unknown>);
  const shown = Number(await page.locator("h1.display span").innerText());
  expect(shown).toBe(quizResult(pending).score);
  await page.getByRole("link", { name: "Save my plan" }).click();
  await page.waitForURL(/\/start\/account$/);
  await page.locator("#acc-email").fill(to);
  await page.getByText("I am 18 or older.").click();
  const url = await magicLink(page, () => page.getByRole("button", { name: "Send my sign-in link" }).click());
  await expect(page.locator(".note")).toHaveText(`Link sent to ${to}. It works for 15 minutes.`);
  expect(new URL(url).pathname).toBe("/api/auth/verify");
  return url;
}

export async function deleteUser(ctx: BrowserContext) {
  const r = await ctx.request.delete("/api/account", { data: { confirm: "DELETE" } });
  return r.status();
}

