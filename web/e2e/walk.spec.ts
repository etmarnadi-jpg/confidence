// Phase G walk (FULL-BUILD-SPEC §4 Phase G.4), against the TEST Worker and the real
// models on the Spark: one new user through the real front end, end to end:
//   new user → quiz → plan → task → workout → focus → scan → chat → friend →
//   settings → delete.
// 1. Quiz: /start through the 20 questions, result, account, the page's own sign-in
//    link (test bypass added in the runner, e2e/magic.ts) → /app.
// 2. Plan: Today shows the Spark's plan (plan/today source "model") and a username, and
//    the plan's focus line "FOCUS · <label> · <pct>%" (§8.32).
// 3. Task: a row is ticked; the summary strip and the XP line change; the API says done.
// 4. Workout: an empty session from Train, Push-Up added with the picker, one set
//    ticked, finished and saved: "Workout saved. +N XP." (xp_breakdown.workout 40).
// 5. Focus: a 25-minute session started from Focus and ended with End: "Session ended
//    early"; Focus lists it as "Left early", 0 XP.
// 6. Scan: a physique photo with "Save to my progress" off: the score, the footer and
//    "Photo not kept".
// 7. Chat: a question streams back a reply (text/event-stream, the caret, then done).
// 8. Friend: a second user (made through the API) is added by username on Friends
//    ("Request sent."), accepts, and shows on the FRIENDS board.
// 9. Settings: "Streak at risk" turned off ("Saved."), still off after a reload and in
//    GET /api/profile.
// 10. Delete: "Delete my account" with the typed DELETE → `/`, the session answers 401;
//    the friend is deleted too; the test D1 has 0 users with this run's emails.
// Every API response body the page receives is written to web/log/walk-<time>.jsonl
// and must not contain the word Critique (any case). Fails on console output, a
// request to another origin, sideways scroll, a rate-limited answer, or error 1102.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteUser, email } from "./flow.ts";
import { newUser, watch } from "./watch.ts";

const APP = fileURLToPath(new URL("../..", import.meta.url));
const LOG = fileURLToPath(new URL("../log/", import.meta.url));
const PHOTO = fileURLToPath(new URL("../../test/fixtures/physique-1.jpg", import.meta.url));
const MODEL = 150_000;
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

/** Checks one step's page for sideways scroll (the walk takes no screenshots). */
async function noSideways(page: Page, where: string, problems: string[]) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (r.sw > r.iw) problems.push(`sideways scroll ${r.sw} > ${r.iw}: ${where}`);
}

test("Phase G walk: quiz → plan → task → workout → focus → scan → chat → friend → settings → delete", async ({ browser, baseURL }) => {
  test.setTimeout(20 * 60_000);
  mkdirSync(LOG, { recursive: true });
  const logFile = join(LOG, `walk-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  const limited: string[] = [];
  const bodies: Promise<void>[] = [];
  let recorded = 0;
  const runEmails: string[] = [];
  let aCtx: BrowserContext | null = null;
  let bCtx: BrowserContext | null = null;
  let aAll: BrowserContext | null = null;
  const t0 = Date.now();
  const step = (s: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  ${s}`);
  try {
    // ------------------------------------------------------------ 1. quiz → /app
    const A = await newUser(browser, "Sam", "wa", email);
    aCtx = A.ctx;
    aAll = A.ctx;
    const page = A.page;
    watch(page, origin, problems);
    page.on("response", (r) => {
      const path = new URL(r.url()).pathname;
      if (r.status() === 429) limited.push(`${r.request().method()} ${path}`);
      if (!path.startsWith("/api/")) return;
      bodies.push(
        r
          .text()
          .then((text) => {
            recorded++;
            appendFileSync(logFile, JSON.stringify({ method: r.request().method(), path, status: r.status(), type: r.headers()["content-type"] ?? "", body: text }) + "\n");
            if (/critique/i.test(text)) problems.push(`the word Critique in ${r.request().method()} ${path}`);
            if (r.status() >= 500 && /1102/.test(text)) problems.push(`error 1102: ${r.request().method()} ${path}`);
          })
          .catch(() => undefined),
      );
    });
    const me = await (await A.ctx.request.get("/api/auth/me")).json();
    runEmails.push(me.user.email);
    expect(me.profile.username).toMatch(/^sam_\d{4}$/);
    step(`1. quiz → sign-in link → /app as ${me.profile.username}`);

    // ------------------------------------------------------------ 2. plan
    await page.goto("/app");
    const plan = await (await A.ctx.request.get("/api/plan/today")).json();
    const tasks = Object.values(plan.slots as Record<string, Array<{ status: string }>>).flat();
    expect(plan.source).toBe("model");
    expect(tasks.length).toBeGreaterThan(0);
    await expect(page.locator(".td-plan tbody tr.tap")).toHaveCount(tasks.length, { timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Today's plan" })).toBeVisible();
    // §8.32: the plan's focus under the program line (hidden when the plan has none).
    const focus = page.locator(".td-top .td-focus");
    if (plan.focus_label) {
      await expect(focus).toHaveText(`FOCUS · ${String(plan.focus_label).toUpperCase()} · ${plan.focus_pct}%`, { useInnerText: true });
    } else await expect(focus).toHaveCount(0);
    await noSideways(page, "/app", problems);
    step(`2. plan: source ${plan.source}, ${tasks.length} tasks on Today, focus line "${plan.focus_label ? await focus.innerText() : "(none)"}"`);

    // ------------------------------------------------------------ 3. task
    const sum0 = await page.locator(".td-plan .sum").innerText();
    const xp0 = await page.locator(".td-xp").innerText();
    const row = page.locator(".td-plan tr.tap:not(.done)").first();
    const title = (await row.locator("td.t").innerText()).split("\n")[0]!.trim();
    const ticked = page.waitForResponse((r) => /\/api\/tasks\/[^/]+\/complete$/.test(new URL(r.url()).pathname));
    await row.locator("td.cbx").click();
    expect((await ticked).status()).toBe(200);
    await expect(page.locator(".td-plan .sum")).not.toHaveText(sum0);
    await expect(page.locator(".td-xp")).not.toHaveText(xp0);
    const after = await (await A.ctx.request.get("/api/plan/today")).json();
    expect(Object.values(after.slots as Record<string, Array<{ status: string }>>).flat().filter((t) => t.status === "done").length).toBe(1);
    step(`3. task "${title}" ticked: strip "${(await page.locator(".td-plan .sum").innerText()).replace(/\s+/g, " ")}"`);

    // ------------------------------------------------------------ 4. workout
    await page.goto("/app/train");
    await page.locator(".tr-top").getByRole("link", { name: "Empty session" }).click();
    await page.waitForURL(/\/app\/train\/live\?workout=/);
    const dlg = page.getByRole("dialog");
    await page.getByRole("button", { name: "Add exercise" }).first().click();
    await dlg.locator("#pk-q").fill("push-up");
    await dlg.getByRole("row", { name: "Add Push-Up", exact: true }).click();
    const push = page.getByRole("region", { name: "Push-Up" });
    await expect(push.locator("th")).toHaveText(["Set", "Reps", "Done"]);
    const set = page.waitForResponse((r) => /\/api\/workouts\/[^/]+\/sets$/.test(new URL(r.url()).pathname));
    await push.getByRole("checkbox", { name: "Push-Up, set 1 done" }).click();
    expect((await set).status()).toBe(201);
    await noSideways(page, "/app/train/live", problems);
    await page.getByRole("button", { name: "Finish workout" }).click();
    await expect(dlg.getByRole("heading", { name: "Finish workout" })).toBeVisible();
    // Fix round (8.33): a workout pays 40 XP only after 5 minutes: its start moves back 6 (TEST D1).
    const wid = (new URL(page.url()).searchParams.get("workout") ?? "").replace(/[^A-Z0-9]/g, "");
    testD1(`UPDATE workouts SET started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-360 seconds') WHERE id = '${wid}'`);
    const fin = page.waitForResponse((r) => /\/api\/workouts\/[^/]+\/finish$/.test(new URL(r.url()).pathname));
    await dlg.getByRole("button", { name: "Save workout" }).click();
    const finish = await (await fin).json();
    expect(finish.xp_breakdown.workout).toBe(40);
    await page.waitForURL(/\/app\/train$/);
    await expect(page.locator(".tr-top .note")).toHaveText(`Workout saved. +${finish.xp_awarded.toLocaleString("en-US")} XP.`);
    step(`4. workout: Push-Up set 1, finished, +${finish.xp_awarded} XP`);

    // ------------------------------------------------------------ 5. focus
    await page.goto("/app/focus");
    await page.locator(".fc-top").getByRole("link", { name: "Start session" }).click();
    await page.waitForURL(/\/app\/focus\/live/);
    await expect(page.getByRole("button", { name: "Take a break" })).toBeVisible();
    await noSideways(page, "/app/focus/live", problems);
    const ab = page.waitForResponse((r) => /\/api\/focus\/sessions\/[^/]+\/abandon$/.test(new URL(r.url()).pathname));
    await page.getByRole("button", { name: "End" }).click();
    expect((await ab).status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Session ended early" })).toBeVisible();
    await page.goto("/app/focus");
    const last = page.getByRole("table", { name: "Past sessions" }).locator("tbody tr").first();
    await expect(last).toContainText("Left early", { timeout: 60_000 });
    await expect(last.locator("td").last()).toHaveText("0");
    step("5. focus: started, ended with End → Left early, 0 XP");

    // ------------------------------------------------------------ 6. scan
    await page.goto("/app/coach/physique");
    await page.setInputFiles("#sc-front", PHOTO);
    await expect(page.getByRole("switch", { name: "Save to my progress" })).not.toBeChecked();
    const sc = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/coach/scan/physique" && r.request().method() === "POST", { timeout: MODEL });
    await page.getByRole("button", { name: "Scan", exact: true }).click();
    const sr = await sc;
    if (sr.status() !== 200) throw new Error(`physique scan answered ${sr.status()}: ${await sr.text()}`);
    const scan = await sr.json();
    expect(sr.request().postDataJSON().save).toBe(false);
    await page.waitForURL(new RegExp(`/app/coach/physique\\?scan=${scan.scan_id}$`));
    await expect(page.locator(".rb-score b")).toHaveText(String(scan.result.overall));
    await expect(page.locator(".rb-note")).toHaveText("NOT MEDICAL ADVICE. AI GUESS.");
    await expect(page.locator(".rb-act .mono")).toHaveText("Photo not kept");
    await noSideways(page, "/app/coach/physique result", problems);
    step(`6. scan: physique ${scan.result.overall} / 10, photo not kept`);

    // ------------------------------------------------------------ 7. chat
    await page.goto("/app/coach/chat");
    await expect(page.getByRole("heading", { name: "Ask the coach" })).toBeVisible({ timeout: 60_000 });
    await page.locator("#chat-text").fill("I have a first date on Saturday. Give me two ways to feel calmer before it.");
    const cr = page.waitForResponse((r) => /\/api\/coach\/threads\/[^/]+\/messages$/.test(new URL(r.url()).pathname) && r.request().method() === "POST", { timeout: MODEL });
    await page.getByRole("button", { name: "Send" }).click();
    const chat = await cr;
    expect(chat.status()).toBe(200);
    expect(chat.headers()["content-type"]).toContain("text/event-stream");
    const reply = page.locator(".msg.co").last();
    await expect(reply.locator(".caret")).toBeVisible({ timeout: MODEL });
    await expect(reply.locator(".caret")).toHaveCount(0, { timeout: MODEL });
    const text = (await reply.locator(".msg-t").innerText()).trim();
    expect(text.length).toBeGreaterThan(20);
    await noSideways(page, "/app/coach/chat", problems);
    step(`7. chat: reply streamed, ${text.length} characters`);

    // ------------------------------------------------------------ 8. friend
    // The friend is made through the API (sign-in link with the bypass header, read in
    // the runner only), with the 18+ confirmation and a username.
    bCtx = await browser.newContext();
    const bEmail = email("wb");
    const ml = await bCtx.request.post("/api/auth/magic-link", { data: { email: bEmail, invite_code: "TEST-OPEN" }, headers: { "x-test-bypass": secret("test-magic-bypass") } });
    expect(ml.status()).toBe(200);
    runEmails.push(bEmail);
    const verify = await bCtx.request.get((await ml.json()).verify_url, { headers: { accept: "text/html" }, maxRedirects: 0 });
    expect(verify.status()).toBe(302);
    expect((await bCtx.request.post("/api/auth/confirm-age", { data: { confirmed: true } })).status()).toBe(200);
    const uB = `leo_${String(Math.floor(1000 + Math.random() * 9000))}`;
    expect((await bCtx.request.patch("/api/profile", { data: { username: uB } })).status()).toBe(200);
    await page.goto("/app/you/friends");
    await page.locator("#fr-add").fill(uB);
    const fq = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/friends/request");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    expect((await fq).status()).toBe(201);
    await expect(page.locator(".fr-top .note")).toHaveText("Request sent.");
    const inB = (await (await bCtx.request.get("/api/friends")).json()).pending_in as Array<{ id: string; username: string }>;
    expect(inB.map((x) => x.username)).toEqual([me.profile.username]);
    expect((await bCtx.request.post(`/api/friends/${inB[0]!.id}/accept`)).status()).toBe(200);
    await page.goto("/app/you/friends");
    const board = page.getByRole("table", { name: "Friends this week" }).locator("tbody tr");
    await expect(board.first()).toBeVisible({ timeout: 60_000 });
    const names = (await board.locator("td:nth-child(2)").allInnerTexts()).map((t) => t.replace(/YOU$/, "").trim());
    expect(names).toEqual(expect.arrayContaining([me.profile.username, uB]));
    step(`8. friend: ${uB} added by username, accepted, on the FRIENDS board`);

    // ------------------------------------------------------------ 9. settings
    await page.goto("/app/you/settings");
    await expect(page.locator("#se-streak")).toBeChecked({ timeout: 60_000 });
    const pr = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/profile" && r.request().method() === "PATCH");
    await page.locator("label:has(#se-streak)").click();
    expect((await pr).status()).toBe(200);
    await expect(page.getByText("Saved.").first()).toBeVisible();
    await page.reload();
    await expect(page.locator("#se-streak")).not.toBeChecked({ timeout: 60_000 });
    expect((await (await A.ctx.request.get("/api/profile")).json()).profile.notify_streak_risk).toBe(false);
    await noSideways(page, "/app/you/settings", problems);
    step("9. settings: Streak at risk off, kept after a reload");

    // ------------------------------------------------------------ 10. delete
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(dlg.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
    await page.locator("#confirm-delete").fill("DELETE");
    const gone = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/account" && r.request().method() === "DELETE");
    await dlg.getByRole("button", { name: "Delete", exact: true }).click();
    expect((await gone).status()).toBe(200);
    await page.waitForURL((u) => u.pathname === "/");
    expect((await A.ctx.request.get("/api/auth/me")).status()).toBe(401);
    aCtx = null;
    step("10. delete: typed DELETE → 200, back on /, the session answers 401");

    await Promise.all(bodies);
    console.log(`API bodies recorded: ${recorded} → ${logFile.slice(logFile.indexOf("web/"))}`);
    expect(limited, `rate-limited: ${limited.join(", ")}`).toEqual([]);
    expect(problems, problems.join("\n")).toEqual([]);
  } finally {
    for (const c of [aCtx, bCtx]) if (c) console.log(`user deleted: ${await deleteUser(c)}`);
    await aAll?.close().catch(() => undefined);
    await bCtx?.close().catch(() => undefined);
    if (runEmails.length) {
      const left = testD1(`SELECT COUNT(*) AS n FROM users WHERE email IN (${runEmails.map((e) => `'${e.replace(/'/g, "''")}'`).join(", ")})`);
      console.log(`test D1 users left from this run: ${left[0]?.n}`);
      expect(Number(left[0]?.n)).toBe(0);
    }
  }
});
