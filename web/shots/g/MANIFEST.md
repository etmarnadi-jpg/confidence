# Phase G.1 screenshot manifest

255 files in this folder from `npm run shots` (`e2e/shots.spec.ts`) on 2026-09-24T03:41:53.728Z,
against https://confidence-test.etmarnadi.workers.dev: the 25 screens of design spec §10 in the loaded state at 320, 360, 390, 768,
1024, 1440 and 1920 (175), the six data-view states of Today, Train, Focus, Coach, Stats and
Friends at 390 and 1440 (72), and the task, finish and break sheets and the exercise picker at
390 and 1440 (8). Full-page shots, except the sheets (the view, since a sheet is fixed to it).
The loaded state is a real test user (Sam) with a plan from the Spark and data made through the
API (see the spec file's header). "Looked at": every file was opened and looked at, as a
page cut into view-height strips; notes say what was seen.

## The 25 screens (design spec §10)

- S01 10.1 Marketing: `/`
- S02 10.2 Onboarding quiz (question 2): `/start/2`
- S03 10.3 Sign in: `/signin`
- S04 10.4 Today: `/app`
- S05 10.5 Task sheet: `/app`
- S06 10.6 Ranks: `/app/ranks`
- S07 10.7 Train: `/app/train`
- S08 10.8 Live workout: `/app/train/live?workout=<id>`
- S09 10.9 Exercise picker: `(sheet on the live workout)`
- S10 10.10 Focus: `/app/focus`
- S11 10.11 Focus session: `/app/focus/live?length=25`
- S12 10.12 Breathing (running): `/app/breathe`
- S13 10.13 Coach: `/app/coach`
- S14 10.14 Scan screen (physique result, photo kept): `/app/coach/physique?scan=01M38PPRR0KENV48R34RM8THSV`
- S15 10.15 Voice coach: `/app/coach/voice`
- S16 10.16 Chat: `/app/coach/chat`
- S17 10.17 Recipes: `/app/coach/recipes`
- S18 10.18 Stats: `/app/stats`
- S19 10.19 You: `/app/you`
- S20 10.20 Friends: `/app/you/friends`
- S21 10.21 Challenges: `/app/you/challenges`
- S22 10.22 Settings: `/app/you/settings`
- S23 10.23 Admin: `/admin`
- S24 10.24 Terms: `/terms`
- S25 10.25 Not found: `/no-such-page`

## Design spec §14 items 1 to 9, per screen

1 screenshots at the seven widths · 2 no sideways scroll (`scrollWidth <= innerWidth`) · 3 the CSS
searches (§8.20) · 4 hex colours · 5 only the three fonts load, no external request, no console
output · 6 every control has a listener, every link has an href (all internal links opened:
23 of 23 open a real screen) · 7 every data view in all six `?state=` (390 px) · 8
keyboard at 1440: tab stops, the green 2 px ring on each, DOM order; sheets: Tab stays inside,
Escape closes, focus returns to the opener · 9 reduced motion: animations still running 1.5 s
after load.

| Screen | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| S01 10.1 Marketing | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 0 controls, each has a listener; 16 links | no data view (shot in its loaded state only) | 16 stops, ring on 16, in DOM order | nothing moves |
| S02 10.2 Onboarding quiz (question 2) | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono; 0 external, 0 console | 5 controls, each has a listener; 2 links | no data view (shot in its loaded state only) | 7 stops, ring on 7, in DOM order | nothing moves |
| S03 10.3 Sign in | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 2 controls, each has a listener; 9 links | no data view (shot in its loaded state only) | 11 stops, ring on 11, in DOM order | nothing moves |
| S04 10.4 Today | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 12 controls, each has a listener; 9 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 21 stops, ring on 21, in DOM order | nothing moves |
| S05 10.5 Task sheet | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | — | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | —; task: trapped yes, Escape closes yes, focus back yes | — |
| S06 10.6 Ranks | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 6 controls, each has a listener; 7 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 13 stops, ring on 13, in DOM order | nothing moves |
| S07 10.7 Train | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 10 controls, each has a listener; 11 links | loading: Loading tile, empty: Empty tile "NO WORKOUTS YET", error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 21 stops, ring on 21, in DOM order | nothing moves |
| S08 10.8 Live workout | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 24 controls, each has a listener; 6 links | no data view (shot in its loaded state only) | 30 stops, ring on 30, in DOM order; finish: trapped yes, Escape closes yes, focus back yes | nothing moves |
| S09 10.9 Exercise picker | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 28 controls, each has a listener; 6 links | no data view (shot in its loaded state only) | —; picker: trapped yes, Escape closes yes, focus back yes | — |
| S10 10.10 Focus | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 6 controls, each has a listener; 8 links | loading: Loading tile, empty: Empty tile "NO SESSIONS YET", error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 14 stops, ring on 14, in DOM order | nothing moves |
| S11 10.11 Focus session | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 2 controls, each has a listener; 1 links | no data view (shot in its loaded state only) | 3 stops, ring on 3, in DOM order; break: trapped yes, Escape closes yes, focus back yes | nothing moves |
| S12 10.12 Breathing (running) | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono; 0 external, 0 console | 7 controls, each has a listener; 6 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 13 stops, ring on 13, in DOM order | nothing moves |
| S13 10.13 Coach | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 9 controls, each has a listener; 7 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 16 stops, ring on 16, in DOM order | nothing moves |
| S14 10.14 Scan screen (physique result, photo kept) | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 3 controls, each has a listener; 6 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 9 stops, ring on 9, in DOM order | nothing moves |
| S15 10.15 Voice coach | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 2 controls, each has a listener; 6 links | loading: Loading tile, empty: Empty tile "VOICE COACH", error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 8 stops, ring on 8, in DOM order | nothing moves |
| S16 10.16 Chat | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 2 controls, each has a listener; 6 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 8 stops, ring on 8, in DOM order | nothing moves |
| S17 10.17 Recipes | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 7 controls, each has a listener; 6 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 13 stops, ring on 13, in DOM order | nothing moves |
| S18 10.18 Stats | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 2 controls, each has a listener; 7 links | loading: Loading tile, empty: Empty tile "STATS", error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 9 stops, ring on 9, in DOM order | nothing moves |
| S19 10.19 You | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 1 controls, each has a listener; 12 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 13 stops, ring on 13, in DOM order | nothing moves |
| S20 10.20 Friends | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 5 controls, each has a listener; 6 links | loading: Loading tile, empty: Empty tile "NO FRIENDS YET", error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 11 stops, ring on 11, in DOM order | nothing moves |
| S21 10.21 Challenges | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 1 controls, each has a listener; 6 links | loading: Loading tile, empty: Empty tile "NO CHALLENGES YET", error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 7 stops, ring on 7, in DOM order | nothing moves |
| S22 10.22 Settings | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 20 controls, each has a listener; 6 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 26 stops, ring on 26, in DOM order | nothing moves |
| S23 10.23 Admin | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 2 controls, each has a listener; 6 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 8 stops, ring on 8, in DOM order | nothing moves |
| S24 10.24 Terms | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 0 controls, each has a listener; 13 links | loading: Loading tile, empty: empty layout, error: DID NOT LOAD tile, limit: DAILY LIMIT tile, offline: OFFLINE tile, coach: COACH OFFLINE tile | 13 stops, ring on 13, in DOM order | nothing moves |
| S25 10.25 Not found | 7 of 7, looked at | yes | 0 hits | 0 hits | Barlow Condensed, IBM Plex Mono, Barlow; 0 external, 0 console | 0 controls, each has a listener; 9 links | no data view (shot in its loaded state only) | 9 stops, ring on 9, in DOM order | nothing moves |

Other sheets, keyboard (§14.8): quest add (Today): trapped yes, Escape closes yes, focus back yes; new plan (Today): trapped yes, Escape closes yes, focus back yes; add a task (Today): trapped yes, Escape closes yes, focus back yes; log weight (Train): trapped yes, Escape closes yes, focus back yes; new routine (Train): trapped yes, Escape closes yes, focus back yes; daily goal (Focus): trapped yes, Escape closes yes, focus back yes; new challenge (Challenges): trapped yes, Escape closes yes, focus back yes; set a password (Settings): trapped yes, Escape closes yes, focus back yes; delete account confirm (Settings): trapped yes, Escape closes yes, focus back yes; new code (Admin): trapped yes, Escape closes yes, focus back yes; menu sheet (phone, marketing): Enter opens yes, Escape closes yes, focus on "MENU".

Breathing while it runs, phone heights (the parked layout fix): 320x568 yes (block top 103 under the header 60, round line ends 496, bar at 502); 320x640 yes (block top 132 under the header 60, round line ends 568, bar at 574); 320x844 yes (block top 213 under the header 60, round line ends 772, bar at 778); 360x568 yes (block top 103 under the header 60, round line ends 496, bar at 502); 360x640 yes (block top 132 under the header 60, round line ends 568, bar at 574); 360x844 yes (block top 213 under the header 60, round line ends 772, bar at 778); 390x568 yes (block top 103 under the header 60, round line ends 496, bar at 502); 390x640 yes (block top 132 under the header 60, round line ends 568, bar at 574); 390x844 yes (block top 213 under the header 60, round line ends 772, bar at 778).

Internal links: `/` ok (Confidence), `/admin` ok (Admin), `/app` ok (Today), `/app/coach` ok (Coach), `/app/coach/physique` ok (Physique scan), `/app/focus` ok (Focus), `/app/focus/live` ok (Focus session), `/app/focus/live?length=25` ok (Focus session), `/app/ranks` ok (Ranks), `/app/stats` ok (Stats), `/app/train` ok (Train), `/app/train/live` ok (Workout), `/app/train/live?next=1` ok (Workout), `/app/train/live?routine=01M38PPH86SGF5PCRS2RGV2G7K` ok (Workout), `/app/train/live?routine=01M38PPHD08MS5ZS8NQE0XH0Q3` ok (Workout), `/app/you` ok (You), `/app/you/challenges` ok (Challenges), `/app/you/friends` ok (Friends), `/app/you/settings` ok (Settings), `/privacy` ok (Privacy), `/signin` ok (Sign in), `/start` ok (Quiz), `/terms` ok (Terms).

Rate-limited answers during the run: 0. External requests: 0. Console lines over the whole run: 1 (error: Failed to load resource: the server responded with a status of 409 () @ /app/focus/live; none while a screenshot was taken: a 409 here is the API's "one session already running" answer when a live focus or workout page is reloaded or opened again during the reduced-motion and link checks, and the page carries on with the open session by design).

## Files

| File | Screen | Width | State | Looked at | Notes |
|---|---|---:|---|---|---|
| 01-marketing-320.png | S01 Marketing | 320 | loaded | yes | the look file; hero, facts 2x2, task table without Min, week panel, rank table without motto, CTA, footer |
| 01-marketing-360.png | S01 Marketing | 360 | loaded | yes | the look file; the wordmark's green square drops under CONFIDENCE (as in the look file at 360) |
| 01-marketing-390.png | S01 Marketing | 390 | loaded | yes | the look file; one column, nothing cut |
| 01-marketing-768.png | S01 Marketing | 768 | loaded | yes | the look file; score tile with pillars beside the number, facts 2x2 |
| 01-marketing-1024.png | S01 Marketing | 1024 | loaded | yes | the look file; facts row of 4, week panel beside key-values |
| 01-marketing-1440.png | S01 Marketing | 1440 | loaded | yes | the look file; hero 7fr 5fr, rank table with motto |
| 01-marketing-1920.png | S01 Marketing | 1920 | loaded | yes | the look file; full width to both gutters |
| 02-quiz-320.png | S02 Onboarding quiz (question 2) | 320 | loaded | yes | question tile fills the view, choice tiles A-D, Back / Next (disabled until answered) pinned at the tile bottom |
| 02-quiz-360.png | S02 Onboarding quiz (question 2) | 360 | loaded | yes | as 320; the H2 wraps to two lines |
| 02-quiz-390.png | S02 Onboarding quiz (question 2) | 390 | loaded | yes | as 360 |
| 02-quiz-768.png | S02 Onboarding quiz (question 2) | 768 | loaded | yes | one tile full width, H2 on one line |
| 02-quiz-1024.png | S02 Onboarding quiz (question 2) | 1024 | loaded | yes | one tile (the preview tile starts over 1100 px); choice tiles at reading width |
| 02-quiz-1440.png | S02 Onboarding quiz (question 2) | 1440 | loaded | yes | 7fr 5fr: question tile + live pillar preview (nulls as dashes before any answer) |
| 02-quiz-1920.png | S02 Onboarding quiz (question 2) | 1920 | loaded | yes | as 1440, full width |
| 03-signin-320.png | S03 Sign in | 320 | loaded | yes | one tile, header primary hidden under 360 px (design spec §5) |
| 03-signin-360.png | S03 Sign in | 360 | loaded | yes | one tile, Take the quiz in the header |
| 03-signin-390.png | S03 Sign in | 390 | loaded | yes | one tile, Display on one line |
| 03-signin-768.png | S03 Sign in | 768 | loaded | yes | one tile, full width |
| 03-signin-1024.png | S03 Sign in | 1024 | loaded | yes | sign-in tile, facts row of 4 under it (splits stack at 1100 and under) |
| 03-signin-1440.png | S03 Sign in | 1440 | loaded | yes | hero pattern: sign-in tile 7fr, facts stacked in the 5fr tile |
| 03-signin-1920.png | S03 Sign in | 1920 | loaded | yes | as 1440 |
| 04-today-320.png | S04 Today | 320 | loaded | yes | stacked: date tile with FOUNDATION FITNESS · 33% TODAY and FOCUS · SOCIAL CONFIDENCE · 90% (§8.32), links wrap, score 65 + pillars, task table (Min hidden), strip, week bars, key-values, quests, XP line; header primary hidden under 360; the fixed tab bar is drawn over the first view in a full-page shot |
| 04-today-360.png | S04 Today | 360 | loaded | yes | as 390 with the focus line, Start workout in the header |
| 04-today-390.png | S04 Today | 390 | loaded | yes | one column, focus line under the program line, task rows with checkboxes, 1 of 3 done, quests with progress bars, XP line last |
| 04-today-768.png | S04 Today | 768 | loaded | yes | focus line, score tile with pillars beside the number, Min column back, tab bar |
| 04-today-1024.png | S04 Today | 1024 | loaded | yes | focus line, nav in the header, week panel beside key-values, quests table with XP column |
| 04-today-1440.png | S04 Today | 1440 | loaded | yes | 7fr 5fr top row with the focus line, plan row as the look file; quests; XP line |
| 04-today-1920.png | S04 Today | 1920 | loaded | yes | as 1440, full width |
| 05-task-sheet-320.png | S05 Task sheet | 320 | loaded | yes | bottom sheet over the scrim: MORNING · 5 MIN · 20 XP, H2, Why it matters, Close; actions wrap: Edit / Skip today, Mark done full width |
| 05-task-sheet-360.png | S05 Task sheet | 360 | loaded | yes | bottom sheet, actions on one row, Mark done on the right |
| 05-task-sheet-390.png | S05 Task sheet | 390 | loaded | yes | as 360 |
| 05-task-sheet-768.png | S05 Task sheet | 768 | loaded | yes | bottom sheet, full width |
| 05-task-sheet-1024.png | S05 Task sheet | 1024 | loaded | yes | right panel, 40 percent of the width, full height under the header, actions pinned at the bottom |
| 05-task-sheet-1440.png | S05 Task sheet | 1440 | loaded | yes | right panel 440 px, full height, actions pinned at the bottom |
| 05-task-sheet-1920.png | S05 Task sheet | 1920 | loaded | yes | right panel 440 px, full height under the header, actions pinned at the bottom |
| 06-ranks-320.png | S06 Ranks | 320 | loaded | yes | rank mark 01 green, Current XP 415 with the XP line, rank table (motto hidden), badges 2 across; 10 Conversations and Reflective take a whole row (no word cut), streak key-values, Freeze yesterday, calendar with today green, ACTIVE / FROZEN key |
| 06-ranks-360.png | S06 Ranks | 360 | loaded | yes | as 320; Found your voice, Quest complete wrap between words only |
| 06-ranks-390.png | S06 Ranks | 390 | loaded | yes | as 360; badge names wrap between words only |
| 06-ranks-768.png | S06 Ranks | 768 | loaded | yes | hero rows stacked, rank table with motto, badges 2 across, streak and calendar |
| 06-ranks-1024.png | S06 Ranks | 1024 | loaded | yes | badges 4 across, streak key-values stacked over the calendar |
| 06-ranks-1440.png | S06 Ranks | 1440 | loaded | yes | 7fr 5fr hero, rank table with 28px marks and the you-row, badges 4 across, streak beside the calendar |
| 06-ranks-1920.png | S06 Ranks | 1920 | loaded | yes | as 1440, full width |
| 07-train-320.png | S07 Train | 320 | loaded | yes | top tile with Start a workout and Empty session stacked, key-values (3,020 lb wraps to two lines), routines (Last done hidden), week volume bars, calendar, volume by muscle, bodyweight chart and table, Log weight, photos one per row; header primary hidden under 360 |
| 07-train-360.png | S07 Train | 360 | loaded | yes | as 320, key-values on one line |
| 07-train-390.png | S07 Train | 390 | loaded | yes | buttons side by side, one column, photos one per row |
| 07-train-768.png | S07 Train | 768 | loaded | yes | one column, routines with Last done, photos side by side |
| 07-train-1024.png | S07 Train | 1024 | loaded | yes | header nav, one column (splits stack at 1100), photos side by side |
| 07-train-1440.png | S07 Train | 1440 | loaded | yes | 7fr 5fr top row, History week bars beside the calendar, bodyweight chart beside its table |
| 07-train-1920.png | S07 Train | 1920 | loaded | yes | as 1440, full width |
| 08-workout-live-320.png | S08 Live workout | 320 | loaded | yes | Finish in the header, no tab bar; PUSH DAY · elapsed, REST timer 01:30 with bar and Skip rest, Barbell Bench Press Set / LB / Reps / Done with Best 143.5 LB × 6, Push-Up (no weight column, set 1 ticked), Plank Set / Sec / Done with a dash for no best; pinned action row stacks: Add exercise over Finish workout |
| 08-workout-live-360.png | S08 Live workout | 360 | loaded | yes | as 320, action row side by side |
| 08-workout-live-390.png | S08 Live workout | 390 | loaded | yes | as 360 |
| 08-workout-live-768.png | S08 Live workout | 768 | loaded | yes | one column, pinned action row full width |
| 08-workout-live-1024.png | S08 Live workout | 1024 | loaded | yes | nav in the header with TRAIN current, action row at the end of the page on the right |
| 08-workout-live-1440.png | S08 Live workout | 1440 | loaded | yes | as 1024, last input column takes the spare width |
| 08-workout-live-1920.png | S08 Live workout | 1920 | loaded | yes | as 1440 |
| 09-picker-320.png | S09 Exercise picker | 320 | loaded | yes | bottom sheet over the live workout: 200 EXERCISES, Add exercise, search, muscle and equipment chips wrap, table Exercise / Muscle (Equipment hidden at 560 and under) |
| 09-picker-360.png | S09 Exercise picker | 360 | loaded | yes | as 320 |
| 09-picker-390.png | S09 Exercise picker | 390 | loaded | yes | as 320 |
| 09-picker-768.png | S09 Exercise picker | 768 | loaded | yes | bottom sheet full width with the Equipment column |
| 09-picker-1024.png | S09 Exercise picker | 1024 | loaded | yes | right panel 40 percent of the width |
| 09-picker-1440.png | S09 Exercise picker | 1440 | loaded | yes | right panel 440 px, chips wrap, three columns |
| 09-picker-1920.png | S09 Exercise picker | 1920 | loaded | yes | as 1440 |
| 10-focus-320.png | S10 Focus | 320 | loaded | yes | top tile (honest sentence, 25/50/90 strip, Start session), key-values 2x2, Setup table (Notifications Open, goal and length Done), Past sessions: Break +10; header primary hidden under 360 |
| 10-focus-360.png | S10 Focus | 360 | loaded | yes | as 320 with Start session in the header too (design spec 10.10 and §11 both ask for it) |
| 10-focus-390.png | S10 Focus | 390 | loaded | yes | as 360 |
| 10-focus-768.png | S10 Focus | 768 | loaded | yes | one column, strip full width, tables full width |
| 10-focus-1024.png | S10 Focus | 1024 | loaded | yes | header nav, one column |
| 10-focus-1440.png | S10 Focus | 1440 | loaded | yes | 7fr 5fr top row (key-values right), Setup, Past sessions |
| 10-focus-1920.png | S10 Focus | 1920 | loaded | yes | as 1440 |
| 11-focus-live-320.png | S11 Focus session | 320 | loaded | yes | wordmark and End only, one tile: FOCUS · 25 MIN, the timer, green progress bar, TODAY'S EXERCISES 1 OF 6, Take a break at the bottom |
| 11-focus-live-360.png | S11 Focus session | 360 | loaded | yes | as 320 |
| 11-focus-live-390.png | S11 Focus session | 390 | loaded | yes | as 320 |
| 11-focus-live-768.png | S11 Focus session | 768 | loaded | yes | one tile filling the view |
| 11-focus-live-1024.png | S11 Focus session | 1024 | loaded | yes | one tile filling the view, timer centred |
| 11-focus-live-1440.png | S11 Focus session | 1440 | loaded | yes | one tile, the bar at reading width under the timer |
| 11-focus-live-1920.png | S11 Focus session | 1920 | loaded | yes | as 1440 |
| 12-breathe-320.png | S12 Breathing (running) | 320 | loaded | yes | the view while it runs: Stop, the block (IN, green column, count 3) and ROUND 1 OF 11 above the tab bar (the parked fix; at 320x568 also measured) |
| 12-breathe-360.png | S12 Breathing (running) | 360 | loaded | yes | as 320, block and round line above the tab bar |
| 12-breathe-390.png | S12 Breathing (running) | 390 | loaded | yes | as 320, block and round line above the tab bar |
| 12-breathe-768.png | S12 Breathing (running) | 768 | loaded | yes | the view while it runs, block 60vh, round line above the tab bar |
| 12-breathe-1024.png | S12 Breathing (running) | 1024 | loaded | yes | the view while it runs: strips, Stop, block, round line; no tab bar over 860 |
| 12-breathe-1440.png | S12 Breathing (running) | 1440 | loaded | yes | top tile with both strips side by side, block, round line at the bottom of the view |
| 12-breathe-1920.png | S12 Breathing (running) | 1920 | loaded | yes | as 1440 |
| 13-coach-320.png | S13 Coach | 320 | loaded | yes | section head, tools table with What it does under each name and Today counts (2 of 10, 1 of 5, 1 of 60), Recent scans (Saved hidden); header primary hidden under 360 |
| 13-coach-360.png | S13 Coach | 360 | loaded | yes | as 320 with Scan in the header |
| 13-coach-390.png | S13 Coach | 390 | loaded | yes | as 360 |
| 13-coach-768.png | S13 Coach | 768 | loaded | yes | tools table with the What it does column, Recent scans with Saved |
| 13-coach-1024.png | S13 Coach | 1024 | loaded | yes | as 768, nav in the header |
| 13-coach-1440.png | S13 Coach | 1440 | loaded | yes | full-width tables, sub-lines on the right |
| 13-coach-1920.png | S13 Coach | 1920 | loaded | yes | as 1440 |
| 14-scan-320.png | S14 Scan screen (physique result, photo kept) | 320 | loaded | yes | physique result: 5 / 10, Body fat 18-24% (dash cleaned), Strengths, numbered Priorities, 4-week focus, the kept front photo, footer NOT MEDICAL ADVICE. AI GUESS., Share as image, Delete, Photo kept, New scan |
| 14-scan-360.png | S14 Scan screen (physique result, photo kept) | 360 | loaded | yes | as 320 |
| 14-scan-390.png | S14 Scan screen (physique result, photo kept) | 390 | loaded | yes | as 320 |
| 14-scan-768.png | S14 Scan screen (physique result, photo kept) | 768 | loaded | yes | one column, the photo at its own size |
| 14-scan-1024.png | S14 Scan screen (physique result, photo kept) | 1024 | loaded | yes | one column (splits stack at 1100), action row on one line |
| 14-scan-1440.png | S14 Scan screen (physique result, photo kept) | 1440 | loaded | yes | 7fr 5fr: score + body fat beside Strengths; Priorities beside 4-week focus; photo tile; footer row |
| 14-scan-1920.png | S14 Scan screen (physique result, photo kept) | 1920 | loaded | yes | as 1440 |
| 15-voice-320.png | S15 Voice coach | 320 | loaded | yes | prompt tile (CATEGORY · N S, the prompt in H2, New prompt), timer tile UP TO 01:00, 00:00, Record, the browser-speech sentence; a new prompt on every load |
| 15-voice-360.png | S15 Voice coach | 360 | loaded | yes | as 320 |
| 15-voice-390.png | S15 Voice coach | 390 | loaded | yes | as 320 |
| 15-voice-768.png | S15 Voice coach | 768 | loaded | yes | one column, Record at its own width |
| 15-voice-1024.png | S15 Voice coach | 1024 | loaded | yes | one column (splits stack at 1100) |
| 15-voice-1440.png | S15 Voice coach | 1440 | loaded | yes | 7fr 5fr: prompt left, timer and Record right |
| 15-voice-1920.png | S15 Voice coach | 1920 | loaded | yes | as 1440 |
| 16-chat-320.png | S16 Chat | 320 | loaded | yes | thread title in mono cut with an ellipsis, New chat, YOU row on --t2, COACH row with the cleaned numbered reply, input and Send pinned in the chat tile above the tab bar |
| 16-chat-360.png | S16 Chat | 360 | loaded | yes | as 320 |
| 16-chat-390.png | S16 Chat | 390 | loaded | yes | as 320 |
| 16-chat-768.png | S16 Chat | 768 | loaded | yes | chat fills the view between header and tab bar |
| 16-chat-1024.png | S16 Chat | 1024 | loaded | yes | chat fills the view under the header, no tab bar |
| 16-chat-1440.png | S16 Chat | 1440 | loaded | yes | full-width rows, input pinned at the bottom of the view |
| 16-chat-1920.png | S16 Chat | 1920 | loaded | yes | as 1440 |
| 17-recipes-320.png | S17 Recipes | 320 | loaded | yes | input tile (textarea, LOSE / KEEP / GAIN strip, Make 3 recipes disabled until text), ingredients photo tile, Saved recipes table: the three titles, goal Lose |
| 17-recipes-360.png | S17 Recipes | 360 | loaded | yes | as 320 |
| 17-recipes-390.png | S17 Recipes | 390 | loaded | yes | as 320 |
| 17-recipes-768.png | S17 Recipes | 768 | loaded | yes | one column, saved titles on two lines |
| 17-recipes-1024.png | S17 Recipes | 1024 | loaded | yes | one column, no tab bar |
| 17-recipes-1440.png | S17 Recipes | 1440 | loaded | yes | input tile 7fr beside the photo tile 5fr, Saved recipes full width |
| 17-recipes-1920.png | S17 Recipes | 1920 | loaded | yes | as 1440 |
| 18-stats-320.png | S18 Stats | 320 | loaded | yes | score chart (one week of data: only the green last point on the quarter bands), key-values, completion 8%, XP 415, workouts and volume 3,020 LB, calories 520 per day, Scans table (520 kcal, 5 / 10); header primary hidden under 360 |
| 18-stats-360.png | S18 Stats | 360 | loaded | yes | as 320 with Start workout in the header |
| 18-stats-390.png | S18 Stats | 390 | loaded | yes | as 360 |
| 18-stats-768.png | S18 Stats | 768 | loaded | yes | one column, charts full width |
| 18-stats-1024.png | S18 Stats | 1024 | loaded | yes | score chart then key-values 2x2, bar charts two across |
| 18-stats-1440.png | S18 Stats | 1440 | loaded | yes | 7fr 5fr score chart and key-values, charts in 1fr 1fr rows, Scans table |
| 18-stats-1920.png | S18 Stats | 1920 | loaded | yes | as 1440 |
| 19-you-320.png | S19 You | 320 | loaded | yes | avatar initials S, name, @username, rank mark 01 green, key-values Streak / XP / Badges 6 of 24 / Friends 1, link tiles 01-06 (Admin for this admin), invite code tile with Copy link; no header primary (§11) |
| 19-you-360.png | S19 You | 360 | loaded | yes | as 320 |
| 19-you-390.png | S19 You | 390 | loaded | yes | as 320 |
| 19-you-768.png | S19 You | 768 | loaded | yes | one column, invite tile with Copy link on the right |
| 19-you-1024.png | S19 You | 1024 | loaded | yes | as 768 with the header nav |
| 19-you-1440.png | S19 You | 1440 | loaded | yes | 7fr 5fr: profile tile beside key-values, link tiles, invite tile |
| 19-you-1920.png | S19 You | 1920 | loaded | yes | as 1440 |
| 20-friends-320.png | S20 Friends | 320 | loaded | yes | Add tile (input, Add full width), This week: FRIENDS / TOP 100 strip, table # / Name / Rank / XP with the you-row green and YOU tag (under the name at 320); no pending requests so no Requests table |
| 20-friends-360.png | S20 Friends | 360 | loaded | yes | as 320, YOU tag beside the name |
| 20-friends-390.png | S20 Friends | 390 | loaded | yes | as 360 |
| 20-friends-768.png | S20 Friends | 768 | loaded | yes | input with Add beside it, board full width |
| 20-friends-1024.png | S20 Friends | 1024 | loaded | yes | as 768 with the nav |
| 20-friends-1440.png | S20 Friends | 1440 | loaded | yes | full-width board, fixed columns |
| 20-friends-1920.png | S20 Friends | 1920 | loaded | yes | as 1440 |
| 21-challenges-320.png | S21 Challenges | 320 | loaded | yes | top tile THIS WEEK / H2 / sentence / Primary New challenge, key-values Active 1, Waiting, Won, Lost, This week table Friend (quest under it) / You / Them / Ends Sun 27 Sep |
| 21-challenges-360.png | S21 Challenges | 360 | loaded | yes | as 320 |
| 21-challenges-390.png | S21 Challenges | 390 | loaded | yes | as 320 |
| 21-challenges-768.png | S21 Challenges | 768 | loaded | yes | Quest column shown, one column |
| 21-challenges-1024.png | S21 Challenges | 1024 | loaded | yes | as 768 with the nav |
| 21-challenges-1440.png | S21 Challenges | 1440 | loaded | yes | 7fr 5fr top row (key-values right), This week table full width |
| 21-challenges-1920.png | S21 Challenges | 1920 | loaded | yes | as 1440 |
| 22-settings-320.png | S22 Settings | 320 | loaded | yes | groups Profile, Reminders, Sound, Account as tiles; rows stacked (label over control) at 560 and under; goal choice tiles, KG / LB strip, time inputs, toggles, Turn on notifications, account buttons |
| 22-settings-360.png | S22 Settings | 360 | loaded | yes | as 320 |
| 22-settings-390.png | S22 Settings | 390 | loaded | yes | as 320 |
| 22-settings-768.png | S22 Settings | 768 | loaded | yes | label left, control right in each row; goals 2x2 |
| 22-settings-1024.png | S22 Settings | 1024 | loaded | yes | as 768 with the nav |
| 22-settings-1440.png | S22 Settings | 1440 | loaded | yes | groups two across (Profile beside Reminders, Sound beside Account) |
| 22-settings-1920.png | S22 Settings | 1920 | loaded | yes | as 1440 |
| 23-admin-320.png | S23 Admin | 320 | loaded | yes | facts 2x2 (Sign-ups, Scans today, Coach messages, Spark ONLINE green), key-values photo storage / photos / failed calls / median time, Sign-ups table with the email under the user, Invites tile with the Invite only toggle and New code, codes table; app header with no area marked |
| 23-admin-360.png | S23 Admin | 360 | loaded | yes | as 320 |
| 23-admin-390.png | S23 Admin | 390 | loaded | yes | as 320 |
| 23-admin-768.png | S23 Admin | 768 | loaded | yes | facts 2x2, key-values 1fr 1fr, Owner and Expires columns shown |
| 23-admin-1024.png | S23 Admin | 1024 | loaded | yes | facts row of 4, invite tile over the codes table |
| 23-admin-1440.png | S23 Admin | 1440 | loaded | yes | facts row of 4, key-values, Sign-ups, invite toggle tile beside the codes table |
| 23-admin-1920.png | S23 Admin | 1920 | loaded | yes | as 1440 |
| 24-terms-320.png | S24 Terms | 320 | loaded | yes | marketing header (Menu), one tile: H2, UPDATED 22 SEP 2026, numbered terms with bold leads, marketing footer © 2026 CONFIDENCE; header primary hidden under 360 |
| 24-terms-360.png | S24 Terms | 360 | loaded | yes | as 320 with Take the quiz; the wordmark's green square wraps under it as on the marketing page |
| 24-terms-390.png | S24 Terms | 390 | loaded | yes | as 360, square beside the wordmark |
| 24-terms-768.png | S24 Terms | 768 | loaded | yes | one tile, text at reading width |
| 24-terms-1024.png | S24 Terms | 1024 | loaded | yes | section nav in the header, footer in three groups |
| 24-terms-1440.png | S24 Terms | 1440 | loaded | yes | hero-padded tile, body max 40em |
| 24-terms-1920.png | S24 Terms | 1920 | loaded | yes | as 1440 |
| 25-not-found-320.png | S25 Not found | 320 | loaded | yes | wordmark only, hero tile: Display Not here., lede, Primary Go to today full width, marketing footer |
| 25-not-found-360.png | S25 Not found | 360 | loaded | yes | as 320 |
| 25-not-found-390.png | S25 Not found | 390 | loaded | yes | as 320 |
| 25-not-found-768.png | S25 Not found | 768 | loaded | yes | hero tile full width, button at its own width |
| 25-not-found-1024.png | S25 Not found | 1024 | loaded | yes | as 768 |
| 25-not-found-1440.png | S25 Not found | 1440 | loaded | yes | as 768, Display larger |
| 25-not-found-1920.png | S25 Not found | 1920 | loaded | yes | as 1440 |
| sheet-break-390.png | S11 Break sheet | 390 | sheet | yes | bottom sheet over the running timer: BREAK · +10 XP, Take a break, the sentence, two choice tiles; text left-aligned (fixed this phase) |
| sheet-break-1440.png | S11 Break sheet | 1440 | sheet | yes | right panel over the running timer, left-aligned, two choice tiles |
| sheet-finish-390.png | S08 Finish sheet | 390 | sheet | yes | bottom sheet: PUSH DAY, Finish workout, key-values Time / Volume / Sets / XP +40, Delete workout, Save workout |
| sheet-finish-1440.png | S08 Finish sheet | 1440 | sheet | yes | right panel, key-values 2x2, Delete workout and Save workout at the bottom |
| sheet-picker-390.png | S09 Exercise picker (sheet) | 390 | sheet | yes | bottom sheet: 200 EXERCISES, Add exercise, search, muscle and equipment chips wrapping, table Exercise / Muscle |
| sheet-picker-1440.png | S09 Exercise picker (sheet) | 1440 | sheet | yes | right panel, chips wrap, table Exercise / Muscle / Equipment |
| sheet-task-390.png | S05 Task sheet (sheet) | 390 | sheet | yes | bottom sheet: MORNING · 5 MIN · 20 XP, Close, H2, Why it matters, Edit / Skip today / Mark done pinned |
| sheet-task-1440.png | S05 Task sheet (sheet) | 1440 | sheet | yes | right panel 440 px under the header, actions pinned at the bottom |
| state-coach-coach-390.png | Coach | 390 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, under the Coach section head, header Scan (tab bar at the bottom) |
| state-coach-coach-1440.png | Coach | 1440 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, under the Coach section head, header Scan (header nav) |
| state-coach-empty-390.png | Coach | 390 | empty | yes | a new user's Coach: 0 of 10 counts, NO SCANS YET tile (tab bar at the bottom) |
| state-coach-empty-1440.png | Coach | 1440 | empty | yes | a new user's Coach: 0 of 10 counts, NO SCANS YET tile (header nav) |
| state-coach-error-390.png | Coach | 390 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, under the Coach section head, header Scan (tab bar at the bottom) |
| state-coach-error-1440.png | Coach | 1440 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, under the Coach section head, header Scan (header nav) |
| state-coach-limit-390.png | Coach | 390 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., under the Coach section head, header Scan (tab bar at the bottom) |
| state-coach-limit-1440.png | Coach | 1440 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., under the Coach section head, header Scan (header nav) |
| state-coach-loading-390.png | Coach | 390 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, under the Coach section head, header Scan (tab bar at the bottom) |
| state-coach-loading-1440.png | Coach | 1440 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, under the Coach section head, header Scan (header nav) |
| state-coach-offline-390.png | Coach | 390 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, under the Coach section head, header Scan (tab bar at the bottom) |
| state-coach-offline-1440.png | Coach | 1440 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, under the Coach section head, header Scan (header nav) |
| state-focus-coach-390.png | Focus | 390 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, in place of the Focus rows, header Start session (tab bar at the bottom) |
| state-focus-coach-1440.png | Focus | 1440 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, in place of the Focus rows, header Start session (header nav) |
| state-focus-empty-390.png | Focus | 390 | empty | yes | NO SESSIONS YET / Start your first session. / Secondary Start session (one Primary per view) (tab bar at the bottom) |
| state-focus-empty-1440.png | Focus | 1440 | empty | yes | NO SESSIONS YET / Start your first session. / Secondary Start session (one Primary per view) (header nav) |
| state-focus-error-390.png | Focus | 390 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, in place of the Focus rows, header Start session (tab bar at the bottom) |
| state-focus-error-1440.png | Focus | 1440 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, in place of the Focus rows, header Start session (header nav) |
| state-focus-limit-390.png | Focus | 390 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., in place of the Focus rows, header Start session (tab bar at the bottom) |
| state-focus-limit-1440.png | Focus | 1440 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., in place of the Focus rows, header Start session (header nav) |
| state-focus-loading-390.png | Focus | 390 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, in place of the Focus rows, header Start session (tab bar at the bottom) |
| state-focus-loading-1440.png | Focus | 1440 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, in place of the Focus rows, header Start session (header nav) |
| state-focus-offline-390.png | Focus | 390 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, in place of the Focus rows, header Start session (tab bar at the bottom) |
| state-focus-offline-1440.png | Focus | 1440 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, in place of the Focus rows, header Start session (header nav) |
| state-friends-coach-390.png | Friends | 390 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, under the Add tile (tab bar at the bottom) |
| state-friends-coach-1440.png | Friends | 1440 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, under the Add tile (header nav) |
| state-friends-empty-390.png | Friends | 390 | empty | yes | Add tile, FRIENDS / TOP 100, NO FRIENDS YET / Add your first friend. / Secondary Your invite code (tab bar at the bottom) |
| state-friends-empty-1440.png | Friends | 1440 | empty | yes | Add tile, FRIENDS / TOP 100, NO FRIENDS YET / Add your first friend. / Secondary Your invite code (header nav) |
| state-friends-error-390.png | Friends | 390 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, under the Add tile (tab bar at the bottom) |
| state-friends-error-1440.png | Friends | 1440 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, under the Add tile (header nav) |
| state-friends-limit-390.png | Friends | 390 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., under the Add tile (tab bar at the bottom) |
| state-friends-limit-1440.png | Friends | 1440 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., under the Add tile (header nav) |
| state-friends-loading-390.png | Friends | 390 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, under the Add tile (tab bar at the bottom) |
| state-friends-loading-1440.png | Friends | 1440 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, under the Add tile (header nav) |
| state-friends-offline-390.png | Friends | 390 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, under the Add tile (tab bar at the bottom) |
| state-friends-offline-1440.png | Friends | 1440 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, under the Add tile (header nav) |
| state-stats-coach-390.png | Stats | 390 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, under the Stats section head (tab bar at the bottom) |
| state-stats-coach-1440.png | Stats | 1440 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, under the Stats section head (header nav) |
| state-stats-empty-390.png | Stats | 390 | empty | yes | NOTHING TO CHART YET, Secondary Go to today (tab bar at the bottom) |
| state-stats-empty-1440.png | Stats | 1440 | empty | yes | NOTHING TO CHART YET, Secondary Go to today (header nav) |
| state-stats-error-390.png | Stats | 390 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, under the Stats section head (tab bar at the bottom) |
| state-stats-error-1440.png | Stats | 1440 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, under the Stats section head (header nav) |
| state-stats-limit-390.png | Stats | 390 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., under the Stats section head (tab bar at the bottom) |
| state-stats-limit-1440.png | Stats | 1440 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., under the Stats section head (header nav) |
| state-stats-loading-390.png | Stats | 390 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, under the Stats section head (tab bar at the bottom) |
| state-stats-loading-1440.png | Stats | 1440 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, under the Stats section head (header nav) |
| state-stats-offline-390.png | Stats | 390 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, under the Stats section head (tab bar at the bottom) |
| state-stats-offline-1440.png | Stats | 1440 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, under the Stats section head (header nav) |
| state-today-coach-390.png | Today | 390 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, in place of Today's rows, header Start workout (tab bar at the bottom) |
| state-today-coach-1440.png | Today | 1440 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, in place of Today's rows, header Start workout (header nav) |
| state-today-empty-390.png | Today | 390 | empty | yes | a new user's Today: no score (bar placeholder, pillars as dashes), NO TASKS YET, 0 of 0 done, week bars, 0 goals, XP line; no focus line (null) (tab bar at the bottom) |
| state-today-empty-1440.png | Today | 1440 | empty | yes | a new user's Today: no score (bar placeholder, pillars as dashes), NO TASKS YET, 0 of 0 done, week bars, 0 goals, XP line; no focus line (null) (header nav) |
| state-today-error-390.png | Today | 390 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, in place of Today's rows, header Start workout (tab bar at the bottom) |
| state-today-error-1440.png | Today | 1440 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, in place of Today's rows, header Start workout (header nav) |
| state-today-limit-390.png | Today | 390 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., in place of Today's rows, header Start workout (tab bar at the bottom) |
| state-today-limit-1440.png | Today | 1440 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., in place of Today's rows, header Start workout (header nav) |
| state-today-loading-390.png | Today | 390 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, in place of Today's rows, header Start workout (tab bar at the bottom) |
| state-today-loading-1440.png | Today | 1440 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, in place of Today's rows, header Start workout (header nav) |
| state-today-offline-390.png | Today | 390 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, in place of Today's rows, header Start workout (tab bar at the bottom) |
| state-today-offline-1440.png | Today | 1440 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, in place of Today's rows, header Start workout (header nav) |
| state-train-coach-390.png | Train | 390 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, in place of the Train rows, header Start a workout (tab bar at the bottom) |
| state-train-coach-1440.png | Train | 1440 | coach | yes | COACH OFFLINE tile, The coach is resting. Everything else works., Try again, in place of the Train rows, header Start a workout (header nav) |
| state-train-empty-390.png | Train | 390 | empty | yes | NO WORKOUTS YET / Log your first set. / Secondary Start a workout (one Primary per view) (tab bar at the bottom) |
| state-train-empty-1440.png | Train | 1440 | empty | yes | NO WORKOUTS YET / Log your first set. / Secondary Start a workout (one Primary per view) (header nav) |
| state-train-error-390.png | Train | 390 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, in place of the Train rows, header Start a workout (tab bar at the bottom) |
| state-train-error-1440.png | Train | 1440 | error | yes | DID NOT LOAD tile, the sentence, Secondary Try again, in place of the Train rows, header Start a workout (header nav) |
| state-train-limit-390.png | Train | 390 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., in place of the Train rows, header Start a workout (tab bar at the bottom) |
| state-train-limit-1440.png | Train | 1440 | limit | yes | DAILY LIMIT tile, 10 of 10, Scans reset at midnight., in place of the Train rows, header Start a workout (header nav) |
| state-train-loading-390.png | Train | 390 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, in place of the Train rows, header Start a workout (tab bar at the bottom) |
| state-train-loading-1440.png | Train | 1440 | loading | yes | Loading tile: --t2 blocks where the data goes, no spinner, in place of the Train rows, header Start a workout (header nav) |
| state-train-offline-390.png | Train | 390 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, in place of the Train rows, header Start a workout (tab bar at the bottom) |
| state-train-offline-1440.png | Train | 1440 | offline | yes | OFFLINE tile, Connect to the internet to load this., Try again, in place of the Train rows, header Start a workout (header nav) |
