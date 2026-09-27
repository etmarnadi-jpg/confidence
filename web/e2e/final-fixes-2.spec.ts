// Final fixes part 2 (Ethan, 27 Sep 2026): ages 13 and up, and the quiz notice, in the browser.
// Run on the local copy (E2E_LOCAL=1, `node ops/local.mjs start`).
// - Under 13: question 1 "Under 13" → the kind stop screen; nothing kept, no code asked for.
// - 13 to 17: the quiz to the code step (the email step does not ask the age again); then in
//   the app the physique, posture and outfit scans and progress photos are hidden with
//   "Photo scans of you open at 18.", the food scanner stays. The user is deleted.
// - The notice: /signin says "New here? Take the quiz to sign up." (a link to /start); an
//   unknown email that signs in lands on question 1 with the same line; on /age that person
//   answers "Under 13", and the account the sign-in made is deleted.
import { expect, test } from "@playwright/test";
import { pageCode } from "./code.ts";
import { deleteUser, email, enterCode, quizToCode, reachApp } from "./flow.ts";

const STOP = "Confidence is for ages 13 and up.";
const PHOTOS_18 = "Photo scans of you open at 18.";

test("Final fixes 2: under 13 stops kindly; nothing is kept", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await ctx.newPage();
    const codes: string[] = [];
    page.on("request", (r) => new URL(r.url()).pathname.startsWith("/api/auth/code") && codes.push(r.url()));
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("pending_invite", "TEST-OPEN"));
    await page.goto("/start");
    await page.waitForURL(/\/start\/1$/);
    const tile = page.locator(".qz-q");
    await expect(tile.locator("h1")).toHaveText("How old are you?");
    await expect(tile.getByRole("radio").locator("span:not(.ix)")).toHaveText(["Under 13", "13 to 17", "18 or older"]);
    await tile.getByRole("radio", { name: /^Under 13/ }).click();
    await expect(tile.locator(".qz-no")).toHaveText(STOP);
    await tile.getByRole("button", { name: "Next" }).click();
    await expect(page.locator(".agestop h1")).toHaveText(STOP);
    await expect(page.locator(".agestop")).toContainText("Nothing you typed was kept.");
    await page.screenshot({ path: "shots/final-fixes-2/under-13-stop-390.png" });
    const kept = await page.evaluate(() => ({ quiz: localStorage.getItem("pending_quiz"), band: localStorage.getItem("age_band"), invite: localStorage.getItem("pending_invite") }));
    expect(kept).toEqual({ quiz: null, band: null, invite: null });
    expect(page.url()).toMatch(/\/start\/1$/);
    // The email step cannot be reached without answers.
    await page.goto("/start/account");
    await page.waitForURL(/\/start\/1$/);
    expect(codes, "no sign-in code was asked for").toEqual([]);
  } finally {
    await ctx.close();
  }
});

test("Final fixes 2: 13 to 17 signs up to the code step; in the app the photos of the person are off", async ({ browser }) => {
  test.setTimeout(300_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let signedUp = false;
  try {
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const code = await quizToCode(page, "Kai", email("ff2-teen"), { age: "13 to 17" });
    const kept = await page.evaluate(() => ({ quiz: JSON.parse(localStorage.getItem("pending_quiz") ?? "{}").age_band, band: localStorage.getItem("age_band") }));
    expect(kept).toEqual({ quiz: "13_17", band: "13_17" });
    await page.screenshot({ path: "shots/final-fixes-2/teen-code-step-1440.png" });

    // On past the code step: no /age (the quiz gave the age), the account is 13 to 17.
    await enterCode(page, "#acc-code", code);
    signedUp = true;
    await reachApp(page);
    const me = await (await ctx.request.get("/api/auth/me")).json();
    expect(me.user.age_band).toBe("13_17");

    await page.goto("/app/coach");
    const table = page.locator("table").first();
    await expect(table).toContainText("Food scanner");
    for (const name of ["Physique scan", "Posture check", "Rate my outfit"]) await expect(table).not.toContainText(name);
    await expect(page.locator(".photos-18")).toHaveText(PHOTOS_18);
    await page.screenshot({ path: "shots/final-fixes-2/teen-coach-1440.png" });
    await page.goto("/app/coach/physique");
    await expect(page.locator(".photos-18")).toHaveText(PHOTOS_18);
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await page.goto("/app/coach/food");
    await expect(page.locator(".photos-18")).toHaveCount(0);
    await expect(page.locator("input[type=file]").first()).toBeAttached();
    await page.goto("/app/train");
    await expect(page.locator("#pp-h")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".photos-18")).toHaveText(PHOTOS_18);
    await page.screenshot({ path: "shots/final-fixes-2/teen-train-1440.png", fullPage: true });
    // The server refuses too.
    const r = await ctx.request.post("/api/progress-photos", { data: { kind: "physique", taken_on: "2026-01-01", image: "AAAA" } });
    expect(r.status()).toBe(403);
    expect((await r.json()).error.code).toBe("photos_18");
    expect(errors).toEqual([]);
  } finally {
    if (signedUp) expect(await deleteUser(ctx)).toBe(200);
    await ctx.close();
  }
});

test("Final fixes 2: the quiz notice on /signin and after an unknown email signs in", async ({ browser }) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let signedIn = false;
  try {
    const page = await ctx.newPage();
    await page.goto("/signin");
    const line = page.locator(".new-here");
    await expect(line).toHaveText("New here? Take the quiz to sign up.");
    await expect(line.getByRole("link", { name: "Take the quiz to sign up." })).toHaveAttribute("href", "/start");
    await page.screenshot({ path: "shots/final-fixes-2/signin-notice-1440.png" });
    await line.getByRole("link").click();
    await page.waitForURL(/\/start\/1$/);

    // An unknown email signs in from /signin: the code screen keeps the line; after the code
    // the new account has no quiz and lands on question 1, which says it too.
    await page.goto("/signin");
    await page.locator("#si-email").fill(email("ff2-new"));
    const code = await pageCode(page, () => page.getByRole("button", { name: "Send my code" }).click());
    await expect(page.locator(".new-here")).toHaveText("New here? Take the quiz to sign up.");
    await enterCode(page, "#si-code", code);
    signedIn = true;
    await page.waitForURL(/\/start\/1$/, { timeout: 60_000 });
    await expect(page.locator(".qz-q .new-here")).toHaveText("New here? Take the quiz to sign up.");
    await page.screenshot({ path: "shots/final-fixes-2/unknown-email-quiz-1440.png" });

    // /age asks the same question; "Under 13" there deletes the account the sign-in made.
    await page.goto("/age");
    await expect(page.locator(".ageq-q")).toHaveText("How old are you?");
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await page.getByRole("radio", { name: /^Under 13/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator(".agestop h1")).toHaveText(STOP);
    expect((await ctx.request.get("/api/auth/me")).status(), "the account is gone").toBe(401);
    signedIn = false;
  } finally {
    if (signedIn) expect(await deleteUser(ctx)).toBe(200);
    await ctx.close();
  }
});
