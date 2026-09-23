// Sample-mode (?mock=1) walk of the Phase E screens, for review: every scan to its
// result, voice with a typed transcript, a streamed chat reply, three recipes and
// Stats, plus every ?state= of the Coach, scan, voice, chat, recipe and Stats views.
// Screenshots at 390 and 1440 into the given folder. Fails on sideways scroll,
// console errors or a request to another origin.
//   node scripts/phase-e-mock.mjs <base-url> <out-dir>
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const [base, out] = process.argv.slice(2);
if (!base || !out) {
  console.error("usage: node scripts/phase-e-mock.mjs <base-url> <out-dir>");
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const fx = (f) => fileURLToPath(new URL(`../../test/fixtures/${f}`, import.meta.url));
const origin = new URL(base).origin;
const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
// Headless Chromium has no microphone: take speech recognition away so the typed box shows.
await ctx.addInitScript(() => {
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
});
const page = await ctx.newPage();
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") problems.push(`console ${m.type()}: ${m.text()} @ ${page.url()}`);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
page.on("request", (r) => {
  const u = r.url();
  if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
});

async function shoot(name) {
  for (const w of [390, 1440]) {
    await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    if (r.sw > r.iw) problems.push(`sideways ${r.sw} > ${r.iw}: ${name}-${w}`);
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

await page.goto(`${base}/app/coach?mock=1`);
await page.waitForSelector("table");

const scans = [
  { kind: "physique", files: [["#sc-front", "physique-1.jpg"]], save: true },
  { kind: "food", files: [["#sc-image", "food-2.jpg"]], save: false },
  { kind: "posture", files: [["#sc-side", "posture-1.jpg"]], save: false },
  { kind: "outfit", files: [["#sc-image", "outfit-1.jpg"]], save: true, occasion: "Job interview" },
];
for (const s of scans) {
  await page.goto(`${base}/app/coach/${s.kind}`);
  for (const [sel, f] of s.files) await page.setInputFiles(sel, fx(f));
  if (s.occasion) await page.getByRole("button", { name: s.occasion }).click();
  if (s.save) await page.getByText("Save to my progress").click();
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await page.waitForSelector(".rb-foot", { timeout: 20000 });
  await shoot(`result-${s.kind}`);
}

await page.goto(`${base}/app/coach/voice`);
await page.getByRole("button", { name: "Record" }).click();
await page.locator("#vc-typed").fill("Um, so, I used to think running was pointless. Then I tried it and I liked it.");
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Stop" }).click();
await page.waitForSelector(".rb-foot", { timeout: 20000 });
await shoot("result-voice");

await page.goto(`${base}/app/coach/chat`);
await page.locator("#chat-text").fill("How do I build a morning habit?");
await page.getByRole("button", { name: "Send" }).click();
await page.waitForSelector(".caret");
await shoot("chat-streaming");
await page.waitForSelector(".caret", { state: "detached", timeout: 20000 });
await page.locator("#chat-text").fill("And if I miss a day?");
await page.getByRole("button", { name: "Send" }).click();
await page.waitForSelector(".caret");
await page.getByRole("link", { name: "Today" }).first().click();
await page.waitForURL(/\/app$/);
// Back inside the app (a reload would forget the visit's copy).
await page.getByRole("link", { name: "Coach" }).first().click();
await page.getByRole("row", { name: /^Chat\./ }).click();
await page.waitForURL(/\/app\/coach\/chat$/);
await page.waitForSelector("text=Stopped.");
await shoot("chat-stopped");

await page.goto(`${base}/app/coach/recipes`);
await page.locator("#rc-text").fill("chicken, rice, broccoli, garlic, lemon");
await page.getByRole("radio", { name: "Lose" }).click();
await page.getByRole("button", { name: "Make 3 recipes" }).click();
await page.waitForSelector(".rc-card", { timeout: 20000 });
await page.getByRole("button", { name: "Save these" }).click();
await page.waitForSelector("text=Saved.");
await shoot("result-recipes");

for (const [name, path] of [
  ["coach", "/app/coach"],
  ["physique", "/app/coach/physique"],
  ["voice", "/app/coach/voice"],
  ["chat", "/app/coach/chat"],
  ["recipes", "/app/coach/recipes"],
  ["stats", "/app/stats"],
]) {
  for (const st of ["loading", "empty", "error", "limit", "offline", "coach"]) {
    await page.goto(`${base}${path}?state=${st}`);
    await page.waitForTimeout(300);
    await shoot(`state-${name}-${st}`);
  }
}

await browser.close();
console.log(problems.length ? problems.join("\n") : "0 problems");
process.exit(problems.length ? 1 : 0);
