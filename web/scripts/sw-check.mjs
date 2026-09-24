// Service-worker checks (FULL-BUILD-SPEC §1.9 and the Phase B check line):
// 1. the worker installs and controls the page on the second load;
// 2. with it installed, a browser navigation to /api/auth/verify?token=x still
//    reaches the Worker (302 to /?signed_in=0&error=invalid_link), not the shell;
// 3. /status and an /api fetch are never answered by the service worker;
// 4. offline, /terms still loads (the cached shell) and shows the Offline tile.
//   node scripts/sw-check.mjs https://confidence-test.ethannikhil661.workers.dev
import { chromium } from "@playwright/test";

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/sw-check.mjs <base-url>");
  process.exit(2);
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ serviceWorkers: "allow", viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const seen = [];
page.on("response", (r) => seen.push({ url: r.url(), status: r.status(), sw: r.fromServiceWorker() }));
let failed = 0;
const ok = (cond, what) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

await page.goto(base + "/", { waitUntil: "networkidle" });
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload({ waitUntil: "networkidle" });
const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
ok(controlled, "service worker installed and controlling the page on the second load");
const cached = await page.evaluate(async () => (await caches.keys()).join(","));
ok(/confidence-/.test(cached), `precache present (${cached})`);

seen.length = 0;
const nav = await page.goto(base + "/api/auth/verify?token=x", { waitUntil: "networkidle" });
const verify = seen.find((r) => r.url.includes("/api/auth/verify"));
ok(!!verify && verify.status === 302 && !verify.sw, `verify navigation reached the Worker: ${verify ? `${verify.status}, from service worker ${verify.sw}` : "no response"}`);
// The Worker sends a bad link to /?signed_in=0&error=invalid_link; since Phase C the
// shell turns that into /signin with the note (FULL-BUILD-SPEC §1.5).
await page.waitForURL(base + "/signin", { timeout: 10000 }).catch(() => undefined);
ok(page.url() === base + "/signin", `landed on ${page.url()} (via /?signed_in=0&error=invalid_link)`);
ok((await page.locator(".note").first().innerText()) === "That link has expired. Send a new one.", "/signin shows the note for the failed link");
ok(nav !== null, "navigation finished");

seen.length = 0;
await page.goto(base + "/status", { waitUntil: "networkidle" });
const status = seen.find((r) => r.url.endsWith("/status"));
const statusText = await page.locator("body").innerText();
ok(!!status && !status.sw && /Phase/.test(statusText), `/status from the Worker: "${statusText.split("\n")[0]}"`);

await page.goto(base + "/", { waitUntil: "networkidle" });
const fetched = await page.evaluate(async () => {
  const r = await fetch("/api/health");
  return { status: r.status, type: r.headers.get("content-type") };
});
const health = seen.find((r) => r.url.endsWith("/api/health"));
ok(fetched.status === 200 && /json/.test(fetched.type ?? "") && !!health && !health.sw, `/api/health fetch went to the Worker (${fetched.status}, ${fetched.type})`);

await ctx.setOffline(true);
seen.length = 0;
await page.goto(base + "/terms", { waitUntil: "load" });
await page.waitForTimeout(1500);
const offlineText = await page.locator("main").innerText();
const shell = seen.find((r) => r.url.endsWith("/terms"));
ok(!!shell && shell.sw, "offline: /terms answered by the service worker's shell");
ok(/Connect to the internet to load this\./.test(offlineText), "offline: the Offline tile shows");
await ctx.setOffline(false);

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
