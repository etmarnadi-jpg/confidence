// Fix round 1 (27 Sep 2026): screenshots of every screen the round changed, at 390, 360 and
// 1440, from web/dist-test served by this script itself (no Worker: every /api and /status
// request is answered here from made-up data, or stopped and listed). Most screens run in
// sample mode (?mock=1); /signin's wrong code, the 404 page and the legal pages run in normal
// mode with the few API answers they need faked here.
//   npm run build:web:test (in the app folder), then: node scripts/x1-shots.mjs [out dir]
// Prints one line per shot (sideways scroll, what was checked) and fails on any problem.
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "..", "dist-test");
const out = process.argv[2] ?? join(here, "..", "shots", "x1");
mkdirSync(out, { recursive: true });
const WIDTHS = [390, 360, 1440];

// ---- a static server for dist-test with the single-page fallback (as Workers Static Assets)
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = join(dist, path);
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory() || path === "/_headers") file = join(dist, "index.html");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---- the legal text as the Worker now serves it (src/routes/legal.ts)
const legalSrc = readFileSync(join(here, "..", "..", "src", "routes", "legal.ts"), "utf8");
const UPDATED = legalSrc.match(/export const UPDATED = "([^"]+)"/)[1];
const doc = (name) => legalSrc.split(`export const ${name} = \``)[1].split("`;")[0].replaceAll("${UPDATED}", UPDATED);
const LEGAL = { terms: { title: "Terms of use", updated: UPDATED, markdown: doc("TERMS") }, privacy: { title: "Privacy", updated: UPDATED, markdown: doc("PRIVACY") } };

const problems = [];
const stopped = [];
const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
async function api(ctx) {
  await ctx.route(/\/(api|status)(\/|$|\?)/, (route) => {
    const u = new URL(route.request().url());
    const m = route.request().method();
    if (u.pathname === "/api/legal/terms") return json(route, 200, LEGAL.terms);
    if (u.pathname === "/api/legal/privacy") return json(route, 200, LEGAL.privacy);
    if (u.pathname === "/api/auth/code" && m === "POST") return json(route, 200, { sent: true, expires_in_seconds: 900, resend_after_seconds: 60 });
    if (u.pathname === "/api/auth/code/verify" && m === "POST") return json(route, 400, { error: { code: "code_wrong", message: "That code is not right. 4 tries left.", tries_left: 4 } });
    stopped.push(`${m} ${u.pathname}`);
    return route.abort();
  });
}

async function measure(page) {
  return page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
}
async function shot(page, name, extra = {}) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  const m = await measure(page);
  if (m.sw > m.cw) problems.push(`${name}: sideways scroll ${m.sw} > ${m.cw}`);
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: extra.full ?? true });
  console.log(`${name}: scroll ${m.sw}/${m.cw}${extra.note ? ` · ${extra.note}` : ""}`);
}

const browser = await chromium.launch();
try {
  for (const w of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
    await api(ctx);
    const page = await ctx.newPage();
    page.on("console", (msg) => /Service Worker registration blocked|status of 400/.test(msg.text()) || problems.push(`console at ${w}: ${msg.text()}`));
    page.on("pageerror", (e) => problems.push(`pageerror at ${w}: ${e.message}`));

    // R1-13 and R1-14: the landing top (Sign in; a friend's invite line) and the menu.
    await page.goto(`${base}/?mock=1&invite=SAM4821K`);
    await page.locator("#note").waitFor();
    const note = await page.locator("#note").innerText();
    if (note !== "Sam invited you. Take the quiz and you will be friends.") problems.push(`landing ${w}: invite note "${note}"`);
    const heroIn = await page.locator(".hero-in").boundingBox();
    const barIn = await page.locator("header .hd-signin").isVisible();
    await shot(page, `landing-top-${w}`, { full: false, note: `invite note ok; "Have an account? Sign in" at y=${Math.round(heroIn.y)}; bar Sign in ${barIn ? "shown" : "hidden"}` });
    if (w < 800) {
      await page.getByRole("button", { name: "Menu" }).click();
      const sx = await page.locator(".sheet a.sheet-x").innerText();
      await shot(page, `landing-menu-${w}`, { full: false, note: `menu last tile "${sx}"` });
      await page.getByRole("button", { name: "Close" }).click();
    }
    // R1-20, R1-21: the sample day's strip and caption.
    await page.locator("#day").scrollIntoViewIfNeeded();
    const strip = await page.locator("#day .sum").innerText();
    const sub = await page.locator("#day .sh p").first().innerText().catch(() => "");
    await page.locator("#day").screenshot({ path: join(out, `landing-day-${w}.png`) });
    console.log(`landing-day-${w}: strip "${strip.replace(/\s+/g, " ")}" · caption "${sub}"`);

    // R1-24: question 1 with earlier answers (the preview tile is shown from 1101 px).
    await page.goto(`${base}/?mock=1`);
    await page.evaluate(() => localStorage.setItem("pending_quiz", JSON.stringify({ age_18: true, confidence_now: 3, speaking_confidence: 4, scary_situations: ["parties", "phone_calls"], gym_days: 2 })));
    await page.goto(`${base}/start/1?mock=1`);
    await page.locator(".qz-q").waitFor();
    await shot(page, `quiz-q1-earlier-${w}`, { note: `earlier note ${await page.locator(".qz-earlier").isVisible() ? "shown" : "hidden (the preview tile is desktop only)"}` });

    // R1-15, R1-16, R1-17: the email step, then its code step.
    // Sample mode sends the sample answers when none are kept here.
    await page.evaluate(() => localStorage.removeItem("pending_quiz"));
    await page.goto(`${base}/start/account?mock=1`);
    await page.locator("#acc-email").waitFor();
    const checkboxes = await page.locator("#acc-18").count();
    if (checkboxes) problems.push(`account ${w}: the 18+ checkbox is still there`);
    await shot(page, `account-email-${w}`, { note: `line "${await page.locator(".acc-line").innerText()}", 18+ boxes ${checkboxes}, next tile ${await page.locator(".acc-next").isVisible() ? "shown" : "hidden"}` });
    await page.locator("#acc-email").fill("sam@example.com");
    await page.getByRole("button", { name: "Send my code" }).click();
    await page.locator("#acc-code").waitFor();
    await shot(page, `account-code-${w}`);

    // R1-19, R1-20: Today (the Workout goal and the strip) and Train.
    await page.goto(`${base}/app?mock=1`);
    await page.locator(".td-plan").waitFor();
    const tStrip = await page.locator(".td-plan .sum").first().innerText();
    await shot(page, `today-${w}`, { note: `strip "${tStrip.replace(/\s+/g, " ")}"; ${(await page.getByText("Workout goal").count()) ? "Workout goal shown" : "NO Workout goal"}` });
    await page.goto(`${base}/app/train?mock=1`);
    await page.getByText("Workout goal").first().waitFor();
    await shot(page, `train-${w}`);
    await ctx.close();

    // Normal mode (no sample data): /signin's wrong code, the 404 page, Terms and Privacy.
    const c2 = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: 1, serviceWorkers: "block" });
    await api(c2);
    const p2 = await c2.newPage();
    p2.on("console", (msg) => /Service Worker registration blocked|status of 400/.test(msg.text()) || problems.push(`console at ${w}: ${msg.text()}`));
    p2.on("pageerror", (e) => problems.push(`pageerror at ${w}: ${e.message}`));
    await p2.goto(`${base}/signin`);
    await p2.locator("#si-email").fill("sam@example.com");
    await p2.getByRole("button", { name: "Send my code" }).click();
    await p2.locator("#si-code").fill("000000");
    await p2.locator("#si-code-msg").waitFor();
    const gap = await p2.evaluate(() => document.getElementById("si-code-msg").getBoundingClientRect().top - document.getElementById("si-code").getBoundingClientRect().bottom);
    await shot(p2, `signin-code-wrong-${w}`, { note: `"${await p2.locator("#si-code-msg").innerText()}" ${Math.round(gap)} px under the field` });
    await p2.goto(`${base}/nope-404`);
    await p2.getByRole("link", { name: "Home" }).waitFor();
    await shot(p2, `notfound-${w}`, { note: `button "${await p2.locator(".nf .btn").innerText()}" → ${await p2.locator(".nf .btn").getAttribute("href")}` });
    for (const page of ["terms", "privacy"]) {
      await p2.goto(`${base}/${page}`);
      await p2.locator("main h1, main h2").first().waitFor();
      await p2.waitForTimeout(300);
      await shot(p2, `${page}-${w}`);
    }
    await c2.close();
  }
} finally {
  await browser.close();
  server.close();
}
const unexpected = stopped.filter((s) => !/^GET \/api\/auth\/me$/.test(s));
console.log(`API requests stopped (no Worker reached): ${stopped.length}${stopped.length ? ` (${[...new Set(stopped)].join(", ")})` : ""}`);
if (unexpected.length) problems.push(`requests that were not expected: ${[...new Set(unexpected)].join(", ")}`);
if (problems.length) {
  console.log(`PROBLEMS:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`all shots in ${out}`);
