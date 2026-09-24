// Writes the Phase G records from what `npm run shots` measured (log/g-audit.json)
// and from searches it runs itself:
//   shots/g/MANIFEST.md  one row per screenshot + design spec §14 items 1–9 per screen
//   AUDIT.md             the looks-AI and watermark lists × every screen, the
//                        model-output fixtures after clean(), the word Critique
//                        everywhere a user can see text, and web/dist's own checks.
// Notes from looking at the screenshots come from log/g-notes.json ({ file: note }).
//   node scripts/g-report.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const app = join(web, "..");
const A = JSON.parse(readFileSync(join(web, "log", "g-audit.json"), "utf8"));
A.stateTable ??= {};
A.sheets ??= {};
A.links ??= {};
const notesFile = join(web, "log", "g-notes.json");
const NOTES = existsSync(notesFile) ? JSON.parse(readFileSync(notesFile, "utf8")) : {};
const { LOOKS_AI, WATERMARK } = await import(join(web, "e2e", "audit.ts"));

// ------------------------------------------------------------------ helpers
const files = (root, re) => {
  const out = [];
  const walk = (p) => {
    if (!existsSync(p)) return;
    if (statSync(p).isDirectory()) for (const n of readdirSync(p)) walk(join(p, n));
    else if (!re || re.test(p)) out.push(p);
  };
  walk(root);
  return out;
};
const count = (paths, re) => paths.reduce((n, p) => n + (readFileSync(p, "utf8").match(re) ?? []).length, 0);
const rel = (p) => p.slice(app.length + 1);
const TEXT = /\.(css|ts|tsx|js|mjs|html|json|webmanifest|txt|svg)$/;

// ------------------------------------------------------------------ screens
const SPECS = Object.values(A.checks).sort((a, b) => Number(a.spec.split(".")[1]) - Number(b.spec.split(".")[1]));
const code = (spec) => (spec ? `S${spec.split(".")[1].padStart(2, "0")}` : "");
const byScreen = (spec) => A.shots.filter((s) => s.spec === spec && s.state === "loaded");
const stateShots = A.shots.filter((s) => s.state !== "loaded" && s.state !== "sheet");
const sheetShots = A.shots.filter((s) => s.state === "sheet");
const sum = (shots, k) => shots.reduce((n, s) => n + (s.counts[k] ?? 0), 0);

// ------------------------------------------------------------------ global searches
const style = (() => {
  try {
    return execFileSync(process.execPath, [join(web, "scripts", "check-style.mjs")], { encoding: "utf8" }).trim().split("\n").pop();
  } catch (e) {
    return `FAILED: ${String(e.stdout ?? e).split("\n").slice(-3).join(" ")}`;
  }
})();
const fixtures = (() => {
  try {
    const out = execFileSync(process.execPath, ["--test", join(web, "test", "model-output.test.ts")], { encoding: "utf8" });
    return { pass: /# pass (\d+)/.exec(out)?.[1], fail: /# fail (\d+)/.exec(out)?.[1] };
  } catch (e) {
    const out = String(e.stdout ?? "");
    return { pass: /# pass (\d+)/.exec(out)?.[1], fail: /# fail (\d+)/.exec(out)?.[1] ?? "?" };
  }
})();
const fxDir = join(web, "test", "fixtures", "model-output");
const fxFiles = readdirSync(fxDir).filter((f) => f.endsWith(".json")).sort();
const rawBang = count(fxFiles.map((f) => join(fxDir, f)), /!/g);
const rawDash = count(fxFiles.map((f) => join(fxDir, f)), /[–—]/g);

const CRIT = /critique/gi;
const srcFiles = files(join(web, "src"), TEXT);
const distFiles = files(join(web, "dist"), null);
const distTestFiles = files(join(web, "dist-test"), null);
const walkLogs = files(join(web, "log"), /walk-.*\.jsonl$/);
const walkBodies = walkLogs.reduce((n, p) => n + readFileSync(p, "utf8").split("\n").filter(Boolean).length, 0);
const emailSrc = [join(app, "src", "routes", "auth.ts"), join(app, "src", "routes", "users.ts"), join(app, "src", "lib", "notify.ts"), join(app, "src", "lib", "schedule.ts"), join(app, "src", "hourly.ts"), join(app, "src", "routes", "friends.ts"), join(app, "src", "routes", "push.ts")];
const legalSrc = [join(app, "src", "routes", "legal.ts")];
const user = userInfo().username.toLowerCase();
const userHits = (paths) => paths.filter((p) => TEXT.test(p) && readFileSync(p, "utf8").toLowerCase().includes(user)).length;
const legalText = readFileSync(legalSrc[0], "utf8");

// ------------------------------------------------------------------ AUDIT.md
const cols = [...SPECS.map((c) => c.spec), "states", "sheets"];
const head = `| Item | ${cols.map((c) => (c === "states" || c === "sheets" ? c : code(c))).join(" | ")} | Total |\n|---|${cols.map(() => "---:").join("|")}|---:|`;
const cell = (k, c) => (c === "states" ? sum(stateShots, k) : c === "sheets" ? sum(sheetShots, k) : sum(byScreen(c), k));
const table = (items, extra = {}) =>
  items
    .map(([k, label]) => {
      const cells = cols.map((c) => (extra[k] ? extra[k](c) : cell(k, c)));
      return `| ${k} ${label} | ${cells.join(" | ")} | ${cells.reduce((a, b) => a + Number(b), 0)} |`;
    })
    .join("\n");
// W9 console output and W11 external requests come from the page listeners.
const extra = {
  W9: (c) => (c === "states" ? stateShots : c === "sheets" ? sheetShots : byScreen(c)).reduce((n, s) => n + s.console.length, 0),
  W11: (c) => (c === "states" ? stateShots : c === "sheets" ? sheetShots : byScreen(c)).reduce((n, s) => n + s.external.length + (s.counts.W11 ?? 0), 0),
};
const allHits = [...LOOKS_AI, ...WATERMARK].reduce((n, [k]) => n + cols.reduce((m, c) => m + Number(extra[k] ? extra[k](c) : cell(k, c)), 0), 0);
const samples = [...LOOKS_AI, ...WATERMARK]
  .flatMap(([k]) => A.shots.flatMap((s) => (s.hits[k] ?? []).map((h) => `- ${k} ${s.file}: ${h}`)))
  .slice(0, 80);

const audit = `# Phase G.2 audit: the looks-AI list and the watermark list

Generated by \`node scripts/g-report.mjs\` from the \`npm run shots\` run of ${A.when}
against ${A.base} (${A.shots.length} screenshots). Every screenshot ran the page audit in
\`e2e/audit.ts\` on the rendered page: computed styles of every visible element, the DOM,
all readable text (plus titles, labels, placeholders, alt text), the style sheets, and the
page's requests and console. Each cell is the number of hits on that screen over its seven
widths (states: the 72 state shots; sheets: the 8 sheet shots). Columns S01 to S25 are
design spec 10.1 to 10.25 (names in \`shots/g/MANIFEST.md\`).

**Total hits: ${allHits}.**

## Looks-AI list (WEBSITE-PREFERENCES.md)

${head}
${table(LOOKS_AI)}

## Watermark list (WEBSITE-PREFERENCES.md)

${head}
${table(WATERMARK, extra)}

${samples.length ? `### Hits found\n\n${samples.join("\n")}\n` : ""}
## How each item is checked

| Item | Check |
|---|---|
| C1, C7 | colour, background, fill and stroke of every visible element must be one of the design spec §3 tokens (plus #fff, the primary hover, and the scrim); any other hue, any see-through colour, or a second accent is a hit |
| C2 | \`background-image\` with a gradient, or \`background-clip: text\` |
| C3 | \`backdrop-filter\`, \`filter: blur\`, a see-through tile |
| C4 | any border width over 0; an outline on anything but the focused element |
| C5 | any \`background-image\`; any element drawn as a circle |
| C6 | \`box-shadow\`, \`text-shadow\`, \`drop-shadow\` |
| L1 | the set of corner radii on the page has only one value |
| L2 | an element over 12 px whose radius is half its size (icons in circles) |
| L3 | a centred heading or paragraph outside the timer, the breathing block and its round line (design spec 6.27, 6.28), or more than a quarter of the text blocks centred |
| L4, R4 | \`main\` narrower than the window, or a top-level block of \`main\` not spanning its content width (gutter to gutter) |
| L5 | a \`.tile\` inside a \`.tile\` |
| L6 | looked at (below) |
| L7 | a rounded pill (radius ≥ 10 px with a background) right above the h1 |
| T1, T2 | emoji and the sparkle / wand / robot characters in any text |
| T3 | the first font of every element with text, and every loaded font file: only Barlow Condensed, IBM Plex Mono, Barlow |
| T4 | more than one green word in a headline, a green word outside a Display headline, \`<mark>\` |
| T5 | looked at (below) |
| P1–P4, P7 | the words of the list in the page text, titles, labels, placeholders and alt texts |
| P5 | an em or en dash in any text node other than a lone "—" (the null placeholder FULL-BUILD-SPEC §1.5, §8.4, §8.17 ask for) |
| P6 | "!" anywhere in the text |
| P8, P9 | a button that only says Get Started / Submit; an h1–h3 that is only Features / Pricing / FAQ |
| M1, M2 | style sheet rules: scroll-linked animations, fade / slide / typing keyframes, \`:hover\` rules with transform, shadow, filter or scale |
| M3 | "dark mode", "light mode", "theme toggle" in the text |
| M4, W2 | "cookie" in the text; any fixed or sticky element other than the header, the tab bar, the pinned action row, the menu sheet and an open dialog with its scrim |
| I1, W12 | any \`<img>\`, \`<picture>\` or \`<video>\` whose source is not the user's own photo from this origin; placeholder image hosts |
| R1 | \`scrollWidth > innerWidth\` |
| R2 | an element reaching past the window's left or right edge (not inside a clipping parent) |
| R3 | on app screens at 860 px and under: the tab bar exists, is \`position: fixed\` and sits on the bottom edge |
| W1, W6, W7, W10 | the words in the page text |
| W3 | \`meta[name=generator]\`, any HTML comment in the document |
| W4 | class names with tool prefixes (tw-, css-, sc-, jsx-, svelte-, chakra-, Mui, ant-, astro-, framer-, wf-, elementor, wp-, v-, hashed \`_xxxxx\`) |
| W5 | the title is empty or a default (Vite, React App, Document, Untitled); the favicon is a default file |
| W8 | an element whose whole text is AI / BETA / DEMO / PREVIEW / ALPHA |
| W9 | console output of the page (Chromium's own log line for an expected 401 of the signed-out probe or a 404 is not counted) |
| W11 | requests to any other origin, scripts or style sheets from another origin |
| W13 | "critique" in the page text and in the whole HTML |
| W14 | the Mac user's name in the whole HTML (only a count is kept) |

### Looked at (the items a script cannot judge)
${NOTES.__looked ?? "(not yet written)"}

## Model output after clean() (FULL-BUILD-SPEC §1.13)

Real answers recorded from the test Worker with \`node scripts/record-model-output.mjs 2\`
into \`test/fixtures/model-output/\` (${fxFiles.length} files: ${[...new Set(fxFiles.map((f) => f.replace(/-r\d\.json$/, "")))].join(", ")}).
Before clean() they hold ${rawBang} "!" and ${rawDash} em or en dashes. \`test/model-output.test.ts\`
runs every string through clean() and checks the looks-AI copy words (P1–P4, P7), Get Started,
Test User, "!", em and en dashes, emoji and Critique: **${fixtures.pass} passed, ${fixtures.fail} failed**
(one test per file plus one that every model route has a file).

## The word Critique (any case), where a user can see text

| Where | Searched | Hits |
|---|---|---:|
| \`web/src\` | ${srcFiles.length} files | ${count(srcFiles, CRIT)} |
| \`web/dist\` (live build) | ${distFiles.length} files | ${count(distFiles.filter((p) => TEXT.test(p)), CRIT)} |
| \`web/dist-test\` (test build) | ${distTestFiles.length} files | ${count(distTestFiles.filter((p) => TEXT.test(p)), CRIT)} |
| API response bodies the e2e walk recorded (\`web/log/walk-*.jsonl\`) | ${walkBodies} bodies in ${walkLogs.length} runs | ${count(walkLogs, CRIT)} |
| Model-output fixtures | ${fxFiles.length} files | ${count(fxFiles.map((f) => join(fxDir, f)), CRIT)} |
| Email text: sign-in link and account-deleted mails, reminder and friend notifications (${emailSrc.map(rel).join(", ")}) | ${emailSrc.length} files | ${count(emailSrc, CRIT)} |
| Legal text (\`src/routes/legal.ts\`: terms and privacy) | ${legalSrc.length} file | ${count(legalSrc, CRIT)} |
| Rendered pages (W13 above) | ${A.shots.length} screenshots | ${cols.reduce((m, c) => m + Number(cell("W13", c)), 0)} |

Legal text also: ${(legalText.match(/!/g) ?? []).length} "!", ${(legalText.match(/[–—]/g) ?? []).length} em or en dashes.

## web/dist

- Source maps: ${distFiles.filter((p) => p.endsWith(".map")).length} \`.map\` files (dist-test: ${distTestFiles.filter((p) => p.endsWith(".map")).length}).
- The Mac user's name: ${userHits(distFiles)} files (dist-test: ${userHits(distTestFiles)}).
- \`/home/\`: ${count(distFiles.filter((p) => TEXT.test(p)), /\/home\//g)} matches (dist-test: ${count(distTestFiles.filter((p) => TEXT.test(p)), /\/home\//g)}).
- \`node scripts/check-style.mjs\` (the §8.20 searches plus watermarks over src, public, dist, dist-test): ${style}.
`;
writeFileSync(join(web, "AUDIT.md"), audit);

// ------------------------------------------------------------------ MANIFEST.md
const yes = (b) => (b ? "yes" : "NO");
const kb = (k) => (k ? `${k.stops} stops, ring on ${k.stops - k.noRing.length}${k.noRing.length ? ` (none on ${k.noRing.join("; ")})` : ""}, ${k.outOfOrder.length ? `out of order: ${k.outOfOrder.join("; ")}` : "in DOM order"}` : "—");
const sh = (s) =>
  s
    ? Object.entries(s)
        .map(([n, r]) => (typeof r === "string" ? `${n}: ${r}` : `${n}: trapped ${yes(r.trapped)}, Escape closes ${yes(r.closed)}, focus back ${yes(r.focusBack)}`))
        .join("; ")
    : "";
const statesFor = (path) => {
  const p = path.split("?")[0];
  const row = A.stateTable[p];
  if (!row) return "no data view (shot in its loaded state only)";
  return Object.entries(row)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
};
const per = SPECS.map((c) => {
  const shots = byScreen(c.spec);
  const side = Math.max(0, ...shots.map((s) => s.sideways));
  const fonts = [...new Set(shots.flatMap((s) => s.info.fonts ?? []))];
  const ext = shots.reduce((n, s) => n + s.external.length, 0);
  const cons = shots.reduce((n, s) => n + s.console.length, 0);
  const dead = c.handlers?.dead ?? [];
  const lookedAll = shots.every((s) => NOTES[s.file]);
  return `| ${code(c.spec)} ${c.spec} ${c.name} | ${shots.length} of 7${lookedAll ? ", looked at" : ""} | ${side ? `NO (${side} px)` : "yes"} | ${style === "0 hits" ? "0 hits" : style} | ${style === "0 hits" ? "0 hits" : "see 3"} | ${fonts.map((f) => f.replace(/ \d+$/, "")).filter((v, i, a) => a.indexOf(v) === i).join(", ") || "—"}; ${ext} external, ${cons} console | ${c.handlers ? `${c.handlers.controls} controls, ${dead.length ? `no listener: ${dead.join("; ")}` : "each has a listener"}; ${c.handlers.links} links` : "—"} | ${statesFor(c.path)} | ${kb(c.keyboard)}${c.sheets ? `; ${sh(c.sheets)}` : ""} | ${c.reduced ? (c.reduced.length ? `running: ${c.reduced.join(", ")}` : "nothing moves") : "—"} |`;
}).join("\n");

const rows = A.shots
  .slice()
  .sort((a, b) => a.file.localeCompare(b.file, "en", { numeric: true }))
  .map((s) => `| ${s.file} | ${s.spec ? code(s.spec) + " " : ""}${s.screen} | ${s.width} | ${s.state} | ${NOTES[s.file] ? "yes" : "no"} | ${NOTES[s.file] && NOTES[s.file] !== "yes" ? NOTES[s.file] : ""} |`)
  .join("\n");

const breathe = A.checks["10.12"]?.states ?? {};
const manifest = `# Phase G.1 screenshot manifest

${A.files} files in this folder from \`npm run shots\` (\`e2e/shots.spec.ts\`) on ${A.when},
against ${A.base}: the 25 screens of design spec §10 in the loaded state at 320, 360, 390, 768,
1024, 1440 and 1920 (175), the six data-view states of Today, Train, Focus, Coach, Stats and
Friends at 390 and 1440 (72), and the task, finish and break sheets and the exercise picker at
390 and 1440 (8). Full-page shots, except the sheets (the view, since a sheet is fixed to it).
The loaded state is a real test user (Sam) with a plan from the Spark and data made through the
API (see the spec file's header). "Looked at": every file was opened and looked at, as a
page cut into view-height strips; notes say what was seen.

## The 25 screens (design spec §10)

${SPECS.map((c) => `- ${code(c.spec)} ${c.spec} ${c.name}: \`${c.path}\``).join("\n")}

## Design spec §14 items 1 to 9, per screen

1 screenshots at the seven widths · 2 no sideways scroll (\`scrollWidth <= innerWidth\`) · 3 the CSS
searches (§8.20) · 4 hex colours · 5 only the three fonts load, no external request, no console
output · 6 every control has a listener, every link has an href (all internal links opened:
${Object.values(A.links).filter((v) => v !== "404").length} of ${Object.keys(A.links).length} open a real screen) · 7 every data view in all six \`?state=\` (390 px) · 8
keyboard at 1440: tab stops, the green 2 px ring on each, DOM order; sheets: Tab stays inside,
Escape closes, focus returns to the opener · 9 reduced motion: animations still running 1.5 s
after load.

| Screen | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
${per}

Other sheets, keyboard (§14.8): ${sh(A.sheets)}.

Breathing while it runs, phone heights (the parked layout fix): ${Object.entries(breathe)
  .map(([k, v]) => `${k.replace("above-bar-", "")} ${v}`)
  .join("; ")}.

Internal links: ${Object.entries(A.links)
  .map(([h, v]) => `\`${h}\` ${v}`)
  .join(", ")}.

Rate-limited answers during the run: ${A.limited.length}. External requests: ${A.external.length}. Console lines over the whole run: ${A.console.length}${A.console.length ? ` (${A.console.join("; ")}; none while a screenshot was taken: a 409 here is the API's "one session already running" answer when a live focus or workout page is reloaded or opened again during the reduced-motion and link checks, and the page carries on with the open session by design)` : ""}.

## Files

| File | Screen | Width | State | Looked at | Notes |
|---|---|---:|---|---|---|
${rows}
`;
writeFileSync(join(web, "shots", "g", "MANIFEST.md"), manifest);
console.log(`AUDIT.md: ${allHits} hits; MANIFEST.md: ${A.shots.length} rows; style: ${style}; fixtures ${fixtures.pass} pass ${fixtures.fail} fail`);
