// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md): the new-visitor points, against
// the TEST Worker. Signed out: "Sign in" on the phone landing page (menu and under the hero's
// buttons) and on the desktop bar (R1-13); the 404 page offers Home (R1-23); question 1 says
// its numbers come from earlier answers, with Start over (R1-24); the wide email step has
// "What happens next" beside the form (R1-17); no page asks GET /api/auth/me when this
// browser was never signed in (no 401 in the console). Signed in: /signin and /age go on to
// /app (R1-22); the 404 page offers Go to today; a friend's invite link names its owner (R1-14).
// The email step's line and the single 18+ question (R1-15, R1-16) are checked in every
// sign-up (e2e/flow.ts quizToCode). The user is deleted.
import { expect, test, type Page } from "@playwright/test";
import { deleteUser, email, signUp } from "./flow.ts";
import { watch } from "./watch.ts";

const size = (page: Page, w: number) => page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });

test("Fix round 1: signed out: Sign in easy to find, 404 Home, earlier answers, the wide email step", async ({ browser, baseURL }) => {
  const problems: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const me: string[] = [];
  try {
    const page = await ctx.newPage();
    watch(page, new URL(baseURL!).origin, problems);
    // Every page, /start/account too since Release 4 (R2-9), asks only when the browser was
    // signed in (the session hint).
    page.on("request", (r) => new URL(r.url()).pathname === "/api/auth/me" && me.push(page.url()));

    // R1-13: phones: under the hero's buttons, near the top, and in the Menu sheet.
    await page.goto("/");
    const heroIn = page.locator(".hero-in a[href='/signin']");
    await expect(heroIn).toBeVisible();
    // Release 4 (R2-8): "How it works" promises only what a phone shows (the time is in the task).
    await expect(page.getByText("Each shows its XP; open one to see how long it takes.")).toHaveCount(1);
    expect((await heroIn.boundingBox())!.y, "near the top of the page, not at its foot").toBeLessThan(844);
    await expect(page.locator("header .hd-signin")).toBeHidden();
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.locator(".sheet a.sheet-x")).toHaveText("Sign in");
    await expect(page.locator(".sheet a.sheet-x")).toHaveAttribute("href", "/signin");
    await page.getByRole("button", { name: "Close" }).click();
    for (const w of [360, 1440]) {
      await size(page, w);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sw, `no sideways scroll at ${w}`).toBe(0);
    }
    // Desktop: in the top bar, beside Take the quiz.
    await expect(page.locator("header .hd-signin")).toBeVisible();
    await expect(page.locator("header .hd-signin")).toHaveAttribute("href", "/signin");

    // R1-23: a signed-out visitor's way back from a 404 is Home.
    await page.goto("/nope-404");
    await expect(page.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("link", { name: "Go to today" })).toHaveCount(0);

    // R1-22: /signin shows the form to a signed-out visitor (and asks nothing).
    await page.goto("/signin");
    await expect(page.locator("#si-email")).toBeVisible();

    // R1-24: question 1 with answers kept from an earlier visit says so; Start over clears them.
    await page.evaluate(() => localStorage.setItem("pending_quiz", JSON.stringify({ age_band: "18_plus", confidence_now: 3, speaking_confidence: 3, scary_situations: ["parties"] })));
    await page.goto("/start/1");
    await expect(page.locator(".qz-earlier")).toContainText("From your earlier answers.");
    await page.locator(".qz-earlier").getByRole("button", { name: "Start over" }).click();
    await expect(page.locator(".qz-earlier")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("pending_quiz"))).toBe("{}");

    // R1-17: the email step at 1440 has "What happens next" beside the form; phones do not.
    await page.evaluate(() => localStorage.setItem("pending_quiz", JSON.stringify({ age_band: "18_plus" })));
    await page.goto("/start/account");
    await expect(page.locator(".acc-line")).toHaveText("We email you a 6-digit code. No password.");
    await expect(page.locator(".acc-next")).toBeVisible();
    const [form, next] = await Promise.all([page.locator(".acc").boundingBox(), page.locator(".acc-next").boundingBox()]);
    expect(next!.x, "side by side").toBeGreaterThan(form!.x + form!.width - 1);
    expect(next!.x + next!.width, "the row reaches across the window").toBeGreaterThan(1440 - 60);
    await size(page, 390);
    await expect(page.locator(".acc-next")).toBeHidden();

    expect(me, "no GET /api/auth/me from a browser that was never signed in").toEqual([]);
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test("Fix round 1: signed in: /signin and /age go on; 404 Go to today; the invite link names its owner", async ({ browser, baseURL }) => {
  const problems: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let signedUp = false;
  try {
    const page = await ctx.newPage();
    watch(page, new URL(baseURL!).origin, problems);
    await signUp(page, "Sam", email("r1"));
    signedUp = true;

    // R1-22
    await page.goto("/signin");
    await page.waitForURL(/\/app$/, { timeout: 30_000 });
    await page.goto("/age");
    await page.waitForURL(/\/app$/, { timeout: 30_000 });
    // R1-23
    await page.goto("/nope-404");
    await expect(page.getByRole("link", { name: "Go to today" })).toHaveAttribute("href", "/app");

    // R1-14: a friend's link, opened signed out, says who sent it.
    const inv = await (await ctx.request.get("/api/invite")).json();
    const other = await browser.newContext({ viewport: { width: 360, height: 800 } });
    try {
      const p2 = await other.newPage();
      watch(p2, new URL(baseURL!).origin, problems);
      await p2.goto(`/?invite=${inv.code}`);
      await expect(p2.locator("#note")).toHaveText(/^Sam \([a-z0-9_]+\) invited you\. Take the quiz and you will be friends\.$/); // Release 4 (R2-12)
      await p2.goto("/?invite=NOPE0000");
      await p2.waitForTimeout(1500);
      await expect(p2.locator("#note")).toHaveCount(0);
    } finally {
      await other.close();
    }
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    if (signedUp) expect(await deleteUser(ctx)).toBe(200);
    await ctx.close();
  }
});
