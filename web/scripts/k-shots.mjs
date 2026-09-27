// Calendar K: screenshots of the day row in sample mode (?mock=1) from a local preview of
// web/dist-test, and the phone measurements the spec asks for (all seven days on one row,
// each at least 40 px wide and 44 px tall, no sideways scroll, nothing overlapping).
//   node scripts/k-shots.mjs http://127.0.0.1:<port> shots/k
// Today in sample mode is Wed 23 Sep 2026 (src/mock.ts): today, Thu 24 (future), Tue 22
// (past), next week (no plan) and Mon 31 Aug (before joining). The landing sample follows
// the browser clock: the real date, plus a clock fixed on a Wednesday so later days show.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [base, out = "shots/k"] = process.argv.slice(2);
if (!base) throw new Error("usage: node scripts/k-shots.mjs <base url> [out dir]");
mkdirSync(out, { recursive: true });
const WIDTHS = [390, 360, 1440];
const problems = [];
const lines = [];
// Nothing here may reach a Worker: every /api or /status request is stopped and listed.
const apiHits = [];
const noApi = (ctx) =>
  ctx.route(/\/(api|status)(\/|$|\?)/, (route) => {
    apiHits.push(route.request().url());
    return route.abort();
  });

async function measure(page, where) {
  return page.evaluate((where) => {
    const doc = document.documentElement;
    const cells = [...document.querySelectorAll('[role="tab"]')].map((b) => b.getBoundingClientRect());
    const list = document.querySelector('[role="tablist"]')?.getBoundingClientRect();
    const tile = document.querySelector('[role="tablist"]')?.closest(".tile")?.getBoundingClientRect();
    const nav = [...document.querySelectorAll(".dr-b")].map((b) => b.getBoundingClientRect());
    const tops = new Set(cells.map((c) => Math.round(c.top)));
    const overlap = cells.some((a, i) => cells.some((b, j) => i < j && a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top && b.bottom > a.top));
    const selected = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((b) => b.getAttribute("aria-label"));
    return {
      where,
      scroll: doc.scrollWidth > doc.clientWidth,
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      n: cells.length,
      rows: tops.size,
      minW: Math.min(...cells.map((c) => c.width)),
      minH: Math.min(...cells.map((c) => c.height)),
      navMinW: nav.length ? Math.min(...nav.map((c) => c.width)) : null,
      navMinH: nav.length ? Math.min(...nav.map((c) => c.height)) : null,
      overlap,
      listW: list ? Math.round(list.width) : null,
      tileW: tile ? Math.round(tile.width) : null,
      outside: cells.some((c) => c.left < 0 || c.right > doc.clientWidth),
      selected,
      table: document.querySelector('[role="tabpanel"] table') ? document.querySelector('[role="tabpanel"] thead')?.textContent : null,
      boxes: document.querySelectorAll('[role="tabpanel"] td.cbx').length,
      strip: document.querySelector('[role="tabpanel"] .sum')?.textContent ?? null,
      empty: document.querySelector('[role="tabpanel"] .dt-empty')?.textContent ?? null,
    };
  }, where);
}

async function shot(page, name, where) {
  const m = await measure(page, where);
  lines.push(`${name}: ${JSON.stringify(m)}`);
  if (m.scroll) problems.push(`${name}: sideways scroll ${m.scrollWidth} > ${m.clientWidth}`);
  if (m.n !== 7 || m.rows !== 1) problems.push(`${name}: ${m.n} days on ${m.rows} rows`);
  if (m.minW < 40 || m.minH < 44) problems.push(`${name}: a day is ${m.minW} x ${m.minH}`);
  if (m.navMinH !== null && (m.navMinH < 44 || m.navMinW < 40)) problems.push(`${name}: a week button is ${m.navMinW} x ${m.navMinH}`);
  if (m.overlap || m.outside) problems.push(`${name}: days overlap or leave the screen`);
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  // The day row and the list alone, for a closer look.
  const tile = page.locator('[role="tablist"]').locator("xpath=ancestor::div[contains(@class,'tile')][1]");
  await tile.screenshot({ path: join(out, `${name}-tile.png`) });
}

const browser = await chromium.launch();
try {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
    await noApi(ctx);
    const page = await ctx.newPage();
    page.on("console", (msg) => /Service Worker registration blocked/.test(msg.text()) || problems.push(`console at ${w}: ${msg.text()}`));
    page.on("pageerror", (e) => problems.push(`page error at ${w}: ${e.message}`));
    await page.goto(`${base}/app?mock=1`, { waitUntil: "networkidle" });
    await page.waitForSelector('[role="tab"]');
    await shot(page, `today-${w}`, "Today: today");
    await page.click("#day-2026-09-24");
    await page.waitForSelector('[role="tabpanel"] .dt-note');
    await shot(page, `today-future-${w}`, "Today: Thu 24 (future)");
    await page.click("#day-2026-09-22");
    await page.waitForFunction(() => document.querySelector('[role="tabpanel"] thead')?.textContent?.includes("Earned"));
    await shot(page, `today-past-${w}`, "Today: Tue 22 (past)");
    await page.click('button[aria-label="Next week"]');
    await page.waitForSelector("#day-2026-09-29");
    await page.waitForSelector('[role="tabpanel"] .dt-empty');
    await shot(page, `today-nextweek-${w}`, "Today: next week (no plan)");
    for (let i = 0; i < 4; i++) await page.click('button[aria-label="Previous week"]');
    await page.waitForSelector("#day-2026-08-31");
    await page.click("#day-2026-08-31");
    await page.waitForFunction(() => document.querySelector('[role="tabpanel"] .dt-empty')?.textContent?.includes("Before you joined"));
    await shot(page, `today-beforejoined-${w}`, "Today: Mon 31 Aug (before joining)");
    // Keyboard: Today, then arrow keys move and pick.
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await page.focus("#day-2026-09-23");
    await page.keyboard.press("ArrowLeft");
    const kb = await page.evaluate(() => [document.activeElement?.id, document.querySelector('[role="tab"][aria-selected="true"]')?.id]);
    lines.push(`keyboard at ${w}: ArrowLeft from today → focus ${kb[0]}, selected ${kb[1]}`);
    if (kb[0] !== "day-2026-09-22" || kb[1] !== "day-2026-09-22") problems.push(`keyboard at ${w}: ${kb}`);
    await ctx.close();

    // The landing sample: the real date, then a Wednesday so later days show.
    for (const [label, fixed] of [
      ["real", null],
      ["wed", new Date("2026-09-23T12:00:00")],
    ]) {
      const lc = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
      await noApi(lc);
      const lp = await lc.newPage();
      if (fixed) await lp.clock.setFixedTime(fixed);
      lp.on("console", (msg) => /Service Worker registration blocked/.test(msg.text()) || problems.push(`landing console at ${w}: ${msg.text()}`));
      await lp.goto(`${base}/`, { waitUntil: "networkidle" });
      await lp.locator("#day").scrollIntoViewIfNeeded();
      await shot(lp, `landing-${label}-today-${w}`, `Landing (${label}): today`);
      const tabs = lp.locator('#day [role="tab"]');
      const other = label === "real" ? 1 : 5; // Tue (past) on the real date; Sat (future) on the Wednesday
      await tabs.nth(other).click();
      await shot(lp, `landing-${label}-other-${w}`, `Landing (${label}): day ${other + 1} of the week`);
      if (label === "wed") {
        await tabs.nth(0).click();
        await shot(lp, `landing-wed-past-${w}`, "Landing (wed): Monday (past)");
      }
      await lc.close();
    }
  }
} finally {
  await browser.close();
}
console.log(lines.join("\n"));
console.log(`requests to /api or /status stopped: ${apiHits.length}${apiHits.length ? ` (${[...new Set(apiHits.map((u) => new URL(u).pathname))].join(", ")})` : ""}`);
console.log(problems.length ? `PROBLEMS:\n${problems.join("\n")}` : "no problems");
process.exit(problems.length ? 1 : 0);
