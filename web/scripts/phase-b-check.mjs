// Clicks through the Phase B pages in headless Chromium and checks behaviour:
// menu sheet, scroll-following nav, links, in-app navigation, /age, the task
// sheet's focus trap, a task row tick, and the ?mock=1 switch.
//   node scripts/phase-b-check.mjs https://confidence-test.ethannikhil661.workers.dev
import { chromium } from "@playwright/test";

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/phase-b-check.mjs <base-url>");
  process.exit(2);
}
let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};
const browser = await chromium.launch();

// Phone: the menu sheet.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(base + "/", { waitUntil: "networkidle" });
  const menu = page.locator("button.menu");
  await menu.click();
  ok((await menu.innerText()) === "CLOSE" && (await menu.getAttribute("aria-expanded")) === "true" && (await page.locator("nav.sheet.open").isVisible()), "menu opens; the button reads Close");
  await page.keyboard.press("Escape");
  ok(!(await page.locator("nav.sheet").isVisible()) && (await menu.getAttribute("aria-expanded")) === "false", "Escape closes the sheet");
  await menu.click();
  await page.locator("nav.sheet a", { hasText: "Ranks" }).click();
  await page.waitForTimeout(800);
  ok(!(await page.locator("nav.sheet").isVisible()) && page.url().endsWith("#ranks"), "a sheet link closes it and jumps to #ranks");
  await page.close();
}

// Desktop: the nav follows the scroll; links; no "Looks" links; in-app navigation.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    window.__marker = 1;
    document.getElementById("ranks").scrollIntoView();
  });
  await page.waitForTimeout(800);
  ok((await page.locator("nav.top a.on").innerText()) === "RANKS", "the current nav link follows the scroll (Ranks)");
  const quiz = await page.locator("a.btn.p").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  ok(quiz.length === 3 && quiz.every((h) => h === "/start"), `every "Take the quiz" button goes to /start (${quiz.join(", ")})`);
  const footer = await page.locator("footer nav[aria-label=Site] a").evaluateAll((as) => as.map((a) => `${a.textContent}=${a.getAttribute("href")}`));
  ok(footer.join(" ") === "Terms=/terms Privacy=/privacy Sign in=/signin", `footer links: ${footer.join(" ")}`);
  ok(!(await page.locator("footer").innerText()).includes("LOOKS"), "no Looks links in the footer");
  ok((await page.locator("#note").innerText()) === "", "the preview note is gone (note line empty)");
  await page.locator("footer a", { hasText: "Terms" }).click();
  await page.waitForSelector("h1:has-text('Terms of use')");
  ok((await page.evaluate(() => window.__marker)) === 1 && (await page.title()) === "Terms · Confidence", "footer Terms opens /terms inside the app (no reload), title Terms · Confidence");
  await page.locator("header nav.top a", { hasText: "Today" }).click();
  await page.waitForTimeout(1000);
  ok(new URL(page.url()).pathname === "/" && page.url().endsWith("#today") && (await page.evaluate(() => window.scrollY)) > 300, "Today in the /terms header goes back to /#today and scrolls there");
  await page.close();
}

// /age: Continue waits for the tick; without a session it goes to /signin.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(base + "/age", { waitUntil: "networkidle" });
  const go = page.locator("button", { hasText: "Continue" });
  ok(await go.isDisabled(), "/age: Continue is disabled until ticked");
  await page.locator("label.cb").click();
  ok(await go.isEnabled(), "/age: ticking enables Continue");
  await go.click();
  await page.waitForURL(/\/signin$/);
  const ret = await page.evaluate(() => sessionStorage.getItem("return_to"));
  ok(ret === "/age", `/age without a session: 401 → /signin, return_to ${ret}`);
  await page.close();
}

// The component page (test build): the task sheet traps focus; a row ticks.
if (!process.argv.includes("--live")) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + "/dev/components", { waitUntil: "networkidle" });
  const opener = page.locator("button", { hasText: "Open the task sheet" });
  await opener.click();
  const dlg = page.locator(".dlg[aria-modal=true]");
  ok(await dlg.isVisible(), "task sheet opens");
  let inside = true;
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    inside &&= await page.evaluate(() => !!document.activeElement?.closest(".dlg[aria-modal=true]"));
  }
  ok(inside, "Tab stays inside the open sheet");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  ok(!(await dlg.isVisible()) && (await page.evaluate(() => document.activeElement?.textContent)) === "Open the task sheet", "Escape closes the sheet and focus returns to the opener");
  const row = page.locator("tr.tap", { hasText: "Firm greeting" });
  await row.click();
  ok((await row.getAttribute("class"))?.includes("done") && (await page.locator(".sum").first().innerText()).includes("2 of 4 done"), "ticking a task row: Done, and the summary strip moves to 2 of 4");
  await page.close();
}

// ?mock=1 is kept for the visit.
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(base + "/terms?mock=1", { waitUntil: "networkidle" });
  await page.locator("footer a", { hasText: "Privacy" }).click();
  await page.waitForSelector("h1:has-text('Privacy')");
  const txt = await page.locator("main").innerText();
  ok(txt.includes("PHOTOS") && !txt.includes("AUDIO"), "?mock=1 is kept: /privacy shows the sample text");
  await ctx.close();
}

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
