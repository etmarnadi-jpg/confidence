# Confidence: front-end design spec (Look 1, official)

Written 23 September 2026 from `looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html`.
This is the rulebook for every screen of the real site. The look file is the
source of truth: if this spec and the look file disagree, the look file wins.

**Scope: front end only.** No API calls, no database, no auth wiring. Every
screen runs on local sample data (section 12) so it can be built, clicked and
checked before the backend is connected.

**This replaces:** SPEC.md section 2 (design tokens) and every look/layout
line in SPEC.md section 3 (ring, shields, star field, Inter, 430px column,
blue/orange/yellow tiles). The features in SPEC.md section 3 stay; how they
look is set here. `looks/FRONTEND-DESIGN-SPEC.md` (look 7) is retired.

---

## 1. The feel in one paragraph
Black, dense, data first, like a Whoop screen. Everything sits on dark tiles
separated by 6px of pure black. There are no lines anywhere: no borders, no
hairlines, no rules between rows. Rows are told apart by alternating tones.
Headlines are tall condensed capitals. Numbers are huge. Labels are small
monospace capitals. One green, used only for "you", "done", "today" and
"progress". Compact: small gaps, no airy padding.

## 2. The ten rules
1. **No lines.** No `border`, no `hr`, no 1px dividers, no outlines except
   the keyboard focus ring. Separation comes from the 6px black gap or from
   a tone change.
2. **Everything is a tile.** Content lives in `.tile` blocks on black. Tiles
   never sit inside tiles. Inside a tile, use tone steps (t2, t3) for rows.
3. **One accent.** Green `#3CE081` only marks: the current user, done,
   today, progress fill, the primary button, positive change. Never
   decoration, never a heading colour except one highlighted word in the
   hero headline.
4. **Three fonts, three jobs.** Condensed for headings, numbers and buttons.
   Mono for labels, data and status. Barlow for sentences.
5. **Big numbers stand alone.** A number is never put on its own small
   coloured tile. It sits straight on the tile surface.
6. **Tables for lists.** Any list of like things (tasks, ranks, sets, meals,
   friends) is a table with alternating row tones.
7. **Full width.** Every screen runs edge to edge with the gutter. Never a
   narrow centred column with empty sides, on any width.
8. **Compact.** Use the spacing steps in section 5. When in doubt, tighter.
9. **Calm motion.** Only colour and background change on hover (160ms).
   Bars fill once on load. Nothing fades up, slides, lifts or glows.
10. **Not AI-looking.** Every item on the looks-AI list in
    WEBSITE-PREFERENCES.md is banned. Checked at the end (section 14).

---

## 3. Colour tokens
Put these in `tokens.css` on `:root`. Dark only. No light mode, no toggle.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#000000` | Page, the gaps between tiles, header, sheets |
| `--t1` | `#0c0d0c` | Tile surface (every tile) |
| `--t2` | `#131412` | Odd table rows, secondary buttons, inputs, menu button |
| `--t3` | `#1c1d1b` | Bar tracks, active nav item, secondary button hover, empty chart bars, checkbox off |
| `--text` | `#f3f3f1` | Main text, filled bars, past chart bars |
| `--muted` | `#8b8b86` | Sentences under headings, labels, numbers in tables, inactive nav |
| `--faint` | `#555550` | Table headers, "Open" status, footer, locked items |
| `--acc` | `#3CE081` | The one accent (rules above) |
| `--accbg` | `#0f2117` | Background for "you" rows, summary strips, selected choices |
| `--scrim` | `rgba(0,0,0,.72)` | Behind dialogs only. No blur. |

Banned: any other hue, gradients, shadows, glows, transparency on tiles,
per-rank colours, red for errors (errors use `--text` on `--t2` with a
plain sentence), yellow XP, blue or orange tiles.

`<meta name="theme-color" content="#000000">`.

## 4. Type
Fonts are self-hosted from `/fonts/fonts.css` (copy `looks/site/fonts`,
keep only the files below). No Google Fonts link, no other font.

| Family | Weights | Variable | Job |
|---|---|---|---|
| Barlow Condensed | 500, 600, 700 | `--cond` | Headings, big numbers, buttons, nav, rank names |
| IBM Plex Mono | 400, 500 | `--mono` | Labels, table data, status, dates, notes |
| Barlow | 400, 500 | `--body` | Sentences and table titles |

Body: `400 16px/1.5 var(--body)`, `-webkit-font-smoothing: antialiased`,
`font-variant-numeric: tabular-nums` on `body`.

### Type scale (the only sizes allowed)
| Name | Font | Size / line | Weight | Case, tracking | Where |
|---|---|---|---|---|---|
| Display | cond | `clamp(54px,8.4vw,156px)` / .86 | 700 | UPPER, -.01em | One hero headline per marketing or onboarding screen |
| Score | cond | `clamp(120px,14vw,240px)` / .8 | 700 | -.02em | The single headline number on a screen (score, timer, scan result) |
| H2 | cond | `clamp(32px,3.6vw,56px)` / .92 | 700 | UPPER | Section headings |
| H2 large | cond | `clamp(36px,4.6vw,72px)` / .92 | 700 | UPPER | Closing call-to-action tile |
| Stat | cond | `clamp(40px,4vw,64px)` / .9 (44px under 560px) | 700 | none | Fact tiles |
| Stat small | cond | 38px / 1 | 700 | none | Key-value tiles |
| Rank | cond | 21px / 1 | 700 | UPPER, .04em | Rank names, day titles in tables |
| Sheet link | cond | 22px / 1 | 700 | UPPER, .06em | Phone menu links |
| Button | cond | 15px / 1 (14px in header) | 600 | UPPER, .1em | All buttons |
| Nav | cond | 14px / 1 | 600 | UPPER, .1em | Top nav and bottom bar |
| Lede | body | `clamp(16px,1.3vw,19px)` / 1.5 | 400 (key words 500 in `--text`) | none | One paragraph under Display |
| Body | body | 16px / 1.5 | 400 | none | Sentences |
| Small body | body | 15px / 1.5 | 400 | none | Section sub-lines, table titles |
| Data | mono | 14px / 1 | 500 | none | Numbers in tables, bar values |
| Label | mono | 12px | 500 | UPPER, .06em | Labels above numbers, status, group rows (.08em) |
| Header cell | mono | 11px / 1 | 500 | UPPER, .08em | Table headers, `--faint` |
| Tag | mono | 10px / 1 | 600 | UPPER, .1em | The YOU tag and similar |

Rules: numbers are always tabular. Headlines never wrap into more than
three lines on a phone. No italics. No gradient or outlined text. One word
of a Display headline may be green, never more.

## 5. Space, radius and grid
| Token | Value |
|---|---|
| `--g` (side gutter) | `clamp(16px, 3.2vw, 56px)` |
| `--hh` (header height) | `60px` |
| `--gap` (between tiles) | `6px` |
| `--r` (tile, button radius) | `6px` |
| inner radius | 4px (table row ends, nav items, summary strip, chips) |
| tag radius | 3px |
| bar radius | 2px |

- Spacing steps inside tiles: 4, 8, 12, 14, 16, 18, 20, 22, 28, 36 px. No
  other values.
- Tile padding: data tiles `20px 22px` (16px on phones); hero tiles
  `clamp(32px,5vw,80px) clamp(20px,3.4vw,56px)`; table tiles `4px 8px 10px`
  (`2px 4px 6px` on phones).
- Section head (heading + sub-line): padding `36px 4px 12px`, heading left,
  sub-line right on wide screens, wrapping under it on narrow ones
  (flex-wrap, baseline aligned, gap `8px 24px`, sub-line max 34em).
- `main` is a CSS grid with `gap: var(--gap)` and side padding `var(--g)`.
- Rows of tiles use `display:grid; gap:var(--gap)` with fr columns. The
  patterns used: `7fr 5fr` (main + side), `repeat(4,1fr)` (facts),
  `1fr 1fr` (key-values), `3fr 2fr` (chart + stats when stacked).
- Reading width for paragraphs: 32 to 34em. Tiles themselves always
  stretch.

### Breakpoints (the same four everywhere)
| Width | Changes |
|---|---|
| over 1100px | Full layouts: `7fr 5fr` splits side by side |
| 1100px and under | Splits stack to one column. Side panels that held a column of tiles become a row (`3fr 2fr`). |
| 860px and under | Top nav hides, Menu button shows, 4-column fact rows become 2 columns, side panels stack |
| 560px and under | Low-priority table columns hide (`.col-min`, `.mot` and any column marked optional below), table cell padding 9px (12px at row ends), buttons in a CTA row stretch to share the width, stat tiles 16px padding |
| 359px and under | Header primary button hides |

Check every screen at 320, 360, 390, 768, 1024, 1440 and 1920 wide. No
horizontal scroll at any width.

---

## 6. Components
Only these components exist. A new screen is built from them. If a screen
seems to need a new one, stop and add it here first.

### 6.1 Tile
`background: var(--t1); border-radius: var(--r); min-width: 0`. No border,
no shadow. Never nested.

### 6.2 Header (sticky)
- Height 60px, `--bg`, sticky at top, z-index 10, side padding `--g`,
  flex, gap 28px (10px on phones).
- Left: wordmark `CONFIDENCE` in cond 700 20px, tracking .14em, followed
  by an 8x8 green square lifted 2px. Links to the home of the current area.
- Middle: segmented nav (6.3).
- Right, pushed with `margin-left:auto`, gap 8px: Menu button (phones
  only) then one primary button, 38px tall, 14px text, 16px side padding
  (12px on phones).
- Favicon: the three rising green bars on black from the look file. Keep it.

### 6.3 Segmented nav (desktop and tablet over 860px)
A `--t1` pill of links: padding 3px, radius 6px, gap 2px. Each link cond
600 14px, uppercase, .1em, `--muted`, padding `9px 14px`, radius 4px.
Hover: `--text`. Current: `--text` on `--t3`. On one-page screens the
current link follows scroll (IntersectionObserver, rootMargin
`-30% 0px -60% 0px`, as in the look file). In the app it follows the route.

### 6.4 Menu button and sheet (860px and under)
- Button: 38px tall, `--t2`, radius 6, cond 600 13px uppercase .1em, text
  "Menu", which becomes "Close" when open. `aria-expanded`, `aria-controls`.
- Sheet: fixed under the header, full width, `--bg`, padding
  `4px var(--g) 16px`, a grid of full-width link tiles with 6px gaps. Each
  link: `--t1`, radius 6, padding `16px 18px`, cond 700 22px uppercase,
  with a mono 12px green index on the right (`01`, `02`...). Tapping a link
  closes the sheet. Escape closes it.

### 6.5 Bottom bar (app, 860px and under)
The app screens (not marketing, not onboarding) get a pinned bottom bar on
phones so the five main areas are one tap away.
- Fixed to the bottom, full width, `--bg`, padding
  `6px var(--g) calc(6px + env(safe-area-inset-bottom))`.
- Inside: one `--t1` segmented strip exactly like 6.3, five equal links,
  each 48px tall, text only (no icons), cond 600 13px uppercase .08em.
  Current: `--text` on `--t3`. Others `--muted`.
- Items: TODAY, TRAIN, FOCUS, COACH, YOU.
- `main` gets bottom padding of 72px plus the safe area so nothing hides
  under it.
- On screens over 860px there is no bottom bar; the same five sit in the
  header nav, and the Menu sheet is not used.
- Secondary places (Stats, Ranks, Breathing, Friends, Settings) are
  reached from links inside TODAY and YOU, never from a sixth tab.

### 6.6 Buttons
| Kind | Look | Hover |
|---|---|---|
| Primary `.btn.p` | `--acc` background, black text | white background |
| Secondary `.btn.s` | `--t2` background, `--text` | `--t3` |
| Quiet `.btn.q` | no background, `--muted` text | `--text` |

All: inline-flex, centred, 44px tall (38px in the header), padding 0 20px,
cond 600 15px uppercase .1em, radius 6, no wrap, transition on colour and
background 160ms. Minimum tap target 44x44. Disabled: `--t2` background,
`--faint` text, no hover. Busy: same size, text becomes the action in
progress ("SAVING", "CHECKING"), no spinner.
Destructive actions (delete account, delete photo) use Secondary plus a
confirm dialog (6.20). No red.
One primary button per view. Button labels say what happens: "Take the
3-minute quiz", "Mark done", "Start session", "Scan outfit". Never "Get
started", never "Submit".

### 6.7 Mono label
`.mono`: IBM Plex Mono 12px, uppercase, .06em, `--muted`. Sits above the
thing it names. Used for dates, card titles, units.

### 6.8 Big number block
Label on top, then the number in Score or Stat size, with an optional
change note beside it in mono 500 14px/1.3 green, aligned to the bottom
of the number with 10px bottom padding ("+4 vs / last week"). A drop is
shown in `--muted` with a minus sign, never red.

### 6.9 Fact tile and key-value tile
- Fact tile: Stat number, then a 14px `--muted` caption. Used in rows of 4
  (2 on phones).
- Key-value tile: mono label, then Stat small number 6px below. Used in a
  `1fr 1fr` grid.

### 6.10 Pillar bars
A grid of rows, gap 14px. Each row: `78px 1fr 30px`, gap 12px, mono 500
14px. Label in mono 12px muted uppercase; track 8px `--t3` radius 2; fill
`--text`; the highest pillar's fill is green; value right-aligned. Four
pillars always in this order: Fitness, Mindset, Social, Looks, sorted
highest first.

### 6.11 Progress line (XP line)
A tile with a grid `auto 1fr auto`, gap 18px, padding `18px 22px`, mono
500 13px muted. Left: "**Silver** · 2,340 XP" (rank in `--text`). Middle:
10px bar, green fill. Right: "660 to Gold". On phones the bar drops to its
own row under the two texts.

### 6.12 Table
- `border-collapse: separate; border-spacing: 0`, 15px text.
- Header cells: Header-cell style, `--faint`, padding `16px 12px 10px`.
- Body cells: padding `11px 12px`, no wrap. Odd rows `--t2`; the first and
  last cell of a row get 4px outer corners so each coloured row is a soft
  strip. Even rows show the tile colour.
- First column 18px left padding, last column 18px right padding and
  right-aligned.
- Title cell `.t`: wraps, takes the spare width.
- Number cell `.n`: Data style, `--muted`.
- Group row `.grp`: spans all columns, no background, mono 600 12px
  uppercase .08em muted, padding 18px top 8px bottom. Each group is its
  own `tbody`.
- Done rows: title in `--muted`.
- "You" row: every cell `--accbg`, the key cell in green, plus the YOU tag.
- Fixed layout when columns must line up (ranks, leaderboards).
- Tables that could exceed the phone width drop optional columns at 560px.
  They never scroll sideways.

### 6.13 Status text
Mono 500 12px. `Done` green. `Open` faint. Other allowed words: `Skipped`
(faint), `Now` (green), `Locked` (faint), `Best` (green), `Won` (green),
`Lost` (muted). Status is text, never a coloured pill.

### 6.14 Summary strip
Inside a table tile, 8px under the table: flex, space-between, padding
`14px 18px`, radius 4, `--accbg`, mono 600 13px green, first span in
`--text`. Example: "4 of 9 done | 70 / 155 XP · 45%".

### 6.15 Tag
Mono 600 10px, .1em, green background, black text, padding `3px 6px`,
radius 3, 10px left margin, lifted 3px. Words: YOU, NEW, TODAY, BEST.
At most one tag per row.

### 6.16 Charts (hand-drawn SVG, no chart library)
- **Week bars:** 7 bars, 34 wide, 16 apart, 150 tall, `viewBox 0 0 350 170`.
  Each bar has a full-height `--t3` track; past days fill in `--text`;
  today fills green; future days are track only. Day letters under the
  bars in Plex Mono 11px muted, today's letter green. `role="img"` and an
  `aria-label` that reads the values.
- **Line over time (score, bodyweight, XP):** 2px `--text` line, no fill
  under it, no dots except the last point, which is a 6px green square.
  Faint mono 11px axis labels at the ends only. No grid lines (rule 1).
  Behind the line, 4 `--t2` horizontal bands in alternating tone may mark
  quarters of the range instead of grid lines.
- **Bars by category (volume by muscle):** horizontal pillar bars (6.10).
- **Macro split:** one 10px bar split into three segments, `--text`,
  `--muted`, `--faint`, labelled underneath in mono. Not a pie.
- No legends where a direct label fits. No tooltips on phones; values are
  printed.

### 6.17 Checkbox (task rows)
22x22, radius 4, `--t3` when off. On: green fill with a black 2px tick
(inline SVG). The whole table row is the tap target (min 44px tall), not
just the box. Ticking: the row's title goes muted, status becomes Done,
the summary strip updates, the week bar for today grows. 160ms colour
change only. A short tone plays unless muted (SPEC.md 3.x sounds).

### 6.18 Inputs
- Text input, textarea, select: 48px tall (textarea min 120px), `--t2`,
  no border, radius 6, padding `0 16px`, body 16px (16px stops iOS zoom),
  placeholder `--faint`. Focus: background `--t3` plus the focus ring.
- Label above in mono label style, 8px gap. Help or error text under it in
  mono 12px: help `--muted`, error `--text` preceded by "Check:".
- Focus ring (the one allowed line): `outline: 2px solid var(--acc);
  outline-offset: 2px` on `:focus-visible` only, on every interactive
  element.

### 6.19 Choice tiles and scales (quiz, settings)
- Choice tile: full-width `--t1` tile, 56px min height, padding `16px 18px`,
  cond 700 22px uppercase on the left, mono 12px muted index on the right
  (`A`, `B`...). Selected: `--accbg` background, green index, title stays
  `--text`. Multi-pick shows "Pick any" in the question's label.
- 1 to 10 scale: a row of 10 equal segments in one `--t1` strip (like the
  nav), each 48px tall, cond 600 18px. Selected and everything below it:
  `--t3` with `--text`; the selected one green background black text.
  Ends labelled under the strip in mono 12px muted ("Not at all" / "Fully").
- Number stepper (gym days, sleep hours): minus and plus secondary buttons
  44x44 each side of a Stat number.

### 6.20 Dialog and task sheet
- Phones: a sheet from the bottom, full width, `--t1`, top corners 6px,
  max height 88vh, scrolls inside; `--scrim` behind. Desktop over 860px:
  a panel on the right, 440px wide (capped at 40vw), full height under the
  header, `--t1`.
- Top of sheet: mono label (for example "AFTERNOON · 5 MIN · 15 XP"), then
  the title in H2, then content, then a pinned action row at the bottom
  with the primary action on the right.
- Close: a Quiet button "Close" top right, Escape, and tapping the scrim.
  Focus is trapped inside while open and returns to the opener on close.
- Confirm dialog (destructive): same sheet, one sentence, a Secondary
  "Cancel" and a Secondary "Delete" (for account deletion, the user types
  DELETE first).
- Appears instantly. No slide or fade animation.

### 6.21 Chips (suggested prompts, filters)
Height 36px, `--t2`, radius 4, padding 0 14px, body 500 14px. Selected
filter: `--t3` with `--text`. Chips wrap; they never scroll sideways.

### 6.22 Toggle
44x26 track, radius 4, `--t3` off, green on; 20x20
knob radius 3, `--text` off, black on. Label to the left in body 16px.
A real `<input type="checkbox" role="switch">` underneath.

### 6.23 Note line
Mono 500 12px/1.4, green, .04em, `aria-live="polite"`, empty until
something happens ("Saved.", "Link sent to you@mail.com."). Replaces
toasts, pop-ups and snackbars. 10px above when it has text.

### 6.24 State tiles
Every data view has these five states and each one is a single tile in
the place where the data would be:
| State | Look | Copy pattern |
|---|---|---|
| Loading | The real layout with `--t2` blocks where text and numbers go, opacity pulsing 1 to .6 over 1.2s. No shimmer, no spinner. Reduced motion: no pulse. | none |
| Empty | Mono label, one H2-sized line, one muted sentence, one button | "NO WORKOUTS YET" / "Log your first set." / Start a workout |
| Error | Mono label "DID NOT LOAD", one sentence, Secondary "Try again" | "That did not load. Your data is safe." |
| Limit reached | Mono label "DAILY LIMIT", the Stat small "10 of 10", sentence "Scans reset at midnight." | Come back tomorrow |
| Coach offline | Mono label "COACH OFFLINE", sentence "The coach is resting. Everything else works." | none |

### 6.25 Upload tile (scans)
A tile 220px tall (160px on phones) with `--t2` inner area radius 4, mono
label on top ("FRONT PHOTO"), cond 700 22px "ADD PHOTO", muted sentence
"JPG or PNG. Kept only if you save it." Tap opens the camera or files.
After picking: the photo fills the inner area (object-fit cover) with a
Quiet "Change" button. Drag-and-drop on desktop changes the inner area to
`--t3`. No dashed border.

### 6.26 Result block (every scan)
- Top row `7fr 5fr`: left tile = mono label, the Score-size number
  ("7.4" or "71") with "/ 10" in mono beside it, one-sentence summary;
  right tile = sub-scores as pillar bars.
- Under it: a table of findings (Finding | Detail | Priority), then a tile
  of "Do this" as a numbered table.
- Footer line in mono 12px faint on every scan: "NOT MEDICAL ADVICE. AI
  GUESS."
- Action row: toggle "Save to my progress" (off by default), Secondary
  "Share as image", Quiet "Delete".

### 6.27 Timer display (focus, rest, breathing)
The number in Score size, `mm:ss`, centred in its tile only on this one
component. Mono label above ("FOCUS · 25 MIN"), 10px progress bar below
(green fill for elapsed). Running: number `--text`. Paused: number
`--muted` and label says PAUSED.

### 6.28 Breathing block
No circle. A tall tile (60vh, min 320px) with a `--t3` column 40% wide
centred inside. The column fills green from the bottom while breathing in,
holds full, drains while breathing out, holds empty. The phase word
(IN, HOLD, OUT) in H2 above, the count in Stat below. Height animates
with a linear transition equal to the phase length. With reduced motion:
no fill animation, the phase word and count change only.

### 6.29 Rank mark
Replaces the shields in SPEC.md 3.5. A 56x56 (88x88 on the rank screen
hero) `--t3` square, radius 4, with the level number in cond 700
("03"). Current rank: green square, black number. Locked: `--t2` square,
`--faint` number. Beside it: the rank name in Rank style and the motto in
muted body. No colour per rank, no gems, no glow.

### 6.30 Badge grid
Grid of tiles, 4 across (2 on phones), 6px gap, each 110px tall, padding
16px. Earned: badge name in cond 700 22px uppercase, earned date in mono
12px muted, a tiny green 8x8 square top right. Not earned: name in
`--faint`, how to earn it in mono 12px faint. No icons, no emoji.

### 6.31 Calendar (workout history, streak)
7 columns of square tiles (`aspect-ratio:1`), 6px gap, day number in mono
12px top left. Day with a workout: `--text` fill, black number. Today:
green fill. No activity: `--t2`. Future: `--t1`. Month name in H2 above,
Quiet "Prev" and "Next" buttons.

### 6.32 Chat (coach)
No bubbles. Messages are full-width rows in one tile: the user's rows on
`--t2`, radius 4, padding `14px 18px`, with a mono label "YOU" on top; the
coach's rows on the tile surface with the label "COACH". Body 16px.
Streaming text appears as it comes, with a 10x16 green block caret at the
end while streaming. The input is pinned at the bottom of the view: a
textarea that grows to 5 lines and a primary "Send". Suggested chips sit
above the input when the chat is empty.

### 6.33 Photo compare (progress photos)
Two tiles side by side (stacked under 560px), each with the photo at 3:4,
date in a mono label above. A date select under each. Delete is a Quiet
button under each photo, with confirm.

---

## 7. Motion
- Hover and state changes: colour and background only, 160ms ease-out.
- Bars (pillars, XP, progress) fill from 0 once when first shown, 600ms
  ease-out. Numbers do not count up.
- Anchor jumps scroll smoothly with `scroll-padding-top: calc(var(--hh) + 8px)`.
- Sheets and dialogs appear instantly.
- Breathing and timers are the only continuous animation.
- `prefers-reduced-motion: reduce`: no bar fill animation, no pulse, no
  smooth scroll, breathing shows words only.
- Banned: fade-up on scroll, parallax, lift on hover, glow, typing text,
  confetti, bouncing.
- Level up: the XP line bar fills, the rank mark turns green, the note line
  says "Level 04. Gold." and the level-up tone plays. Nothing else.

## 8. Writing on screen
- Plain, short, grown-up. Full stops, not exclamation marks. No em-dashes;
  use a full stop, a comma, or " · " between data.
- Headings are statements, UPPERCASE via CSS (write them in normal case in
  the code): "Today, line by line", "Ten ranks, public thresholds".
- Section sub-lines: one sentence, under 16 words.
- Numbers with commas (1,140), times as `2h 50m`, dates as `Wed 23 Sep`.
- Banned words: unlock, unleash, elevate, empower, supercharge, transform,
  next level, seamlessly, effortlessly, game-changer, journey (as a
  heading), AI-powered, magic.
- No fake users, fake counts, testimonials, stars or logo rows. Sample
  data uses plain first names (Sam, Priya, Leo, Maya, Theo), never
  "John Doe" or "Test User".

## 9. Accessibility
- Contrast: `--text` and `--muted` on `--t1`/`--t2` pass AA for their sizes;
  `--faint` is only for 11-12px labels that repeat information shown
  elsewhere, and for locked items. Never put essential text in `--faint`.
- Every interactive element reachable by keyboard with the green focus ring.
- `aria-label` on each `nav` ("Sections", "Main"), `aria-current="page"` on
  the current nav link, `aria-live="polite"` on note lines, `role="img"`
  plus a spoken `aria-label` on every chart.
- Tap targets at least 44x44.
- `lang="en"`, one `h1` per page, headings in order.
- Tables use real `th` and `scope`.

## 10. Screens
Routes are the front-end routes. Each screen lists its layout on wide
screens, then what changes on phones. "Row" means a `.row` grid of tiles.
All sample numbers come from `mock.ts` (section 12).

### 10.1 Marketing `/`
**Exactly the look file.** Keep it as it is, with only these changes:
- Remove the footer "Looks 1 2 3..." links.
- "Take the quiz" buttons go to `/start`. The preview note script goes.
- Footer links: Terms, Privacy, Sign in, plus the section links.
Order: header, hero row (`7fr 5fr`: headline tile + score tile with
pillars), facts row (4), Today section (table + week side panel), Ranks
section (table + XP line), Start tile, footer.

### 10.2 Onboarding quiz `/start` and `/start/:step`
- No bottom bar, no nav. Header: wordmark, and on the right a Quiet
  "Save and leave" (goes to `/`).
- Top progress: a 6px bar under the header, full width inside the gutter,
  green fill, and a mono label "Question 7 of 20".
- One question per screen, in one tile that fills the view height minus
  header (min 520px), padding like the hero tile: mono label (the
  pillar: "SOCIAL"), the question in H2 (not Display), one muted sentence
  if needed, then the answer component (6.19 or 6.18), then the action
  row pinned to the tile bottom: Quiet "Back" left, Primary "Next" right
  (disabled until answered; optional questions show Quiet "Skip").
- Desktop over 1100px: tile splits `7fr 5fr`; right side shows a live
  preview of the pillar bars filling as answers come in.
- The 20 questions are listed in SPEC.md 3.2. If invite-only is on, the
  first screen asks for the invite code (single input).
- **Result screen `/start/result`:** the hero pattern. Left tile: mono
  label "YOUR STARTING SCORE", Display headline "You start at **62**."
  (the number green), lede sentence, Primary "Save my plan".
  Right tile: Score number, "Average 62" note, the four pillar bars.
  Under: a facts row with "66 day program · 9 tasks a day · 12 min a day ·
  $0".
- **Sign-up `/start/account`:** one tile, H2 "Save your plan", email
  input, 18+ checkbox with the sentence "I am 18 or older.", Primary
  "Send my sign-in link". After: the note line "Link sent to
  sam@mail.com. It works for 15 minutes." and a Quiet "Use a different
  email". (Front end only: pressing the button just shows the note.)

### 10.3 Sign in `/signin`
One tile on the hero pattern: left tile has Display "Welcome back." and
the email input with Primary "Send my sign-in link" and a Quiet "Use a
password instead" that swaps in a password field. Right tile shows the
facts row copy stacked. Phones: one tile.

### 10.4 Today (home) `/app`
Header nav current: TODAY. Page order:
1. **Top row `7fr 5fr`:**
   - Left tile: mono label "WED 23 SEP · DAY 23 OF 66", H2 "Today's plan",
     program line in mono muted "FOUNDATION FITNESS · 45% TODAY", and two
     Quiet links "Stats" and "Ranks".
   - Right tile: big number block "Confidence score 71, +4 vs last week",
     and the four pillar bars.
2. **Plan row `7fr 5fr`:** exactly the look file's Today section.
   Left: the task table with checkboxes (6.17) in a new first column,
   Morning / Afternoon / Evening groups, columns Task | Min | XP | Status,
   summary strip. A Quiet "Add a task" under the strip. Tapping a row
   title opens the task sheet (10.5).
   Right (week panel): week bars chart, then key-values: Streak, XP this
   week, Workouts, Focus kept.
3. **Quests section:** section head "This week's quests" / "Three goals.
   150 XP each." Then a table: Quest | Progress | XP | Status, where
   Progress is an inline 8px bar plus "2 of 3" in data style.
4. **XP line** (6.11) as the last tile.
Phones: top row stacks (date tile, then score tile), plan table first,
then week panel, then quests, then XP line. The Min column hides.

### 10.5 Task sheet (from any task row)
Sheet (6.20). Label "AFTERNOON · 5 MIN · 15 XP", H2 task name, a "Why it
matters" mono label and 2 to 3 sentences, a "How" label and a numbered
table of steps. For journal tasks, a textarea. Pinned actions: Quiet
"Skip today", Primary "Mark done". Edit mode (from a Quiet "Edit"): title
input, slot choice (3 choice tiles side by side), XP scale 10 to 50 in
steps of 5 (a segmented strip), repeat (Every day / Weekdays / Once).

### 10.6 Ranks `/app/ranks`
- Top row `7fr 5fr`: left tile has the rank mark (88px), mono "LEVEL 03",
  H2 "Silver", muted motto; right tile has the big number block "Current
  XP 2,340" and the XP line inside it.
- Section "Ten ranks, public thresholds": the look file's rank table,
  with the rank mark (56px scaled to 28px in the table) before each name.
- Section "Badges" / "24 to earn. 7 earned.": badge grid (6.30) with
  filter chips All, Fitness, Social, Looks and mindset.
- Section "Streak": key-values Current streak 23 days, Longest 23 days,
  Freeze this week: 1 left; then the month calendar (6.31).

### 10.7 Train `/app/train`
Header nav current: TRAIN.
- Top row `7fr 5fr`: left tile: label "THIS WEEK", H2 "Train", muted
  sentence "3 of 4 workouts done.", Primary "Start a workout", Secondary
  "Empty session". Right tile: key-values Volume 12,480 kg, Workouts 3 of
  4, Best lift Squat 90 kg, Bodyweight 78.2 kg.
- Section "Routines": table Routine | Exercises | Last done | Start (a
  Secondary "Start" in the last cell).
- Section "History": week bars of volume + calendar row `7fr 5fr`, then
  "Volume by muscle" pillar bars (6 muscles).
- Section "Bodyweight": line chart tile + a table of the last 7 entries,
  with Primary "Log weight" (opens a sheet with one number input).
- Section "Progress photos": photo compare (6.33) or its empty state.
Phones: all stack; routine table hides Last done.

### 10.8 Live workout `/app/train/live`
- No bottom bar during a live session (it would invite mistakes). Header
  right: Secondary "Finish".
- Top tile: mono label "PUSH DAY · 00:34:12", the rest timer (6.27) when
  resting, otherwise the next set in H2 ("Bench press · set 3 of 4").
- One tile per exercise: exercise name in Rank style, a table Set | kg |
  Reps | Done, where kg and Reps are 48px inputs in the cells and Done is
  the checkbox. Previous best in mono muted under the name. Quiet "Add
  set". Bodyweight exercises have no kg column.
- Pinned bottom action row on phones: Secondary "Add exercise", Primary
  "Finish workout".
- Finish sheet: summary key-values (Time, Volume, Sets, XP +40), note
  line, Primary "Save workout".

### 10.9 Exercise picker (sheet)
Search input at the top, filter chips by muscle and by equipment, then a
table Exercise | Muscle | Equipment; tapping a row adds it. 200 rows,
rendered in chunks of 40 as you scroll.

### 10.10 Focus `/app/focus`
Header nav current: FOCUS.
- Top row `7fr 5fr`: left tile: H2 "Focus", the honest sentence "Stay on
  this tab and earn XP. On the web this is a timer. It cannot lock your
  other apps.", a segmented strip 25 / 50 / 90 MIN, Primary "Start
  session". Right tile: key-values Today 2 of 6 exercises, Total done
  148, Streak 12 days, Last exercise 14:20.
- Section "Setup": a table with three rows (Notifications on, Daily goal
  set, Session length chosen) with Done/Open status.
- Section "Past sessions": table Date | Length | Result | XP (Result:
  Done green or "Left early" muted).

### 10.11 Focus session `/app/focus/live`
Full screen: header shows only the wordmark and a Quiet "End". One tile
filling the view: timer (6.27), mono "TODAY'S EXERCISES 3 OF 6" under
it, Secondary "Take a break" at the bottom. Break sheet: two choice tiles
"10 push-ups" and "2 minutes of breathing"; choosing one shows its
counter or the breathing block, then "15:00 break" as a timer.
Ended early: the tile shows H2 "Session ended early", muted "No XP this
time. The timer needs the tab open.", Primary "Start again".
Finished: H2 "Session done", Stat "+30 XP", Primary "Back to focus".

### 10.12 Breathing `/app/breathe`
Top: segmented strips for pattern (BOX / 4-7-8 / COHERENCE) and length
(1 / 3 / 5 MIN), Primary "Begin". Then the breathing block (6.28)
full width. A mono line under it: "ROUND 3 OF 8". Vibration on each phase
change on phones (front end only: `navigator.vibrate`, if present).

### 10.13 Coach `/app/coach`
Header nav current: COACH.
- Section head "Coach" / "Seven tools. Every result is yours to keep or
  delete."
- The tools as a table, not a card grid: Tool | What it does | Today,
  where Today shows usage "2 of 10" in data style, and the whole row opens
  the tool. Rows: Physique scan, Food scanner, Posture check, Rate my
  outfit, Voice coach, Chat, Recipes.
- Under it: "Recent results" table: Date | Tool | Result | Saved.
Phones: What-it-does column wraps under the name as a muted second line
(same cell), Today stays.

### 10.14 Scan screens `/app/coach/physique|food|posture|outfit`
One pattern for all four:
- Step 1 (input): row `7fr 5fr`: left tile has H2 tool name, muted
  sentence, the upload tile(s) (6.25) (physique: front + optional side;
  outfit: photo + occasion chips; food: photo or a textarea "or type what
  you ate"); Primary "Scan". Right tile: "What you get" as a small table
  and the line "NOT MEDICAL ADVICE. AI GUESS."
- Step 2 (checking): the upload tile keeps the photo; the right tile turns
  into the loading state (6.24) and the button reads "CHECKING".
- Step 3 (result): the result block (6.26). Tool specifics:
  - Physique: score /10, body-fat range as a Stat small "14-17%",
    strengths and priorities as two tables, "4-week focus" as a numbered
    table.
  - Food: calories as the Score number with "kcal", macro split bar
    (6.16), items table Item | kcal | P | C | F, tip sentence, Primary
    "Log this meal".
  - Posture: issues table Issue | Severity (Low/Medium/High as text) |
    Likely cause, exercises table Exercise | Reps, daily habit sentence.
  - Outfit: score /10, sub-scores Fit / Colour / Proportion / Footwear as
    pillar bars with one sentence each in a table, "Change" table (3) and
    "Keep" line.
- Refused photo: the error state with "That photo does not look like a
  person. Try a clear full-body photo."

### 10.15 Voice coach `/app/coach/voice`
- Row `7fr 5fr`: left tile: mono label "PROMPT 14 OF 60", the prompt in
  H2, Secondary "New prompt". Right tile: timer (6.27) counting up to
  01:00, and one big Primary "Record" that becomes "Stop" while recording.
  While recording, a live level bar (10px, green fill following the mic
  level) under the timer.
- Result: transcript tile (body text, filler words in green), then a
  result block with Confidence /10 as the number, key-values Pace 142 wpm,
  Fillers 6, Clarity 7/10, then "3 fixes" table and "Better version"
  paragraph tile.
- Mic blocked: error state "The microphone is blocked. Allow it in the
  browser bar, then try again."

### 10.16 Chat `/app/coach/chat`
Chat component (6.32) filling the view height between header and bottom
bar. Empty: section head "Ask the coach" and 6 chips ("Plan my week
around exams", "I skipped three days", ...). Limit reached: state tile
replaces the input.

### 10.17 Recipes `/app/coach/recipes`
Input tile: textarea "What's in your kitchen?" or an upload tile, goal
strip (LOSE / KEEP / GAIN), Primary "Make 3 recipes". Result: three tiles
in a row (stacked on phones), each: Rank-style title, key-values kcal /
protein, ingredients table, numbered steps table, Secondary "Save".
Saved recipes table at the bottom.

### 10.18 Stats `/app/stats`
- Top row: Score line chart tile (12 weeks) `7fr` + key-values `5fr`
  (Score 71, Best week 86%, XP total 2,340, Workouts 19).
- Row `1fr 1fr`: completion % per week (bars, 12 weeks, this week green),
  XP per week (bars).
- Row `1fr 1fr`: workouts and volume per week (bars), calories per day
  (bars, target shown as a `--t3` band behind the bars, not a line).
- "Scans" table: Date | Tool | Score.
Each chart tile: mono label top, the latest value as Stat small beside
it, chart below.

### 10.19 You (profile) `/app/you`
Header nav current: YOU.
- Top row `7fr 5fr`: left tile: 64x64 avatar (square, radius 4, initials
  in cond on `--t3` if no photo), name in H2, @username in mono muted,
  rank mark + rank name; right tile: key-values Streak, XP, Badges, Friends.
- Links as a sheet-style list of tiles (6.4 look): Ranks and badges,
  Stats, Friends, Challenges, Settings, each with a mono green index.
- Invite tile: mono "YOUR INVITE CODE", the code in Stat small, Secondary
  "Copy link" (note line "Link copied.").

### 10.20 Friends `/app/you/friends`
- Add row: input "Username or code" + Primary "Add".
- Section "This week" leaderboard table: # | Name | Rank | XP, you row
  highlighted with YOU tag. Toggle strip FRIENDS / TOP 100.
- Requests table with Secondary "Accept" and Quiet "Decline".

### 10.21 Challenges `/app/you/challenges`
Primary "New challenge" opens a sheet: choose a friend (choice tiles),
choose a quest (choice tiles), "7 days", Primary "Send challenge".
List: table Friend | Quest | You | Them | Ends, leading side's number in
green. Finished ones show Won/Lost status.

### 10.22 Settings `/app/you/settings`
Groups as tiles, each with a mono label and a table-like list of rows
(alternating tones), each row a label on the left and a control on the
right:
- Profile: name, username, avatar upload, goals (choice tiles), units
  (KG/LB strip).
- Reminders: morning plan time, evening review time, streak-at-risk
  toggle, weekly plan toggle, "Turn on notifications" Secondary.
- Sound: mute toggle.
- Account: password (Secondary "Set a password"), "Sign out everywhere"
  Secondary, "Export my data" Secondary, "Delete my account" Secondary
  with the confirm dialog.

### 10.23 Admin `/admin`
Plain and small: facts row (Sign-ups, Scans today, Coach messages today,
Spark ONLINE/OFFLINE as the Stat with ONLINE in green), then a sign-ups
table and the invite-only toggle with the invite codes table.

### 10.24 Terms `/terms` and Privacy `/privacy`
Marketing header and footer. One tile, padding like the hero tile, H2
title, mono "UPDATED 23 SEP 2026", body text max 40em, H3 in cond 700
24px uppercase. No bottom bar.

### 10.25 Not found and offline
- 404: hero pattern, Display "Not here.", lede "That page does not
  exist.", Primary "Go to today".
- Offline (PWA, no network): a note line under the header across all app
  screens: "OFFLINE. CHANGES WILL SAVE WHEN YOU ARE BACK." Tiles show the
  last loaded data.

## 11. App shell and PWA look
- Same header on every app screen (6.2): wordmark, nav, and on the right
  one primary button for the most likely next step: on Today "Start
  workout", on Train "Start a workout", on Focus "Start session", on
  Coach "Scan", on You none.
- Home-screen icon: the favicon bars at 192 and 512px, black background,
  no rounded corners baked in. `display: standalone`, background and
  theme `#000000`, name "Confidence".
- Status bar: `black-translucent` on iOS, header padded by
  `env(safe-area-inset-top)`.
- Page title format: "Today · Confidence".

## 12. Sample data (front end only)
- One file, `src/mock.ts`, holds every number and row used above, taken
  from the look file first (score 71, +4, pillars 78/70/64/59, 9 tasks,
  4 done, 70/155 XP, streak 23, 1,140 XP this week, workouts 3 of 4,
  focus 2h 50m, Silver 2,340 XP, 660 to Gold, the rank table), then made
  up in the same style for the other screens.
- Every screen reads from `mock.ts` through one function per screen, so
  the backend can replace those functions later without touching the
  screens.
- A review switch: adding `?state=loading|empty|error|limit|offline` to
  any URL shows that state (6.24) instead of the data, so Ethan can see
  every state on his phone.
- Buttons that would talk to the server change the local sample data and
  show a note line. Nothing is sent anywhere.

## 13. Build rules
- Vite + TypeScript + Preact, one `tokens.css` holding sections 3 to 5,
  one `components/` file per component in section 6, one file per screen.
- No UI library, no Tailwind, no icon font. The only icons: tick, close,
  play, pause, camera, mic, as inline SVG in one file, 2px stroke,
  `currentColor`.
- Class names are plain words (`tile`, `row`, `pl`, `sum`). No tool
  prefixes.
- No analytics, no third-party scripts, no external requests at all. Fonts
  from `/fonts`.
- No console logs, TODOs, "Test User", generator meta tags, or "Made with"
  anywhere.

## 14. Checks before handing a screen to Ethan
1. Screenshot at 320, 360, 390, 768, 1024, 1440, 1920 wide. Look at each.
2. No horizontal scroll at any width (`scrollWidth <= innerWidth`).
3. Search the CSS for `border`, `box-shadow`, `hr`, `gradient`,
   `backdrop-filter`: zero hits (except `border-radius`,
   `border-collapse`, `border-spacing`, and `border: 0` resets).
4. Search for any hex colour not in section 3: zero hits.
5. Only the three font families load. Network tab: no external requests.
6. Every link and button goes somewhere or does something (walk and click
   scripts in `looks/`: `walk.mjs`, `click1.mjs`, `check.mjs`).
7. Every data view shown in all five `?state=` values.
8. Keyboard: tab through the screen, the focus ring is visible, sheets
   trap and return focus, Escape closes.
9. Reduced motion on: nothing moves except timers counting.
10. The looks-AI list and the watermark list in WEBSITE-PREFERENCES.md:
    go through every item, zero hits. The word "Critique" appears nowhere.
