// Fix round, 24 Sep 2026 (FIX-SPEC-2026-09-24): the bug hunt and walk findings that
// need a browser, against the TEST Worker. Each step names its BH / MW finding.
// Two test users (@test.invalid, TEST-OPEN) through the Phase C flow; both deleted.
// A few steps make the API fail on purpose with page.route (a 429, a 400, a 500, a
// dropped request); nothing is faked otherwise. The 5-minute rules (8.33) are met by
// moving a start back in the TEST D1 (e2e/d1.ts).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { deleteUser, email } from "./flow.ts";
import { mkdirSync } from "node:fs";
import { newUser, shot, size, watch } from "./watch.ts";
import { testD1 } from "./d1.ts";

const PASSWORD = "fix round 2026";
/** Screens whose look changed in the fix round, shot at 390 and 1440 (looked at by the builder). */
const OUT = "shots/fix-round";
async function both(page: Page, name: string, problems: string[]) {
  for (const w of [390, 1440]) {
    await size(page, w);
    await shot(page, OUT, `${name}-${w}`, problems);
  }
  await size(page, 390);
}
const all = (p: { slots: Record<string, Array<{ id: string; status: string; title: string; kind: string }>> }) => Object.values(p.slots).flat();

async function apiJson(page: Page, path: string) {
  const r = await page.request.get(path);
  expect(r.status(), path).toBe(200);
  return r.json();
}

test("fix round: bug hunt and walk findings in the browser", async ({ browser, baseURL }) => {
  test.setTimeout(25 * 60_000);
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const made: BrowserContext[] = [];
  const log = (s: string) => console.log(`fix-round: ${s}`);
  mkdirSync(OUT, { recursive: true });
  let ctxA: BrowserContext | null = null;
  let ctxB: BrowserContext | null = null;
  try {
    // ---------------------------------------------------------------- signed out
    const out = await browser.newContext();
    made.push(out);
    const p0 = await out.newPage();
    watch(p0, origin, problems);
    await p0.goto("/");
    // MW-3: the non-Apple tag sits next to the Apple one.
    expect(await p0.locator('meta[name="mobile-web-app-capable"]').getAttribute("content")).toBe("yes");
    expect(await p0.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute("content")).toBe("yes");
    // BH-38, MW-4: the hero label is today's date (browser clock).
    const want = await p0.evaluate(() => {
      const d = new Date();
      return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} · Day 23 of 66`;
    });
    await expect(p0.locator(".hero-r .ex-head > p.mono").first()).toHaveText(want);
    log(`BH-38 hero label "${want}"`);
    await both(p0, "marketing-hero", problems);
    // BH-39: /start/account with no quiz answers on this device goes to the quiz.
    await p0.goto("/start/account");
    // /start itself goes on to question 1 (Part B: no invite step).
    await p0.waitForURL(/\/start\/1$/);
    log(`BH-39 /start/account without answers → ${new URL(p0.url()).pathname}`);
    // BH-09, MW-2: an en-US visitor types height in feet and inches; cm on the wire.
    await p0.goto("/");
    await p0.evaluate(() => {
      localStorage.setItem("pending_invite", "TEST-OPEN");
      localStorage.setItem("pending_quiz", JSON.stringify({ age_band: "18_plus", goals: ["social"], confidence_now: 5 }));
    });
    await p0.goto("/start/11");
    const ft = p0.getByLabel("Height · FT");
    const inch = p0.getByLabel("Height · IN");
    const lb = p0.getByLabel("Weight · LB");
    await expect(ft).toBeVisible();
    await expect(inch).toBeVisible();
    await expect(lb).toBeVisible();
    await expect(p0.getByLabel("Height · CM")).toHaveCount(0);
    await ft.fill("9");
    await expect(p0.locator(".fe").first()).toHaveText("Check: Enter a height between 1 ft 8 in and 8 ft 6 in.");
    await ft.fill("5");
    await inch.fill("10");
    await lb.fill("30");
    await expect(p0.locator(".fe")).toHaveText(["Check: Enter a weight between 45 and 880 lb."]);
    await both(p0, "quiz-11-imperial-check", problems);
    await lb.fill("170");
    await expect(p0.locator(".fe")).toHaveCount(0);
    await p0.getByRole("button", { name: "Next" }).click();
    await p0.waitForURL(/\/start\/12$/);
    const hw = await p0.evaluate(() => JSON.parse(localStorage.getItem("pending_quiz") ?? "{}").height_weight);
    expect(hw.height_cm).toBe(178);
    expect(hw.weight_kg).toBeCloseTo(77.1, 1);
    log(`BH-09 5 ft 10 in, 170 lb → ${JSON.stringify(hw)}`);

    // ---------------------------------------------------------------- user A
    const ua = await newUser(browser, "Sam", "fx-a", email, undefined, made);
    ctxA = ua.ctx;
    const a = ua.page;
    watch(a, origin, problems);

    // BH-21 (8.35): the browser's zone is sent when it differs from the profile's.
    const zone = await a.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const other = zone === "Pacific/Auckland" ? "Europe/Lisbon" : "Pacific/Auckland";
    expect((await a.request.patch("/api/profile", { data: { timezone: other } })).status()).toBe(200);
    const zoneSent = a.waitForRequest((r) => new URL(r.url()).pathname === "/api/profile" && r.method() === "PATCH");
    await a.goto("/app");
    expect((await zoneSent).postDataJSON()).toEqual({ timezone: zone });
    await expect.poll(async () => (await apiJson(a, "/api/profile")).profile.timezone).toBe(zone);
    log(`BH-21 profile zone ${other} → ${zone} on app load`);
    // 8.35 after the sync: Today loads again for the new zone's date. The first load may
    // have been for ${other}'s date (Auckland is a day ahead of UTC from 12:00 UTC), so
    // the page must come to show the date of the plan the server now gives for ${zone}.
    const plan = await apiJson(a, "/api/plan/today");
    const shown = (() => {
      const [y, mo, d] = String(plan.date).split("-").map(Number) as [number, number, number];
      return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]} ${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][mo - 1]}`;
    })();
    await expect(a.locator(".td-top > p.mono").first()).toContainText(shown, { timeout: 30_000 });
    log(`8.35 Today shows ${shown} (the plan date ${plan.date} in ${zone}) after the sync`);

    // BH-24: one failed tick puts back only its own task.
    await expect(a.locator(".td-plan table")).toBeVisible();
    const todo = all(plan).filter((t) => t.status === "todo" && t.kind !== "breathing" && t.kind !== "journal");
    expect(todo.length).toBeGreaterThanOrEqual(2);
    const [tA, tB] = todo;
    await a.route(`**/api/tasks/${tA!.id}/complete`, async (r) => {
      await new Promise((res) => setTimeout(res, 2500));
      await r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "Something went wrong." } }) });
    });
    const rowA = a.locator(".td-plan tr.tap", { hasText: tA!.title }).first();
    const rowB = a.locator(".td-plan tr.tap", { hasText: tB!.title }).first();
    await rowA.locator("td.cbx").click();
    const okB = a.waitForResponse((r) => new URL(r.url()).pathname === `/api/tasks/${tB!.id}/complete`);
    await rowB.locator("td.cbx").click();
    expect((await okB).status()).toBe(200);
    // R2-2 (final fixes 1): the message sits next to the task that failed.
    await expect(rowA.locator(".td-rownote")).toHaveText("That did not load. Your data is safe.", { timeout: 10_000 });
    await expect(rowB).toHaveClass(/\bdone\b/);
    await expect(rowA).not.toHaveClass(/\bdone\b/);
    await a.unroute(`**/api/tasks/${tA!.id}/complete`);
    log("BH-24 A failed, B stayed done");

    // BH-23: Focus "Today n of goal" follows a goal saved on the page.
    await a.goto("/app/focus");
    await a.getByRole("row", { name: /^Daily goal set, 6 a day/ }).click();
    const dlg = a.getByRole("dialog");
    await dlg.getByRole("button", { name: "Exercises a day: more" }).click();
    await dlg.getByRole("button", { name: "Save" }).click();
    await expect(dlg).toHaveCount(0);
    await expect(a.locator(".kv .tile", { hasText: "Today" }).locator("b")).toHaveText(/^\d+ of 7$/);
    log("BH-23 Today n of 7 after the goal changed to 7");

    // BH-07: a focus page reached by Back never starts a session.
    let focusPosts = 0;
    a.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/focus/sessions" && r.method() === "POST") focusPosts++;
    });
    await a.locator(".fc-top").getByRole("link", { name: "Start session" }).click();
    await a.waitForURL(/\/app\/focus\/live/);
    await expect(a.getByRole("button", { name: "Take a break" })).toBeVisible();
    // BH-08: a failed break save gives Try again and Back.
    await a.getByRole("button", { name: "Take a break" }).click();
    await dlg.getByRole("radio", { name: /10 push-ups/ }).click();
    await a.route("**/api/focus/sessions/*/breaks", (r) => r.abort());
    await a.getByRole("button", { name: "Mark done" }).click();
    await expect(a.locator(".fl-tile .note")).toHaveText("Connect to the internet to load this.");
    await expect(a.getByRole("button", { name: "Try again" })).toBeEnabled();
    await expect(a.getByRole("button", { name: "Back" })).toBeEnabled();
    await both(a, "focus-break-failed", problems);
    await a.unroute("**/api/focus/sessions/*/breaks");
    await a.getByRole("button", { name: "Back" }).click();
    await expect(a.getByRole("button", { name: "Take a break" })).toBeVisible();
    log("BH-08 break save failed → Try again and Back work");
    await a.getByRole("button", { name: "End" }).click();
    await expect(a.getByRole("heading", { name: "Session ended early" })).toBeVisible();
    const postsAfterEnd = focusPosts;
    await a.locator("header a.mark").click();
    await a.waitForURL(/\/app$/);
    await a.goBack();
    await a.waitForURL(/\/app\/focus$/);
    await expect(a.getByRole("heading", { name: "Focus", level: 1 })).toBeVisible();
    expect(focusPosts).toBe(postsAfterEnd);
    log("BH-07 Back to the ended session → Focus, no new session");
    // "Back to focus" after a done session replaces the page, so Back never lands on it.
    const startedRes = a.waitForResponse((r) => new URL(r.url()).pathname === "/api/focus/sessions" && r.request().method() === "POST");
    await a.locator(".fc-top").getByRole("link", { name: "Start session" }).click();
    await a.waitForURL(/\/app\/focus\/live/);
    const running = (await (await startedRes).json()).session;
    const fid = String(running.id).replace(/[^A-Z0-9]/g, "");
    const len = Number(running.length_min) * 60;
    testD1(
      `UPDATE focus_sessions SET started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${len + 30} seconds'), last_heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 seconds'), visible_seconds = ${len + 25}, last_visible = 1 WHERE id = '${fid}'`,
    );
    const posts0 = focusPosts;
    await a.reload();
    await expect(a.getByRole("heading", { name: "Session done" })).toBeVisible({ timeout: 30_000 });
    await a.getByRole("button", { name: "Back to focus" }).click();
    await a.waitForURL(/\/app\/focus$/);
    await a.goBack();
    await expect.poll(() => new URL(a.url()).pathname).not.toBe("/app/focus/live");
    await a.waitForTimeout(1500);
    expect(new URL(a.url()).pathname).not.toBe("/app/focus/live");
    expect(focusPosts).toBe(posts0);
    log(`BH-07 done → Back to focus → Back lands on ${new URL(a.url()).pathname}, no new session`);

    // BH-03: a routine asked for while a workout is open → the note and "Open it";
    // Back after "Save workout" → Train, and no new workout.
    const rt = await a.request.post("/api/routines", { data: { name: "Fix push", exercises: [{ exercise_key: "push_up", target_sets: 1, target_reps: 10 }] } });
    expect(rt.status()).toBe(201);
    await a.goto("/app/train");
    await a.locator(".tr-top").getByRole("link", { name: "Empty session" }).click();
    await a.waitForURL(/\/app\/train\/live\?workout=/);
    const openId = new URL(a.url()).searchParams.get("workout");
    await a.goto("/app/train");
    await a.getByRole("link", { name: "Start Fix push" }).click();
    await expect(a.getByText("Finish or delete the open workout first.")).toBeVisible();
    await both(a, "workout-blocked", problems);
    await a.getByRole("button", { name: "Open it" }).click();
    await a.waitForURL(new RegExp(`/app/train/live\\?workout=${openId}$`));
    await a.getByRole("button", { name: "Add exercise" }).first().click();
    await dlg.locator("#pk-q").fill("push-up");
    await dlg.getByRole("row", { name: "Add Push-Up", exact: true }).click();
    const push = a.getByRole("region", { name: "Push-Up" });
    const set = a.waitForResponse((r) => /\/api\/workouts\/[^/]+\/sets$/.test(new URL(r.url()).pathname));
    await push.getByRole("checkbox", { name: "Push-Up, set 1 done" }).click();
    expect((await set).status()).toBe(201);
    await a.getByRole("button", { name: "Finish workout" }).click();
    await dlg.getByRole("button", { name: "Save workout" }).click();
    await a.waitForURL(/\/app\/train$/);
    await a.goBack();
    await a.waitForURL(/\/app\/train$/);
    await a.waitForTimeout(1500);
    const ws = (await apiJson(a, "/api/workouts?limit=10")).items as Array<{ id: string; status: string }>;
    expect(ws.filter((w) => w.status === "open")).toHaveLength(0);
    expect(ws).toHaveLength(1);
    log("BH-03 blocked start → Open it; Back after Save → Train, 1 workout, none open");

    // BH-05: the chat box stops at 2,000 characters; a failed send puts the text back
    // with a plain sentence (the API's 400 here is the zod text, as the server sends it).
    await a.goto("/app/coach/chat");
    const box = a.locator("#chat-text");
    await expect(box).toHaveAttribute("maxlength", "2000");
    await a.route("**/api/coach/threads/*/messages", (r) =>
      r.request().method() === "POST"
        ? r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: { code: "validation_failed", message: "content: String must contain at most 2000 character(s)", fields: ["content"] } }) })
        : r.continue(),
    );
    await box.fill("Hello coach, what should I train today?");
    await a.getByRole("button", { name: "Send" }).click();
    await expect(a.locator("main .note").last()).toHaveText("Check: Keep it under 2,000 characters.");
    await expect(box).toHaveValue("Hello coach, what should I train today?");
    await both(a, "chat-check-line", problems);
    await a.unroute("**/api/coach/threads/*/messages");
    log("BH-05 chat: maxlength 2000, text kept, plain Check line");

    // BH-19: the photo picker says what it takes.
    await a.goto("/app/coach/food");
    await a.locator("#sc-image").setInputFiles({ name: "x.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
    await expect(a.locator(".up .note")).toHaveText("Pick a JPG, PNG or WebP photo.");
    await both(a, "food-upload-note", problems);
    await a.locator("#sc-image").setInputFiles({ name: "x.webp", mimeType: "image/webp", buffer: Buffer.from("RIFF0000WEBPVP8 ") });
    await expect(a.locator(".up .note")).toHaveCount(0);
    await expect(a.locator(".up-area.has")).toHaveCount(1);
    log("BH-19 GIF refused with the note, WebP taken");

    // BH-37 (8.36): the board heading follows the strip.
    await a.goto("/app/you/friends");
    await expect(a.locator("#board-h")).toHaveText("This week");
    await a.getByRole("radio", { name: "Top 100" }).click();
    await expect(a.locator("#board-h")).toHaveText("All time");
    await both(a, "friends-top100-all-time", problems);
    // BH-14: a sign-up code in Add adds no one and says so.
    await a.locator("#fr-add").fill("TEST-OPEN");
    await a.getByRole("button", { name: "Add", exact: true }).click();
    await expect(a.getByText("That code is for signing up, not for adding a friend.")).toBeVisible();
    await both(a, "friends-signup-code-note", problems);
    // BH-16: a 429 rate_limited keeps Add off for its N seconds, then it comes back.
    await a.route("**/api/friends/request", (r) =>
      r.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited", message: "Too many requests.", retry_after_seconds: 3 } }) }),
    );
    await a.locator("#fr-add").fill("nobody_here_x");
    await a.getByRole("button", { name: "Add", exact: true }).click();
    await expect(a.getByText("Slow down. Try again in 3 seconds.")).toBeVisible();
    await expect(a.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
    await expect(a.getByRole("button", { name: "Add", exact: true })).toBeEnabled({ timeout: 6_000 });
    await a.unroute("**/api/friends/request");
    log("BH-37 This week / All time; BH-14 sign-up code note; BH-16 Add off for 3 s");

    // BH-15: two quick goal taps on a slow network both count.
    await a.goto("/app/you/settings");
    const goals0 = (await apiJson(a, "/api/profile")).profile.goals as string[];
    const pick = ["mindset", "looks", "social", "fitness"].filter((g) => !goals0.includes(g)).slice(0, 2);
    expect(pick.length).toBe(2);
    await a.route("**/api/profile", async (r) => {
      if (r.request().method() === "PATCH") await new Promise((res) => setTimeout(res, 1500));
      await r.continue();
    });
    const group = a.getByRole("group", { name: "Goals" });
    const label = (g: string) => g.charAt(0).toUpperCase() + g.slice(1);
    await group.getByRole("button", { name: new RegExp(`^${label(pick[0]!)}`) }).click();
    await group.getByRole("button", { name: new RegExp(`^${label(pick[1]!)}`) }).click();
    await expect(group.getByRole("button", { name: new RegExp(`^${label(pick[1]!)}`) })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => ((await apiJson(a, "/api/profile")).profile.goals as string[]).filter((g) => pick.includes(g)).length, { timeout: 15_000 }).toBe(2);
    await a.unroute("**/api/profile");
    log(`BH-15 goals ${goals0.join(",")} + ${pick.join(",")} both saved`);
    // BH-36: the username shows what the server kept; an empty field puts it back.
    const uname = `Fx${Date.now().toString(36).slice(-6)}`;
    const u = a.locator("#se-username");
    await u.fill(uname);
    await u.press("Tab");
    await expect(u).toHaveValue(uname.toLowerCase());
    await u.fill("");
    await u.press("Tab");
    await expect(u).toHaveValue(uname.toLowerCase());
    log(`BH-36 username ${uname} shows ${uname.toLowerCase()}; empty puts it back`);

    // BH-25: /age says so when the save fails with a 5xx.
    await a.route("**/api/auth/confirm-age", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "server_error", message: "Something went wrong." } }) }));
    // Fix round 1 (R1-22): /age sends a person who already confirmed straight on, so this
    // check shows the page as it looks to someone who has not (me answers age_confirmed false).
    await a.route("**/api/auth/me", async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      body.user.age_confirmed = false;
      await r.fulfill({ response: res, json: body });
    });
    await a.goto("/age");
    await a.getByRole("radio", { name: /^18 or older/ }).click();
    await a.getByRole("button", { name: "Continue" }).click();
    await expect(a.getByText("That did not load. Your data is safe.")).toBeVisible();
    await expect(a.getByRole("button", { name: "Continue" })).toBeEnabled();
    await a.unroute("**/api/auth/confirm-age");
    await a.unroute("**/api/auth/me");
    log("BH-25 /age 500 → the note, Continue back");

    const codeA = (await apiJson(a, "/api/invite")).code as string;

    // ---------------------------------------------------------------- user B
    const ub = await newUser(browser, "Leo", "fx-b", email, undefined, made);
    ctxB = ub.ctx;
    const b = ub.page;
    watch(b, origin, problems);
    const meB = (await apiJson(b, "/api/auth/me")).user as { email: string };
    // BH-26: the note after an ?invite= redeem shows at the top of the page.
    await b.goto(`/?invite=${codeA}`);
    const note = b.locator("#note");
    await expect(note).toHaveText(/^You and .+ are friends\.$/);
    const top = (await note.boundingBox())!.y;
    expect(top).toBeLessThan(844);
    await both(b, "marketing-invite-note", problems);
    log(`BH-26 invite note at y ${Math.round(top)} (view 844)`);
    // B gets a password and metric units (for BH-22 below).
    expect((await b.request.post("/api/auth/password", { data: { password: PASSWORD } })).status()).toBe(200);
    expect((await b.request.patch("/api/profile", { data: { units: "metric" } })).status()).toBe(200);

    // BH-22: A's tab loses its session; B signs in there with a password → B's units.
    await a.goto("/app/train");
    const volume = a.locator(".kv .tile", { hasText: "Volume" }).locator("b");
    await expect(volume).toHaveText(/ lb$/);
    const savedA = await ctxA.storageState();
    await ctxA.clearCookies();
    await a.locator(".bbar").getByRole("link", { name: "You" }).click();
    await a.waitForURL(/\/signin$/);
    await a.getByRole("button", { name: "Use a password instead" }).click();
    await a.locator("#si-email").fill(meB.email);
    await a.locator("#si-password").fill(PASSWORD);
    await a.getByRole("button", { name: "Sign in", exact: true }).click();
    await a.waitForURL(/\/app\/you$/);
    await a.locator(".bbar").getByRole("link", { name: "Train" }).click();
    await a.waitForURL(/\/app\/train$/);
    await expect(volume).toHaveText(/ kg$/);
    log("BH-22 password sign-in as B in A's tab → KG (B's units), no LB");

    // BH-21 (8.35): Settings "Sign out" ends this device's session only → `/`.
    await a.goto("/app/you/settings");
    const signOut = a.getByRole("button", { name: "Sign out", exact: true });
    const everywhere = a.getByRole("button", { name: "Sign out everywhere" });
    await expect(signOut).toBeVisible();
    await signOut.scrollIntoViewIfNeeded();
    await both(a, "settings-sign-out", problems);
    expect((await signOut.boundingBox())!.y).toBeLessThan((await everywhere.boundingBox())!.y);
    await signOut.click();
    await a.waitForURL((u) => u.pathname === "/");
    expect((await a.request.get("/api/auth/me")).status()).toBe(401);
    expect((await b.request.get("/api/auth/me")).status()).toBe(200);
    log("BH-21 Sign out → /, this tab 401, B's other session still signed in");
    await ctxA.addCookies(savedA.cookies);
  } finally {
    const statuses: number[] = [];
    for (const c of [ctxA, ctxB]) if (c) statuses.push(await deleteUser(c).catch(() => 0));
    for (const c of made) await c.close().catch(() => undefined);
    log(`users deleted: ${statuses.join(", ")}`);
    expect(statuses.every((s) => s === 200)).toBe(true);
  }
  // Expected browser lines only: the failures this spec asks for (400 chat, 429 Add, 500 tick and /age,
  // a dropped break save), the 401s after sign-out, and the 409 of the blocked routine start (BH-03).
  expect(problems.filter((p) => !/status of (400|401|404|409|429|500)/.test(p) && !/net::ERR_FAILED/.test(p))).toEqual([]);
});
