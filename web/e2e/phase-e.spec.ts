// Phase E check (FULL-BUILD-SPEC §4 Phase E), against the TEST Worker and the real
// models on the Spark. One new user (@test.invalid, TEST-OPEN) through the Phase C
// flow, then:
// 1. Scans: one CC0 / drawn photo through each scan returns its result layout (§8.4);
//    physique and outfit are sent with "Save to my progress" on (the request says
//    save: true, the result says "Photo kept" and the photo loads back from the
//    server, also when the scan is opened again from Coach); food and posture with it
//    off ("Photo not kept", no photo). Food logs its meal. A food photo sent to the
//    physique scan shows the physique refusal. A scan is deleted.
// 2. Voice: speech recognition is taken away (headless Chromium has no microphone),
//    so the "Type what you said" box shows; Record, a typed transcript, Stop → the
//    feedback (Confidence, Pace, Fillers, Clarity, 3 fixes, Better version).
// 3. Chat: a reply streams (text/event-stream, the text grows with the caret, then
//    stops); a second reply is cut off by navigating to Today mid-answer; back in
//    the chat the partial answer stays with "Stopped.".
// 4. Recipes: three recipe tiles and one "Save these"; the set shows under Saved.
// 5. Stats: the charts and tables read the real overview (the numbers on the page
//    are the numbers in GET /api/stats/overview, /api/xp and /api/workouts/stats).
// 6. Screenshots into web/shots/phase-e: Coach, the four scans, voice, chat, recipes,
//    Stats at the seven widths; each scan result (and voice, recipes) at 390 and
//    1440; the six ?state= of Coach and Stats at 390 and 1440. Fails on sideways
//    scroll, console output, a request to another origin, or an error 1102.
// The user is deleted at the end.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deleteUser, email } from "./flow.ts";
import { newUser, shot, size, STATES, watch, WIDTHS } from "./watch.ts";

const OUT = "shots/phase-e";
const fx = (f: string) => fileURLToPath(new URL(`../../test/fixtures/${f}`, import.meta.url));
const MODEL = 150_000; // a scan or recipes on the shared Spark: 10-60 s, a retry doubles it

/** "1,240" → 1240. */
const n = (s: string) => Number(s.replace(/[^\d.-]/g, ""));

async function both(page: Page, name: string, problems: string[]) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, OUT, `${name}-390`, problems);
  await size(page, 1440);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, OUT, `${name}-1440`, problems);
  await size(page, 390);
}

async function widths(page: Page, path: string, name: string, ready: (p: Page) => Promise<void>, problems: string[]) {
  for (const w of WIDTHS) {
    await size(page, w);
    await page.goto(path);
    await ready(page);
    await shot(page, OUT, `${name}-${w}`, problems);
  }
  await size(page, 390);
}

test("Phase E: scans, voice, chat, recipes, Stats", async ({ browser, baseURL }) => {
  test.setTimeout(35 * 60_000);
  mkdirSync(OUT, { recursive: true });
  const origin = new URL(baseURL!).origin;
  const problems: string[] = [];
  // No speech recognition in this browser: the voice screen offers the typed box (§1.7).
  const noSpeech = () => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  };
  const { ctx, page } = await newUser(browser, "Leo", "e", email, noSpeech);
  watch(page, origin, problems);
  page.on("response", async (r) => {
    if (r.status() >= 500) {
      const body = await r.text().catch(() => "");
      if (/1102/.test(body)) problems.push(`error 1102: ${r.request().method()} ${r.url()}`);
    }
  });
  const dlg = page.getByRole("dialog");
  try {
    // ------------------------------------------------------------ Coach
    await page.goto("/app/coach");
    await expect(page.getByRole("heading", { name: "Coach", level: 1 })).toBeVisible();
    await expect(page.locator(".tile.tw").first().locator("tbody tr")).toHaveCount(7);
    const usage0 = await (await ctx.request.get("/api/usage")).json();
    await expect(page.getByRole("row", { name: /^Physique scan\./ })).toContainText(`${usage0.usage.scan.used} of ${usage0.usage.scan.limit}`);

    // ------------------------------------------------------------ 1. scans
    type Case = { kind: string; files: Array<[string, string]>; save: boolean; occasion?: string; check: (p: Page, body: Record<string, unknown>) => Promise<void> };
    const cases: Case[] = [
      {
        kind: "physique",
        files: [["#sc-front", "physique-1.jpg"]],
        save: true,
        check: async (p, a) => {
          const r = a.result as { overall: number; body_fat_range: string; strengths: string[]; priorities: string[] };
          await expect(p.locator(".rb-score b")).toHaveText(String(r.overall));
          await expect(p.locator(".sc-bf")).toHaveText(r.body_fat_range.replace(/(\d)\s*[–—]\s*(\d)/, "$1-$2"));
          await expect(p.getByRole("table", { name: "Strengths" }).locator("tbody tr")).toHaveCount(r.strengths.length);
          await expect(p.getByRole("table", { name: "Priorities" }).locator("tbody tr")).toHaveCount(r.priorities.length);
          await expect(p.getByText("4-week focus")).toBeVisible();
        },
      },
      {
        kind: "food",
        files: [["#sc-image", "food-2.jpg"]],
        save: false,
        check: async (p, a) => {
          const r = a.result as { calories: number; items: unknown[] };
          expect(n(await p.locator(".rb-score b").innerText())).toBe(r.calories);
          await expect(p.locator(".rb-score .mono")).toHaveText("kcal");
          await expect(p.locator(".ms-bar")).toBeVisible();
          await expect(p.getByRole("table", { name: "Items" }).locator("tbody tr")).toHaveCount(r.items.length);
          const meal = p.waitForResponse((x) => new URL(x.url()).pathname === "/api/meals" && x.request().method() === "POST");
          await p.getByRole("button", { name: "Log this meal" }).click();
          expect((await meal).status()).toBe(201);
          await expect(p.locator(".sc-log .note")).toHaveText("Meal logged.");
        },
      },
      {
        kind: "posture",
        files: [["#sc-side", "posture-1.jpg"]],
        save: false,
        check: async (p, a) => {
          const r = a.result as { issues: Array<{ severity: string }>; exercises: unknown[] };
          await expect(p.locator(".rb-score b")).toHaveText(String(r.issues.length));
          const sev = p.getByRole("table", { name: "Issues" }).locator("tbody tr td:nth-child(2)");
          await expect(sev).toHaveText(r.issues.map((i) => ({ mild: "Low", moderate: "Medium", marked: "High" })[i.severity] ?? i.severity));
          await expect(p.getByRole("table", { name: "Exercises" }).locator("tbody tr")).toHaveCount(r.exercises.length);
          await expect(p.getByText("Daily habit")).toBeVisible();
        },
      },
      {
        kind: "outfit",
        files: [["#sc-image", "outfit-1.jpg"]],
        save: true,
        occasion: "Job interview",
        check: async (p, a) => {
          const r = a.result as { score: number; footwear: { score: number | null } | null; changes: unknown[] };
          await expect(p.locator(".rb-score b")).toHaveText(String(r.score));
          await expect(p.locator(".rb-side .pl")).toHaveCount(4);
          const fw = r.footwear && r.footwear.score !== null ? String(r.footwear.score) : "—";
          await expect(p.locator(".rb-side .pl").nth(3).locator("em")).toHaveText(fw);
          await expect(p.getByRole("table", { name: "Change" }).locator("tbody tr")).toHaveCount(r.changes.length);
          await expect(p.getByText("Keep", { exact: true })).toBeVisible();
        },
      },
    ];
    const made: Record<string, { id: string; photos: number }> = {};
    for (const c of cases) {
      await page.goto(`/app/coach/${c.kind}`);
      for (const [sel, f] of c.files) await page.setInputFiles(sel, fx(f));
      if (c.occasion) await page.getByRole("button", { name: c.occasion }).click();
      if (c.save) await page.getByText("Save to my progress").click();
      await expect(page.getByRole("switch", { name: "Save to my progress" })).toBeChecked({ checked: c.save });
      const res = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/coach/scan/${c.kind}` && r.request().method() === "POST", { timeout: MODEL });
      await page.getByRole("button", { name: "Scan", exact: true }).click();
      await expect(page.getByRole("button", { name: /Checking|Waiting/ })).toBeVisible();
      const r = await res;
      const sent = r.request().postDataJSON();
      expect(sent.save).toBe(c.save);
      if (r.status() !== 200) throw new Error(`${c.kind} scan answered ${r.status()}: ${await r.text()}`);
      const a = await r.json();
      await page.waitForURL(new RegExp(`/app/coach/${c.kind}\\?scan=${a.scan_id}$`));
      await expect(page.locator(".rb-foot")).toBeVisible();
      await expect(page.locator(".rb-note")).toHaveText("NOT MEDICAL ADVICE. AI GUESS.");
      await expect(page.getByRole("button", { name: "Share as image" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
      await c.check(page, a);
      if (c.save) {
        expect(a.photos.length).toBe(1);
        await expect(page.locator(".rb-act .mono")).toHaveText("Photo kept");
        const img = page.locator(".sc-photo img");
        await expect(img).toHaveAttribute("src", a.photos[0].url);
        await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth), { timeout: 20_000 }).toBeGreaterThan(0);
      } else {
        expect(a.photos.length).toBe(0);
        await expect(page.locator(".rb-act .mono")).toHaveText("Photo not kept");
        await expect(page.locator(".sc-photo")).toHaveCount(0);
      }
      made[c.kind] = { id: a.scan_id, photos: a.photos.length };
      console.log(`${c.kind}: ${a.ms ?? "?"} ms, photos ${a.photos.length}, summary: ${a.summary}`);
      await both(page, `result-${c.kind}`, problems);
    }

    // The refusal: a food photo through the physique scan.
    await page.goto("/app/coach/physique");
    await page.setInputFiles("#sc-front", fx("food-1.jpg"));
    const wrong = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/coach/scan/physique" && r.request().method() === "POST", { timeout: MODEL });
    await page.getByRole("button", { name: "Scan", exact: true }).click();
    const w = await wrong;
    expect(w.status()).toBe(400);
    expect((await w.json()).error.code).toBe("wrong_photo");
    await expect(page.locator(".st[role=alert]")).toContainText("That photo does not look like a person. Try a clear full-body photo.");
    await both(page, "refused-physique", problems);

    // Opened again from Coach: the kept photo loads from the server; the unkept one says so.
    await page.goto("/app/coach");
    await page.getByRole("row", { name: /^Physique scan, / }).first().click();
    await page.waitForURL(new RegExp(`\\?scan=${made.physique!.id}$`));
    await expect(page.locator(".rb-act .mono")).toHaveText("Photo kept");
    await expect.poll(() => page.locator(".sc-photo img").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth), { timeout: 20_000 }).toBeGreaterThan(0);
    await page.goto(`/app/coach/food?scan=${made.food!.id}`);
    await expect(page.locator(".rb-act .mono")).toHaveText("Photo not kept");
    const saved = await (await ctx.request.get(`/api/coach/scans/${made.outfit!.id}`)).json();
    expect(saved.scan.photos.length).toBe(1);
    const unsaved = await (await ctx.request.get(`/api/coach/scans/${made.posture!.id}`)).json();
    expect(unsaved.scan.photos.length).toBe(0);

    // Delete a scan.
    await page.goto(`/app/coach/posture?scan=${made.posture!.id}`);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const del = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname === `/api/coach/scans/${made.posture!.id}`);
    await dlg.getByRole("button", { name: "Delete" }).click();
    expect((await del).status()).toBe(200);
    await page.waitForURL(/\/app\/coach\/posture$/);
    await expect(page.locator(".sc-in .note")).toHaveText("Scan deleted.");
    expect((await ctx.request.get(`/api/coach/scans/${made.posture!.id}`)).status()).toBe(404);

    // ------------------------------------------------------------ 2. voice (typed)
    await page.goto("/app/coach/voice");
    await expect(page.getByLabel("Type what you said")).toBeVisible();
    const prompt = (await page.locator(".vc-prompt .mono").innerText()).trim();
    expect(prompt).toMatch(/^[A-Z]+ · \d+ S$/);
    await page.getByRole("button", { name: "Record" }).click();
    await page.getByLabel("Type what you said").fill(
      "Um, so, a few years ago I thought running was, like, pointless. Basically I only lifted. Then a friend took me to a five k and I actually enjoyed it. Now I run twice a week and I sleep better.",
    );
    await page.waitForTimeout(12_000); // about how long the sentence takes to say
    const voice = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/coach/voice" && r.request().method() === "POST", { timeout: MODEL });
    await page.getByRole("button", { name: "Stop" }).click();
    const vr = await voice;
    const vbody = vr.request().postDataJSON();
    expect(vbody.duration_s).toBeGreaterThanOrEqual(12);
    expect(vbody.transcript).toContain("running");
    expect(vr.status()).toBe(200);
    const va = await vr.json();
    await expect(page.locator(".rb-score b")).toHaveText(String(va.result.confidence));
    await expect(page.locator(".vc-kv")).toContainText(`${va.result.pace_wpm}`);
    await expect(page.locator(".vc-kv")).toContainText(`${va.result.clarity}/10`);
    await expect(page.getByRole("table", { name: "3 fixes" }).locator("tbody tr")).toHaveCount(va.result.fixes.length);
    await expect(page.getByText("Better version")).toBeVisible();
    if (va.result.fillers.length) await expect(page.locator(".vc-fill").first()).toBeVisible();
    console.log(`voice: duration_s ${vbody.duration_s}, confidence ${va.result.confidence}, pace ${va.result.pace_wpm}, fillers ${va.result.filler_count}`);
    await both(page, "result-voice", problems);

    // ------------------------------------------------------------ 3. chat
    await page.goto("/app/coach/chat");
    await expect(page.getByRole("heading", { name: "Ask the coach" })).toBeVisible();
    await expect(page.locator(".chat .chip")).toHaveCount(6);
    await both(page, "chat-empty", problems);
    await page.locator("#chat-text").fill("I have a job interview on Friday. Give me two quick ways to feel more confident walking in.");
    const first = page.waitForResponse((r) => /\/api\/coach\/threads\/[^/]+\/messages$/.test(new URL(r.url()).pathname) && r.request().method() === "POST", { timeout: MODEL });
    await page.getByRole("button", { name: "Send" }).click();
    const fr = await first;
    expect(fr.status()).toBe(200);
    expect(fr.headers()["content-type"]).toContain("text/event-stream");
    const reply = page.locator(".msg.co").last();
    await expect(reply.locator(".caret")).toBeVisible({ timeout: MODEL });
    // The text grows while the caret is there: at least two different lengths are seen.
    const lengths = new Set<number>();
    for (let i = 0; i < 400 && (await reply.locator(".caret").count()); i++) {
      lengths.add((await reply.locator(".msg-t").innerText()).length);
      await page.waitForTimeout(25);
    }
    await expect(reply.locator(".caret")).toHaveCount(0, { timeout: MODEL });
    const full = (await reply.locator(".msg-t").innerText()).trim();
    expect(full.length).toBeGreaterThan(20);
    console.log(`chat: ${lengths.size} lengths seen while streaming, reply ${full.length} chars`);
    expect(lengths.size).toBeGreaterThan(1);
    await both(page, "chat-answered", problems);

    // Mid-answer navigation: the partial reply stays with "Stopped.".
    await page.locator("#chat-text").fill("Now write me a detailed ten-point plan for my whole week, two full sentences for each point.");
    await page.getByRole("button", { name: "Send" }).click();
    const cut = page.locator(".msg.co").last();
    await expect(cut.locator(".caret")).toBeVisible({ timeout: MODEL });
    await expect.poll(async () => (await cut.locator(".msg-t").innerText()).trim().length, { timeout: MODEL, intervals: [20] }).toBeGreaterThan(0);
    const partial = (await cut.locator(".msg-t").innerText()).trim();
    const stillStreaming = await cut.locator(".caret").count();
    await page.getByRole("link", { name: "Today" }).first().click();
    await page.waitForURL(/\/app$/);
    expect(stillStreaming).toBe(1);
    await page.getByRole("link", { name: "Coach" }).first().click();
    await page.getByRole("row", { name: /^Chat\./ }).click();
    await page.waitForURL(/\/app\/coach\/chat$/);
    const back = page.locator(".msg.co").last();
    await expect(back.locator(".note")).toHaveText("Stopped.");
    expect((await back.locator(".msg-t").innerText()).trim().startsWith(partial.slice(0, 20))).toBe(true);
    await expect(back.locator(".caret")).toHaveCount(0);
    console.log(`chat stopped: partial ${partial.length} chars kept with "Stopped."`);
    await both(page, "chat-stopped", problems);
    // What the server kept of the cut-off answer (for the record).
    await page.waitForTimeout(8000);
    const threads = await (await ctx.request.get("/api/coach/threads")).json();
    const msgs = await (await ctx.request.get(`/api/coach/threads/${threads.items[0].id}/messages`)).json();
    console.log(`server after the cut: ${msgs.items.map((m: { role: string; content: string }) => `${m.role}:${m.content.length}`).join(", ")}`);

    // ------------------------------------------------------------ 4. recipes
    await page.goto("/app/coach/recipes");
    await page.locator("#rc-text").fill("chicken breast, rice, broccoli, garlic, lemon");
    await page.getByRole("radio", { name: "Lose" }).click();
    const rec = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/coach/recipes" && r.request().method() === "POST", { timeout: MODEL });
    await page.getByRole("button", { name: "Make 3 recipes" }).click();
    const rr = await rec;
    expect(rr.request().postDataJSON()).toEqual({ ingredients: "chicken breast, rice, broccoli, garlic, lemon", goal: "cut" });
    if (rr.status() !== 200) throw new Error(`recipes answered ${rr.status()}: ${await rr.text()}`);
    const ra = await rr.json();
    await expect(page.locator(".rc-card")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Save these" })).toHaveCount(1);
    const sv = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/coach/recipes/${ra.recipe_id}/save`);
    await page.getByRole("button", { name: "Save these" }).click();
    expect((await sv).status()).toBe(200);
    await expect(page.locator(".rc-save .note")).toHaveText("Saved.");
    await expect(page.getByRole("table", { name: "Saved recipes" }).locator("tbody tr")).toHaveCount(1);
    console.log(`recipes: ${ra.result.recipes.map((x: { name: string }) => x.name).join(" | ")}`);
    await both(page, "result-recipes", problems);

    // ------------------------------------------------------------ 5. Stats read the real overview
    const ov = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/stats/overview");
    const xpr = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/xp");
    const wsr = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/workouts/stats");
    await page.goto("/app/stats");
    const o = await (await ov).json();
    const xp = await (await xpr).json();
    const ws = await (await wsr).json();
    await expect(page.getByRole("heading", { name: "Stats", level: 1 })).toBeVisible();
    const kv = page.locator(".kv > div");
    await expect(kv.nth(2)).toContainText(xp.total.toLocaleString("en-US"));
    const workouts = o.workouts_per_week.reduce((s: number, x: { count: number }) => s + x.count, 0);
    await expect(kv.nth(3)).toContainText(String(workouts));
    const lastXp = o.xp_per_week[o.xp_per_week.length - 1].xp;
    await expect(page.locator('[aria-labelledby="st-xp"] .stat-s')).toHaveText(lastXp.toLocaleString("en-US"));
    await expect(page.locator('[aria-labelledby="st-xp"] svg')).toHaveAttribute("aria-label", new RegExp(`${lastXp.toLocaleString("en-US")} XP$`));
    const todayCal = o.calories_per_day[o.calories_per_day.length - 1].calories;
    await expect(page.locator('[aria-labelledby="st-cal"] .stat-s')).toHaveText(todayCal.toLocaleString("en-US"));
    expect(todayCal).toBeGreaterThan(0); // the meal logged from the food scan
    const lastPct = o.completion_pct[o.completion_pct.length - 1].pct;
    await expect(page.locator('[aria-labelledby="st-comp"] .stat-s')).toHaveText(lastPct === null ? "—" : `${lastPct}%`);
    expect(ws.weekly_volume.length).toBe(12);
    await expect(page.locator('[aria-labelledby="st-vol"] svg rect')).toHaveCount(12 + ws.weekly_volume.filter((x: { volume_kg: number }) => x.volume_kg > 0).length);
    const rows = page.getByRole("table", { name: "Scans" }).locator("tbody tr");
    await expect(rows).toHaveCount(o.scans.length);
    for (let i = 0; i < o.scans.length; i++) {
      const s = o.scans[i];
      const want = s.score !== null ? `${s.score} / 10` : s.kind === "food" && s.calories !== null ? `${s.calories.toLocaleString("en-US")} kcal` : "—";
      await expect(rows.nth(i).locator("td").last()).toHaveText(want);
    }
    console.log(`stats: xp total ${xp.total}, last week xp ${lastXp}, calories today ${todayCal}, scans ${o.scans.length}, workouts ${workouts}`);

    // ------------------------------------------------------------ 6. screenshots
    const table = async (p: Page) => void (await expect(p.locator("table").first()).toBeVisible({ timeout: 60_000 }));
    const scanIn = async (p: Page) => void (await expect(p.getByRole("button", { name: "Scan", exact: true })).toBeVisible());
    await widths(page, "/app/coach", "coach", table, problems);
    for (const k of ["physique", "food", "posture", "outfit"]) await widths(page, `/app/coach/${k}`, k, scanIn, problems);
    await widths(page, "/app/coach/voice", "voice", async (p) => void (await expect(p.getByRole("button", { name: "Record" })).toBeVisible({ timeout: 60_000 })), problems);
    await widths(page, "/app/coach/chat", "chat", async (p) => void (await expect(p.locator(".msg").first()).toBeVisible({ timeout: 60_000 })), problems);
    await widths(page, "/app/coach/recipes", "recipes", table, problems);
    await widths(page, "/app/stats", "stats", table, problems);
    for (const [name, path] of [
      ["coach", "/app/coach"],
      ["stats", "/app/stats"],
    ]) {
      for (const st of STATES) {
        for (const wd of [390, 1440]) {
          await size(page, wd);
          await page.goto(`${path}?state=${st}`);
          await expect(page.locator(".st, table").first()).toBeVisible();
          await shot(page, OUT, `state-${name}-${st}-${wd}`, problems);
        }
      }
    }
    await size(page, 390);
    // Chromium logs the refused photo's 400 on /app/coach/physique itself; that one is expected.
    const real = problems.filter((p) => !(/status of 400/.test(p) && /\/app\/coach\/physique/.test(p)));
    expect(real, real.join("\n")).toEqual([]);
  } finally {
    const st = await deleteUser(ctx);
    console.log(`user deleted: ${st}`);
    await ctx.close();
  }
});
