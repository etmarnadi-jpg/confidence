// Full-page screenshots at the design spec §5 widths, with the checks that go
// with them: sideways scroll, console output, and any request that leaves the
// page's own origin.
//   node scripts/shots.mjs <base-url> <out-dir> <path,path,...> [widths]
// Example: node scripts/shots.mjs https://confidence-test.ethannikhil661.workers.dev shots/phase-b /,/terms 390,1440
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base, out, pageList, widthList] = process.argv.slice(2);
if (!base || !out || !pageList) {
  console.error("usage: node scripts/shots.mjs <base-url> <out-dir> <paths> [widths]");
  process.exit(2);
}
const widths = (widthList ?? "320,360,390,768,1024,1440,1920").split(",").map(Number);
const pages = pageList.split(",");
mkdirSync(out, { recursive: true });
const origin = new URL(base).origin;
const browser = await chromium.launch();
let problems = 0;
for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: 1, serviceWorkers: "allow" });
  const page = await ctx.newPage();
  const logs = [];
  const external = [];
  page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) external.push(u);
  });
  for (const p of pages) {
    logs.length = 0;
    external.length = 0;
    await page.goto(base + p, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, title: document.title }));
    const name = p.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "home";
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
    const issues = [];
    if (r.sw > r.iw) issues.push(`scrolls sideways ${r.sw} > ${r.iw}`);
    if (logs.length) issues.push(`console: ${logs.join(" | ")}`);
    if (external.length) issues.push(`external: ${external.join(", ")}`);
    problems += issues.length;
    console.log(`${p} @${w} "${r.title}"${issues.length ? "\n   " + issues.join("\n   ") : " ok"}`);
  }
  await ctx.close();
}
await browser.close();
process.exit(problems ? 1 : 0);
