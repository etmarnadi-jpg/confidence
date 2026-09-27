// Final fixes part 1 (27 Sep 2026, BUGHUNT-2026-09-27-round-2.md): Today, in the browser.
// Run on the local copy (E2E_LOCAL=1, `node ops/local.mjs start`). A new person at 390 x 844:
// R2-6: the first task and its tick box are on the first screen (no scroll, not under the tab bar).
// R2-7: tapping the middle of a task row opens the task and ticks nothing (no request, XP
//   unchanged); the tick box ticks; unticking takes the XP back to what it was.
// R2-1: a day tapped and left before its answer came loads when tapped again.
// R2-2: a failed tick shows its message next to its task; with the day over (the time zone
//   moved to where it is already another day, as at midnight) a tick moves Today to the new
//   day by itself, and so does coming back to the page (focus). The user is deleted.
import { expect, test, type Page } from "@playwright/test";
import { deleteUser, email, signUp } from "./flow.ts";

const xpNow = async (page: Page) => ((await (await page.context().request.get("/api/xp")).json()) as { total?: number; xp_total?: number }).total ?? 0;
const tzDate = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

test("Final fixes 1: Today: first task on the first screen, row opens / box ticks, untick takes XP back, a left day loads, the new day", async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let signedUp = false;
  try {
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await signUp(page, "Rae", email("ff1"));
    signedUp = true;
    const rows = page.locator('[role="tabpanel"] tr.tap');
    await expect(rows.first()).toBeVisible({ timeout: 60_000 });

    // ------------------------------------------------ R2-6: the first task on the first screen
    const first = await page.evaluate(() => {
      const box = document.querySelector('[role="tabpanel"] tr.tap .tickbox') as HTMLElement;
      const r = box.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { scrollY: window.scrollY, bottom: r.bottom, vh: window.innerHeight, onTop: !!hit && box.contains(hit) };
    });
    expect(first.scrollY, "no scroll").toBe(0);
    expect(first.bottom, "inside the window").toBeLessThan(first.vh);
    expect(first.onTop, "the tick box is not under the tab bar or anything else").toBe(true);
    await page.screenshot({ path: "shots/final-fixes-1/r2-6-first-screen-390.png" });
    // Every tick cell's middle is the tick box (the older specs tap "td.cbx").
    const cells = await page.evaluate(() =>
      [...document.querySelectorAll('[role="tabpanel"] tr.tap td.cbx')].map((td) => {
        const r = td.getBoundingClientRect();
        const b = td.querySelector(".tickbox")!.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { ok: !!hit?.closest(".tickbox"), td: [r.x, r.y, r.width, r.height].map(Math.round), box: [b.x, b.y, b.width, b.height].map(Math.round), hit: hit?.tagName + "." + hit?.className };
      }),
    );
    expect(cells.filter((c) => !c.ok), JSON.stringify(cells)).toEqual([]);

    // ------------------------------------------------ R2-7: the row opens, the box ticks
    const plan = await (await ctx.request.get("/api/plan/today")).json();
    const all = [...plan.slots.morning, ...plan.slots.afternoon, ...plan.slots.evening];
    const t = all.find((x: { kind: string; status: string }) => x.kind !== "breathing" && x.status === "todo");
    expect(t, "a plain task to try").toBeTruthy();
    const row = page.locator('[role="tabpanel"] tr.tap', { hasText: t.title }).first();
    const xp0 = await xpNow(page);
    let ticks = 0;
    page.on("request", (r) => /\/api\/tasks\/[^/]+\/complete$/.test(new URL(r.url()).pathname) && ticks++);
    await row.locator("td").nth(3).click(); // the XP cell: the middle of the row, not the title
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog")).toContainText(t.title);
    expect(ticks, "opening the task ticked nothing").toBe(0);
    await expect(row).not.toHaveClass(/\bdone\b/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await xpNow(page), "XP unchanged").toBe(xp0);

    const tick = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/tasks/${t.id}/complete`);
    await row.locator(".tickbox").click();
    const paid = await (await tick).json();
    expect(paid.xp_awarded).toBeGreaterThan(0);
    await expect(row).toHaveClass(/\bdone\b/);
    await expect(row.locator(".tickbox")).toHaveAttribute("aria-checked", "true");
    expect(await xpNow(page)).toBe(xp0 + paid.xp_awarded);
    const untick = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/tasks/${t.id}/uncomplete`);
    await row.locator(".tickbox").click();
    const back = await (await untick).json();
    expect(back.xp_taken_back, "the untick takes back what the tick paid").toBe(paid.xp_awarded);
    await expect(row).not.toHaveClass(/\bdone\b/);
    expect(await xpNow(page), "XP back to before the tick").toBe(xp0);
    await expect(page.locator(".td-xp")).toContainText(`${xp0} XP`);

    // ------------------------------------------------ R2-1: a day tapped and left at once
    const others = (plan.week as { date: string }[]).map((w) => w.date).filter((d) => d !== plan.date);
    const [d1, d2] = others;
    const asked: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname === "/api/plan/day") asked.push(u.searchParams.get("date") ?? "");
    });
    let held = false;
    await page.route(`**/api/plan/day?date=${d1}`, async (r) => {
      if (held) return r.continue();
      held = true;
      await new Promise((res) => setTimeout(res, 2000));
      await r.continue().catch(() => undefined); // aborted by the page meanwhile
    });
    await page.locator(`#day-${d1}`).click();
    await page.locator(`#day-${d2}`).click(); // before d1's answer
    await expect(page.locator(`#day-${d2}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('#td-day [aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
    await page.locator(`#day-${d1}`).click();
    await expect(page.locator(`#day-${d1}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('#td-day [aria-busy="true"]'), "the left day loads when tapped again").toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("#td-day .dt-empty, #td-day table").first()).toBeVisible();
    expect(asked.filter((d) => d === d1).length, "asked for again").toBe(2);
    await page.unroute(`**/api/plan/day?date=${d1}`);
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.locator(`#day-${plan.date}`)).toHaveAttribute("aria-selected", "true");

    // ------------------------------------------------ R2-2: a failed tick's message by its task
    await page.route(`**/api/tasks/${t.id}/complete`, (r) =>
      r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "Something went wrong." } }) }),
    );
    await row.locator(".tickbox").click();
    await expect(row.locator(".td-rownote")).toHaveText("That did not load. Your data is safe.");
    await expect(row).not.toHaveClass(/\bdone\b/);
    await page.unroute(`**/api/tasks/${t.id}/complete`);

    // ------------------------------------------------ R2-2: past midnight, the tick moves Today on
    const tz0: string = (await (await ctx.request.get("/api/profile")).json()).profile?.timezone ?? "UTC";
    const tz = tzDate("Pacific/Kiritimati") !== plan.date ? "Pacific/Kiritimati" : "Etc/GMT+12";
    const next = tzDate(tz);
    expect(next).not.toBe(plan.date);
    expect((await ctx.request.patch("/api/profile", { data: { timezone: tz } })).status()).toBe(200);
    const refused = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/tasks/${t.id}/complete`);
    await row.locator(".tickbox").click();
    expect((await refused).status(), "the old day's tick is refused").toBe(400);
    await expect(page.locator(".td-daynote")).toContainText("A new day.");
    await expect(page.locator(`#day-${next}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`#day-${next}`)).toHaveAttribute("aria-label", /today/);
    await page.screenshot({ path: "shots/final-fixes-1/r2-2-new-day-390.png" });

    // Coming back to the page (focus) finds the day moved too.
    expect((await ctx.request.patch("/api/profile", { data: { timezone: tz0 } })).status()).toBe(200);
    await page.waitForTimeout(5500); // the focus check runs at most once in 5 s
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.locator(`#day-${plan.date}`)).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });
    await expect(page.locator(`#day-${plan.date}`)).toHaveAttribute("aria-label", /today/);
    expect(errors, errors.join("\n")).toEqual([]);
  } finally {
    if (signedUp) expect(await deleteUser(ctx)).toBe(200);
    await ctx.close();
  }
});
