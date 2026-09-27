// Part A (SIGNIN-CLEANUP-MARK-SPEC section A, 26 Sep 2026): sign in with an emailed
// 6-digit code. Against the TEST Worker; the code is read from the page's own request
// with the test bypass added in the runner (e2e/code.ts). One test per flow:
// 1. Sign-up with a code: the quiz, the email step of /start/account, the code screen
//    (one input, numeric keypad, one-time-code, "Send a new code in 0:59" counting
//    down, "Use a different email"), the code typed → /app, the sid cookie set.
//    Screenshots of the email step and the code step at 390, 360 and 1440 in shots/a.
// 2. Sign-in with a code: the same person, a fresh browser, /signin → code → /app, the
//    same account. Screenshots of both steps at 390, 360 and 1440.
// 3. Wrong code: "That code is not right. 4 tries left." right under the field (fix round 1,
//    R1-18), the field is emptied.
// 4. Five wrong tries: "Too many wrong tries. Send a new code.", the field and Sign in
//    turn off, the right code no longer works; "Send a new code" brings the field back.
// 5. Expired code (a test code that lives 2 s): "That code has expired. Send a new one."
// No page shows an invite step or the word "invite". No sideways scroll, no console
// output (except the expected 401 probe and the 400s of the wrong codes), no request to
// another origin. The user made in 1 is deleted; the codes of 3-5 are removed from the
// TEST D1 (no account is ever made for them).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pageCode } from "./code.ts";
import { testD1 } from "./d1.ts";
import { deleteUser, email, enterCode, expectCodeInput, landOnApp, quizToCode, reachApp } from "./flow.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "shots", "a");
const WIDTHS = [390, 360, 1440] as const;

function watch(page: Page, origin: string, problems: string[]) {
  page.on("console", (m) => {
    const at = m.location().url ?? "";
    // Chromium's own network lines: the signed-out probe on /start/account (401), and
    // the wrong, expired and dead codes (400 from /api/auth/code/verify).
    if (/status of 401/.test(m.text()) && /\/start\/account$/.test(page.url())) return;
    if (/status of 400/.test(m.text()) && at.includes("/api/auth/code/verify")) return;
    // The 429 of a second code asked for within the 60 s (checked on purpose in test 1).
    if (/status of 429/.test(m.text()) && at.endsWith("/api/auth/code")) return;
    problems.push(`console ${m.type()}: ${m.text()} @ ${page.url()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
  });
}

/** Screenshots of what is on screen now at each width; fails on sideways scroll, overlap or the word "invite". */
async function shots(page: Page, name: string, problems: string[]) {
  mkdirSync(OUT, { recursive: true });
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 844 });
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const d = document.documentElement;
      // Every button and field inside the form: none may overlap another, none may be cut off.
      const els = [...document.querySelectorAll(".cs button, .cs input, .si-form button, .si-form input, .acc button, .acc input, .acc .ck")] as HTMLElement[];
      const boxes = els.filter((e) => e.offsetParent !== null).map((e) => ({ t: (e.innerText || e.id || e.className).slice(0, 30), r: e.getBoundingClientRect() }));
      const overlaps: string[] = [];
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!.r;
          const b = boxes[j]!.r;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps.push(`${boxes[i]!.t} / ${boxes[j]!.t}`);
        }
      const cut = boxes.filter((b) => b.r.right > innerWidth + 1 || b.r.left < -1).map((b) => b.t);
      // A button or field whose words wrap onto two lines is taller than one line (44-48 px).
      const wrapped = boxes.filter((b) => b.r.height > 60).map((b) => b.t);
      return { sideways: d.scrollWidth > innerWidth + 1, overlaps, cut, wrapped, text: document.body.innerText };
    });
    if (m.sideways) problems.push(`${name} ${w}: sideways scroll`);
    if (m.overlaps.length) problems.push(`${name} ${w}: overlap ${m.overlaps.join(", ")}`);
    if (m.cut.length) problems.push(`${name} ${w}: cut off ${m.cut.join(", ")}`);
    if (m.wrapped.length) problems.push(`${name} ${w}: wraps ${m.wrapped.join(", ")}`);
    if (/invite/i.test(m.text)) problems.push(`${name} ${w}: the word "invite" is on the page`);
    await page.screenshot({ path: join(OUT, `${name}-${w}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

const extraEmails: string[] = [];

test.afterAll(() => {
  if (!extraEmails.length) return;
  const list = extraEmails.map((e) => `'${e.replace(/'/g, "''")}'`).join(", ");
  testD1(`DELETE FROM sign_in_codes WHERE email IN (${list})`);
  const left = testD1(`SELECT (SELECT COUNT(*) FROM sign_in_codes WHERE email IN (${list})) AS codes, (SELECT COUNT(*) FROM users WHERE email IN (${list})) AS users`)[0];
  console.log(`cleanup: codes and users left for the address-only tests: ${JSON.stringify(left)}`);
  expect(left).toEqual({ codes: 0, users: 0 });
});

test("Part A: sign-up with a code, then sign-in with a code in a fresh browser (and the screenshots)", async ({ browser, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const made: BrowserContext[] = [];
  try {
    // ------------------------------------------------ 1. sign-up with a code
    const ctx = await browser.newContext();
    made.push(ctx);
    const page = await ctx.newPage();
    watch(page, origin, problems);
    const to = email("pa");
    // The real 60 s wait (no test lift), so the countdown shows.
    const sent = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/auth/code" && r.method() === "POST");
    const code = await quizToCode(page, "Ana", to, { resendAfter: 60 });
    const body = JSON.parse((await sent).postData() ?? "{}") as Record<string, unknown>;
    expect(Object.keys(body).sort(), "the request: email and quiz answers only (no invite code)").toEqual(["email", "quiz_answers"]);
    await expectCodeInput(page, "#acc-code");
    const btn = page.locator(".cs-new");
    await expect(btn).toBeDisabled();
    await expect(btn).toHaveText(/^Send a new code in 0:[45]\d$/i);
    const t1 = await btn.innerText();
    await page.waitForTimeout(2200);
    expect(await btn.innerText(), "the countdown moves").not.toBe(t1);
    await expect(page.getByRole("button", { name: "Use a different email" })).toBeVisible();
    await shots(page, "start-code", problems);
    // The email step of /start: "Use a different email" goes back to it.
    await page.getByRole("button", { name: "Use a different email" }).click();
    await expect(page.locator("#acc-email")).toBeVisible();
    await expect(page.locator("#acc-email")).toHaveValue("");
    await page.locator("#acc-email").fill(to);
    await shots(page, "start-email", problems);
    // Back to the code screen: the 60 s are not over, so the page says a code went out a
    // moment ago (the same code still works).
    await page.getByRole("button", { name: "Send my code" }).click();
    await expect(page.locator(".note")).toHaveText("A code was sent to this address a moment ago. Type that one.");
    await expect(page.locator(".cs-new")).toBeDisabled();
    await enterCode(page, "#acc-code", code);
    await landOnApp(page);
    const cookies = await ctx.cookies();
    expect(cookies.some((c) => c.name === "sid" && c.httpOnly && c.secure), "the sid cookie is set").toBe(true);
    const me = await (await ctx.request.get("/api/auth/me")).json();
    expect(me.user.email).toBe(to);
    expect(me.onboarding.has_score).toBe(true);
    console.log(`sign-up with a code: ${to.replace(/@.*/, "@…")} → /app, has_score ${me.onboarding.has_score}`);

    // ------------------------------------------------ 2. sign-in with a code, fresh browser
    const ctx2 = await browser.newContext();
    made.push(ctx2);
    const p2 = await ctx2.newPage();
    watch(p2, origin, problems);
    await p2.goto("/signin");
    await expect(p2.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await p2.locator("#si-email").fill(to);
    await shots(p2, "signin-email", problems);
    const code2 = await pageCode(p2, () => p2.getByRole("button", { name: "Send my code" }).click(), { resendAfter: 60 });
    await expectCodeInput(p2, "#si-code");
    await expect(p2.locator(".cs-to")).toHaveText(`We sent a 6-digit code to ${to}. It works for 15 minutes.`);
    await expect(p2.locator(".cs-new")).toBeDisabled();
    await shots(p2, "signin-code", problems);
    await enterCode(p2, "#si-code", code2);
    await reachApp(p2);
    const me2 = await (await ctx2.request.get("/api/auth/me")).json();
    expect(me2.user.id, "the same account").toBe(me.user.id);
    console.log("sign-in with a code: fresh browser → /app, same account");
  } finally {
    for (const ctx of made.slice(0, 1)) {
      const s = await deleteUser(ctx).catch(() => 0);
      console.log(`cleanup: delete → ${s}`);
      // Fix round 1 (R1-30): a failed clean-up fails the test (after the test's own error, if any).
      if (s !== 200) problems.push(`cleanup: DELETE /api/account answered ${s}, a test user is left on the TEST D1`);
    }
    for (const ctx of made) await ctx.close();
  }
  expect(problems).toEqual([]);
});

test("Part A: wrong code, then 5 wrong tries kill the code", async ({ browser, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    watch(page, origin, problems);
    const to = email("pw");
    extraEmails.push(to);
    await page.goto("/signin");
    await page.locator("#si-email").fill(to);
    const code = await pageCode(page, () => page.getByRole("button", { name: "Send my code" }).click());
    const wrong = code === "000000" ? "000001" : "000000";
    const note = page.locator(".cs .note");
    // Fix round 1 (R1-18): what is wrong with the code shows right under the field (its error
    // line, read out), not in the note at the bottom of the tile.
    const err = page.locator("#si-code-msg");
    // 3. one wrong code
    await enterCode(page, "#si-code", wrong);
    await expect(err).toHaveText("That code is not right. 4 tries left.");
    await expect(err).toHaveAttribute("role", "alert");
    await expect(page.locator("#si-code")).toHaveAttribute("aria-invalid", "true");
    const gap = await page.evaluate(() => document.getElementById("si-code-msg")!.getBoundingClientRect().top - document.getElementById("si-code")!.getBoundingClientRect().bottom);
    expect(gap, "the message sits right under the field").toBeLessThan(24);
    await expect(note).toHaveText("");
    await expect(page.locator("#si-code")).toHaveValue("");
    await shots(page, "signin-code-wrong", problems);
    // 4. four more
    for (const left of ["3 tries left.", "2 tries left.", "1 try left."]) {
      await enterCode(page, "#si-code", wrong);
      await expect(err).toHaveText(`That code is not right. ${left}`);
    }
    await enterCode(page, "#si-code", wrong);
    await expect(err).toHaveText("Too many wrong tries. Send a new code.");
    await expect(page.locator("#si-code")).toBeDisabled();
    await expect(page.locator("#si-code"), "the dead field is emptied").toHaveValue("");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
    await shots(page, "signin-code-dead", problems);
    // The right code is dead too (straight to the API, as a person could not type it now).
    const r = await ctx.request.post("/api/auth/code/verify", { data: { email: to, code } });
    expect(r.status()).toBe(400);
    expect((await r.json()).error.code).toBe("code_used_up");
    // A new code brings the field back.
    await pageCode(page, () => page.locator(".cs-new").click(), { sameMinute: true });
    await expect(note).toHaveText(`New code sent to ${to}.`);
    await expect(page.locator("#si-code")).toBeEnabled();
    console.log("wrong code: 4 tries left; 5 wrong tries: code dead, right code refused (code_used_up); new code: field back");
  } finally {
    await ctx.close();
  }
  expect(problems).toEqual([]);
});

test("Part A: expired code", async ({ browser, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    watch(page, origin, problems);
    const to = email("px");
    extraEmails.push(to);
    await page.goto("/signin");
    await page.locator("#si-email").fill(to);
    // A test code that works for 2 seconds (x-test-code-ttl), typed after 4.
    const code = await pageCode(page, () => page.getByRole("button", { name: "Send my code" }).click(), { ttl: 2, resendAfter: 60 });
    await expect(page.locator(".cs-new")).toBeDisabled();
    await page.waitForTimeout(4000);
    await enterCode(page, "#si-code", code);
    await expect(page.locator("#si-code-msg")).toHaveText("That code has expired. Send a new one.");
    await expect(page.locator(".cs-new"), "an expired code turns 'Send a new code' on at once").toBeEnabled();
    await expect(page.locator(".cs-new")).toHaveText(/^Send a new code$/i);
    await shots(page, "signin-code-expired", problems);
    expect(page.url()).toMatch(/\/signin$/);
    console.log("expired code: the note, Send a new code on at once, still on /signin");
  } finally {
    await ctx.close();
  }
  expect(problems).toEqual([]);
});
