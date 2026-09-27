// Release 2 (27 Sep 2026): the READ-ONLY look at the live site after the deploy. No sign-up,
// no sign-in, no code request: any POST, PUT, PATCH or DELETE to /api is stopped before it
// leaves the browser (and counted as a problem). Terms and Privacy through GET; the landing
// page at 390 and 1440 (the sample day row: 7 days, today picked); /start → question 1.
// Screenshots in web/shots/live2/.   node web/scripts/live2-check.mjs [url]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = (process.argv[2] ?? "https://confidence.etmarnadi.workers.dev").replace(/\/+$/, "");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "shots", "live2");
mkdirSync(OUT, { recursive: true });
const problems = [];
const say = (ok, what, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"}  ${what}${detail ? `  (${detail})` : ""}`);
  if (!ok) problems.push(what);
};

const terms = await (await fetch(`${BASE}/api/legal/terms`)).json();
const privacy = await (await fetch(`${BASE}/api/legal/privacy`)).json();
say(!/invite only/i.test(terms.markdown), "/api/legal/terms has no \"invite only\"", `updated ${terms.updated}`);
say(/Google Apps Script/.test(privacy.markdown), "/api/legal/privacy names Google Apps Script", `updated ${privacy.updated}`);

const browser = await chromium.launch();
const apiSeen = [];
for (const w of [390, 1440]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 } });
  await ctx.route("**/api/**", (route) => {
    const r = route.request();
    apiSeen.push(`${r.method()} ${new URL(r.url()).pathname}`);
    if (r.method() !== "GET") {
      problems.push(`stopped ${r.method()} ${r.url()}`);
      return route.abort();
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const day = page.locator("#day");
  await day.scrollIntoViewIfNeeded();
  const tabs = await day.locator('[role="tab"]').count();
  const picked = await day.locator('[role="tab"][aria-selected="true"]').getAttribute("aria-label");
  const sum = await day.locator(".sum span").first().innerText();
  say(tabs === 7 && /today/.test(picked ?? ""), `landing ${w}: the sample day row, 7 days, today picked`, `${tabs} days; "${picked}"; "${sum}"`);
  const wide = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  say(wide[0] <= wide[1], `landing ${w}: no sideways scroll`, `${wide[0]}/${wide[1]}`);
  await day.screenshot({ path: join(OUT, `landing-day-${w}.png`) });
  await page.screenshot({ path: join(OUT, `landing-${w}.png`), fullPage: true });
  const xfo = (await (await page.request.get(`${BASE}/`)).headers())["x-frame-options"];
  if (w === 390) say(xfo === "DENY", "landing page: X-Frame-Options DENY (R1-28, web/public/_headers)", String(xfo));
  if (w === 390) {
    await page.goto(`${BASE}/start`, { waitUntil: "networkidle" });
    await page.waitForURL(/\/start\/1$/, { timeout: 30_000 }).catch(() => undefined);
    // innerText carries the CSS capitals ("QUESTION 1 OF 20"), so the match ignores case.
    const text = await page.locator("body").innerText();
    const q = (text.match(/Question 1 of \d+/i) ?? [""])[0];
    const ask = (text.match(/Are you 18 or older\?/i) ?? [""])[0];
    say(/\/start\/1$/.test(page.url()) && !!q && !!ask, "/start opens question 1", `${new URL(page.url()).pathname}; "${q}", "${ask}"`);
    await page.screenshot({ path: join(OUT, "start-390.png"), fullPage: true });
  }
  await ctx.close();
}
await browser.close();
console.log(`API requests the pages made: ${[...new Set(apiSeen)].join(", ") || "none"}`);
console.log(problems.length ? `PROBLEMS: ${problems.join(" | ")}` : "all read-only live checks passed");
process.exit(problems.length ? 1 : 0);
