// Phase F check (FULL-BUILD-SPEC §4 Phase F), against the TEST Worker. Two new users
// (@test.invalid, TEST-OPEN) through the real front end (quiz → sign-in link → /app):
// Sam (A) and Leo (B). Then:
// 1. Friends by username: B adds A's username ("Request sent."), A accepts in A's
//    browser; both are on both friends leaderboards. A removes B.
// 2. Friends by code: B types A's invite code (read from A's You page) into the same
//    Add field; the page tries it as a username (404) and redeems it (§8.9): "You and
//    <A> are friends." at once; both on the leaderboard again.
// 3. Challenge: A sends one to B, B accepts; the Ends cell shows the week's Sunday,
//    computed here from the API's week_start + 6 ("Sun 27 Sep" format).
// 4. Admin: A is made admin with the TEST Worker's admin token (read here, never in
//    page code); /admin opens for A; for B it is the owner lock tile (8.37: a normal
//    user has no admin session) and the API says 403.
// 5. Settings: A uploads a photo (256 × 256 JPEG, shown on You), turns both reminder
//    toggles off (they stay off after a reload and in GET /api/profile), exports the
//    data (a JSON download that parses and holds A).
// 6. Push: B's browser has PushManager; its subscribe() is replaced by an init script
//    so it returns a subscription on the test Worker's fake push service
//    (/api/test/push-sink/<id>) with keys made as in test/push-client.ts. The app's own
//    "Turn on notifications" path runs, the row lands in push_subscriptions (TEST D1),
//    "Send a test" makes POST /api/push/test, and the sink holds a push that decrypts
//    to path "/app". A browser without PushManager shows the home-screen sentence.
// 7. Screenshots into web/shots/phase-f: You, Friends, Challenges, Settings, Admin at
//    the seven widths; the six ?state= of Friends at 390 and 1440; the challenge
//    sheet and the delete-account confirm at 390 and 1440.
// 8. A deletes the account with the typed DELETE (the session then gets 401); B is
//    deleted too; the test D1 has 0 users with this run's emails.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { decryptPush, newBrowserKeys } from "../../test/push-client.ts";
import { deleteUser, email, quizToLink } from "./flow.ts";
import { shot, size, STATES, watch, WIDTHS } from "./watch.ts";

const OUT = "shots/phase-f";
const APP = fileURLToPath(new URL("../..", import.meta.url));
const fx = (f: string) => fileURLToPath(new URL(`../../test/fixtures/${f}`, import.meta.url));
const secret = (name: string) => readFileSync(join(homedir(), "ethan", "secrets", name), "utf8").trim();

/** One read of the TEST D1 (never the live one). */
function testD1(sql: string): Array<Record<string, unknown>> {
  const env = { ...process.env };
  if (!env.CLOUDFLARE_API_TOKEN) env.CLOUDFLARE_API_TOKEN = secret("cloudflare-api-token");
  const out = execFileSync(join(APP, "node_modules", ".bin", "wrangler"), ["d1", "execute", "confidence-test", "--remote", "--env", "test", "--json", "--command", sql], {
    cwd: APP,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
  return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? [];
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** week_start (a Monday) + 6 → "Sun 27 Sep". */
function sunday(weekStart: string): string {
  const [y, m, d] = weekStart.split("-").map(Number) as [number, number, number];
  const s = new Date(Date.UTC(y, m - 1, d + 6));
  return `${DOW[s.getUTCDay()]} ${s.getUTCDate()} ${MON[s.getUTCMonth()]}`;
}

type PushArg = { endpoint: string; p256dh: string; auth: string };

/**
 * Runs in B's pages before the app: headless Chromium cannot reach a real push
 * service, so PushManager.subscribe returns a subscription on the test Worker's fake
 * push service. Everything else (permission, the service worker registration, the
 * app's own subscribe function and its POST) runs unchanged.
 */
function fakePush(a: PushArg) {
  const w = window as unknown as Record<string, unknown>;
  const make = () => ({
    endpoint: a.endpoint,
    expirationTime: null,
    options: { userVisibleOnly: true },
    getKey: () => null,
    toJSON: () => ({ endpoint: a.endpoint, expirationTime: null, keys: { p256dh: a.p256dh, auth: a.auth } }),
    unsubscribe: async () => {
      localStorage.removeItem("e2e_push_sub");
      return true;
    },
  });
  const PM = (window as unknown as { PushManager?: { prototype: Record<string, unknown> } }).PushManager;
  if (!PM) return;
  PM.prototype.subscribe = async function (opts: { applicationServerKey?: ArrayBufferView }) {
    w.__subscribeCalls = Number(w.__subscribeCalls ?? 0) + 1;
    w.__subscribeKeyBytes = opts?.applicationServerKey?.byteLength ?? 0;
    localStorage.setItem("e2e_push_sub", "1");
    return make();
  };
  PM.prototype.getSubscription = async function () {
    return localStorage.getItem("e2e_push_sub") ? make() : null;
  };
}

/** A new user through the Phase C flow, landed on /app. */
async function newUser(browser: Browser, name: string, tag: string, made: BrowserContext[], push?: PushArg): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext();
  made.push(ctx);
  if (push) {
    await ctx.addInitScript(fakePush, push);
    await ctx.grantPermissions(["notifications"]);
  }
  const page = await ctx.newPage();
  const link = await quizToLink(page, name, email(tag));
  await page.goto(link);
  await page.waitForURL(/\/(age|app)$/, { timeout: 180_000 });
  if (page.url().endsWith("/age")) {
    await page.getByText("I am 18 or older.").click();
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await page.waitForURL(/\/app$/, { timeout: 180_000 });
  await expect(page.locator(".td-plan table, .td-empty").first()).toBeVisible({ timeout: 60_000 });
  return { ctx, page };
}

/** Rate-limit answers seen (the API allows 120 requests a minute per IP, per isolate). */
const limited: string[] = [];

/**
 * Opens a screen for a screenshot. The loop opens 35 screens of 4 to 7 requests each,
 * over the API's 120-a-minute limit, so it paces itself; a load that still got a 429
 * (the Error tile) is opened again after the minute.
 */
async function open(page: Page, path: string) {
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(2500);
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    if (!(await page.getByText("That did not load. Your data is safe.").count())) return;
    await page.waitForTimeout(61_000);
  }
}

async function widths(page: Page, path: string, name: string, ready: (p: Page) => Promise<void>, problems: string[]) {
  for (const w of WIDTHS) {
    await size(page, w);
    await open(page, path);
    await ready(page);
    await shot(page, OUT, `${name}-${w}`, problems);
  }
  await size(page, 390);
}

/** The usernames on the FRIENDS leaderboard of this page. */
async function boardNames(page: Page): Promise<string[]> {
  await page.goto("/app/you/friends");
  const rows = page.getByRole("table", { name: "Friends this week" }).locator("tbody tr");
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  return (await rows.locator("td:nth-child(2)").allInnerTexts()).map((t) => t.replace(/YOU$/, "").trim());
}

test("Phase F: friends, challenges, admin, settings, push", async ({ browser, baseURL }) => {
  test.setTimeout(30 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const made: BrowserContext[] = [];
  const keys = newBrowserKeys();
  const sinkId = `e2e-f-${Date.now().toString(36)}`;
  const push: PushArg = { endpoint: `${origin}/api/test/push-sink/${sinkId}`, p256dh: keys.p256dh, auth: keys.auth };
  const runEmails: string[] = [];
  let aCtx: BrowserContext | null = null;
  let bCtx: BrowserContext | null = null;
  try {
    const A = await newUser(browser, "Sam", "fa", made);
    aCtx = A.ctx;
    const B = await newUser(browser, "Leo", "fb", made, push);
    bCtx = B.ctx;
    const a = A.page;
    const b = B.page;
    for (const p of [a, b]) {
      watch(p, origin, problems);
      p.on("response", (r) => {
        if (r.status() === 429) limited.push(`${r.request().method()} ${new URL(r.url()).pathname}`);
      });
      p.on("response", async (r) => {
        if (r.status() >= 500) {
          const body = await r.text().catch(() => "");
          if (/1102/.test(body)) problems.push(`error 1102: ${r.request().method()} ${r.url()}`);
        }
      });
    }
    const meA = await (await A.ctx.request.get("/api/auth/me")).json();
    const meB = await (await B.ctx.request.get("/api/auth/me")).json();
    runEmails.push(meA.user.email, meB.user.email);
    const uA: string = meA.user.username;
    const uB: string = meB.user.username;
    expect(uA).toMatch(/^sam_\d{4}$/);
    expect(uB).toMatch(/^leo_\d{4}$/);
    console.log(`users: ${uA} (A), ${uB} (B)`);

    // ------------------------------------------------------------ You
    await a.goto("/app/you");
    await expect(a.getByRole("heading", { level: 1 })).toHaveText(meA.profile.name?.trim() || uA, { timeout: 60_000 });
    await expect(a.getByText(`@${uA}`)).toBeVisible();
    const inviteA = await (await A.ctx.request.get("/api/invite")).json();
    await expect(a.locator(".yu-inv .stat-s")).toHaveText(inviteA.code);
    const codeOnPage = (await a.locator(".yu-inv .stat-s").innerText()).trim();

    // ------------------------------------------------------------ 1. friends by username
    await b.goto("/app/you/friends");
    await b.locator("#fr-add").fill(uA);
    const req = b.waitForResponse((r) => new URL(r.url()).pathname === "/api/friends/request");
    await b.getByRole("button", { name: "Add", exact: true }).click();
    expect((await req).status()).toBe(201);
    await expect(b.locator(".fr-top .note")).toHaveText("Request sent.");
    await expect(b.getByRole("table", { name: "Requests" })).toContainText(uA);

    await a.goto("/app/you/friends");
    const asked = a.getByRole("table", { name: "Requests" });
    await expect(asked).toContainText(uB, { timeout: 60_000 });
    const acc = a.waitForResponse((r) => /\/api\/friends\/[^/]+\/accept$/.test(new URL(r.url()).pathname));
    await asked.getByRole("button", { name: "Accept" }).click();
    expect((await acc).status()).toBe(200);
    await expect(a.getByText(`You and ${uB} are friends.`)).toBeVisible();
    for (const [p, who] of [
      [a, "A"],
      [b, "B"],
    ] as const) {
      const names = await boardNames(p);
      expect(names, `${who}'s board`).toEqual(expect.arrayContaining([uA, uB]));
    }
    console.log("friends by username: request → accept, both on both boards");

    // A removes B (so the code path starts from strangers again).
    await a.goto("/app/you/friends");
    await a.getByRole("row", { name: new RegExp(`^${uB},`) }).click();
    await a.getByRole("dialog").getByRole("button", { name: "Remove friend" }).click();
    const del = a.waitForResponse((r) => r.request().method() === "DELETE" && /\/api\/friends\//.test(r.url()));
    await a.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
    expect((await del).status()).toBe(200);
    await expect(a.getByText(`${uB} is no longer a friend.`)).toBeVisible();
    expect((await (await A.ctx.request.get("/api/friends")).json()).friends).toHaveLength(0);

    // ------------------------------------------------------------ 2. friends by code (instant)
    await b.goto("/app/you/friends");
    await b.locator("#fr-add").fill(codeOnPage);
    const tried = b.waitForResponse((r) => new URL(r.url()).pathname === "/api/friends/request");
    const redeemed = b.waitForResponse((r) => new URL(r.url()).pathname === "/api/invite/redeem");
    await b.getByRole("button", { name: "Add", exact: true }).click();
    const t1 = await tried;
    expect(t1.status()).toBe(404);
    expect(JSON.parse(t1.request().postData() ?? "{}")).toEqual({ username: codeOnPage.toLowerCase() });
    const t2 = await redeemed;
    expect(t2.status()).toBe(200);
    expect(JSON.parse(t2.request().postData() ?? "{}")).toEqual({ code: codeOnPage.toUpperCase() });
    await expect(b.locator(".fr-top .note")).toHaveText(`You and ${uA} are friends.`);
    for (const p of [a, b]) expect(await boardNames(p)).toEqual(expect.arrayContaining([uA, uB]));
    console.log(`friends by code ${codeOnPage}: request 404 → redeem 200, both on both boards`);

    // ------------------------------------------------------------ 3. challenge
    await a.goto("/app/you/challenges");
    await a.getByRole("button", { name: "New challenge" }).click();
    const dlg = a.getByRole("dialog");
    await dlg.getByRole("radiogroup", { name: "Friend" }).getByRole("radio").first().click();
    await dlg.getByRole("radiogroup", { name: "Quest" }).getByRole("radio").first().click();
    await expect(dlg).toContainText("Until Sunday");
    await size(a, 390);
    await shot(a, OUT, "sheet-challenge-390", problems);
    await size(a, 1440);
    await shot(a, OUT, "sheet-challenge-1440", problems);
    await size(a, 390);
    const sent = a.waitForResponse((r) => new URL(r.url()).pathname === "/api/challenges" && r.request().method() === "POST");
    await dlg.getByRole("button", { name: "Send challenge" }).click();
    const sr = await sent;
    expect(sr.status()).toBe(201);
    const challenge = (await sr.json()).challenge;
    const ends = sunday(challenge.week_start);
    await expect(a.getByText(`Challenge sent to ${uB}.`)).toBeVisible();

    await b.goto("/app/you/challenges");
    const askedB = b.getByRole("table", { name: "Asked of you" });
    await expect(askedB).toContainText(uA, { timeout: 60_000 });
    const acc2 = b.waitForResponse((r) => /\/api\/challenges\/[^/]+\/accept$/.test(new URL(r.url()).pathname));
    await askedB.getByRole("button", { name: "Accept" }).click();
    expect((await acc2).status()).toBe(200);
    await expect(b.getByText(`Challenge on. Ends ${ends}.`)).toBeVisible();
    const rowB = b.getByRole("table", { name: "This week" }).getByRole("row", { name: new RegExp(`^${uA},`) });
    await expect(rowB.locator("td").last()).toHaveText(ends);
    await a.goto("/app/you/challenges");
    const rowA = a.getByRole("table", { name: "This week" }).getByRole("row", { name: new RegExp(`^${uB},`) });
    await expect(rowA.locator("td").last()).toHaveText(ends, { timeout: 60_000 });
    console.log(`challenge ${challenge.quest_key}: week_start ${challenge.week_start}, Ends ${ends} on both sides`);

    // ------------------------------------------------------------ 4. admin
    const mk = await A.ctx.request.post(`/api/admin/users/${meA.user.id}/admin`, { headers: { authorization: `Bearer ${secret("test-admin-token")}` }, data: {} });
    expect(mk.status()).toBe(200);
    await a.goto("/admin");
    await expect(a.getByRole("heading", { name: "Admin", level: 1 })).toBeVisible({ timeout: 60_000 });
    await expect(a.locator(".facts .f")).toHaveCount(8);
    const ov = await (await A.ctx.request.get("/api/admin/overview")).json();
    await expect(a.locator(".facts .f").nth(3).locator("b")).toHaveText(ov.text_model === "online" && ov.vision_model === "online" ? "ONLINE" : "OFFLINE");
    await expect(a.getByRole("table", { name: "Users" })).toContainText(uA);
    await b.goto("/admin");
    await expect(b.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible({ timeout: 60_000 });
    await expect(b.getByLabel("Password")).toBeVisible();
    expect((await B.ctx.request.get("/api/admin/overview")).status()).toBe(403);
    console.log(`admin: A sees /admin (Spark ${ov.text_model}/${ov.vision_model}); B sees the lock tile, API 403`);

    // ------------------------------------------------------------ 5. settings (A)
    await a.goto("/app/you/settings");
    await expect(a.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible({ timeout: 60_000 });
    const up = a.waitForResponse((r) => new URL(r.url()).pathname === "/api/profile/avatar" && r.request().method() === "PUT");
    await a.setInputFiles("#se-photo", fx("physique-1.jpg"));
    const ur = await up;
    expect(ur.status()).toBe(200);
    const sentImg = Buffer.from(JSON.parse(ur.request().postData() ?? "{}").image, "base64");
    expect(sentImg.subarray(0, 2).toString("hex")).toBe("ffd8");
    expect(sentImg.length).toBeLessThan(200 * 1024);
    await expect(a.getByText("Photo saved.")).toBeVisible();
    await a.goto("/app/you");
    const av = a.locator("img.av");
    await expect(av).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => av.evaluate((i: HTMLImageElement) => [i.complete, i.naturalWidth, i.naturalHeight].join(","))).toBe("true,256,256");
    console.log(`avatar: ${sentImg.length} bytes JPEG, shown on You at 256 × 256`);

    await a.goto("/app/you/settings");
    for (const id of ["#se-streak", "#se-plan"]) {
      await expect(a.locator(id)).toBeChecked({ timeout: 60_000 });
      const pr = a.waitForResponse((r) => new URL(r.url()).pathname === "/api/profile" && r.request().method() === "PATCH");
      await a.locator(`label:has(${id})`).click();
      expect((await pr).status()).toBe(200);
    }
    await a.reload();
    await expect(a.locator("#se-streak")).not.toBeChecked({ timeout: 60_000 });
    await expect(a.locator("#se-plan")).not.toBeChecked();
    const prof = (await (await A.ctx.request.get("/api/profile")).json()).profile;
    expect([prof.notify_streak_risk, prof.notify_plan_ready]).toEqual([false, false]);
    console.log("reminder toggles: off after a reload and in GET /api/profile");

    const dl = a.waitForEvent("download");
    await a.getByRole("button", { name: "Export my data" }).click();
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(/^confidence-export-\d{4}-\d{2}-\d{2}\.json$/);
    const exported = JSON.parse(readFileSync((await file.path())!, "utf8"));
    expect(exported.user_id).toBe(meA.user.id);
    expect(exported.tables.users[0].email).toBe(meA.user.email);
    await expect(a.getByText("Your data is downloading.")).toBeVisible();
    console.log(`export: ${file.suggestedFilename()} parses, user ${exported.user_id}, ${Object.keys(exported.tables).length} tables`);

    // ------------------------------------------------------------ 6. push (B)
    await b.goto("/app/you/settings");
    const turnOn = b.getByRole("button", { name: "Turn on notifications" });
    await expect(turnOn).toBeVisible({ timeout: 60_000 });
    expect(await b.evaluate(() => "PushManager" in window)).toBe(true);
    const subr = b.waitForResponse((r) => new URL(r.url()).pathname === "/api/push/subscribe" && r.request().method() === "POST");
    await turnOn.click();
    const sub = await subr;
    expect(sub.status()).toBe(201);
    expect(JSON.parse(sub.request().postData() ?? "{}")).toEqual({ endpoint: push.endpoint, keys: { p256dh: push.p256dh, auth: push.auth }, expirationTime: null });
    expect(await b.evaluate(() => (window as unknown as { __subscribeCalls: number }).__subscribeCalls)).toBe(1);
    expect(await b.evaluate(() => (window as unknown as { __subscribeKeyBytes: number }).__subscribeKeyBytes)).toBe(65);
    await expect(b.getByText("Notifications on. Send a test to check.")).toBeVisible();
    const rows = testD1(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint = '${push.endpoint.replace(/'/g, "''")}' AND user_id = '${meB.user.id}'`);
    expect(Number(rows[0]?.n)).toBe(1);
    const tr = b.waitForResponse((r) => new URL(r.url()).pathname === "/api/push/test");
    await b.getByRole("button", { name: "Send a test" }).click();
    const testAnswer = await (await tr).json();
    expect(testAnswer.channel).toBe("push");
    expect(testAnswer.sent).toBe(true);
    await expect(b.getByText("Test sent. It shows in a few seconds.")).toBeVisible();
    const sink = await (await B.ctx.request.get(`/api/test/push-sink/${sinkId}`, { headers: { "x-test-bypass": secret("test-magic-bypass") } })).json();
    expect(sink.items.length).toBe(1);
    expect(sink.items[0].vapid).toBe("ok");
    const payload = JSON.parse(decryptPush(Buffer.from(sink.items[0].body_b64, "base64"), keys));
    expect(payload.path).toBe("/app");
    console.log(`push: subscribe() ran once (65-byte key), push_subscriptions row 1, sink got 1 push, decrypted "${payload.body}" path ${payload.path}`);
    // Focus's Setup row now says Done for this browser (§8.27).
    await b.goto("/app/focus");
    await expect(b.getByRole("row", { name: /^Notifications on, This browser, Done/ })).toBeVisible({ timeout: 60_000 });

    // A browser without PushManager: the home-screen sentence (§1.9).
    const noPush = await browser.newContext({ storageState: await B.ctx.storageState() });
    made.push(noPush);
    await noPush.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).PushManager;
    });
    const np = await noPush.newPage();
    await np.goto("/app/you/settings");
    await expect(np.getByText("Add this site to your home screen first, then turn on notifications here.")).toBeVisible({ timeout: 60_000 });
    await expect(np.getByRole("button", { name: "Turn on notifications" })).toHaveCount(0);
    await np.close();
    console.log("no PushManager: the home-screen sentence, no button");

    // ------------------------------------------------------------ 7. screenshots (A)
    const tile = async (p: Page) => void (await expect(p.locator("h1").first()).toBeVisible({ timeout: 60_000 }));
    await widths(a, "/app/you", "you", async (p) => void (await expect(p.locator(".yu-links")).toBeVisible({ timeout: 60_000 })), problems);
    await widths(a, "/app/you/friends", "friends", async (p) => void (await expect(p.locator("table").first()).toBeVisible({ timeout: 60_000 })), problems);
    await widths(a, "/app/you/challenges", "challenges", async (p) => void (await expect(p.locator("table").first()).toBeVisible({ timeout: 60_000 })), problems);
    await widths(a, "/app/you/settings", "settings", async (p) => void (await expect(p.locator(".se-grp").first()).toBeVisible({ timeout: 60_000 })), problems);
    await widths(a, "/admin", "admin", async (p) => void (await expect(p.locator(".facts").first()).toBeVisible({ timeout: 60_000 })), problems);
    for (const st of STATES) {
      for (const wd of [390, 1440]) {
        await size(a, wd);
        await a.goto(`/app/you/friends?state=${st}`);
        await tile(a);
        await expect(a.locator(".st, table").first()).toBeVisible();
        await shot(a, OUT, `state-friends-${st}-${wd}`, problems);
      }
    }
    await size(a, 390);

    // ------------------------------------------------------------ 8. delete A with the typed DELETE
    await a.goto("/app/you/settings");
    await a.getByRole("button", { name: "Delete my account" }).click();
    const cdlg = a.getByRole("dialog");
    await expect(cdlg.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
    await a.locator("#confirm-delete").fill("DELETE");
    await expect(cdlg.getByRole("button", { name: "Delete", exact: true })).toBeEnabled();
    await shot(a, OUT, "sheet-delete-390", problems);
    await size(a, 1440);
    await shot(a, OUT, "sheet-delete-1440", problems);
    await size(a, 390);
    const gone = a.waitForResponse((r) => new URL(r.url()).pathname === "/api/account" && r.request().method() === "DELETE");
    await cdlg.getByRole("button", { name: "Delete", exact: true }).click();
    const gr = await gone;
    expect(gr.status()).toBe(200);
    expect(JSON.parse(gr.request().postData() ?? "{}")).toEqual({ confirm: "DELETE" });
    await a.waitForURL((u) => u.pathname === "/");
    expect((await A.ctx.request.get("/api/auth/me")).status()).toBe(401);
    aCtx = null;
    console.log("delete: typed DELETE → 200, back on /, the session now 401");

    // Chromium logs the expected 404 (the code tried as a username), B's 403 on /admin,
    // and any 429 of the screenshot loop (counted and printed here).
    console.log(`rate-limited answers during the run: ${limited.length}${limited.length ? ` (${[...new Set(limited)].join(", ")})` : ""}`);
    const real = problems.filter((p) => !(/status of 404/.test(p) && /\/app\/you\/friends/.test(p)) && !(/status of 403/.test(p) && /\/admin/.test(p)) && !/status of 429/.test(p));
    expect(real, real.join("\n")).toEqual([]);
  } finally {
    for (const c of [aCtx, bCtx]) if (c) console.log(`user deleted: ${await deleteUser(c)}`);
    for (const c of made) await c.close().catch(() => undefined);
    if (runEmails.length) {
      const left = testD1(`SELECT COUNT(*) AS n FROM users WHERE email IN (${runEmails.map((e) => `'${e.replace(/'/g, "''")}'`).join(", ")})`);
      console.log(`test D1 users left from this run: ${left[0]?.n}`);
      expect(Number(left[0]?.n)).toBe(0);
    }
  }
});
