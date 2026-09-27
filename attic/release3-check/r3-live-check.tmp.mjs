import { chromium } from "@playwright/test";
const B = "https://confidence.etmarnadi.workers.dev", O = "shots/live-final";
const b = await chromium.launch();
const out = [];
const errs = [];
try {
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(B + "/signin", { waitUntil: "networkidle", timeout: 60000 });
  const notice = (await p.locator(".new-here").textContent({ timeout: 20000 }))?.trim();
  out.push(`signin notice: ${JSON.stringify(notice)}`);
  await p.screenshot({ path: `${O}/signin-390.png` });
  await p.goto(B + "/", { waitUntil: "networkidle" });
  await p.evaluate(() => localStorage.clear());
  await p.goto(B + "/start", { waitUntil: "networkidle" });
  await p.waitForURL(/\/start\/1$/, { timeout: 30000 });
  const q1 = (await p.locator(".qz-q h1").textContent({ timeout: 20000 }))?.trim();
  const opts = await p.locator(".qz-q").getByRole("radio").allTextContents();
  out.push(`start q1: ${JSON.stringify(q1)} options: ${JSON.stringify(opts.map((s) => s.trim()))} prog: ${(await p.locator(".qz-prog .mono").textContent())?.trim()}`);
  await p.screenshot({ path: `${O}/start-1-390.png` });
  for (const w of [390, 1440]) {
    await p.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
    const r = await p.goto(B + "/", { waitUntil: "networkidle" });
    const h1 = (await p.locator("h1").first().textContent())?.trim();
    const sw = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    out.push(`landing ${w}: status ${r.status()} h1 ${JSON.stringify(h1)} sideways ${sw}`);
    await p.screenshot({ path: `${O}/landing-${w}.png` });
    await p.screenshot({ path: `${O}/landing-${w}-full.png`, fullPage: true });
  }
} finally { await b.close(); }
console.log(out.join("\n")); console.log("page errors:", errs.length ? errs : "none");
