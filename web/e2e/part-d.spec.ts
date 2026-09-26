// Part D (SIGNIN-CLEANUP-MARK-SPEC section D, 26 Sep 2026): the Aivorlabs mark. Against the
// TEST Worker, screenshots in shots/d/:
// 1. The marketing page. Top bar, far right: one link to the Aivorlabs site, new tab
//    (target _blank, rel noopener), label "Aivorlabs, opens in a new tab"; the word in the
//    nav links' font, size and colour, not bold, not green; symbol and word at 1440, the
//    symbol alone at 390, and at 360 (no room in the bar) the mark at the end of the Menu
//    sheet. Nothing wraps (the bar stays one 60 px row, the wordmark one line), nothing
//    overlaps, no sideways scroll. The footer: symbol + word, same link. The symbol file
//    loads (200, image/png, under 8 KB), is in the service worker's precache list, and is
//    in its cache once the worker runs. A click opens the Aivorlabs site in a new tab.
// 2. Sign-up: the quiz, the email step and code step of /start/account carry the small
//    mark; a wrong code and a failed send show their words in the error style (the text
//    colour), never the accent green. Then the code → /app.
// 3. /signin: the email step and the code step carry the mark; the same error checks.
// 4. Settings ends with the mark; Today, You and the other app screens have none.
// The user is deleted at the end.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { domAudit, type Hits } from "./audit.ts";
import { pageCode } from "./code.ts";
import { deleteUser, email, enterCode, quizToCode } from "./flow.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "shots", "d");
const WIDTHS = [390, 360, 1440] as const;
const URL_OUT = "https://aivorlabs.etmarnadi.workers.dev";
const LABEL = "Aivorlabs, opens in a new tab";
const GREEN = "rgb(60, 224, 129)";
const TEXT = "rgb(243, 243, 241)";

/** The `auth` bucket (10 a minute per IP, fixed minutes): start the sign-in flow in a fresh minute. */
async function freshAuthMinute() {
  await new Promise((r) => setTimeout(r, 60_000 - (Date.now() % 60_000) + 1500));
}

/** The looks-AI and watermark audit of the page (e2e/audit.ts): no hit may be about the mark. */
async function markAudit(page: Page, app: boolean, where: string) {
  const { hits } = (await domAudit(page, userInfo().username, app)) as { hits: Hits };
  const all = Object.entries(hits).flatMap(([k, v]) => v.map((x) => `${k} ${x}`));
  const mine = all.filter((x) => /avm|aivor/i.test(x));
  console.log(`audit ${where}: ${all.length} hits in all, ${mine.length} about the mark${all.length ? ": " + all.join(" | ").slice(0, 400) : ""}`);
  expect(mine, `audit hits about the mark on ${where}`).toEqual([]);
}

function watch(page: Page, origin: string, problems: string[]) {
  page.on("console", (m) => {
    const at = m.location().url ?? "";
    if (/status of 401/.test(m.text()) && /\/start\/account$/.test(page.url())) return;
    // The wrong code (400 from verify) and the send stopped on purpose (the offline check).
    if (/status of 400/.test(m.text()) && at.includes("/api/auth/code/verify")) return;
    if (/ERR_FAILED|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text()) && at.endsWith("/api/auth/code")) return;
    problems.push(`console ${m.type()}: ${m.text()} @ ${page.url()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
  });
}

async function size(page: Page, w: number) {
  await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 844 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

/** The link itself: address, new tab, label, symbol drawn from the 96 px file. */
async function expectMarkLink(link: import("@playwright/test").Locator) {
  await expect(link).toHaveAttribute("href", URL_OUT);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener");
  await expect(link).toHaveAttribute("aria-label", LABEL);
  await expect(link.locator(".avm-word")).toHaveText("Aivorlabs");
  const mask = await link.locator(".avm-sym").evaluate((e) => {
    const s = getComputedStyle(e);
    return s.maskImage || s.webkitMaskImage;
  });
  expect(mask).toMatch(/\/assets\/aivorlabs-white-96-[\w-]+\.png/);
}

/** Top bar: one row, nothing overlapping, nothing past the edge, the wordmark on one line. */
async function barLayout(page: Page) {
  return page.evaluate(() => {
    const vis = (e: Element | null) => !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0;
    const hd = document.querySelector("header.hd")!;
    const kids = ["header.hd .mark", "header.hd nav.top", "header.hd .menu", "header.hd .btn.p", "header.hd .avm"]
      .map((s) => document.querySelector(s))
      .filter(vis)
      .map((e) => e!.getBoundingClientRect());
    let overlap = false;
    for (let i = 1; i < kids.length; i++) if (kids[i]!.left < kids[i - 1]!.right) overlap = true;
    const mark = document.querySelector("header.hd .mark")!.getBoundingClientRect();
    return {
      sideways: document.documentElement.scrollWidth > innerWidth,
      overlap,
      pastEdge: kids.some((r) => r.right > innerWidth + 0.5),
      barHeight: Math.round(hd.getBoundingClientRect().height),
      wordmarkHeight: Math.round(mark.height),
      tallest: Math.max(...kids.map((r) => r.height)),
    };
  });
}

test("Part D: the mark on the marketing page (top bar, Menu sheet, footer), the file and the cache", async ({ browser, baseURL }) => {
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const ctx = await browser.newContext({ serviceWorkers: "allow" });
  try {
    const page = await ctx.newPage();
    watch(page, origin, problems);
    await page.goto("/");
    const bar = page.locator("header.hd .hr .avm");
    const foot = page.locator("footer.ft .avm");
    await expect(page.locator("header.hd .avm")).toHaveCount(1);
    await expect(foot).toHaveCount(1);
    await expectMarkLink(bar);
    await expectMarkLink(foot);
    // Far right: the last thing in the bar.
    expect(await page.locator("header.hd .hr > *").last().evaluate((e) => e.classList.contains("avm"))).toBe(true);

    for (const w of WIDTHS) {
      await size(page, w);
      await page.evaluate(() => scrollTo(0, 0));
      const l = await barLayout(page);
      expect(l, `top bar at ${w}`).toEqual({ ...l, sideways: false, overlap: false, pastEdge: false, barHeight: 60, wordmarkHeight: 20 });
      expect(l.tallest, `bar items one row at ${w}`).toBeLessThanOrEqual(38);
      if (w === 1440) {
        await expect(bar).toBeVisible();
        await expect(bar.locator(".avm-word")).toBeVisible();
        // The bar's own type: the nav links' font, size, colour and case, at 500 (not bold).
        const [word, nav] = await Promise.all([
          bar.evaluate((e) => {
            const s = getComputedStyle(e);
            return { family: s.fontFamily, size: s.fontSize, color: s.color, weight: s.fontWeight, transform: s.textTransform };
          }),
          page.locator("header.hd nav.top a:not(.on)").first().evaluate((e) => {
            const s = getComputedStyle(e);
            return { family: s.fontFamily, size: s.fontSize, color: s.color, transform: s.textTransform };
          }),
        ]);
        expect(word).toEqual({ ...nav, weight: "500" });
        expect(word.color).not.toBe(GREEN);
      } else if (w === 390) {
        await expect(bar).toBeVisible();
        await expect(bar.locator(".avm-word")).toBeHidden();
        const box = (await bar.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(38);
        expect(box.width).toBeGreaterThanOrEqual(30);
      } else {
        // 360: the bar has no room; the mark is the Menu sheet's last line.
        await expect(bar).toBeHidden();
        await expect(page.locator(".sheet .sheet-mark .avm")).toBeHidden();
      }
      await page.locator("header.hd").screenshot({ path: join(OUT, `landing-bar-${w}.png`) });
      if (w === 360) {
        await page.getByRole("button", { name: "Menu" }).click();
        const inSheet = page.locator(".sheet .sheet-mark .avm");
        await expect(inSheet).toBeVisible();
        await expectMarkLink(inSheet);
        await page.screenshot({ path: join(OUT, `landing-menu-360.png`) });
        await page.getByRole("button", { name: "Close" }).click();
      }
      await foot.scrollIntoViewIfNeeded();
      await expect(foot).toBeVisible();
      await expect(foot.locator(".avm-word")).toBeVisible();
      const f = await page.evaluate(() => {
        const ft = document.querySelector("footer.ft")!;
        const kids = [...ft.children].map((e) => e.getBoundingClientRect());
        let overlap = false;
        for (let i = 0; i < kids.length; i++)
          for (let j = i + 1; j < kids.length; j++) {
            const a = kids[i]!;
            const b = kids[j]!;
            if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap = true;
          }
        const m = ft.querySelector(".avm")!.getBoundingClientRect();
        return { overlap, sideways: document.documentElement.scrollWidth > innerWidth, markOneLine: m.height < 24, inside: m.right <= innerWidth };
      });
      expect(f, `footer at ${w}`).toEqual({ overlap: false, sideways: false, markOneLine: true, inside: true });
      await page.locator("footer.ft").screenshot({ path: join(OUT, `landing-footer-${w}.png`) });
    }

    for (const w of [390, 1440]) {
      await size(page, w);
      await markAudit(page, false, `/ at ${w}`);
    }

    // The symbol file: loads on a fresh visit, small, and in the service worker's precache.
    const path = new URL(/url\("?([^")]+)"?\)/.exec(await bar.locator(".avm-sym").evaluate((e) => getComputedStyle(e).maskImage || getComputedStyle(e).webkitMaskImage))![1]!, origin).pathname;
    const img = await ctx.request.get(path);
    expect(img.status()).toBe(200);
    expect(img.headers()["content-type"]).toBe("image/png");
    const bytes = (await img.body()).length;
    expect(bytes).toBeLessThan(8000);
    const sw = await (await ctx.request.get("/sw.js")).text();
    expect(sw).toContain(`"${path}"`);
    // Once the worker runs (second load), its cache holds the file (after an update: the new
    // worker's own list, since the name carries the file's hash).
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    expect(await page.evaluate(async (p) => !!(await caches.match(p)), path)).toBe(true);
    console.log(`mark file ${path}: ${bytes} bytes, precached`);

    // A click opens the Aivorlabs site in a new tab (the page itself stays).
    await size(page, 1440);
    const [tab] = await Promise.all([ctx.waitForEvent("page"), bar.click()]);
    await tab.waitForLoadState("domcontentloaded").catch(() => {});
    expect(tab.url().startsWith(URL_OUT)).toBe(true);
    expect(new URL(page.url()).origin).toBe(origin);
    await tab.close();
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    await ctx.close();
  }
});

/** The small mark in the tile, and nothing about it wraps, overlaps or runs past the edge. */
async function smallMark(page: Page, scope: string, name: string) {
  const link = page.locator(`${scope} .avm-small`);
  await expect(link).toHaveCount(1);
  await expectMarkLink(link);
  for (const w of WIDTHS) {
    await size(page, w);
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeVisible();
    const r = await link.evaluate((e) => {
      const b = e.getBoundingClientRect();
      return { oneLine: b.height < 36, inside: b.right <= innerWidth && b.left >= 0, sideways: document.documentElement.scrollWidth > innerWidth, color: getComputedStyle(e).color };
    });
    expect(r, `${name} mark at ${w}`).toEqual({ oneLine: true, inside: true, sideways: false, color: r.color });
    expect(r.color).not.toBe(GREEN);
    await page.evaluate(() => scrollTo(0, 0));
    // The pointer off the page, so no hover colour shows in the picture.
    await page.mouse.move(0, 0);
    await page.screenshot({ path: join(OUT, `${name}-${w}.png`) });
    if (w === 1440) await markAudit(page, false, `${name} at ${w}`);
  }
  await size(page, 390);
}

/** The note under the form shows a failure in the text colour, never the accent green. */
async function expectErrorNote(page: Page, scope: string, text: RegExp) {
  const note = page.locator(`${scope} .note`).last();
  await expect(note).toHaveText(text);
  await expect(note).toHaveClass(/\berr\b/);
  const color = await note.evaluate((e) => getComputedStyle(e).color);
  expect(color).toBe(TEXT);
  expect(color).not.toBe(GREEN);
}

/** Makes the page's next POST /api/auth/code fail as if offline, then puts it back. */
async function sendFailsOnce(page: Page, click: () => Promise<void>) {
  await page.route("**/api/auth/code", (r) => (r.request().method() === "POST" ? r.abort("internetdisconnected") : r.continue()));
  try {
    await click();
    await expect(page.locator(".note.err")).toHaveText("Connect to the internet to load this.");
  } finally {
    await page.unroute("**/api/auth/code");
  }
}

test("Part D: the mark on the sign-up and sign-in steps and at the bottom of Settings; not on Today; error words not green", async ({ browser, baseURL }) => {
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const made: BrowserContext[] = [];
  const to = email("partd");
  try {
    await freshAuthMinute();
    // ------------------------------------------------ sign-up: /start/account
    const ctx = await browser.newContext();
    made.push(ctx);
    const page = await ctx.newPage();
    watch(page, origin, problems);
    await quizToCode(page, "Dee", to);
    await smallMark(page, ".acc", "start-code");
    await page.locator("#acc-code").fill("000000");
    await expectErrorNote(page, ".acc", /^That code is not right\. \d tries left\.$/);
    await page.screenshot({ path: join(OUT, "start-code-wrong-390.png") });
    // Back to the email step: its mark, and a failed send in the error style.
    await page.getByRole("button", { name: "Use a different email" }).click();
    await page.locator("#acc-email").fill(to);
    await smallMark(page, ".acc", "start-email");
    await sendFailsOnce(page, () => page.getByRole("button", { name: "Send my code" }).click());
    await expectErrorNote(page, ".acc", /^Connect to the internet to load this\.$/);
    await page.screenshot({ path: join(OUT, "start-email-error-390.png") });
    const code = await pageCode(page, () => page.getByRole("button", { name: "Send my code" }).click());
    await enterCode(page, "#acc-code", code);
    await page.waitForURL(/\/(age|app)$/, { timeout: 180_000 });
    if (page.url().endsWith("/age")) {
      await page.getByText("I am 18 or older.").click();
      await page.getByRole("button", { name: "Continue" }).click();
    }
    await page.waitForURL(/\/app$/, { timeout: 180_000 });

    // ------------------------------------------------ not on Today or the other app screens
    await expect(page.locator(".td-plan table, .td-empty").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".avm")).toHaveCount(0);
    for (const p of ["/app/you", "/app/coach", "/app/train", "/app/stats", "/app/ranks"]) {
      await page.goto(p);
      await expect(page.locator("main h1, main .h2").first()).toBeVisible({ timeout: 60_000 });
      await expect(page.locator(".avm"), `no mark on ${p}`).toHaveCount(0);
    }

    // ------------------------------------------------ the bottom of Settings
    await page.goto("/app/you/settings");
    const mark = page.locator("main .se-mark .avm-small");
    await expect(mark).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".avm")).toHaveCount(1);
    await expectMarkLink(mark);
    // The last thing in the page, and not under the phone's bottom bar once scrolled to the end.
    expect(await page.locator("main.app > *").last().evaluate((e) => e.classList.contains("se-mark"))).toBe(true);
    for (const w of WIDTHS) {
      await size(page, w);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      const r = await mark.evaluate((e) => {
        const b = e.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { reachable: !!hit && e.contains(hit), inside: b.right <= innerWidth, sideways: document.documentElement.scrollWidth > innerWidth };
      });
      expect(r, `Settings mark at ${w}`).toEqual({ reachable: true, inside: true, sideways: false });
      await page.screenshot({ path: join(OUT, `settings-bottom-${w}.png`) });
      if (w !== 360) await markAudit(page, true, `Settings at ${w}`);
    }

    // ------------------------------------------------ sign-in: /signin, a fresh browser
    const si = await browser.newContext();
    made.push(si);
    const sp = await si.newPage();
    watch(sp, origin, problems);
    await sp.goto("/signin");
    await sp.locator("#si-email").fill(to);
    await smallMark(sp, ".si .hero-l", "signin-email");
    await sendFailsOnce(sp, () => sp.getByRole("button", { name: "Send my code" }).click());
    await expectErrorNote(sp, ".si .hero-l", /^Connect to the internet to load this\.$/);
    await sp.screenshot({ path: join(OUT, "signin-email-error-390.png") });
    const code2 = await pageCode(sp, () => sp.getByRole("button", { name: "Send my code" }).click());
    await expect(sp.locator("#si-code")).toBeVisible();
    await smallMark(sp, ".si .hero-l", "signin-code");
    await sp.locator("#si-code").fill(code2 === "000000" ? "111111" : "000000");
    await expectErrorNote(sp, ".si .hero-l", /^That code is not right\. \d tries left\.$/);
    await sp.screenshot({ path: join(OUT, "signin-code-wrong-390.png") });
    await enterCode(sp, "#si-code", code2);
    await sp.waitForURL(/\/app$/, { timeout: 180_000 });
    await expect(sp.locator(".avm")).toHaveCount(0);
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    for (const c of made) {
      const s = await deleteUser(c).catch(() => 0);
      if (s === 200) break;
    }
    for (const c of made) await c.close();
  }
});
