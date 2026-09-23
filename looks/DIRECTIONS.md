# Five looks for the confidence app (23 September 2026)

Built from WEBSITE-PREFERENCES.md and PREVIEWS-IDEA.md. One file each, one
accent colour each, black, full width on every screen, real content from the
backend seed data (ranks, tasks, programs, quests). No outside scripts, fonts
served from the same site.

| # | Name | Taken from | Type | Accent | What it shows first |
|---|---|---|---|---|---|
| 1 | Ledger | whoop.com | Barlow Condensed + IBM Plex Mono | green #3CE081 | Confidence score as a big number, today's plan as a table, week chart, rank thresholds |
| 2 | Line | linear.app | Geist + Geist Mono | amber #F2A93B | The app as a desktop workspace: sidebar, grouped task list, task detail, coach tools list |
| 3 | Quiet | ouraring.com | Instrument Serif + Hanken Grotesk | champagne #CBB08A | One large score ring, three readings, the seven coach tools as a numbered index |
| 4 | Streak | duolingo.com, gentlerstreak.com | Bricolage Grotesque | flame orange #FF6B1A | Streak counter, XP bar to next rank, the ten-rank path, weekly quests |
| 5 | Still | opal.so | Manrope | ice blue #8CC8FF | The focus timer, earn-back breaks, breathing, a calm today list |

Address: https://confidence-looks.etmarnadi.workers.dev (/1 to /5)
Source: ~/ethan/critique-clone/looks/site

## Status, 23 September 2026
All five are live. Each was opened in a real browser at phone (320, 390),
tablet (768, 1024), laptop (1440) and wide (2560) sizes: no sideways
scrolling, nothing cut off, every section reaches both edges. Checked for
the looks-AI words, dashes, exclamation marks and the watermark list: none
found. Fonts come from the same site, no outside scripts.
Not checked: an actual iPhone in the hand.

## Look 6: Still + Streak (23 September 2026)
Ethan asked to combine 5 and 4, leaning to Still. Still's layout, Manrope,
ice blue, calm panels; Streak's streak count, week of flames, XP bar,
ten-rank path, quests and badges, redrawn thin and quiet.
Live at /6. Checked at all six sizes on the live address.
These are samples only. The chosen look goes onto every page of the real
site: quiz, sign-in, Home, Workout, Focus, Coach, Profile, scans, friends,
settings.

## CURRENT LOOK: 7 (Still + Streak, refined), saved 23 September 2026
Ethan: "Save that as the current one, still need to make changes to it."
- Live: https://confidence-looks.etmarnadi.workers.dev/7
- Working file: site/7/index.html (edit this one)
- Rules: FRONTEND-DESIGN-SPEC.md
- Frozen copy of this version: saved/look7-current-2026-09-23.html and
  saved/FRONTEND-DESIGN-SPEC-2026-09-23.md (to roll back to)
- Status: not final. Ethan has changes still to come.

## Look 5 reorganised, 23 September 2026 (now the working look)
Ethan: "Go back to look 5 and make it more organized and easier to
navigate, try navigating yourself as a fresh user."
- Walk findings and fixes: saved/LOOK5-FRESH-USER-WALK.md
- Old 5 kept: saved/look5-before-reorg-2026-09-23.html
- Live: https://confidence-looks.etmarnadi.workers.dev/5
- 21 of 21 click tests pass on the live site (click.mjs), phone and laptop.
- Look 7 stays saved as it was (saved/look7-current-2026-09-23.html).

## Look 5, no lines, deeper black (23 September 2026)
Ethan: thin lines make him mad; black needs more depth; the gray did not fit.
- Every border and hairline removed. Sections are separated by space only;
  groups sit on soft rounded tiles one step lighter than the page.
- Black: one continuous #030405 with a very fine film grain, plus three
  raised tones (#0b0e13, #11151c, #191f29). No bands, no seams.
- Gray replaced with cool slate that matches the ice blue: text #ecf1f7,
  secondary #96a4b6, quiet #5c6a7d.
- Breathing is now a still disc with a blue disc that breathes inside it.
- Before-version kept: saved/look5-with-lines-2026-09-23.html
- Checked by eye one screen at a time on laptop and phone (headless
  Chromium; the Chrome extension was not connected), 21/21 clicks pass live.

## Look 1 streamlined (23 September 2026) — now the working look
Ethan: look 1 looks better; same feel, easier to navigate, less cluttered,
compact (not spaced like 5), a substitute for the lines.
- Lines replaced by tiles: every block is a dark tile (#0c0d0c) with 6px
  gaps of black between them; table rows alternate two tones; the current
  rank row and the day total are tinted green.
- Less on the page: facts cut from 5 to 4 with two-word captions, the
  Slot column became Morning/Afternoon/Evening group labels, ranks are one
  table instead of two.
- Navigation: pinned header; menu Score, Today, Ranks, Start (current one
  lights up); Menu button on phones; every link lands on a real section;
  the quiz button answers. The old Coach and Focus links (which went to
  Today) are gone.
- Old version kept: saved/look1-before-streamline-2026-09-23.html
- Live click tests pass on phone and laptop (click1.mjs).

## OFFICIAL LOOK: 1 (23 September 2026)
Ethan: "we are going with this one."
File: official/CONFIDENCE-OFFICIAL-LOOK-1.html (identical to the live /1)
