import { chromium } from "@playwright/test";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await p.goto("https://confidence.etmarnadi.workers.dev/signin", { waitUntil: "networkidle" });
await p.waitForTimeout(3000);
const r = await p.evaluate(() => { const e = document.querySelector(".new-here"); const s = getComputedStyle(e); let bg = e, c; while (bg && ((c = getComputedStyle(bg).backgroundColor) === "rgba(0, 0, 0, 0)")) bg = bg.parentElement; return { color: s.color, opacity: s.opacity, anim: s.animationName, bg: c, html: e.innerHTML.slice(0, 160) }; });
await p.screenshot({ path: "shots/live-final/signin-390-after-3s.png", clip: { x: 0, y: 340, width: 390, height: 100 } });
console.log(JSON.stringify(r)); await b.close();
