// Sample-mode (?mock=1) walk of the Phase F screens, for review: You, Friends (add by
// username and by code, accept, a friend's sheet, TOP 100), Challenges (the new
// challenge sheet, accept), Settings (a change, the password sheet, the delete
// confirm, notifications on) and Admin (a new code), plus every ?state= of the five
// views. Screenshots at 390 and 1440 into the given folder. Fails on sideways
// scroll, console errors or a request to another origin.
//   node scripts/phase-f-mock.mjs <base-url> <out-dir>
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base, out] = process.argv.slice(2);
if (!base || !out) {
  console.error("usage: node scripts/phase-f-mock.mjs <base-url> <out-dir>");
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const origin = new URL(base).origin;
const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") problems.push(`console ${m.type()}: ${m.text()} @ ${page.url()}`);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message} @ ${page.url()}`));
page.on("request", (r) => {
  const u = r.url();
  if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) problems.push(`external: ${u}`);
});

async function shoot(name, full = true) {
  for (const w of [390, 1440]) {
    await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
    await page.evaluate(() => document.fonts.ready);
    if (full) await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    if (r.sw > r.iw) problems.push(`sideways ${r.sw} > ${r.iw}: ${name}-${w}`);
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: full });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

const expectText = async (text) => {
  try {
    await page.getByText(text, { exact: true }).first().waitFor({ timeout: 5000 });
  } catch {
    problems.push(`missing text "${text}" @ ${page.url()}`);
  }
};

await page.goto(`${base}/app/you?mock=1`);
await page.waitForSelector(".yu-links");
await shoot("you");

// Friends: add by username, by code, accept, a friend's sheet, TOP 100.
await page.goto(`${base}/app/you/friends`);
await page.waitForSelector("table");
await page.locator("#fr-add").fill("ben_7713");
await page.getByRole("button", { name: "Add", exact: true }).click();
await expectText("Request sent.");
await page.locator("#fr-add").fill("PRIYA22Q");
await page.getByRole("button", { name: "Add", exact: true }).click();
await expectText("You and priya_2210 are friends.");
await page.getByRole("button", { name: "Accept" }).click();
await expectText("You and theo_1204 are friends.");
await shoot("friends");
await page.getByRole("row", { name: /^leo_0907/ }).click();
await page.waitForSelector("[role=dialog]");
await shoot("sheet-friend", false);
await page.getByRole("button", { name: "Close" }).click();
await page.getByRole("radio", { name: "Top 100" }).click();
await shoot("friends-top");

// Challenges: the sheet, send, accept.
await page.goto(`${base}/app/you/challenges`);
await page.waitForSelector("table");
await shoot("challenges");
await page.getByRole("button", { name: "New challenge" }).first().click();
await page.waitForSelector("[role=dialog]");
await page.getByRole("dialog").getByRole("radio", { name: /maya_5531/ }).click();
await page.getByRole("dialog").getByRole("radio").nth(4).click();
await shoot("sheet-challenge", false);
await page.getByRole("button", { name: "Send challenge" }).click();
await expectText("Challenge sent to maya_5531.");
await page.getByRole("button", { name: "Accept" }).click();
await expectText("Challenge on. Ends Sun 27 Sep.");
await shoot("challenges-after");

// Settings: a change, notifications, the password sheet, the delete confirm.
await page.goto(`${base}/app/you/settings`);
await page.waitForSelector(".se-grp");
await page.getByText("Streak at risk").click();
await expectText("Saved.");
const on = page.getByRole("button", { name: "Turn on notifications" });
if (await on.count()) {
  await on.click();
  await expectText("Notifications on. Send a test to check.");
}
await shoot("settings");
await page.getByRole("button", { name: "Set a password" }).click();
await page.waitForSelector("[role=dialog]");
await shoot("sheet-password", false);
await page.getByRole("button", { name: "Close" }).click();
await page.getByRole("button", { name: "Delete my account" }).click();
await page.waitForSelector("[role=dialog]");
await page.locator("#confirm-delete").fill("DELETE");
await shoot("sheet-delete", false);
await page.getByRole("button", { name: "Cancel" }).click();

// Admin: a new code.
await page.goto(`${base}/admin`);
await page.waitForSelector(".facts");
await page.getByRole("button", { name: "New code" }).click();
await page.waitForSelector("[role=dialog]");
await shoot("sheet-code", false);
await page.getByRole("button", { name: "Make code" }).click();
await expectText("New code NEW-001.");
await shoot("admin");

for (const [name, path] of [
  ["you", "/app/you"],
  ["friends", "/app/you/friends"],
  ["challenges", "/app/you/challenges"],
  ["settings", "/app/you/settings"],
  ["admin", "/admin"],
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
