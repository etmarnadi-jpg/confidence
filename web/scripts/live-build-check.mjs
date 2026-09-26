// Fix round (BH-04, 8.34): the LIVE build (web/dist, no sample data, no review switches)
// opened screen by screen with a real signed-in test user, to prove that no screen of the
// live bundle reaches for the sample module (swapped for an empty one there).
//   npx vite preview --outDir dist --port 4173   (its /api goes to the TEST Worker)
//   node scripts/live-build-check.mjs http://localhost:4173
// Makes one test user through the TEST Worker's bypass (the secret is read from the
// secrets folder and never printed), visits every screen, checks ?mock=1 and ?state=empty
// change nothing, then deletes the user. Fails on a page error, a console error other
// than an expected 4xx, a request to another origin, or an empty page.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/live-build-check.mjs <preview-url>");
  process.exit(2);
}
const origin = new URL(base).origin;
const bypass = readFileSync(join(homedir(), "ethan", "secrets", "test-magic-bypass"), "utf8").trim();
const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base, viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on("console", (m) => {
  if (m.type() === "error" && !/status of (401|403|404|409)/.test(m.text())) problems.push(`console: ${m.text()} @ ${page.url()}`);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
page.on("request", (r) => {
  const u = r.url();
  if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
});

const email = `c-live-${Date.now().toString(36)}@test.invalid`;
// Part A: the emailed sign-in code (it comes back in the body with the test bypass).
const sent = await ctx.request.post("/api/auth/code", { data: { email, invite_code: "TEST-OPEN" }, headers: { "x-test-bypass": bypass, "x-test-resend-after": "0" } });
const { code } = await sent.json();
const v = await ctx.request.post("/api/auth/code/verify", { data: { email, code } });
if (v.status() !== 200) throw new Error(`verify ${v.status()}`);
await ctx.request.post("/api/auth/confirm-age", { data: { confirmed: true } });
await ctx.request.post("/api/programs/mindset-reset/start");
const username = `live_${Date.now().toString(36).slice(-5)}`;
await ctx.request.patch("/api/profile", { data: { username } });
console.log(`user made (${email.replace(/@.*/, "@…")}, ${username})`);

const screens = [
  "/", "/signin", "/terms", "/privacy", "/start", "/app", "/app/ranks", "/app/train", "/app/focus", "/app/breathe",
  "/app/coach", "/app/coach/physique", "/app/coach/food", "/app/coach/posture", "/app/coach/outfit", "/app/coach/voice",
  "/app/coach/chat", "/app/coach/recipes", "/app/stats", "/app/you", "/app/you/friends", "/app/you/challenges",
  "/app/you/settings", "/admin", "/no-such-page",
];
let seen = 0;
try {
  for (const s of screens) {
    await page.goto(s);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await page.waitForTimeout(400);
    const h = await page.locator("main h1, main h2").count();
    const text = (await page.locator("main").innerText().catch(() => "")).trim();
    if (!h || text.length < 10) problems.push(`empty page: ${s}`);
    if (/sam_4821|SAM4821K|nora_3380|2,340 XP/.test(text) && s !== "/") problems.push(`sample data on ${s}`);
    seen++;
  }
  // The review switches do nothing in the live build.
  await page.goto("/app/you?mock=1");
  await page.waitForLoadState("networkidle").catch(() => undefined);
  const you = await page.locator("main").innerText();
  if (!you.includes(username) || you.includes("sam_4821")) problems.push("?mock=1 changed /app/you");
  await page.goto("/app?state=empty");
  await page.waitForLoadState("networkidle").catch(() => undefined);
  if ((await page.locator(".td-plan table").count()) !== 1) problems.push("?state=empty changed /app (no plan table)");
  const mockKept = await page.evaluate(() => sessionStorage.getItem("mock"));
  if (mockKept) problems.push("?mock=1 was kept in sessionStorage");
  console.log(`${seen} screens opened; ?mock=1 and ?state=empty checked`);
} finally {
  const del = await ctx.request.delete("/api/account", { data: { confirm: "DELETE" } });
  console.log(`user deleted: ${del.status()}`);
  await browser.close();
}
if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log("0 problems");
