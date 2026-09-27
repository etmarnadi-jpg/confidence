// Part E (SIGNIN-CLEANUP-MARK-SPEC section E, 26 Sep 2026): the landing page clean-up, every
// point of the outside review, plus the phones and the quiz. Against the TEST Worker; the
// screenshots go to shots/e/ and the measured numbers are printed (PROGRESS Part E).
// 1. The landing page at 1440, 390 and 360: the menu, the Menu sheet and the footer read
//    "How it works / A sample day / Ranks / FAQ" and each link lands on its section; the
//    example tag sits above the score card and above the task table; no YOU badge, no
//    highlighted rank row, no "120 / 66 / 7 / $0" row; the four weekly numbers on one row;
//    every caption directly under its heading; each motto one gap from its XP number; the
//    chart's today is the weekday of the date shown; every text at least 4.5:1 on what is
//    behind it (computed colours); no sideways scroll; the looks-AI / watermark audit clean.
// 2. The whole quiz at 390 and 360: every question, the result, the email step and the code
//    step (the code is sent but not typed, so no account is made): no sideways scroll, nothing
//    past the edges, the action row on screen.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { domAudit, type Hits } from "./audit.ts";
import { pageCode } from "./code.ts";
import { email } from "./flow.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "shots", "e");
const MENU = ["How it works", "A sample day", "Ranks", "FAQ"];
const IDS = ["how", "day", "ranks", "faq"];
const innerHeightOf1440 = 900 / 2;

async function size(page: Page, w: number) {
  await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 844 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

/** Sideways scroll and anything reaching past the window's sides (clipped parents excepted). */
async function fits(page: Page) {
  return page.evaluate(() => {
    const iw = document.documentElement.clientWidth;
    const past: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || (r.right <= iw + 0.5 && r.left >= -0.5)) continue;
      let clipped = false;
      for (let p = el.parentElement; p; p = p.parentElement) if (/(hidden|auto|scroll|clip)/.test(getComputedStyle(p).overflowX)) clipped = true;
      if (!clipped && getComputedStyle(el).position !== "fixed") past.push(`${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return { scrollWidth: document.documentElement.scrollWidth, clientWidth: iw, past };
  });
}

/** Every visible text on the page: its computed colour over the first solid background behind it, WCAG ratio. */
async function contrast(page: Page) {
  return page.evaluate(() => {
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = "1"] = m[1]!.split(/[ ,/]+/).filter(Boolean);
      return { r: +r!, g: +g!, b: +b!, a: +a };
    };
    const lin = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const lum = (c: { r: number; g: number; b: number }) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
    const bgOf = (el: Element) => {
      for (let p: Element | null = el; p; p = p.parentElement) {
        const c = parse(getComputedStyle(p).backgroundColor);
        if (c && c.a > 0.99) return c;
      }
      return { r: 0, g: 0, b: 0, a: 1 };
    };
    const hex = (c: { r: number; g: number; b: number }) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    const rows = new Map<string, { what: string; color: string; bg: string; ratio: number; n: number; sample: string }>();
    const els = [...document.querySelectorAll("body *")].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()));
    for (const el of els) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || cs.visibility === "hidden" || el.closest("[aria-hidden='true'].sheet, .vh")) continue;
      let hidden = false;
      for (let p: Element | null = el; p; p = p.parentElement) if (getComputedStyle(p).display === "none") hidden = true;
      if (hidden) continue;
      const svg = el instanceof SVGElement;
      const fg = parse(svg ? cs.fill : cs.color);
      if (!fg) continue;
      const bg = bgOf(el);
      const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
      const [l1, l2] = [lum(mix), lum(bg)].sort((a, b) => b - a) as [number, number];
      const ratio = Math.floor(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
      const what =
        el.closest("footer") ? "footer" :
        el.tagName === "TH" ? "table header" :
        el.matches("td.mot, .mot-s") ? "motto" :
        el.closest("header") ? "top bar" :
        svg ? "chart label" :
        `${el.tagName.toLowerCase()}${el.getAttribute("class") ? "." + el.getAttribute("class")!.split(" ")[0] : ""}`;
      const key = `${what}|${hex(mix)}|${hex(bg)}`;
      const row = rows.get(key);
      if (row) row.n++;
      else rows.set(key, { what, color: hex(mix), bg: hex(bg), ratio, n: 1, sample: (el.textContent ?? "").trim().slice(0, 24) });
    }
    return [...rows.values()].sort((a, b) => a.ratio - b.ratio);
  });
}

test("Part E: the landing page, every point, at 1440, 390 and 360", async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const problems: string[] = [];
  page.on("console", (m) => problems.push(`console ${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto("/");

  // Menu, Menu sheet and footer words, and where they go.
  await expect(page.locator("header.hd nav.top a")).toHaveText(MENU);
  // The four numbered section links; fix round 1 (R1-13) added "Sign in" (a.sheet-x) after them,
  // checked in fix-round-1.spec.ts (Release 2's first run of this spec found the old count).
  await expect(page.locator(".sheet > a:not(.sheet-x)")).toHaveText(MENU.map((w, i) => new RegExp(`^${w}\\s*0${i + 1}$`)));
  await expect(page.locator(".sheet > a.sheet-x")).toHaveText("Sign in");
  await expect(page.locator("footer.ft nav[aria-label='Sections'] a")).toHaveText(MENU);
  for (const [i, id] of IDS.entries()) {
    await expect(page.locator("header.hd nav.top a").nth(i)).toHaveAttribute("href", `#${id}`);
    await expect(page.locator(`main > section#${id}`)).toHaveCount(1);
  }
  // The FAQ heading is not the bare word (looks-AI list).
  await expect(page.locator("#faq h2")).not.toHaveText(/^faq$/i);

  // Example tags: above the score card and above the task table; no YOU, no you row, no facts row.
  const tags = page.locator(".ex-tag");
  await expect(tags).toHaveText(["Example: what your day looks like", "Example: what your day looks like"]);
  expect(await page.evaluate(() => {
    const [a, b] = [...document.querySelectorAll(".ex-tag")];
    const score = document.querySelector(".hero-r .score")!;
    const table = document.querySelector("#day table")!;
    return [a!.closest(".hero-r") !== null && a!.getBoundingClientRect().bottom <= score.getBoundingClientRect().top, b!.getBoundingClientRect().bottom <= table.getBoundingClientRect().top];
  })).toEqual([true, true]);
  await expect(page.locator("#ranks .tag")).toHaveCount(0);
  await expect(page.locator("#ranks tr.you")).toHaveCount(0);
  await expect(page.getByText("YOU", { exact: true })).toHaveCount(0);
  await expect(page.locator("main .facts")).toHaveCount(0);

  // The chart's today is the weekday of the date shown; the strip's % is the chart's today.
  const chart = await page.evaluate(() => {
    const date = document.querySelector(".hero-r .ex-head .mono")!.textContent!;
    const today = document.querySelector("#day .wb .lb text.td")!;
    const labels = [...document.querySelectorAll("#day .wb .lb text")];
    return { date, idx: labels.indexOf(today), letter: today.textContent, aria: document.querySelector("#day .wb")!.getAttribute("aria-label"), strip: document.querySelector("#day .sum")!.textContent };
  });
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(chart.date.slice(0, 3));
  console.log(`date line "${chart.date}", chart today index ${chart.idx} (${chart.letter}), strip "${chart.strip}", aria "${chart.aria}"`);
  expect(chart.idx).toBe(dow);
  expect(chart.aria).toContain(`${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][dow]} ${chart.strip!.match(/(\d+)%/)![1]} percent so far`);

  for (const w of [1440, 390, 360]) {
    await size(page, w);
    await page.evaluate(() => scrollTo(0, 0));
    const f = await fits(page);
    console.log(`${w}: scrollWidth ${f.scrollWidth}, clientWidth ${f.clientWidth}, past the edges: ${f.past.length ? f.past.join(" | ") : "none"}`);
    expect(f.scrollWidth, `sideways scroll at ${w}`).toBeLessThanOrEqual(f.clientWidth);
    expect(f.past, `past the edges at ${w}`).toEqual([]);

    // The four weekly numbers: one row (same top), one tile.
    const wk = await page.evaluate(() => [...document.querySelectorAll("#day .wk4 > div")].map((d) => Math.round(d.getBoundingClientRect().top)));
    expect(wk.length).toBe(4);
    expect(new Set(wk).size, `weekly numbers in one row at ${w}: ${wk}`).toBe(1);

    // Captions directly under their headings, starting at the heading's left edge.
    const heads = await page.evaluate(() =>
      [...document.querySelectorAll("main .sh")].map((sh) => {
        const h = sh.querySelector("h2")!.getBoundingClientRect();
        const p = sh.querySelector("p")!.getBoundingClientRect();
        return { h: sh.querySelector("h2")!.textContent, below: p.top >= h.bottom - 1 && p.top - h.bottom < 24, left: Math.abs(p.left - h.left) < 2 };
      }),
    );
    for (const x of heads) expect(x, `caption under "${x.h}" at ${w}`).toEqual({ ...x, below: true, left: true });

    // Ranks: the motto one gap from its XP number (wide), or under the rank name (phones).
    const gap = await page.evaluate(() => {
      const row = document.querySelectorAll("#ranks tbody tr")[7]!;
      const xp = row.querySelector("td.xp")!;
      const range = document.createRange();
      range.selectNodeContents(xp);
      const num = range.getBoundingClientRect();
      const mot = row.querySelector("td.mot") as HTMLElement;
      const s = row.querySelector(".mot-s") as HTMLElement;
      if (getComputedStyle(mot).display !== "none") {
        const r2 = document.createRange();
        r2.selectNodeContents(mot);
        return { where: "column", px: Math.round(r2.getBoundingClientRect().left - num.right), text: mot.textContent };
      }
      return { where: "under the name", px: Math.round(s.getBoundingClientRect().top - row.querySelector("td.r")!.getBoundingClientRect().top), text: s.textContent };
    });
    console.log(`${w}: Titan motto "${gap.text}" ${gap.where}, ${gap.px} px`);
    expect(gap.text).toBe("About three months");
    if (gap.where === "column") expect(gap.px).toBeLessThan(80);

    // Contrast of every text, measured.
    const c = await contrast(page);
    console.log(`${w}: contrast (lowest first):\n` + c.map((r) => `  ${r.what.padEnd(20)} ${r.color} on ${r.bg}  ${r.ratio.toFixed(2)}:1  x${r.n}  "${r.sample}"`).join("\n"));
    const low = c.filter((r) => r.ratio < 4.5);
    expect(low, `text under 4.5:1 at ${w}`).toEqual([]);

    // Screenshots: top, how it works, sample day, ranks, footer.
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: join(OUT, `landing-top-${w}.png`) });
    for (const [id, name] of [["how", "how"], ["day", "day"], ["ranks", "ranks"], ["faq", "faq"]] as const) {
      await page.locator(`#${id}`).screenshot({ path: join(OUT, `landing-${name}-${w}.png`) });
    }
    await page.locator("footer.ft").scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(OUT, `landing-footer-${w}.png`) });
    await page.screenshot({ path: join(OUT, `landing-full-${w}.png`), fullPage: true });

    const { hits } = (await domAudit(page, userInfo().username, false)) as { hits: Hits };
    const all = Object.entries(hits).flatMap(([k, v]) => v.map((x) => `${k} ${x}`));
    console.log(`${w}: audit ${all.length} hits${all.length ? ": " + all.join(" | ") : ""}`);
    expect(all, `looks-AI / watermark audit at ${w}`).toEqual([]);
  }

  // Each menu link lands on its section (phones: through the Menu sheet).
  await size(page, 1440);
  for (const [i, id] of IDS.entries()) {
    await page.locator("header.hd nav.top a").nth(i).click();
    await page.waitForTimeout(900);
    // Under the bar, or (the last sections) the page scrolled to its end with the section in view.
    const at = await page.locator(`#${id}`).evaluate((e) => ({
      top: Math.round(e.getBoundingClientRect().top),
      end: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1,
    }));
    expect(at.top < 120 || (at.end && at.top < innerHeightOf1440), `#${id} after the click: ${JSON.stringify(at)}`).toBe(true);
    expect(at.top).toBeGreaterThan(-400);
  }
  await size(page, 390);
  await page.evaluate(() => scrollTo(0, 0));
  const barOf = () => page.evaluate(() => ["header.hd .mark", "header.hd .menu", "header.hd .btn.p"].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return `${Math.round(r.left)}..${Math.round(r.right)}x${Math.round(r.height)}`; }).join(" "));
  const closed = await barOf();
  await page.getByRole("button", { name: "Menu" }).click();
  // The open sheet's "Close" must not push the wordmark onto two lines (it did at 390 before Part E).
  expect(await barOf(), "the bar does not move when the Menu opens (390)").toBe(closed);
  expect(closed.split(" ")[0]).toMatch(/x20$/);
  await page.screenshot({ path: join(OUT, "landing-menu-390.png") });
  await page.locator(".sheet a", { hasText: "A sample day" }).click();
  await page.waitForTimeout(900);
  expect(await page.locator("#day").evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBeLessThan(120);
  await expect(page.locator(".sheet")).toBeHidden();
  await size(page, 360);
  await page.evaluate(() => scrollTo(0, 0));
  const closed360 = await barOf();
  await page.getByRole("button", { name: "Menu" }).click();
  expect(await barOf(), "the bar does not move when the Menu opens (360)").toBe(closed360);
  await expect(page.locator(".sheet .sheet-mark .avm")).toBeVisible();
  await page.screenshot({ path: join(OUT, "landing-menu-360.png") });
  await page.getByRole("button", { name: "Close" }).click();
  expect(problems).toEqual([]);
});

type Step = { step: number; key: string; type: string; required: boolean };

test("Part E: the whole quiz at 390 and 360, to the email and code steps", async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  const steps = ((await (await page.request.get("/api/quiz")).json()) as { steps: Step[] }).steps;
  expect(steps.length).toBe(20);
  const check = async (w: number, name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const f = await fits(page);
    const act = await page.evaluate(() => {
      const a = document.querySelector(".qz-act, .cs, form") as HTMLElement | null;
      if (!a) return "none";
      const r = a.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth ? "inside" : `${Math.round(r.left)}..${Math.round(r.right)}`;
    });
    if (f.scrollWidth > f.clientWidth || f.past.length || act !== "inside" && act !== "none") console.log(`${w} ${name}: scrollWidth ${f.scrollWidth}/${f.clientWidth} past ${f.past.join(" | ")} action ${act}`);
    expect(f.scrollWidth, `sideways scroll, quiz ${name} at ${w}`).toBeLessThanOrEqual(f.clientWidth);
    expect(f.past, `past the edges, quiz ${name} at ${w}`).toEqual([]);
    expect(["inside", "none"]).toContain(act);
    await page.screenshot({ path: join(OUT, `quiz-${name}-${w}.png`), fullPage: true });
  };
  for (const w of [390, 360]) {
    await page.context().clearCookies();
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.goto("/start");
    await page.waitForURL(/\/start\/1$/);
    for (const s of steps) {
      await page.waitForURL(new RegExp(`/start/${s.step}$`));
      const tile = page.locator(".qz-q");
      await check(w, String(s.step).padStart(2, "0"));
      let next = true;
      // Final fixes 2/5: question 1 is "How old are you?" (the first choice, "Under 13", stops the quiz).
      if (s.key === "age_band") await tile.getByRole("radio", { name: /^18 or older/ }).click({ timeout: 20_000 });
      else if (s.type === "boolean") await tile.getByRole("radio", { name: "Yes" }).click();
      else if (s.type === "multi" || s.type === "single") await tile.locator(".ch").first().click();
      else if (s.type === "scale") await tile.getByRole("radio", { name: "6", exact: true }).click();
      else if (s.type === "text" && s.key === "name") await page.locator("#q-name").fill("Sam");
      else if (s.type === "text" || s.type === "height_weight") {
        await tile.getByRole("button", { name: "Skip" }).click();
        next = false;
      }
      if (next) await tile.getByRole("button", { name: "Next" }).click();
    }
    await page.waitForURL(/\/start\/result$/);
    await check(w, "result");
    await page.getByRole("link", { name: "Save my plan" }).click();
    await page.waitForURL(/\/start\/account$/);
    await check(w, "email");
    const to = email(`e${w}`);
    await page.locator("#acc-email").fill(to);
    await pageCode(page, () => page.getByRole("button", { name: "Send my code" }).click());
    await expect(page.locator("#acc-code")).toBeVisible();
    await check(w, "code");
    console.log(`${w}: 20 questions, the result, the email step and the code step: no sideways scroll, nothing past the edges`);
  }
  expect(problems).toEqual([]);
});
