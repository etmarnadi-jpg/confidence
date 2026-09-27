// Part B (SIGNIN-CLEANUP-MARK-SPEC section B, 26 Sep 2026): no invite gate, friend
// invites kept. Against the TEST Worker:
// 1. `/start` at 390 and 360 wide goes straight to question 1: no invite field, no
//    "invite code" words; question 1 → question 2. Screenshots of both steps at both
//    widths in shots/b/ (the view only: small files). No sideways scroll, no console
//    output, no request to another origin.
// 2. An old bookmark of the removed invite step lands on question 1, not the 404 screen.
// 3. A signs up through the quiz with no invite code at all (the code request carries
//    no invite_code; Part A: an emailed code replaced the link). B opens A's friend invite link `/?invite=<A's code>`, takes the
//    quiz and signs up: A and B are friends on both sides, and A's code shows 1 use.
// Both users are deleted at the end.
import { expect, test, type BrowserContext } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteUser, email, enterCode, landOnApp, quizToCode } from "./flow.ts";
import { watch } from "./watch.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "shots", "b");

test("Part B: /start has no invite step (390, 360), old invite-step link → question 1", async ({ browser, baseURL }) => {
  mkdirSync(OUT, { recursive: true });
  const problems: string[] = [];
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    watch(page, new URL(baseURL!).origin, problems);
    for (const w of [390, 360]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.goto("/");
      await page.evaluate(() => localStorage.clear());
      await page.goto("/start");
      await page.waitForURL(/\/start\/1$/);
      const tile = page.locator(".qz-q");
      await expect(tile.locator("h1")).toBeVisible();
      await expect(page.locator("#invite-code")).toHaveCount(0);
      await expect(page.getByText(/invite/i)).toHaveCount(0);
      await expect(page.locator(".qz-prog .mono")).toHaveText(/^Question 1 of 20$/);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      const sw1 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sw1, `sideways scroll on question 1 at ${w}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: join(OUT, `start-1-${w}.png`) });
      // Final fixes 2/5: question 1 is "How old are you?".
      await tile.getByRole("radio", { name: /^18 or older/ }).click({ timeout: 20_000 });
      await tile.getByRole("button", { name: "Next" }).click({ timeout: 20_000 });
      await page.waitForURL(/\/start\/2$/, { timeout: 60_000 });
      await expect(page.locator(".qz-prog .mono")).toHaveText(/^Question 2 of 20$/);
      await expect(page.getByText(/invite/i)).toHaveCount(0);
      await page.waitForTimeout(400);
      const sw2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sw2, `sideways scroll on question 2 at ${w}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: join(OUT, `start-2-${w}.png`) });
      // Back on question 1 goes home now (it used to go back to the invite step).
      await page.goto("/start/1");
      await page.locator(".qz-q").getByRole("button", { name: "Back" }).click();
      await page.waitForURL((u) => u.pathname === "/");
    }
    // An old bookmark of the removed invite step: question 1, not the 404 screen.
    await page.goto("/start/invite");
    await page.waitForURL(/\/start\/1$/);
    await expect(page.locator("#invite-code")).toHaveCount(0);
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test("Part B: sign-up with no invite code; a friend invite link still makes friends", async ({ browser }) => {
  const made: BrowserContext[] = [];
  const cleanup: number[] = [];
  try {
    // ------------------------------------------------ A: no code anywhere
    const ctxA = await browser.newContext();
    made.push(ctxA);
    const pageA = await ctxA.newPage();
    const sentA = pageA.waitForRequest((r) => new URL(r.url()).pathname === "/api/auth/code" && r.method() === "POST");
    const codeA = await quizToCode(pageA, "Ana", email("pba"));
    const bodyA = JSON.parse((await sentA).postData() ?? "{}") as Record<string, unknown>;
    expect("invite_code" in bodyA, "A's sign-up request carries no invite code").toBe(false);
    await enterCode(pageA, "#acc-code", codeA);
    await landOnApp(pageA);
    const meA = await (await ctxA.request.get("/api/auth/me")).json();
    expect(typeof meA.user.id).toBe("string");
    const inv = await (await ctxA.request.get("/api/invite")).json();
    expect(inv.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(inv.link).toMatch(new RegExp(`/\\?invite=${inv.code}$`));
    expect(inv.uses).toBe(0);

    // ------------------------------------------------ B: through A's friend link
    const ctxB = await browser.newContext();
    made.push(ctxB);
    const pageB = await ctxB.newPage();
    await pageB.goto(`/?invite=${inv.code}`);
    await expect.poll(() => pageB.evaluate(() => localStorage.getItem("pending_invite"))).toBe(inv.code);
    const sentB = pageB.waitForRequest((r) => new URL(r.url()).pathname === "/api/auth/code" && r.method() === "POST");
    const codeB = await quizToCode(pageB, "Ben", email("pbb"));
    const bodyB = JSON.parse((await sentB).postData() ?? "{}") as Record<string, unknown>;
    expect(bodyB.invite_code, "B's sign-in code request carries A's friend code").toBe(inv.code);
    await enterCode(pageB, "#acc-code", codeB);
    await landOnApp(pageB);
    const meB = await (await ctxB.request.get("/api/auth/me")).json();

    const friendsB = await (await ctxB.request.get("/api/friends")).json();
    expect(friendsB.friends.map((f: { id: string }) => f.id), "B's side: A is a friend").toContain(meA.user.id);
    const friendsA = await (await ctxA.request.get("/api/friends")).json();
    expect(friendsA.friends.map((f: { id: string }) => f.id), "A's side: B is a friend").toContain(meB.user.id);
    const inv2 = await (await ctxA.request.get("/api/invite")).json();
    expect(inv2.uses, "A's code shows one use").toBe(1);
    expect(await pageB.evaluate(() => localStorage.getItem("pending_invite")), "the code is cleared after sign-up").toBeNull();
    console.log(`Part B: A signed up with no code; B signed up through ${inv.link.replace(/^https?:\/\/[^/]+/, "")} → friends both sides, code uses ${inv2.uses}`);
  } finally {
    for (const ctx of made) {
      const s = await deleteUser(ctx).catch(() => 0);
      console.log(`cleanup: delete → ${s}`);
      cleanup.push(s);
      await ctx.close();
    }
  }
  // Fix round 1 (R1-30): a failed clean-up fails the test (reached only when the test passed).
  expect(cleanup, "every test user deleted (DELETE /api/account 200)").toEqual(made.map(() => 200));
});
