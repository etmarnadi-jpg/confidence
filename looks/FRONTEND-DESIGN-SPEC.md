# Confidence: front-end design spec (Still + Streak)

**RETIRED 23 September 2026. The current spec is ~/ethan/critique-clone/FRONTEND-DESIGN-SPEC.md (look 1).**

**Status: CURRENT look, saved 23 September 2026. Not final; Ethan has changes to come. The build is site/7/index.html.**

23 September 2026. Written after Ethan said look 6 felt "super scrambled, a
ton just thrown together". This spec is the rulebook for the sample at /7
and, once approved, for every page of the real site.

## 1. Why look 6 felt scrambled
- Eight sections, each with its own layout: 50/50 splits, a 4-cell grid,
  an 8-cell badge grid, two lists side by side.
- Boxes everywhere: hairline borders on every cell turned the page into a
  spreadsheet.
- Too many big things competing on one screen: 48:24, 23, 2,340 and three
  large headings all shouting at once.
- Three different circle styles (day circles, shields, breathing ring) and
  two progress styles.
- Small grey text crammed into every corner.

## 2. The five rules
1. **One idea per chapter.** Each chapter has one big thing to look at and
   one sentence to read. Nothing else competes.
2. **One template, repeated.** Every chapter uses the same layout: words on
   the left, the one object on the right. On a phone: words first, then
   the object. The reader learns the page once.
3. **Space, not boxes.** No borders around content, no cards, no grid
   cells. Chapters are separated by space and a single full-width hairline.
4. **Few sizes.** Five type sizes on the whole page (section 4). One huge
   number per chapter, never two.
5. **Blue means alive.** The one accent (ice blue) only marks things that
   are live or in progress: the running timer, progress lines, today, the
   current rank, the breathing circle. Never decoration, never headings.

## 3. Grid and space
- Full width on every screen. Backgrounds and hairlines run edge to edge.
- Side gutter: `clamp(20px, 5vw, 96px)`.
- Desktop (at or above 1000px): 12 columns, 24px gaps. Words in columns
  1 to 5, the object in columns 7 to 12, lined up at the bottom.
- Below 1000px: one column. Label, heading, text, action, then the object.
- Chapter padding: `clamp(88px, 12vw, 168px)` top and bottom. The first
  chapter fills the screen below the header.
- Spacing steps only: 8, 16, 24, 32, 48, 64 px.
- Reading width: paragraphs max 30em.

## 4. Type
Manrope only, served from the same site.

| Role | Size | Weight | Tracking | Use |
|---|---|---|---|---|
| Display | clamp(112px, 15vw, 248px) | 200 | -0.06em | The one number per chapter |
| Heading | clamp(40px, 4.6vw, 76px) | 300, key words 600 | -0.045em | One per chapter |
| Body | 17px / 1.6 | 400 | 0 | One paragraph per chapter |
| Small | 14px | 500 | 0 | Meta lines, buttons, row sub-lines (row titles use Body at 500) |
| Label | 13px | 500 | 0 | Chapter label, muted |

Numbers use tabular figures. No uppercase text anywhere.

## 5. Colour
| Token | Value | Use |
|---|---|---|
| bg | #000000 | Everything |
| raised | #0c0d0e | Buttons (secondary) and the segmented control only |
| hairline | #1a1c1f | Chapter dividers and list rows |
| track | #25282c | Unfilled progress, empty dots |
| text | #f2f4f6 | Headings, numbers |
| muted | #8e959d | Paragraphs, labels |
| faint | #4f555c | Future items, footer |
| accent | #8CC8FF | Live and in progress only (rule 5) |

No shadows, no gradients, no glass, no glow.

## 6. Components (the only ones allowed)
- **Button, primary:** white fill, black text, 48px tall, 12px radius.
- **Button, quiet:** raised fill, white text, same size.
- **Segmented control:** raised track, white pill for the chosen option.
- **Progress line:** 3px, track colour, accent fill, square ends.
- **Day dot:** 10px dot above a weekday letter. Done = accent fill.
  Today = accent ring. Future = track colour.
- **Rank line:** the ten rank names in one line of small text. Past ones
  muted, current one white with an accent dot, future ones faint.
- **Task row:** 20px square check (6px radius), title, one muted line,
  XP on the right. Hairline between rows, no box.
- **Breathing circle:** 1.5px accent ring that grows and shrinks, with the
  count (Heading size) and the live word (Breathe in / Hold / Breathe out,
  Small size) inside.

## 7. The chapters of the sample (in order)
| # | Label | Heading | The one object |
|---|---|---|---|
| 1 | Focus | Phone down. **Earn it back.** | A live timer counting down from 48:24, a progress line, one meta line |
| 2 | Streak | Twenty-three days, **one task at a time.** | The number 23 with this week's seven day dots |
| 3 | Rank | Silver now. **Gold in 660 XP.** | The number 2,340, a progress line to Gold, the rank line |
| 4 | Today | Five things left. **None over ten minutes.** | Five task rows, then this week's quest on one progress line |
| 5 | Breathe | Two minutes of breathing **counts as a rep.** | The live breathing circle, pattern switch |
| 6 | (none) | Free. No card. **No trial.** | The primary button only |

Badges, workout, coach, friends and settings exist in the real app. They
are left out of the sample on purpose: one idea per chapter.

## 8. Motion
- Only two things move, and both are live: the timer ticks every second,
  and the breathing circle follows 4-7-8 (or the chosen pattern).
- Hover: colour change over 200ms. No lifting, no glow, no scroll effects.
- `prefers-reduced-motion`: the circle stays still, the timer still ticks.

## 9. Header and footer
- Header, 72px, no border: wordmark left; Focus, Streak, Rank, Today
  links; on the right a quiet streak count and the primary button.
- Footer: one row, faint: © 2026 Confidence, Terms, Privacy, Looks links.

## 10. Checks before handing over
- Phone 320 and 390, tablet 768 and 1024, laptop 1440, wide 2560: no
  sideways scroll, nothing cut off, hairlines reach both edges.
- Not one box border around content. Count the type sizes: five.
- One huge number per chapter. Accent only on live things.
- WEBSITE-PREFERENCES.md looks-AI list and watermark list: zero hits.
