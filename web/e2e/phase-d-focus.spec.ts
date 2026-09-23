// Phase D check, the long part (FULL-BUILD-SPEC §4 Phase D, §8.5): two new test
// users run a 25-minute focus session AT THE SAME TIME (about 30 minutes in all).
// - User 1 ("hidden"): its browser context has an init script that overrides
//   document.visibilityState / document.hidden and fires visibilitychange when the
//   page has been on /app/focus/live for 5 minutes (hidden) and again at 10 minutes
//   (visible). Headless Chromium does not fire visibilitychange on tab switches, so
//   this is how the tab is "hidden". About 20 of 25 minutes are visible (< 90 %): the
//   session ends "Session ended early", /app/focus says "Left early" and XP "0", and
//   GET /api/focus/sessions says result left_early, xp 0.
// - User 2 keeps the tab visible: "Session done", "+30 XP", /app/focus says "Done"
//   and "+30", the API says result done, xp 30.
// The client calls finish itself when its timer reaches 00:00 (the test only waits).
// Heartbeats are counted from the page's own requests (visible true / false). No
// focus request may answer 4xx (e2e/watch.ts), none may still be open when finish
// leaves, and none may follow it.
// Screenshots of the done and ended-early tiles at the seven widths go to
// web/shots/phase-d. Both users are deleted at the end.
// Run on its own: `npx playwright test e2e/phase-d-focus.spec.ts` (or `npm run e2e:focus`).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { deleteUser, email } from "./flow.ts";
import { newUser, shot, size, watch, WIDTHS } from "./watch.ts";

const OUT = "shots/phase-d";

/** The "hidden tab" init script: runs in the page before any of its own code. */
function hiddenTab() {
  const w = window as unknown as { __fakeHidden?: boolean; __armed?: boolean; __visLog?: string[] };
  w.__fakeHidden = false;
  w.__visLog = [];
  Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (w.__fakeHidden ? "hidden" : "visible") });
  Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => !!w.__fakeHidden });
  const set = (hidden: boolean) => {
    w.__fakeHidden = hidden;
    w.__visLog!.push(`${hidden ? "hidden" : "visible"} ${new Date().toISOString()}`);
    document.dispatchEvent(new Event("visibilitychange"));
  };
  setInterval(() => {
    if (w.__armed || location.pathname !== "/app/focus/live") return;
    w.__armed = true;
    setTimeout(() => set(true), 5 * 60_000);
    setTimeout(() => set(false), 10 * 60_000);
  }, 500);
}

type Run = { page: Page; ctx: BrowserContext; beats: Array<{ at: number; visible: boolean }>; sessionId: string; finish: Record<string, unknown> | null; openAtFinish: number; after: string[] };

async function runSession(page: Page, ctx: BrowserContext): Promise<Run> {
  const beats: Run["beats"] = [];
  // Focus requests still waiting for an answer when finish left, and any sent after it.
  const open = new Set<unknown>();
  let openAtFinish = -1;
  const after: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (!path.startsWith("/api/focus/sessions/")) return;
    if (openAtFinish >= 0) after.push(`${r.method()} ${path}`);
    if (path.endsWith("/finish")) openAtFinish = open.size;
    if (path.endsWith("/heartbeat")) beats.push({ at: Date.now(), visible: !!r.postDataJSON()?.visible });
    open.add(r);
  });
  page.on("requestfinished", (r) => open.delete(r));
  page.on("requestfailed", (r) => open.delete(r));
  await page.goto("/app/focus");
  await expect(page.getByRole("radio", { name: "25 min" })).toHaveAttribute("aria-checked", "true");
  const started = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/focus/sessions" && r.request().method() === "POST");
  await page.locator(".fc-top").getByRole("link", { name: "Start session" }).click();
  const s = await started;
  expect(s.status()).toBe(201);
  const sessionId: string = (await s.json()).session.id;
  await expect(page.locator(".tm .mono")).toHaveText("Focus · 25 min");
  const fin = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/focus/sessions/${sessionId}/finish`, { timeout: 28 * 60_000 });
  const finish = (await (await fin).json()) as Record<string, unknown>;
  await page.waitForTimeout(35_000); // one more heartbeat period: nothing may follow finish
  return { page, ctx, beats, sessionId, finish, openAtFinish, after };
}

test("Phase D focus: two 25-minute sessions in parallel, one hidden for 5 minutes", async ({ browser, baseURL }) => {
  test.setTimeout(40 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const made: BrowserContext[] = [];
  try {
    const [u1, u2] = await Promise.all([newUser(browser, "Priya", "fh", email, hiddenTab, made), newUser(browser, "Leo", "fv", email, undefined, made)]);
    watch(u1.page, origin, problems);
    watch(u2.page, origin, problems);
    const t0 = Date.now();
    const [r1, r2] = await Promise.all([runSession(u1.page, u1.ctx), runSession(u2.page, u2.ctx)]);
    console.log(`both sessions finished after ${Math.round((Date.now() - t0) / 60_000)} min`);
    // No heartbeat raced the finish: none was still open when finish left, none came after.
    for (const [i, r] of [r1, r2].entries()) {
      console.log(`user ${i + 1}: focus requests open when finish left ${r.openAtFinish}, sent after finish ${r.after.length}`);
      expect(r.openAtFinish).toBe(0);
      expect(r.after).toEqual([]);
    }

    // ------------------------------------------------------------ user 1: hidden 5 min
    const log1 = await u1.page.evaluate(() => (window as unknown as { __visLog: string[] }).__visLog);
    console.log(`user 1 visibility: ${log1.join(" | ")}`);
    expect(log1.length).toBe(2);
    const f1 = r1.beats.filter((b) => !b.visible).length;
    console.log(`user 1 heartbeats: ${r1.beats.length} (${f1} false); finish result ${r1.finish?.result}, reason ${r1.finish?.reason}, visible_pct ${(r1.finish?.session as { visible_pct: number }).visible_pct}`);
    expect(f1).toBe(1);
    expect(r1.finish?.result).toBe("failed");
    expect(r1.finish?.xp_awarded).toBe(0);
    await expect(u1.page.getByRole("heading", { name: "Session ended early" })).toBeVisible();
    await expect(u1.page.getByText("No XP this time. The timer needs the tab open.")).toBeVisible();
    for (const w of WIDTHS) {
      await size(u1.page, w);
      await shot(u1.page, OUT, `focus-live-early-${w}`, problems);
    }
    await size(u1.page, 390);
    await u1.page.goto("/app/focus");
    const row1 = u1.page.locator('section[aria-labelledby="past-h"] tbody tr').first();
    await expect(row1).toContainText("Left early");
    await expect(row1.locator("td").last()).toHaveText("0");
    const api1 = await (await u1.ctx.request.get("/api/focus/sessions")).json();
    expect(api1.items[0]).toMatchObject({ id: r1.sessionId, result: "left_early", xp_awarded: 0 });

    // ------------------------------------------------------------ user 2: visible
    console.log(`user 2 heartbeats: ${r2.beats.length} (${r2.beats.filter((b) => !b.visible).length} false); finish result ${r2.finish?.result}, visible_pct ${(r2.finish?.session as { visible_pct: number }).visible_pct}`);
    expect(r2.beats.every((b) => b.visible)).toBe(true);
    expect(r2.finish?.result).toBe("done");
    expect((r2.finish?.xp_breakdown as { focus: number }).focus).toBe(30);
    await expect(u2.page.getByRole("heading", { name: "Session done" })).toBeVisible();
    await expect(u2.page.locator(".fl-tile .stat")).toHaveText("+30 XP");
    for (const w of WIDTHS) {
      await size(u2.page, w);
      await shot(u2.page, OUT, `focus-live-done-${w}`, problems);
    }
    await size(u2.page, 390);
    await u2.page.goto("/app/focus");
    const row2 = u2.page.locator('section[aria-labelledby="past-h"] tbody tr').first();
    await expect(row2).toContainText("Done");
    await expect(row2.locator("td").last()).toHaveText("+30");
    const api2 = await (await u2.ctx.request.get("/api/focus/sessions")).json();
    expect(api2.items[0]).toMatchObject({ id: r2.sessionId, result: "done", xp_awarded: 30 });
  } finally {
    const st: number[] = [];
    for (const c of made) {
      st.push(await deleteUser(c).catch(() => 0));
      await c.close();
    }
    expect(st).toEqual(made.map(() => 200));
  }
  expect(problems).toEqual([]);
});
