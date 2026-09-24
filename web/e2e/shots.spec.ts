// Phase G.1 screenshot manifest (FULL-BUILD-SPEC §4 Phase G.1), against the TEST
// Worker: `npm run shots` (left out of `npm run e2e`). Exactly 255 files in
// web/shots/g/:
//   * the 25 screens of design spec §10 (10.1–10.25; the task sheet 10.5 and the
//     exercise picker 10.9 are the spec's own entries, the four scans are 10.14) in
//     the loaded state at 320, 360, 390, 768, 1024, 1440, 1920 (175);
//   * the six data-view states (?state=loading|empty|error|limit|offline|coach) of
//     Today, Train, Focus, Coach, Stats, Friends at 390 and 1440 (72);
//   * the task sheet, the finish sheet, the break sheet and the exercise picker at
//     390 and 1440 (8).
// The loaded state is a real user on the test Worker (@test.invalid, TEST-OPEN): Sam
// through the quiz with the Spark's plan, then data made through the API: ticked
// tasks, a routine and a finished workout, body weights, two progress photos, a focus
// session with a break, a saved physique scan, a food scan logged as a meal, a voice
// session, a chat, a saved recipe set, a friend (Priya, made through the API) with an
// accepted challenge, and admin (TEST admin token, read in the runner only).
// Every screenshot also runs the looks-AI / watermark audit on the page (e2e/audit.ts)
// and the checks of design spec §14: sideways scroll, console output, requests to
// another origin, fonts; per screen once: keyboard (tab order, focus ring; sheets trap
// focus, Escape closes, focus returns), reduced motion, a listener on every control,
// every internal link opens a real screen, and every data view in all six ?state=.
// Results → web/log/g-audit.json; `node scripts/g-report.mjs` writes
// shots/g/MANIFEST.md and AUDIT.md from it. Both users are deleted at the end.
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { domAudit, handlers, keyboard, reducedMotion, sheetKeys } from "./audit.ts";
import { deleteUser, email } from "./flow.ts";
import { newUser, WIDTHS } from "./watch.ts";

const OUT = "shots/g";
const LOG = fileURLToPath(new URL("../log/", import.meta.url));
const APP = fileURLToPath(new URL("../..", import.meta.url));
const fx = (f: string) => fileURLToPath(new URL(`../../test/fixtures/${f}`, import.meta.url));
const b64 = (f: string) => readFileSync(fx(f)).toString("base64");
const secret = (name: string) => readFileSync(join(homedir(), "ethan", "secrets", name), "utf8").trim();
const USER = userInfo().username;
const STATES = ["loading", "empty", "error", "limit", "offline", "coach"] as const;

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

type Shot = { file: string; screen: string; spec: string; width: number; state: string; sideways: number; console: string[]; external: string[]; counts: Record<string, number>; hits: Record<string, string[]>; info: Record<string, unknown> };
type ScreenCheck = { spec: string; name: string; path: string; keyboard?: unknown; sheets?: Record<string, unknown>; reduced?: string[]; handlers?: { links: number; controls: number; dead: string[]; hrefs: string[] }; states?: Record<string, string>; hrefs?: string[] };

const shots: Shot[] = [];
const checks: Record<string, ScreenCheck> = {};
const logs: string[] = [];
const external: string[] = [];
const limited: string[] = [];

function listen(page: Page, origin: string) {
  page.on("console", (m) => {
    // Chromium's own network log lines for an expected 401 (signed-out probe) or 404.
    if (/Failed to load resource: the server responded with a status of 40[14]/.test(m.text())) return;
    logs.push(`${m.type()}: ${m.text()} @ ${new URL(page.url()).pathname}`);
  });
  page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith("data:") && !u.startsWith("blob:") && new URL(u).origin !== origin) external.push(u);
  });
  page.on("response", (r) => {
    if (r.status() === 429) limited.push(`${r.request().method()} ${new URL(r.url()).pathname}`);
  });
}

async function size(page: Page, w: number) {
  await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
}

/** Loaded: the h1 is there and no skeleton is left. */
async function settled(page: Page) {
  await page.locator("h1").first().waitFor({ state: "attached", timeout: 60_000 });
  await expect(page.locator(".sk")).toHaveCount(0, { timeout: 60_000 });
  await page.waitForLoadState("networkidle").catch(() => undefined);
}

/** Paced page loads (the API allows 120 requests a minute per IP); a 429 load is retried after the minute. */
async function open(page: Page, path: string, pace = 2500) {
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(pace);
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    if (!(await page.getByText("That did not load. Your data is safe.").count()) || /state=error/.test(path)) return;
    await page.waitForTimeout(61_000);
  }
}

async function capture(page: Page, file: string, meta: { screen: string; spec: string; width: number; state: string; app: boolean; full: boolean }) {
  await page.evaluate(() => document.fonts.ready);
  // No leftover focus ring from the keyboard steps, and a full-page shot starts at the top
  // (a sticky header is drawn where the view was).
  // The pointer off every control (a hovered Primary turns white).
  await page.mouse.move(0, 0);
  await page.evaluate((full) => {
    (document.activeElement as HTMLElement | null)?.blur();
    if (full) window.scrollTo(0, 0);
  }, meta.full);
  await page.waitForTimeout(700);
  const c0 = logs.length;
  const e0 = external.length;
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const a = await domAudit(page, USER, meta.app);
  await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: meta.full });
  shots.push({ file: `${file}.png`, screen: meta.screen, spec: meta.spec, width: meta.width, state: meta.state, sideways: Math.max(0, sw), console: logs.slice(c0), external: external.slice(e0), counts: a.counts, hits: a.hits, info: a.info });
}

type Screen = { spec: string; slug: string; name: string; path: string; pub?: boolean; app?: boolean; ready?: (p: Page) => Promise<void> };

// No step may wait for ever (a locator that never appears fails after a minute).
test.use({ actionTimeout: 60_000, navigationTimeout: 90_000 });

test("Phase G.1: the screenshot manifest and the per-screen checks", async ({ browser, baseURL }) => {
  test.setTimeout(150 * 60_000);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  mkdirSync(LOG, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const runEmails: string[] = [];
  const made: BrowserContext[] = [];
  let aCtx: BrowserContext | null = null;
  let bCtx: BrowserContext | null = null;
  const record: { stateTable?: Record<string, Record<string, string>>; sheets?: Record<string, unknown>; links?: Record<string, string>; complete?: boolean } = {};
  const t0 = Date.now();
  const say = (s: string) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(5)} s  ${s}`);
  try {
    // ------------------------------------------------------------ users and data
    const A = await newUser(browser, "Sam", "ga", email, undefined, made);
    aCtx = A.ctx;
    const page = A.page;
    listen(page, origin);
    const rq = A.ctx.request;
    const me = await (await rq.get("/api/auth/me")).json();
    runEmails.push(me.user.email);
    say(`A: ${me.profile.username}`);
    await seed(browser, rq, me, runEmails, (c) => (bCtx = c), say);

    // ------------------------------------------------------------ public screens (signed out)
    const pub = await browser.newContext();
    made.push(pub);
    const pp = await pub.newPage();
    listen(pp, origin);
    const scan = (await (await rq.get("/api/coach/scans?limit=10")).json()).items.find((s: { kind: string; saved: boolean }) => s.kind === "physique");
    const SCREENS: Screen[] = [
      { spec: "10.1", slug: "01-marketing", name: "Marketing", path: "/", pub: true },
      { spec: "10.2", slug: "02-quiz", name: "Onboarding quiz (question 2)", path: "/start/2", pub: true },
      { spec: "10.3", slug: "03-signin", name: "Sign in", path: "/signin", pub: true },
      { spec: "10.4", slug: "04-today", name: "Today", path: "/app" },
      { spec: "10.5", slug: "05-task-sheet", name: "Task sheet", path: "/app" },
      { spec: "10.6", slug: "06-ranks", name: "Ranks", path: "/app/ranks" },
      { spec: "10.7", slug: "07-train", name: "Train", path: "/app/train" },
      { spec: "10.8", slug: "08-workout-live", name: "Live workout", path: "" },
      { spec: "10.9", slug: "09-picker", name: "Exercise picker", path: "" },
      { spec: "10.10", slug: "10-focus", name: "Focus", path: "/app/focus" },
      { spec: "10.11", slug: "11-focus-live", name: "Focus session", path: "/app/focus/live?length=25" },
      { spec: "10.12", slug: "12-breathe", name: "Breathing (running)", path: "/app/breathe" },
      { spec: "10.13", slug: "13-coach", name: "Coach", path: "/app/coach" },
      { spec: "10.14", slug: "14-scan", name: "Scan screen (physique result, photo kept)", path: `/app/coach/physique?scan=${scan.id}` },
      { spec: "10.15", slug: "15-voice", name: "Voice coach", path: "/app/coach/voice" },
      { spec: "10.16", slug: "16-chat", name: "Chat", path: "/app/coach/chat" },
      { spec: "10.17", slug: "17-recipes", name: "Recipes", path: "/app/coach/recipes" },
      { spec: "10.18", slug: "18-stats", name: "Stats", path: "/app/stats" },
      { spec: "10.19", slug: "19-you", name: "You", path: "/app/you" },
      { spec: "10.20", slug: "20-friends", name: "Friends", path: "/app/you/friends" },
      { spec: "10.21", slug: "21-challenges", name: "Challenges", path: "/app/you/challenges" },
      { spec: "10.22", slug: "22-settings", name: "Settings", path: "/app/you/settings" },
      { spec: "10.23", slug: "23-admin", name: "Admin", path: "/admin" },
      { spec: "10.24", slug: "24-terms", name: "Terms", path: "/terms", pub: true },
      { spec: "10.25", slug: "25-not-found", name: "Not found", path: "/no-such-page", pub: true },
    ];
    expect(SCREENS).toHaveLength(25);
    const dlg = page.getByRole("dialog");

    for (const s of SCREENS) {
      const p = s.pub ? pp : page;
      const app = !s.pub && s.path !== "/admin";
      const chk: ScreenCheck = (checks[s.spec] = { spec: s.spec, name: s.name, path: s.path });
      const meta = (w: number, full = true) => ({ screen: s.name, spec: s.spec, width: w, state: "loaded", app: app && !["10.8", "10.9", "10.11"].includes(s.spec), full });

      if (s.spec === "10.5") {
        // The task sheet: a task title on Today opens it (a non-breathing task).
        const tp = await (await page.request.get("/api/plan/today")).json();
        const all = Object.values(tp.slots as Record<string, Array<{ title: string; kind: string; status: string }>>).flat().filter((t) => t.kind !== "breathing");
        const pick = all.find((t) => t.status !== "done") ?? all[0]!;
        const opener = (q: Page) => q.locator(".td-plan button.tt", { hasText: pick.title }).first();
        for (const w of WIDTHS) {
          await size(page, w);
          await open(page, "/app");
          await settled(page);
          await opener(page).click();
          await expect(dlg).toBeVisible();
          await capture(page, `${s.slug}-${w}`, meta(w, false));
          if (w === 390 || w === 1440) await capture(page, `sheet-task-${w}`, { ...meta(w, false), screen: "Task sheet (sheet)", state: "sheet" });
          await page.keyboard.press("Escape");
        }
        await size(page, 1440);
        await open(page, "/app");
        await settled(page);
        chk.sheets = { task: await sheetKeys(page, opener(page)) };
        continue;
      }
      if (s.spec === "10.8" || s.spec === "10.9") continue; // shot together below
      if (s.spec === "10.11") {
        // A running 25-minute session, shot at each width, then the break sheet, then End.
        await size(page, 390);
        await open(page, s.path);
        await expect(page.getByRole("button", { name: "Take a break" })).toBeVisible({ timeout: 60_000 });
        for (const w of WIDTHS) {
          await size(page, w);
          await capture(page, `${s.slug}-${w}`, meta(w));
        }
        for (const w of [390, 1440]) {
          await size(page, w);
          await page.getByRole("button", { name: "Take a break" }).click();
          await expect(dlg.getByRole("heading", { name: "Take a break" })).toBeVisible();
          await capture(page, `sheet-break-${w}`, { ...meta(w, false), screen: "Break sheet", spec: "10.11", state: "sheet" });
          await page.keyboard.press("Escape");
        }
        chk.keyboard = await keyboard(page);
        chk.sheets = { break: await sheetKeys(page, page.getByRole("button", { name: "Take a break" })) };
        chk.reduced = await reducedMotion(page, async () => {
          await page.reload();
          await expect(page.getByRole("button", { name: "Take a break" })).toBeVisible({ timeout: 60_000 });
        });
        chk.handlers = await handlers(page);
        await page.getByRole("button", { name: "End" }).click();
        await expect(page.getByRole("heading", { name: "Session ended early" })).toBeVisible();
        continue;
      }
      if (s.spec === "10.12") {
        // Breathing while it runs (the parked layout fix: block and round line above the bar).
        chk.states = {};
        for (const w of WIDTHS) {
          await size(page, w);
          await open(page, s.path);
          await settled(page);
          if (w <= 390) {
            // Begin at three phone heights: the block and "Round n of N" sit between
            // the header and the bottom bar.
            for (const h of [568, 640, 844]) {
              await page.setViewportSize({ width: w, height: h });
              await open(page, s.path);
              await settled(page);
              await page.getByRole("button", { name: "Begin" }).click();
              await page.waitForTimeout(1500);
              const m = await page.evaluate(() => {
                const br = document.querySelector(".br")!.getBoundingClientRect();
                const rd = document.querySelector(".bt-round")!.getBoundingClientRect();
                const bar = document.querySelector(".bbar")!.getBoundingClientRect();
                const hd = document.querySelector("header.hd")!.getBoundingClientRect();
                return { top: Math.round(br.top), bottom: Math.round(rd.bottom), bar: Math.round(bar.top), hh: Math.round(hd.bottom) };
              });
              chk.states[`above-bar-${w}x${h}`] = m.top >= m.hh && m.bottom <= m.bar ? `yes (block top ${m.top} under the header ${m.hh}, round line ends ${m.bottom}, bar at ${m.bar})` : `NO (block top ${m.top}, header ${m.hh}, round line ends ${m.bottom}, bar at ${m.bar})`;
              await page.getByRole("button", { name: "Stop" }).click();
            }
            await size(page, w);
            await open(page, s.path);
            await settled(page);
          }
          await page.getByRole("button", { name: "Begin" }).click();
          await page.waitForTimeout(1200);
          // What the user sees while it runs (the view, not the full page).
          await capture(page, `${s.slug}-${w}`, meta(w, false));
          await page.getByRole("button", { name: "Stop" }).click();
        }
        await size(page, 1440);
        await open(page, s.path);
        await settled(page);
        chk.keyboard = await keyboard(page);
        chk.reduced = await reducedMotion(page, async () => {
          await page.reload();
          await settled(page);
          await page.getByRole("button", { name: "Begin" }).click();
        });
        chk.handlers = await handlers(page);
        continue;
      }
      for (const w of WIDTHS) {
        await size(p, w);
        await open(p, s.path);
        await settled(p);
        await capture(p, `${s.slug}-${w}`, meta(w));
      }
      await size(p, 1440);
      await open(p, s.path);
      await settled(p);
      chk.keyboard = await keyboard(p);
      chk.handlers = await handlers(p);
      chk.reduced = await reducedMotion(p, async () => {
        await p.reload();
        await settled(p);
      });
      say(`${s.spec} ${s.name}: 7 widths`);
    }

    // ------------------------------------------------------------ 10.8 live workout, 10.9 picker, finish sheet
    {
      const s8 = (checks["10.8"] = { spec: "10.8", name: "Live workout", path: "/app/train/live?routine=…" } as ScreenCheck);
      const s9 = (checks["10.9"] = { spec: "10.9", name: "Exercise picker", path: "(sheet on the live workout)" } as ScreenCheck);
      await size(page, 390);
      await open(page, "/app/train");
      await settled(page);
      await page.getByRole("link", { name: /^Start Push day/ }).click();
      await page.waitForURL(/\/app\/train\/live\?workout=/);
      const wpath = new URL(page.url()).pathname + new URL(page.url()).search;
      s8.path = wpath.replace(/workout=.*/, "workout=<id>");
      await expect(page.getByRole("region", { name: "Push-Up" })).toBeVisible({ timeout: 60_000 });
      await page.getByRole("region", { name: "Push-Up" }).getByRole("checkbox", { name: "Push-Up, set 1 done" }).click();
      await page.waitForTimeout(800);
      const m8 = (w: number, full = true) => ({ screen: "Live workout", spec: "10.8", width: w, state: "loaded", app: false, full });
      const m9 = (w: number) => ({ screen: "Exercise picker", spec: "10.9", width: w, state: "loaded", app: false, full: false });
      for (const w of WIDTHS) {
        await size(page, w);
        await capture(page, `08-workout-live-${w}`, m8(w));
        await page.getByRole("button", { name: "Add exercise" }).first().click();
        await expect(dlg.locator("tbody tr").first()).toBeVisible();
        await capture(page, `09-picker-${w}`, m9(w));
        if (w === 390 || w === 1440) await capture(page, `sheet-picker-${w}`, { ...m9(w), screen: "Exercise picker (sheet)", state: "sheet" });
        await page.keyboard.press("Escape");
        await expect(dlg).toHaveCount(0);
      }
      await size(page, 1440);
      s8.keyboard = await keyboard(page);
      s8.handlers = await handlers(page);
      s9.sheets = { picker: await sheetKeys(page, page.getByRole("button", { name: "Add exercise" }).first()) };
      await page.getByRole("button", { name: "Add exercise" }).first().click();
      s9.handlers = await handlers(page);
      await page.keyboard.press("Escape");
      for (const w of [390, 1440]) {
        await size(page, w);
        await page.getByRole("button", { name: "Finish workout" }).first().click();
        await expect(dlg.getByRole("heading", { name: "Finish workout" })).toBeVisible();
        await capture(page, `sheet-finish-${w}`, { ...m8(w, false), screen: "Finish sheet", state: "sheet" });
        await page.keyboard.press("Escape");
      }
      s8.sheets = { finish: await sheetKeys(page, page.getByRole("button", { name: "Finish workout" }).first()) };
      s8.reduced = await reducedMotion(page, async () => {
        await page.reload();
        await expect(page.getByRole("region", { name: "Push-Up" })).toBeVisible({ timeout: 60_000 });
      });
      // Save it (it adds to the history that is already shot).
      await page.getByRole("button", { name: "Finish workout" }).first().click();
      const fin = page.waitForResponse((r) => /\/api\/workouts\/[^/]+\/finish$/.test(new URL(r.url()).pathname));
      await dlg.getByRole("button", { name: "Save workout" }).click();
      expect((await fin).status()).toBe(200);
      say("10.8 / 10.9 and the finish and picker sheets");
    }

    // ------------------------------------------------------------ the six states × six data views
    const SIX: Array<[string, string, string]> = [
      ["Today", "today", "/app"],
      ["Train", "train", "/app/train"],
      ["Focus", "focus", "/app/focus"],
      ["Coach", "coach", "/app/coach"],
      ["Stats", "stats", "/app/stats"],
      ["Friends", "friends", "/app/you/friends"],
    ];
    for (const [name, slug, path] of SIX) {
      for (const st of STATES) {
        for (const w of [390, 1440]) {
          await size(page, w);
          await open(page, `${path}?state=${st}`);
          await page.locator("h1, .st").first().waitFor({ state: "attached", timeout: 60_000 });
          await capture(page, `state-${slug}-${st}-${w}`, { screen: name, spec: "", width: w, state: st, app: true, full: true });
        }
      }
    }
    say("72 state shots");

    // ------------------------------------------------------------ §14.7 every data view in all six states (checked, not saved)
    const DATA_VIEWS = ["/app", "/app/ranks", "/app/train", "/app/focus", "/app/breathe", "/app/coach", "/app/coach/physique", "/app/coach/food", "/app/coach/posture", "/app/coach/outfit", "/app/coach/voice", "/app/coach/chat", "/app/coach/recipes", "/app/stats", "/app/you", "/app/you/friends", "/app/you/challenges", "/app/you/settings", "/admin", "/terms", "/privacy"];
    const MONO: Record<string, RegExp> = { loading: /./, error: /Did not load/i, limit: /Daily limit/i, coach: /Coach offline/i, offline: /^Offline$/i, empty: /./ };
    const stateTable: Record<string, Record<string, string>> = {};
    await size(page, 390);
    for (const path of DATA_VIEWS) {
      stateTable[path] = {};
      for (const st of STATES) {
        const p = path === "/terms" || path === "/privacy" ? pp : page;
        await size(p, 390);
        // A forced state loads no data (one profile read at most): a shorter pace.
        await open(p, `${path}?state=${st}`, 800);
        let ok = "missing";
        if (st === "loading") ok = (await p.locator(".st.loading").count()) ? "Loading tile" : "missing";
        else if (st === "empty") ok = (await p.locator(".st").count()) ? `Empty tile "${(await p.locator(".st .mono").first().innerText()).trim()}"` : (await p.locator("h1").count()) ? "empty layout" : "missing";
        else {
          const label = p.locator(".st .mono").first();
          ok = (await label.count()) && MONO[st]!.test((await label.innerText()).trim()) ? `${(await label.innerText()).trim()} tile` : "missing";
        }
        stateTable[path]![st] = ok;
      }
    }
    say("§14.7 states on every data view");

    // ------------------------------------------------------------ more sheets: keyboard (§14.8)
    const more: Record<string, unknown> = {};
    await size(page, 1440);
    const sheetOn = async (key: string, path: string, opener: () => Locator) => {
      await open(page, path);
      await settled(page);
      more[key] = await sheetKeys(page, opener());
    };
    await sheetOn("quest add (Today)", "/app", () => page.getByRole("button", { name: "Add a quest" }));
    await sheetOn("new plan (Today)", "/app", () => page.getByRole("button", { name: "New plan" }));
    await sheetOn("add a task (Today)", "/app", () => page.getByRole("button", { name: "Add a task" }));
    await sheetOn("log weight (Train)", "/app/train", () => page.getByRole("button", { name: "Log weight" }));
    await sheetOn("new routine (Train)", "/app/train", () => page.getByRole("button", { name: "New routine" }));
    await sheetOn("daily goal (Focus)", "/app/focus", () => page.getByRole("row", { name: /Daily goal set/ }));
    await sheetOn("new challenge (Challenges)", "/app/you/challenges", () => page.getByRole("button", { name: "New challenge" }));
    await sheetOn("set a password (Settings)", "/app/you/settings", () => page.getByRole("button", { name: "Set a password" }));
    await sheetOn("delete account confirm (Settings)", "/app/you/settings", () => page.getByRole("button", { name: "Delete my account" }));
    await sheetOn("new code (Admin)", "/admin", () => page.getByRole("button", { name: "New code" }));
    // The phone menu sheet (6.4, marketing and legal pages): Enter opens it, Escape closes it.
    await size(pp, 390);
    await open(pp, "/", 500);
    // (The button's name changes from Menu to Close while the sheet is open.)
    const menu = pp.locator("button.menu");
    await menu.focus();
    await pp.keyboard.press("Enter");
    const opened = (await menu.getAttribute("aria-expanded")) === "true" && (await pp.locator("nav.sheet.open").isVisible());
    await pp.keyboard.press("Escape");
    const shut = (await menu.getAttribute("aria-expanded")) === "false";
    const back = await pp.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText?.trim() ?? "");
    more["menu sheet (phone, marketing)"] = `Enter opens ${opened ? "yes" : "NO"}, Escape closes ${shut ? "yes" : "NO"}, focus on "${back}"`;
    say("sheet keyboard checks");

    // ------------------------------------------------------------ §14.6 every internal link opens a real screen
    const hrefs = new Set<string>();
    for (const c of Object.values(checks)) for (const h of c.handlers?.hrefs ?? []) if (h.startsWith("/") && !h.startsWith("/api/")) hrefs.add(h.split("#")[0]!);
    const links: Record<string, string> = {};
    for (const h of [...hrefs].sort()) {
      const p = /^\/(app|admin)/.test(h) ? page : pp;
      await open(p, h);
      await p.waitForTimeout(500);
      links[h] = (await p.getByRole("heading", { name: "Not here." }).count()) ? "404" : `ok (${(await p.title()).replace(" · Confidence", "")})`;
      // Leave nothing running, so the next live link starts fresh (a second start would
      // get the API's 409 and carry on with the open one, by design).
      if (/^\/app\/focus\/live/.test(h)) {
        await p.getByRole("button", { name: "End" }).click();
        await expect(p.getByRole("heading", { name: "Session ended early" })).toBeVisible();
      }
      if (/^\/app\/train\/live/.test(h)) {
        await p.waitForURL(/workout=/, { timeout: 60_000 });
        const id = new URL(p.url()).searchParams.get("workout");
        expect((await rq.delete(`/api/workouts/${id}`)).status()).toBe(200);
      }
    }
    say(`${hrefs.size} internal links opened`);

    // ------------------------------------------------------------ the record
    record.stateTable = stateTable;
    record.sheets = more;
    record.links = links;
    const files = readdirSync(OUT).filter((f) => f.endsWith(".png"));
    console.log(`files in ${OUT}: ${files.length}; console lines ${logs.length}; external ${external.length}; 429s ${limited.length}`);
    expect(files.length).toBe(255);
    record.complete = true;
  } finally {
    // Written even when a step failed, so the report shows how far the run got.
    const files = readdirSync(OUT).filter((f) => f.endsWith(".png"));
    writeFileSync(join(LOG, "g-audit.json"), JSON.stringify({ when: new Date().toISOString(), base: new URL(baseURL!).origin, files: files.length, shots, checks, limited, console: logs, external, ...record }, null, 2));
    for (const c of [aCtx, bCtx]) if (c) console.log(`user deleted: ${await deleteUser(c as BrowserContext)}`);
    for (const c of made) await c.close().catch(() => undefined);
    if (runEmails.length) {
      const left = testD1(`SELECT COUNT(*) AS n FROM users WHERE email IN (${runEmails.map((e) => `'${e.replace(/'/g, "''")}'`).join(", ")})`);
      console.log(`test D1 users left from this run: ${left[0]?.n}`);
      expect(Number(left[0]?.n)).toBe(0);
    }
  }
});

/** The loaded state: A's data through the API, and a friend B with a challenge. */
async function seed(
  browser: Browser,
  rq: import("@playwright/test").APIRequestContext,
  me: { user: { id: string }; profile: { username: string } },
  runEmails: string[],
  setB: (c: BrowserContext) => void,
  say: (s: string) => void,
) {
  const ok = async (r: Promise<import("@playwright/test").APIResponse>, what: string) => {
    const x = await r;
    if (x.status() >= 300) throw new Error(`${what} answered ${x.status()}: ${(await x.text()).slice(0, 200)}`);
    return x.json().catch(() => ({}));
  };
  const plan = await ok(rq.get("/api/plan/today"), "plan/today");
  const today: string = plan.date;
  const day = (n: number) => {
    const [y, m, d] = today.split("-").map(Number) as [number, number, number];
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  // Today: tick three tasks (not breathing ones), leave the rest open.
  const tasks = Object.values(plan.slots as Record<string, Array<{ id: string; kind: string }>>).flat();
  for (const t of tasks.filter((t) => t.kind !== "breathing").slice(0, Math.max(1, Math.min(3, tasks.length - 2)))) await ok(rq.post(`/api/tasks/${t.id}/complete`, { data: {} }), "complete");
  // Admin (TEST admin token, read here).
  await ok(rq.post(`/api/admin/users/${me.user.id}/admin`, { headers: { authorization: `Bearer ${secret("test-admin-token")}` }, data: {} }), "admin");
  // Train: a routine, a finished workout, body weights, two progress photos.
  const routine = (
    await ok(
      rq.post("/api/routines", {
        data: {
          name: "Push day",
          exercises: [
            { exercise_key: "barbell_bench_press", target_sets: 3, target_reps: 8, target_weight_kg: 60, rest_seconds: 90 },
            { exercise_key: "push_up", target_sets: 2, target_reps: 15 },
            { exercise_key: "plank", target_sets: 2, target_reps: 1 },
          ],
        },
      }),
      "routine",
    )
  ).routine;
  await ok(rq.post("/api/routines", { data: { name: "Legs", exercises: [{ exercise_key: "back_squat", target_sets: 3, target_reps: 5, target_weight_kg: 80 }] } }), "routine 2");
  const wo = (await ok(rq.post("/api/workouts", { data: { routine_id: routine.id } }), "workout")).workout;
  for (const [i, s] of [
    { exercise_key: "barbell_bench_press", set_number: 1, reps: 8, weight_kg: 60 },
    { exercise_key: "barbell_bench_press", set_number: 2, reps: 8, weight_kg: 62.5 },
    { exercise_key: "barbell_bench_press", set_number: 3, reps: 6, weight_kg: 65 },
    { exercise_key: "push_up", set_number: 1, reps: 15 },
    { exercise_key: "plank", set_number: 1, reps: 0, seconds: 45 },
  ].entries())
    await ok(rq.post(`/api/workouts/${wo.id}/sets`, { data: s }), `set ${i}`);
  await ok(rq.post(`/api/workouts/${wo.id}/finish`, { data: {} }), "finish");
  for (const [n, kg] of [
    [-12, 79.4],
    [-9, 79.0],
    [-6, 78.8],
    [-3, 78.5],
    [0, 78.2],
  ] as const)
    await ok(rq.post("/api/bodyweight", { data: { date: day(n), weight_kg: kg } }), "bodyweight");
  await ok(rq.post("/api/progress-photos", { data: { kind: "physique", taken_on: day(-7), image: b64("physique-1.jpg") } }), "photo 1");
  await ok(rq.post("/api/progress-photos", { data: { kind: "physique", taken_on: today, image: b64("physique-4.jpg") } }), "photo 2");
  // Focus: a session ended by a break.
  const fs = (await ok(rq.post("/api/focus/sessions", { data: { length_min: 25 } }), "focus")).session;
  await ok(rq.post(`/api/focus/sessions/${fs.id}/breaks`, { data: { kind: "pushups", reps: 10 } }), "break");
  say("data: tasks, admin, routines, workout, weights, photos, focus");
  // Coach: a saved physique scan, a food scan logged, voice, chat, recipes.
  await ok(rq.post("/api/coach/scan/physique", { data: { front: b64("physique-2.jpg"), save: true }, timeout: 150_000 }), "physique");
  const food = await ok(rq.post("/api/coach/scan/food", { data: { image: b64("food-2.jpg") }, timeout: 150_000 }), "food");
  await ok(rq.post("/api/meals", { data: { scan_id: food.scan_id } }), "meal");
  const prompt = await ok(rq.get("/api/coach/voice/prompt"), "prompt");
  await ok(rq.post("/api/coach/voice", { data: { prompt_key: prompt.key, transcript: "I would say thank you for asking, but I cannot make it this time. Maybe next month.", duration_s: 24 }, timeout: 150_000 }), "voice");
  const th = (await ok(rq.post("/api/coach/threads", { data: {} }), "thread")).thread;
  const chat = await rq.post(`/api/coach/threads/${th.id}/messages`, { data: { content: "I skipped two days. How do I get back on track this week?" }, headers: { accept: "text/event-stream" }, timeout: 150_000 });
  expect(chat.status()).toBe(200);
  const rec = await ok(rq.post("/api/coach/recipes", { data: { ingredients: "chicken breast, rice, broccoli, garlic, a lemon", goal: "cut" }, timeout: 150_000 }), "recipes");
  await ok(rq.post(`/api/coach/recipes/${rec.recipe_id}/save`), "save recipes");
  say("data: scans, meal, voice, chat, recipes");
  // A friend (B, through the API) and an accepted challenge.
  const bCtx = await browser.newContext();
  setB(bCtx);
  const bEmail = email("gb");
  const ml = await bCtx.request.post("/api/auth/magic-link", { data: { email: bEmail, invite_code: "TEST-OPEN" }, headers: { "x-test-bypass": secret("test-magic-bypass") } });
  expect(ml.status()).toBe(200);
  runEmails.push(bEmail);
  expect((await bCtx.request.get((await ml.json()).verify_url, { headers: { accept: "text/html" }, maxRedirects: 0 })).status()).toBe(302);
  await ok(bCtx.request.post("/api/auth/confirm-age", { data: { confirmed: true } }), "B age");
  const uB = `priya_${String(Math.floor(1000 + Math.random() * 9000))}`;
  await ok(bCtx.request.patch("/api/profile", { data: { username: uB, name: "Priya" } }), "B username");
  await ok(rq.post("/api/friends/request", { data: { username: uB } }), "request");
  const pin = (await ok(bCtx.request.get("/api/friends"), "B friends")).pending_in as Array<{ id: string }>;
  await ok(bCtx.request.post(`/api/friends/${pin[0]!.id}/accept`), "accept");
  const quests = (await ok(rq.get("/api/quests"), "quests")).items as Array<{ key: string; custom: boolean }>;
  const bId = (await ok(bCtx.request.get("/api/auth/me"), "B me")).user.id;
  const ch = (await ok(rq.post("/api/challenges", { data: { opponent_id: bId, quest_key: quests.find((q) => !q.custom)!.key } }), "challenge")).challenge;
  await ok(bCtx.request.post(`/api/challenges/${ch.id}/accept`), "challenge accept");
  say(`data: friend ${uB}, challenge accepted`);
}
