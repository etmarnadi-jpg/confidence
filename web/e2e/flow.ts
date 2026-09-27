// Shared steps for the e2e specs: the quiz walk to the sign-in code, dates, cleanup.
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { quizResult } from "../src/score.ts";
import { pageCode, type CodeOptions } from "./code.ts";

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

// ---------------------------------------------------------------- Fix 1: no sign-in wait can hang
// Playwright's own default for page loads, URL waits and clicks is "no limit" (only the test's
// timeout), so one stalled page load hung Phase F for its whole 30 minutes (release check,
// 26 Sep 2026). Every wait of the sign-in steps below has its own limit and, when it runs
// out, says what it waited for, the last API answer the page got, and where the page was.

const LOAD = 60_000; // a page load (goto)
const STEP = 30_000; // one quiz screen, one click, one field
const LAND = 180_000; // from the code to /app (the first plan comes from the model)

const lastApi = new WeakMap<Page, string>();
function track(page: Page) {
  if (lastApi.has(page)) return;
  lastApi.set(page, "none yet");
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/")) lastApi.set(page, `${r.request().method()} ${u.pathname} → ${r.status()}`);
  });
}

/**
 * Runs one wait of a sign-in with a limit of `ms` (handed to the wait as its timeout, and
 * enforced here too); on failure: "sign-in: waited 30 s for <what>; last API answer: GET
 * /api/quiz → 200; page at …".
 */
export async function signInWait<T>(page: Page, what: string, ms: number, fn: (timeout: number) => Promise<T>): Promise<T> {
  track(page);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the limit ran out")), ms + 5_000);
  });
  try {
    return await Promise.race([fn(ms), limit]);
  } catch (err) {
    const first = String((err as Error)?.message ?? err).split("\n")[0];
    let url = "?";
    try {
      url = page.isClosed() ? "(closed)" : page.url();
    } catch {
      /* the page is gone */
    }
    throw new Error(`sign-in: waited ${Math.round(ms / 1000)} s for ${what}; last API answer: ${lastApi.get(page)}; page at ${url} (${first})`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Walks /start to /start/account and sends the sign-in code (Part A); returns the code.
 * The page is left on the code screen: type the code with `enterCode`. The send waits for
 * a fresh rate-limit window (pageCode).
 */
export async function quizToCode(page: Page, name: string, to: string, o: CodeOptions & { age?: "13 to 17" | "18 or older" } = {}): Promise<string> {
  track(page);
  const quiz = await signInWait(page, "GET /api/quiz", STEP, async (t) => {
    const r = await page.request.get("/api/quiz", { timeout: t });
    if (r.status() !== 200) throw new Error(`GET /api/quiz answered ${r.status()}`);
    return (await r.json()) as { steps: Step[] };
  });
  const steps = quiz.steps;
  expect(steps.length).toBe(20);
  await signInWait(page, "/start to load", LOAD, (t) => page.goto("/start", { timeout: t }));
  // Part B: anyone can join, so /start goes straight to question 1 (no invite step).
  await signInWait(page, "/start to go to question 1", STEP, (t) => page.waitForURL(/\/start\/1$/, { timeout: t }));
  await expect(page.locator("#invite-code")).toHaveCount(0);
  for (const s of steps) {
    await signInWait(page, `quiz question ${s.step} (${s.key})`, STEP, async (t) => {
      await page.waitForURL(new RegExp(`/start/${s.step}$`), { timeout: t });
      const tile = page.locator(".qz-q");
      let next = true;
      // Final fixes 2/5: question 1 is "How old are you?" (18 or older unless the test says).
      if (s.key === "age_band") await tile.getByRole("radio", { name: new RegExp(`^${o.age ?? "18 or older"}`) }).click({ timeout: t });
      else if (s.type === "boolean") await tile.getByRole("radio", { name: "Yes" }).click({ timeout: t });
      else if (s.type === "multi" || s.type === "single") await tile.locator(".ch").first().click({ timeout: t });
      else if (s.type === "scale") await tile.getByRole("radio", { name: "6", exact: true }).click({ timeout: t });
      else if (s.type === "text" && s.key === "name") await page.locator("#q-name").fill(name, { timeout: t });
      else if (s.type === "text" || s.type === "height_weight") {
        await tile.getByRole("button", { name: "Skip" }).click({ timeout: t });
        next = false;
      }
      if (next) await tile.getByRole("button", { name: "Next" }).click({ timeout: t });
    });
  }
  await signInWait(page, "the quiz result (/start/result)", STEP, (t) => page.waitForURL(/\/start\/result$/, { timeout: t }));
  // The result is the local preview of the backend formula for these answers.
  const pending = await page.evaluate(() => JSON.parse(localStorage.getItem("pending_quiz") ?? "{}") as Record<string, unknown>);
  const shown = Number(await signInWait(page, "the score on the result", STEP, (t) => page.locator("h1.display span").innerText({ timeout: t })));
  expect(shown).toBe(quizResult(pending).score);
  await signInWait(page, "the email step (/start/account)", STEP, async (t) => {
    await page.getByRole("link", { name: "Save my plan" }).click({ timeout: t });
    await page.waitForURL(/\/start\/account$/, { timeout: t });
    await page.locator("#acc-email").fill(to, { timeout: t });
    // Fix round 1: the step says what comes next (R1-15) and does not ask the age again (R1-16:
    // the quiz's question 1 did).
    await expect(page.locator(".acc-line")).toHaveText("We email you a 6-digit code. No password.", { timeout: t });
    await expect(page.locator(".ageq")).toHaveCount(0);
  });
  const code = await pageCode(page, () => page.getByRole("button", { name: "Send my code" }).click({ timeout: STEP }), o);
  await expect(page.locator(".cs-to")).toHaveText(`We sent a 6-digit code to ${to}. It works for 15 minutes.`);
  await expectCodeInput(page, "#acc-code");
  return code;
}

/** The code field: one input, numeric keypad, the iPhone's one-time-code fill. */
export async function expectCodeInput(page: Page, sel: string) {
  const input = page.locator(sel);
  await expect(input).toBeVisible();
  await expect(input).toHaveAttribute("inputmode", "numeric");
  await expect(input).toHaveAttribute("autocomplete", "one-time-code");
  await expect(page.locator(".cs input")).toHaveCount(1);
}

/** Types the code into the code screen (six digits send it at once). */
export async function enterCode(page: Page, sel: string, code: string) {
  await signInWait(page, `the code field ${sel}`, STEP, (t) => page.locator(sel).fill(code, { timeout: t }));
}

/** After the code: /age (answered "18 or older") or straight to /app; ends on /app. */
export async function landOnApp(page: Page) {
  await signInWait(page, "/age or /app after the code", LAND, (t) => page.waitForURL(/\/(age|app)$/, { timeout: t }));
  if (page.url().endsWith("/age")) {
    await signInWait(page, "the age step", STEP, async (t) => {
      await page.getByRole("radio", { name: /^18 or older/ }).click({ timeout: t });
      await page.getByRole("button", { name: "Continue" }).click({ timeout: t });
    });
  }
  await reachApp(page);
}

/** Waits for /app after the code (no age step expected). */
export async function reachApp(page: Page) {
  await signInWait(page, "/app after the code", LAND, (t) => page.waitForURL(/\/app$/, { timeout: t }));
}

/** A new user on `page` (quiz → code → /app) with Today's plan or its empty tile on screen. */
export async function signUp(page: Page, name: string, to: string) {
  const code = await quizToCode(page, name, to);
  await enterCode(page, "#acc-code", code);
  await landOnApp(page);
  await signInWait(page, "Today's plan (or its empty tile)", 60_000, (t) => expect(page.locator(".td-plan table, .td-empty").first()).toBeVisible({ timeout: t }));
}

export async function deleteUser(ctx: BrowserContext) {
  const r = await ctx.request.delete("/api/account", { data: { confirm: "DELETE" } });
  return r.status();
}

