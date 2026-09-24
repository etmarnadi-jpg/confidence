// Phase G checks run on a loaded page (FULL-BUILD-SPEC §4 G.1, G.2; design spec §14;
// WEBSITE-PREFERENCES.md). `domAudit` goes through every item of the looks-AI list and
// the watermark list that the rendered page can show, from computed styles, the DOM,
// the text and the page's requests, and returns the hits per item (the audit table in
// AUDIT.md is built from these). `keyboard`, `sheetKeys`, `reducedMotion`, `handlers`
// are the §14.6, §14.8 and §14.9 checks.
import type { Page } from "@playwright/test";

/** The items, in the order of WEBSITE-PREFERENCES.md. The key is the table row. */
export const LOOKS_AI = [
  ["C1", "Colour: purple, violet, indigo, blue-to-pink or any hue outside the tokens"],
  ["C2", "Colour: gradients, gradient text"],
  ["C3", "Colour: glass cards (blur, see-through tiles)"],
  ["C4", "Colour: glowing or animated borders (any border, outline outside focus)"],
  ["C5", "Colour: blobs, orbs, mesh or aurora backgrounds (background images, circles)"],
  ["C6", "Colour: shadows on dark cards (box, text, drop shadows)"],
  ["C7", "Colour: more than one accent colour"],
  ["L1", "Layout: everything the same rounded radius"],
  ["L2", "Layout: three equal feature cards with icons in circles"],
  ["L3", "Layout: everything centred"],
  ["L4", "Layout: a narrow box in the middle with dead space"],
  ["L5", "Layout: cards inside cards"],
  ["L6", "Layout: identical card grids"],
  ["L7", "Layout: a badge pill above the headline"],
  ["T1", "Type: emoji as icons"],
  ["T2", "Type: sparkle, magic-wand or robot icons"],
  ["T3", "Type: Inter or Poppins (any font but the three)"],
  ["T4", "Type: random highlight colours on words"],
  ["T5", "Type: mixed icon sets"],
  ["P1", "Copy: unlock, unleash, elevate, empower, supercharge, transform, next level, seamlessly, effortlessly, game-changer, magic, journey"],
  ["P2", "Copy: AI-powered"],
  ["P3", "Copy: fake trusted-by counts, logo rows, testimonials, stars"],
  ["P4", "Copy: lorem ipsum, John Doe"],
  ["P5", "Copy: em dashes (a lone null placeholder excepted)"],
  ["P6", "Copy: exclamation marks"],
  ["P7", "Copy: rocket metaphors"],
  ["P8", "Copy: Get Started / Submit as a button"],
  ["P9", "Copy: headings that just say Features / Pricing / FAQ"],
  ["M1", "Motion: fade-up on scroll, parallax, typing headlines"],
  ["M2", "Motion: hover lift-and-glow"],
  ["M3", "Motion: a dark/light toggle"],
  ["M4", "Motion: cookie banner, chat bubble, pop-ups"],
  ["I1", "Images: stock people, 3D or isometric illustrations, fake screenshots"],
  ["R1", "Rendering: horizontal scroll"],
  ["R2", "Rendering: overflowing text"],
  ["R3", "Rendering: unpinned tab bar"],
  ["R4", "Rendering: sections not reaching both edges"],
] as const;

export const WATERMARK = [
  ["W1", "Built with / Made with / Powered by"],
  ["W2", "Builder corner badges"],
  ["W3", "Generator meta tags and comments"],
  ["W4", "Tool class prefixes in HTML"],
  ["W5", "Default favicons and titles"],
  ["W6", "Wrong-year © Company Name"],
  ["W7", "Unsplash / Pexels, icon-set and font credits"],
  ["W8", "AI, Beta or Demo badges"],
  ["W9", "Console logs"],
  ["W10", "TODOs, Test User"],
  ["W11", "Analytics or third-party scripts, external requests"],
  ["W12", "Placeholder image services"],
  ["W13", "The word Critique"],
  ["W14", "The Mac user's name"],
] as const;

export type Hits = Record<string, string[]>;

/**
 * Runs in the page. `user` is the Mac user's name (only a count of matches comes
 * back, never the name). `app` says whether the page is an app screen (bottom bar).
 */
function inPage(arg: { user: string; app: boolean }): { hits: Hits; counts: Record<string, number>; info: Record<string, unknown> } {
  const hits: Record<string, string[]> = {};
  const counts: Record<string, number> = {};
  const add = (k: string, s: string) => {
    counts[k] = (counts[k] ?? 0) + 1;
    if ((hits[k] ??= []).length < 12) hits[k]!.push(s);
  };
  const iw = window.innerWidth;
  const PALETTE = new Set(["0,0,0", "12,13,12", "19,20,18", "28,29,27", "243,243,241", "139,139,134", "85,85,80", "60,224,129", "15,33,23", "255,255,255"]);
  const CHROMA = new Set(["60,224,129", "15,33,23"]);
  const FONTS = new Set(["Barlow Condensed", "IBM Plex Mono", "Barlow"]);
  const all = [...document.querySelectorAll<HTMLElement>("body *")];
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  };
  const name = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : ""}`;
  /** "rgb(1, 2, 3)" / "rgba(1, 2, 3, 0.5)" → ["1,2,3", alpha]. */
  const rgb = (c: string): [string, number] | null => {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c);
    if (!m) return null;
    return [`${Math.round(+m[1]!)},${Math.round(+m[2]!)},${Math.round(+m[3]!)}`, m[4] === undefined ? 1 : +m[4]];
  };
  const chroma = new Set<string>();
  const radii = new Set<string>();
  let centred = 0;
  let rounded = 0;
  let blocks = 0;
  const fixed: string[] = [];
  for (const el of all) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    // C1, C7: every colour a visible element uses.
    const props: Array<[string, string]> = [
      ["color", cs.color],
      ["background", cs.backgroundColor],
      ["fill", cs.fill],
      ["stroke", cs.stroke],
    ];
    for (const [p, v] of props) {
      if (!v || v === "none" || v.startsWith("url(")) continue;
      const c = rgb(v);
      if (!c) continue;
      const [key, a] = c;
      if (a === 0) continue;
      const isScrim = key === "0,0,0" && Math.abs(a - 0.72) < 0.01 && el.classList.contains("scrim");
      if ((a < 1 && !isScrim) || !PALETTE.has(key)) add("C1", `${name(el)} ${p} ${v}`);
      const [r, g, b] = key.split(",").map(Number) as [number, number, number];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 12) chroma.add(key);
      if (p === "background" && a < 1 && !isScrim && el.classList.contains("tile")) add("C3", `${name(el)} see-through ${v}`);
    }
    // C2 gradients, C5 background images.
    if (/gradient/.test(cs.backgroundImage)) add("C2", `${name(el)} ${cs.backgroundImage.slice(0, 60)}`);
    else if (cs.backgroundImage !== "none") add("C5", `${name(el)} background-image ${cs.backgroundImage.slice(0, 60)}`);
    if ((cs as unknown as Record<string, string>).webkitBackgroundClip === "text" || cs.backgroundClip === "text") add("C2", `${name(el)} gradient text`);
    // C3 glass.
    const bf = (cs as unknown as Record<string, string>).backdropFilter ?? (cs as unknown as Record<string, string>).webkitBackdropFilter;
    if (bf && bf !== "none") add("C3", `${name(el)} backdrop-filter ${bf}`);
    if (/blur/.test(cs.filter)) add("C3", `${name(el)} filter ${cs.filter}`);
    // C4 borders; outline only on the focused element (the focus ring).
    for (const s of ["Top", "Right", "Bottom", "Left"]) {
      const w = parseFloat((cs as unknown as Record<string, string>)[`border${s}Width`] ?? "0");
      const st = (cs as unknown as Record<string, string>)[`border${s}Style`];
      if (w > 0 && st !== "none" && st !== "hidden") {
        add("C4", `${name(el)} border-${s.toLowerCase()} ${w}px ${st}`);
        break;
      }
    }
    if (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 && el !== document.activeElement) add("C4", `${name(el)} outline ${cs.outlineStyle}`);
    // C6 shadows.
    if (cs.boxShadow !== "none") add("C6", `${name(el)} box-shadow`);
    if (cs.textShadow !== "none") add("C6", `${name(el)} text-shadow`);
    if (/drop-shadow/.test(cs.filter)) add("C6", `${name(el)} drop-shadow`);
    // C5 / L2 circles: a radius of half the box or more on anything bigger than a dot.
    const r = el.getBoundingClientRect();
    const rad = parseFloat(cs.borderTopLeftRadius);
    if (rad > 0) {
      radii.add(cs.borderTopLeftRadius);
      rounded++;
    }
    if (rad > 0 && Math.min(r.width, r.height) > 12 && rad >= Math.min(r.width, r.height) / 2 - 0.5) add("L2", `${name(el)} circle ${Math.round(r.width)}×${Math.round(r.height)} r${cs.borderTopLeftRadius}`);
    // L3 centred text blocks (the timer, the breathing block and the round line are
    // centred by the design spec, 6.27, 6.28, 10.12).
    if (/^(H1|H2|H3|P|LI)$/.test(el.tagName) && el.innerText.trim() && !el.classList.contains("vh")) {
      blocks++;
      // (The focus tile is centred by design, 10.11; a sheet opened over it is not.)
      if (cs.textAlign === "center" && !el.closest(".tm, .br, .bt-round") && !(el.closest(".fl-tile") && !el.closest(".dlg"))) {
        centred++;
        add("L3", `${name(el)} "${el.innerText.trim().slice(0, 40)}"`);
      }
    }
    // L5 cards inside cards.
    // Choice tiles (6.19) are answer rows the design places inside settings groups and sheets.
    if (el.classList.contains("tile") && !el.classList.contains("ch") && el.parentElement?.closest(".tile")) add("L5", `${name(el)} inside ${name(el.parentElement.closest(".tile")!)}`);
    // L7 a pill right above the headline.
    if (el.tagName === "H1") {
      const prev = el.previousElementSibling as HTMLElement | null;
      if (prev) {
        const ps = getComputedStyle(prev);
        const bg = rgb(ps.backgroundColor);
        if (bg && bg[1] > 0 && parseFloat(ps.borderTopLeftRadius) >= 10) add("L7", `${name(prev)} pill above h1`);
      }
      // T4 highlight colours: at most one green word, and only in a Display headline.
      const green = [...el.querySelectorAll("*")].filter((c) => rgb(getComputedStyle(c).color)?.[0] === "60,224,129");
      if (green.length > 1 || (green.length === 1 && !el.classList.contains("display"))) add("T4", `${name(el)} ${green.length} coloured words`);
    }
    if (el.tagName === "MARK") add("T4", `${name(el)} <mark>`);
    // T3 fonts: the first family of every element with text.
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) {
      const fam = cs.fontFamily.split(",")[0]!.trim().replace(/^["']|["']$/g, "");
      if (!FONTS.has(fam)) add("T3", `${name(el)} font ${fam}`);
    }
    // R2 overflow: anything reaching past the window's sides (clipped parents excepted).
    if ((r.right > iw + 1 || r.left < -1) && cs.position !== "fixed") {
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p);
        if (/(hidden|auto|scroll|clip)/.test(o.overflowX)) {
          const pr = p.getBoundingClientRect();
          if (pr.right <= iw + 1 && pr.left >= -1) clipped = true;
          break;
        }
      }
      if (!clipped) add("R2", `${name(el)} ${Math.round(r.left)}..${Math.round(r.right)} of ${iw}`);
    }
    // M4 / W2: fixed or sticky things that are not the header, the tab bar, a pinned
    // action row, the menu sheet or an open dialog.
    if (cs.position === "fixed" || cs.position === "sticky") {
      fixed.push(name(el));
      if (!el.matches("header.hd, .bbar, .wo-act, .sheet, .scrim, .dlg")) add("M4", `${name(el)} position ${cs.position}`);
    }
    // W4 tool class prefixes.
    // (Tool names and their hashed forms: Tailwind tw-, emotion css-1x2y3z, styled-components
    // sc-AbCdE, styled-jsx jsx-123, Svelte, Chakra, MUI, Ant, Astro, Framer, Webflow,
    // WordPress, Elementor, CSS-module hashes. Our own plain words like "sc-row" are not.)
    if (typeof el.className === "string") for (const c of el.className.split(/\s+/)) if (/^(tw-|chakra-|Mui[A-Z]|ant-|framer-|w-node|wp-|elementor)|^css-(?=[a-z0-9]*\d)[a-z0-9]{4,}$|^sc-(?=[A-Za-z0-9]*[A-Z])[A-Za-z0-9]{4,}$|^jsx-\d+$|^svelte-[a-z0-9]{5,}$|^astro-[A-Za-z0-9]{6,}$|^_[A-Za-z0-9_-]{5,}$/.test(c)) add("W4", `${name(el)} class ${c}`);
    // W8 AI / Beta / Demo badges.
    if (/^(AI|BETA|DEMO|PREVIEW|ALPHA)$/i.test(el.innerText?.trim() ?? "") && el.children.length === 0) add("W8", `${name(el)} "${el.innerText.trim()}"`);
    // I1, W12 images: only the user's own photos from this origin (or blobs of them).
    if (el.tagName === "IMG" || el.tagName === "PICTURE" || el.tagName === "VIDEO") {
      const src = (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src || "";
      const same = src.startsWith(location.origin + "/api/") || src.startsWith("blob:") || src.startsWith("data:image/");
      if (!same) add("I1", `${name(el)} ${src.slice(0, 80)}`);
      if (/placeholder|picsum|placehold|dummyimage|unsplash|pexels/i.test(src)) add("W12", `${name(el)} ${src.slice(0, 80)}`);
    }
  }
  // C7 accents: only the green and its background.
  for (const c of chroma) if (!CHROMA.has(c)) add("C7", `accent ${c}`);
  // L1 one radius everywhere (a page with a handful of rounded things, like the 404 tile and
  // its button, is not "everything"; the site uses 6, 4, 3 and 2 px).
  if (radii.size === 1 && rounded > 12) add("L1", `only ${[...radii][0]} on ${rounded} elements`);
  // L3: more than a quarter of the text blocks centred (on pages with 8 or more blocks).
  if (blocks >= 8 && centred / blocks > 0.25) add("L3", `${centred} of ${blocks} blocks centred`);
  // L4 / R4: every top-level block of main spans main's content width.
  const main = document.querySelector("main");
  if (main) {
    const ms = getComputedStyle(main);
    const mr = main.getBoundingClientRect();
    const left = mr.left + parseFloat(ms.paddingLeft);
    const right = mr.right - parseFloat(ms.paddingRight);
    if (mr.width < iw - 1) add("L4", `main ${Math.round(mr.width)} of ${iw}`);
    for (const c of [...main.children] as HTMLElement[]) {
      if (!shown(c) || getComputedStyle(c).position === "fixed" || c.classList.contains("vh")) continue;
      const cr = c.getBoundingClientRect();
      if (cr.left > left + 1.5 || cr.right < right - 1.5) add("R4", `${name(c)} ${Math.round(cr.left)}..${Math.round(cr.right)}, main ${Math.round(left)}..${Math.round(right)}`);
    }
  }
  // R1 horizontal scroll.
  if (document.documentElement.scrollWidth > iw) add("R1", `scrollWidth ${document.documentElement.scrollWidth} > ${iw}`);
  // R3 the tab bar is pinned (app screens, 860 px and under).
  if (arg.app && iw <= 860) {
    const bar = document.querySelector(".bbar");
    const bs = bar ? getComputedStyle(bar) : null;
    const br = bar?.getBoundingClientRect();
    if (!bar || bs!.position !== "fixed" || Math.abs(br!.bottom - window.innerHeight) > 1) add("R3", bar ? `bar ${bs!.position} bottom ${br!.bottom}` : "no bottom bar");
  }
  // Text: what a user can read, plus titles, labels, placeholders and alt texts.
  const extra = [...document.querySelectorAll("[aria-label], [placeholder], [alt], [title]")].map((e) => [e.getAttribute("aria-label"), e.getAttribute("placeholder"), e.getAttribute("alt"), e.getAttribute("title")].filter(Boolean).join(" "));
  const text = [document.title, document.body.innerText, ...extra].join("\n");
  const words: Array<[string, RegExp]> = [
    ["P1", /\b(unlock\w*|unleash\w*|elevat\w*|empower\w*|supercharg\w*|transform\w*|next[\s-]level|seamless\w*|effortless\w*|game[\s-]?changer|magic\w*|journey)\b/gi],
    ["P2", /\bAI[\s-]powered\b/gi],
    ["P3", /\btrusted by\b|\b\d[\d,]*\+ (users|people|customers)\b|testimonial|[★☆]/gi],
    ["P4", /\blorem\b|\bipsum\b|\bjohn doe\b/gi],
    ["P6", /!/g],
    ["P7", /\b(rocket\w*|skyrocket\w*|blast off|liftoff|to the moon)\b/gi],
    ["W1", /\b(built|made|powered) (with|by)\b/gi],
    // W6: a © line is fine with this year and the app's own name ("© 2026 Confidence").
    ["W6", new RegExp(`(©|\\(c\\))(?!\\s*${new Date().getFullYear()}\\s+confidence\\b)[^\\n]{0,40}|company name`, "gi")],
    ["W7", /\b(unsplash|pexels|font awesome|fontawesome|heroicons|lucide|feather icons|google fonts|photo by)\b/gi],
    ["W10", /\bTODO\b|\btest user\b/g],
    ["W13", /critique/gi],
    // (© ® ™ are "pictographic" in Unicode but are not emoji.)
    ["T1", /(?![\u00a9\u00ae\u2122])\p{Extended_Pictographic}/gu],
    ["T2", /✨|\u{1FA84}|\u{1F916}/gu],
    ["M3", /\b(dark mode|light mode|theme toggle)\b/gi],
    ["M4", /\bcookie/gi],
  ];
  for (const [k, re] of words) for (const m of text.matchAll(re)) add(k, `"${m[0]}"`);
  // P5 em dashes and en dashes in prose; a cell or value that is only "—" is the null
  // placeholder the specs ask for (FULL-BUILD-SPEC §1.5, §8.4, §8.17).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent ?? "";
    if (/[–—]/.test(t) && t.trim() !== "—" && n.parentElement && shown(n.parentElement)) add("P5", `"${t.trim().slice(0, 50)}"`);
  }
  // P8 buttons that only say Get Started / Submit; P9 bare section headings.
  for (const b of document.querySelectorAll("button, a.btn, input[type=submit]")) if (/^(get started|submit)$/i.test((b as HTMLElement).innerText?.trim() ?? (b as HTMLInputElement).value)) add("P8", `${name(b)}`);
  for (const h of document.querySelectorAll("h1, h2, h3")) if (/^(features|pricing|faq)$/i.test((h as HTMLElement).innerText.trim())) add("P9", `${name(h)}`);
  // M1 / M2 from the style sheets: scroll-linked or reveal animations, hover lifts.
  for (const sheet of [...document.styleSheets]) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      add("W11", `style sheet from another origin ${sheet.href}`);
      continue;
    }
    const walk = (list: CSSRuleList) => {
      for (const rule of [...list]) {
        if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules && !(rule instanceof CSSStyleRule)) walk((rule as CSSGroupingRule).cssRules);
        if (rule instanceof CSSStyleRule) {
          if (/:hover/.test(rule.selectorText) && /(transform|translate|box-shadow|filter|scale)/.test(rule.style.cssText)) add("M2", `${rule.selectorText} { ${rule.style.cssText.slice(0, 60)} }`);
          if (/animation-timeline|view-timeline|scroll-timeline/.test(rule.style.cssText)) add("M1", `${rule.selectorText} scroll-linked animation`);
        }
        if (rule instanceof CSSKeyframesRule && /(translateY|fade|typing|parallax)/i.test(rule.cssText) && !/^(pulse|caret|blink)$/.test(rule.name)) add("M1", `@keyframes ${rule.name}`);
      }
    };
    walk(rules);
  }
  // W3 generator tags and HTML comments; W5 default titles and favicons.
  if (document.querySelector('meta[name="generator"]')) add("W3", "meta generator");
  const cw = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_COMMENT);
  for (let n = cw.nextNode(); n; n = cw.nextNode()) add("W3", `comment "${(n.textContent ?? "").trim().slice(0, 40)}"`);
  if (/^(vite|react app|document|untitled|vite \+ .*|)$/i.test(document.title.trim())) add("W5", `title "${document.title}"`);
  const icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!icon || /vite\.svg|favicon\.ico|react/i.test(icon.href)) add("W5", `favicon ${icon?.href ?? "none"}`);
  // W11 scripts from other origins.
  for (const s of document.querySelectorAll<HTMLScriptElement>("script[src]")) if (new URL(s.src).origin !== location.origin) add("W11", `script ${s.src}`);
  // W13 / W14 in the whole HTML (counts only).
  const html = document.documentElement.outerHTML;
  if (/critique/i.test(html)) add("W13", "in the HTML");
  if (arg.user && html.toLowerCase().includes(arg.user.toLowerCase())) add("W14", "in the HTML (name not shown)");
  const fonts = [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family.replace(/["']/g, "")} ${f.weight}`);
  for (const f of fonts) if (!FONTS.has(f.replace(/ \d+$/, ""))) add("T3", `font file ${f}`);
  return { hits, counts, info: { radii: [...radii], fixed: [...new Set(fixed)], fonts: [...new Set(fonts)], centred: `${centred}/${blocks}`, svgs: document.querySelectorAll("svg").length } };
}

export async function domAudit(page: Page, user: string, app: boolean) {
  return page.evaluate(inPage, { user, app });
}

/** §14.8: Tab through the page; every stop shows the green 2px ring, in DOM order. */
export async function keyboard(page: Page, max = 80) {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    // Focus scrolls the element into view at once (the page scrolls smoothly otherwise).
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
  });
  await page.mouse.click(1, 1).catch(() => undefined);
  const stops: Array<{ el: string; ring: boolean; after: boolean; visible: boolean }> = [];
  let first: string | null = null;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const w = window as unknown as { __lastTab?: Element };
      const prev = w.__lastTab;
      // Tab inside one control (the hour, minute and AM/PM of a time input) is one stop.
      if (prev === el) return "same" as const;
      const after = !prev || !!(prev.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      w.__lastTab = el;
      const cs = getComputedStyle(el);
      const ring = cs.outlineStyle === "solid" && Math.round(parseFloat(cs.outlineWidth)) === 2 && /60, 224, 129/.test(cs.outlineColor);
      const r = el.getBoundingClientRect();
      const visible = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
      const id = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} ${(el.getAttribute("aria-label") ?? el.innerText ?? "").trim().slice(0, 30)}`;
      return { el: id, ring, after, visible };
    });
    if (!s) break;
    if (s === "same") continue;
    if (first === null) first = s.el;
    else if (s.el === first) break;
    stops.push(s);
  }
  await page.evaluate(() => {
    delete (window as unknown as { __lastTab?: Element }).__lastTab;
    document.documentElement.style.scrollBehavior = "";
  });
  return {
    stops: stops.length,
    noRing: stops.filter((s) => !s.ring).map((s) => s.el),
    outOfOrder: stops.filter((s) => !s.after).map((s) => s.el),
    hidden: stops.filter((s) => !s.visible).map((s) => s.el),
  };
}

/**
 * §14.8 for a sheet: the opener is focused and pressed with Enter; Tab stays inside the
 * dialog; Escape closes it and focus is back on the opener.
 */
export async function sheetKeys(page: Page, opener: import("@playwright/test").Locator) {
  await opener.focus();
  await page.evaluate(() => ((window as unknown as { __opener?: Element }).__opener = document.activeElement ?? undefined));
  await page.keyboard.press("Enter");
  const dlg = page.getByRole("dialog");
  await dlg.first().waitFor({ state: "visible", timeout: 30_000 });
  let outside = 0;
  let ring = 0;
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      const cs = el ? getComputedStyle(el) : null;
      return { inside: !!el?.closest('[role="dialog"]'), ring: !!cs && cs.outlineStyle === "solid" && /60, 224, 129/.test(cs.outlineColor) };
    });
    if (!r.inside) outside++;
    if (r.ring) ring++;
  }
  await page.keyboard.press("Escape");
  await dlg.first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => undefined);
  const closed = (await dlg.count()) === 0;
  const back = await page.evaluate(() => document.activeElement === (window as unknown as { __opener?: Element }).__opener);
  return { trapped: outside === 0, ringStops: ring, closed, focusBack: back };
}

/** §14.9: with reduced motion, no animation or transition runs (timers excepted). */
export async function reducedMotion(page: Page, reload: () => Promise<void>) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await reload();
  await page.waitForTimeout(1500);
  const running = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => {
        const t = (a.effect as KeyframeEffect | null)?.target as Element | null;
        const n = (a as unknown as { animationName?: string; transitionProperty?: string }).animationName ?? (a as unknown as { transitionProperty?: string }).transitionProperty ?? "animation";
        return `${n} on ${t ? t.tagName.toLowerCase() + (typeof t.className === "string" && t.className ? "." + t.className.split(" ")[0] : "") : "?"}`;
      }),
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  return running;
}

/**
 * §14.6: every enabled button, switch, checkbox, input and focusable row has a
 * listener (on itself or a parent under <body>) that does something; every link has
 * an href. Uses the DevTools getEventListeners() of the page.
 */
export async function handlers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { result } = await cdp.send("Runtime.evaluate", {
      includeCommandLineAPI: true,
      returnByValue: true,
      expression: `(() => {
        const TYPES = ["click", "input", "change", "submit", "keydown", "pointerdown", "mousedown"];
        const els = [...document.querySelectorAll("button, [role=button], [role=switch], [role=radio], [role=checkbox], input, select, textarea, a, [tabindex]:not([tabindex='-1'])")]
          .filter((e) => !e.disabled && e.getClientRects().length > 0);
        const dead = [];
        let links = 0, controls = 0;
        for (const el of els) {
          if (el.tagName === "A") {
            links++;
            if (!el.getAttribute("href")) dead.push("a without href: " + el.innerText.trim().slice(0, 30));
            continue;
          }
          controls++;
          let ok = false;
          for (let n = el; n && n !== document.body; n = n.parentElement) {
            const l = getEventListeners(n);
            if (TYPES.some((t) => l[t] && l[t].length)) { ok = true; break; }
            if (n.tagName === "LABEL" && n.control) { const lc = getEventListeners(n.control); if (TYPES.some((t) => lc[t] && lc[t].length)) { ok = true; break; } }
          }
          if (!ok) dead.push(el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + " " + (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || "").trim().slice(0, 30));
        }
        const hrefs = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
        return { links, controls, dead, hrefs };
      })()`,
    });
    return result.value as { links: number; controls: number; dead: string[]; hrefs: string[] };
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}
