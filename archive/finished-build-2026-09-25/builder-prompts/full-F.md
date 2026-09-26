You are the builder for Phase F of the confidence app full build.
Repo: ~/ethan/critique-clone/app (front end in app/web). Read PROGRESS.md first
(~/ethan/critique-clone/app/PROGRESS.md), then read fully:
  ~/ethan/critique-clone/FULL-BUILD-SPEC.md, BACKEND-REST-SPEC.md, FRONTEND-DESIGN-SPEC.md,
  looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html, app/API.md, app/README.md, WEBSITE-PREFERENCES.md,
  CHECK-REVIEW.md, ASTRA-REVIEW.md.

Secrets rule: keys live only in ~/ethan/secrets (one file per key). Read them at the
moment of use (e.g. CLOUDFLARE_API_TOKEN=$(cat ~/ethan/secrets/cloudflare-api-token)); never
print, log, commit or echo a key.

=== The file table (FULL-BUILD-SPEC top) ===
| File (all under ~/ethan/critique-clone) | Owns |
|---|---|
| `FRONTEND-DESIGN-SPEC.md` (808 lines) + `looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html` (identical to live /1) | Every pixel: tokens, components, screens, checks. The look file wins over the spec. |
| `BACKEND-SPEC.md` + `app/API.md` (generated, 134 routes) + `app/README.md` | Every route and its exact shape. API.md wins over BACKEND-SPEC.md. |
| `BACKEND-REST-SPEC.md` v2.1 | The backend work still to do (Phase A) and the by-hand items in Phase G. |
| `WEBSITE-PREFERENCES.md` | Ethan's likes, dislikes, the looks-AI list, the watermark list. |
| `RESEARCH.md` | The 47-feature table; its "Ours" column is the parity checklist (§4 Phase G). |

Precedence: look file → FRONTEND-DESIGN-SPEC.md, EXCEPT the amendments
in §8 of this file, which override the design spec for the items listed
→ API.md → BACKEND-REST-SPEC.md → this file → BACKEND-SPEC.md.

=== Your phase (FULL-BUILD-SPEC §4) ===
Phase F — You, Friends, Challenges, Settings, Admin, push, sounds (4–5 h)
  10.19–10.23 with §8.9, §8.10, §1.9–1.11.
  Check: two test accounts befriend by username (request → accept) and
  by code (instant), both appear on the leaderboard; a challenge is sent
  and accepted and its Ends cell shows this week's Sunday (`week_start`
  + 6, like "Sun 27 Sep"); avatar upload shows; export downloads JSON;
  delete with typed DELETE removes the user; push: the app's own
  subscribe function is called with a subscription whose endpoint is
  `/api/test/push-sink/<id>` on the test Worker (keys made as in
  `test/push-client.ts`; headless Chromium cannot reach a real push
  service), the row lands in `push_subscriptions`, Settings' "Turn on
  notifications" button path is exercised with `PushManager` present,
  and `GET /api/test/push-sink/<id>` shows the push from `POST
  /api/push/test`; `/admin` opens for an admin session and shows the 404
  screen to a normal one (the API answers 403); the two reminder toggles
  persist.


=== FULL-BUILD-SPEC §1 ===
## 1. Decisions for the join (fixed)
1. One Worker serves everything. Workers Static Assets on both Workers:
   the live Worker serves `app/web/dist` (live build), the test Worker
   serves `app/web/dist-test` (test build, `VITE_DEV_ROUTES=1`). `npm run
   deploy` runs `build:web` then `wrangler deploy`; `npm run deploy:test`
   runs `build:web:test` then `wrangler deploy --env test`, so a deploy
   always ships the build made for its own Worker. `/api`, `/api/*` and
   `/status` run the Worker first; every other path is an asset with
   single-page-app fallback (BACKEND-REST-SPEC R5). Free plan. Asset
   requests are free. Production builds have `sourcemap: false`.
2. Stack: exactly FRONTEND-DESIGN-SPEC §13: Vite + TypeScript + Preact,
   `tokens.css`, one file per component and per screen, no UI library,
   no icon font, fonts from `/fonts`. Router: one History-API file, no
   library. Wrangler pinned `^4.136.0`.
3. Data layer: each screen calls one function in `src/data/<screen>.ts`
   with two implementations behind one switch: `live` (via `src/api.ts`)
   and `mock` (`src/mock.ts`). Switches: `?mock=1` (kept in
   sessionStorage) and `?state=loading|empty|error|limit|offline|coach`
   (§8.6). Screens are built on mock first and flipped to live in the
   same phase.
4. Auth and errors in the browser (`src/api.ts`): `credentials:
   'include'`, the `sid` cookie only, no token stored. Only `/app*` and
   `/admin` screens call session routes, plus two checks on `/` (the
   `?signed_in=1` handler and the `?invite=` check, §1.5) and
   `/start/account`'s "am I signed in" check; for those three a 401 only
   means "not signed in" and never redirects. Marketing, quiz, sign-in,
   legal and 404 make no other session call. Mapping:
   * 401 → save the current path as `return_to` (sessionStorage), go to
     `/signin`.
   * 403 `age_required` → `/age` (§8.1).
   * 403 `invite_required` → the invite-code step of `/start`.
   * 429 `rate_limited` → note line "Slow down. Try again in N seconds."
     (N from `retry_after_seconds`); the action re-enables after N.
   * 429 `limit_reached` → the Limit tile: Stat small "<limit> of
     <limit>" and the sentence for the error's `metric` (§8.19).
   * 429 `busy` → retry automatically after `retry_after_seconds` (10),
     up to 3 times, button reads "WAITING"; then the Coach-offline tile.
   * 503 `coach_offline` / `coach_bad_output` → retry once after 5 s,
     then the Coach-offline tile with "Try again".
   * 400 `wrong_photo` / `unsafe_photo` / `bad_photo`, 413
     `photo_too_large`, 409 `photo_limit` → the Error tile with the
     per-tool sentence (§8.4) for `wrong_photo`, else the server's
     `message`.
   * 400 `validation_failed` with `fields` → under each matching input,
     the error line "Check: <message>" (6.18).
   * Any other 4xx from an action, and 503 `email_failed` → the note
     line (6.23) shows
     the server's `error.message` after `clean()`. (Server messages are
     plain sentences already, e.g. "That username is taken.")
   * 403 `forbidden` while loading a screen (e.g. `/admin` for a normal
     user) → the 404 screen (10.25); from an action (e.g. a friend
     request to someone who blocked you) → the note line rule above.
   * 404 `not_found` while loading a data view, and 500 → the Error tile.
   * network failure → the Offline tile (§8.6).
5. Onboarding and the shell:
   * Quiz answers live in `localStorage.pending_quiz` while the quiz runs.
   * `/start/account` sends `POST /api/auth/magic-link { email,
     invite_code?, quiz_answers }` (BACKEND-REST-SPEC R8) so the answers
     travel with the link to whatever device opens it. The program is
     inside the answers (step 20, `program`); there is no separate field.
     The 18+ tick is recorded locally as `localStorage.age_ticked = "1"`.
   * Landing on `/?signed_in=1`: call `GET /api/auth/me`. If
     `onboarding.has_score` → `return_to` if it is a same-origin path,
     else `/app`. Else, if `onboarding.has_answers` or `pending_quiz`
     exists locally, run "save the plan": (1) if `age_confirmed` is false:
     `POST /api/auth/confirm-age` when `age_ticked` is set, otherwise show
     `/age` first and continue from there; (2) `PATCH /api/profile {
     timezone, units }` with the browser's IANA zone and the quiz's
     unit (§1.15), before the plan so its dates are right; (3) if the
     server has no answers but `pending_quiz` exists, `PUT /api/quiz/answers` with it; (4) `POST
     /api/quiz/complete` (it can take 20–40 s: the button reads "SAVING",
     the page shows the Loading tile); (5) if `profile.username` is null,
     `PATCH /api/profile { username }` made from the quiz `name` (else
     "member"): lowercase, only `[a-z0-9_]`, cut to 12, then "_" and 4
     random digits; on 409 `username_taken` try again, up to 3 times;
     (6) → `/app`. Neither answers nor `pending_quiz` → `/start`. Then
     clear `pending_quiz` and `age_ticked`.
   * A user who is already signed in and reaches `/start/account`: the
     same tile without the email field (H2 "Save your plan", the 18+
     checkbox, Primary "Save my plan"), which runs "save the plan" above
     directly, with no email sent.
   * `/?invite=<CODE>`: store it as `localStorage.pending_invite`, keep
     showing the marketing page. `/start`'s invite step is prefilled with
     it and `magic-link` carries it as `invite_code`. If the visitor is
     signed in (`GET /api/auth/me` 200 when `pending_invite` is set),
     `POST /api/invite/redeem { code }` and show the note line "You and
     <username> are friends." Then clear `pending_invite`.
   * Anywhere a username is shown and it is null, print "—".
   * `/?signed_in=0&error=<code>` → `/signin` with the note line
     "That link has expired. Send a new one." (or the code's sentence).
6. Photos: only when the user picked one. Client resizes to max 1024 px
   JPEG q75 (≈100–300 KB; server cap 400 KB) before upload as base64.
   The "Save to my progress" toggle sits BEFORE the Scan button (§8.3),
   because the backend keeps a photo only when the scan request carries
   `save: true`. Saved photos load from the routes in API.md. No R2.
   Avatars are different: centre-cropped to 256 × 256, JPEG q80 (about
   20–40 KB; server cap 200 KB, R10).
7. Voice: the transcript comes from the browser's `SpeechRecognition` or
   `webkitSpeechRecognition`. The screen says: "Your voice is turned into
   text by your browser. No audio reaches our server." The textarea
   fallback "Type what you said" appears when the API is missing, the
   mic is denied, recognition errors, or the browser is offline; the
   60 s timer applies either way. Duration is measured in the browser.
8. Chat streaming: `fetch` POST, check `status === 200` and content type
   `text/event-stream` (else read the JSON error and map it), read the
   body with `TextDecoder(..., { stream: true })`, buffer, split on
   `\n\n`, parse `event:` and `data:` lines, JSON-parse each data.
   Events (src/lib/llm.ts): `delta { text }`, `done { content,
   message_id, user_message_id, thread_id }`, `error { code, message }`.
   An `AbortController` cancels on navigation; a partial answer stays on
   screen with the note "Stopped."
9. PWA and offline: `manifest.webmanifest` with `start_url: "/app"`,
   `scope: "/"`; a service worker generated at build time from Vite's
   manifest that precaches the shell, every hashed JS/CSS file and
   `/fonts`. The service worker never answers anything under `/api` or
   `/status`, navigations included (the sign-in link
   `/api/auth/verify?token=` is a navigation and must reach the Worker);
   its navigation fallback to the shell covers only other paths.
   Offline: pages load, data views show the Offline tile (§8.6). No
   cached data, no write queue.
   Push: only offered where it can work: in a standalone home-screen app
   (iOS) or a browser with `PushManager`; otherwise Settings shows the
   sentence "Add this site to your home screen first, then turn on
   notifications here." Subscribe runs inside the tap handler. The
   service worker shows the notification (`showNotification`) and
   `notificationclick` opens the notification's `path`.
10. Sounds: one shared `AudioContext` resumed on the first user tap; two
    Web Audio tones (task done, level up); silent when `profile.muted`.
11. Viewport: `--vh` = `100dvh` with a `100vh` fallback; safe-area
    padding on the header, bottom bar and pinned action rows; every
    pinned action row is checked at 390 px with the keyboard open.
12. Admin `/admin` uses the admin's own session (`is_admin`). Making
    Ethan admin is a Phase G by-hand step (BACKEND-REST-SPEC R14).
13. Displayed model text is passed through `clean()` in `src/text.ts`:
    a dash between two digits becomes "-" ("19–25%" → "19-25%"); other
    em and en dashes become ", " (or ". " between sentences), "!"
    becomes ".", double spaces collapse, and the looks-AI word list is
    checked in the Phase G audit against recorded fixtures.
14. No new colours, fonts, components or copy outside the design spec
    and §8. A builder that needs one stops; the manager edits the owning
    spec first.
15. Units: the backend stores kg (and cm) only. `profile.units` decides
    display: `metric` shows KG, `imperial` shows LB (1 lb = 0.45359237
    kg). Inputs take the user's unit and the client converts to kg before
    sending; displayed weights round to 0.5 LB or 0.1 KG, volumes to
    whole numbers. Labels and table headers read KG or LB to match.
    Height is always cm on the wire. Before an account exists (the
    quiz) the unit is `imperial` when `navigator.language` is `en-US`,
    else `metric`; "save the plan" step (2) sends it:
    `PATCH /api/profile { timezone, units }`.

---------------------------------------------------------------------------

=== FULL-BUILD-SPEC §5 ===
## 5. Rules for the manager and every builder
- Manager: one builder at a time. Never accept a builder's word: run the
  suite, open the pages in headless Chromium, look at the screenshots,
  read the git log. A phase passes only when its Check line passed in
  the manager's own run. The run is autonomous: after a green phase the
  manager writes a three-line plain-words report into PROGRESS.md and
  starts the next phase without waiting. It stops for Ethan only on:
  money or a card, a missing key, a phase still red after three fix
  rounds, a spec change request, error 1102, or the end of Phase
  G-manager (which needs Ethan for G-Ethan).
- Builder prompts carry verbatim: the file table at the top of this
  file, the phase text, §1, §5, §8, "read PROGRESS.md first", the repo
  path, the secrets rule, and "end with what you verified by running and
  what you could not".
- Free plan only. Never a card, never a paid API. Never touch the 120b
  and 20b units. Never store a photo the user did not send. Never print
  a key. Never write the Mac user's name anywhere. No Google Fonts, no
  analytics, no third-party script, no external request from the pages.
- One commit per phase: "Phase X: <name>" + the Co-Authored-By line.
- The suite stays green after every phase; live `/status` carries the
  phase line.
- Token, component, route-shape or copy changes: the builder stops, the
  manager decides and edits the owning spec first.

---------------------------------------------------------------------------

=== FULL-BUILD-SPEC §8 ===
## 8. Design-spec amendments (override FRONTEND-DESIGN-SPEC.md for these items only)
8.1 New screen `/age` (component 6.18 + 6.6): one tile, H2 "One thing
    first", sentence "This app is for adults.", checkbox "I am 18 or
    older.", Primary "Continue" (disabled until ticked). Shown when a
    route answers `age_required`.
8.2 Task sheet (10.5): no "How" steps table (the backend has no steps).
    Content is the mono label, the H2, "Why it matters" with the task's
    `why`, and for journal tasks the textarea. Edit mode: title, slot,
    XP (10–50 in steps of 5), minutes. Recurrence is set only when
    creating a task ("Add a task" opens the same sheet in edit mode with
    the repeat choice): Every day → `daily`, Weekdays → `weekdays`, Once
    → `none`. Deleting a recurring task asks "This one" or "Every time"
    (`scope=one|series`).
8.3 Scans (6.26, 10.14): the "Save to my progress" toggle sits in the
    input tile above the Scan button, default off. After the result, the
    action row shows "Share as image" and "Delete"; a mono line says
    "Photo kept" or "Photo not kept".
8.4 Result layouts per tool, using only returned fields:
    Physique: left tile Score number `overall` "/ 10" + `body_fat_range`
    as Stat small; right tile "Strengths" table; below "Priorities"
    table and a "4-week focus" paragraph tile. Refusal: "That photo does
    not look like a person. Try a clear full-body photo."
    Food: Score number `calories` "kcal", macro split bar, items table,
    tip line, Primary "Log this meal". Refusal: "That photo does not look
    like food."
    Posture: left tile Stat "N issues", right tile issues table (Issue |
    Severity Low/Medium/High | Likely cause, where Likely cause is
    `likely_causes` joined with ", "; `mild`→Low, `moderate`→Medium,
    `marked`→High), below exercises table (Exercise | Reps, from
    `reps_or_time`) and the daily habit line. Refusal: "That photo does not look like a side
    view of a person."
    Outfit: Score `score` "/ 10", sub-scores Fit / Colour / Proportion /
    Footwear as pillar bars (a null footwear row reads "—"), "Change"
    table (3), "Keep" line. Refusal: "That photo does not look like an
    outfit."
    All: footer "NOT MEDICAL ADVICE. AI GUESS."
8.5 Focus live (10.11): "Take a break" ENDS the session as a break
    (`POST .../breaks`, +10 XP) after the chosen exercise; the tile then
    shows a 15:00 countdown labelled "BREAK" and a Primary "Start a new
    session" when it reaches zero. Heartbeats: `{ visible }` describes
    the time SINCE THE PREVIOUS heartbeat (that is how the server counts
    it: it adds up to 60 s per beat when the flag is true, and at finish
    adds the tail only if the last beat said true). So: every 30 s while
    visible send `true`; on `visibilitychange` to hidden send `true`
    (the time before it was visible) and stop the 30 s timer; on
    `visibilitychange` back to visible send `false` (the time before it
    was hidden) and restart the 30 s timer. Time the tab is hidden or the
    device asleep therefore counts as not visible (the server's 90 % rule
    decides). When the timer reaches 00:00 the client calls `finish`.
8.6 State tiles (6.24) are six: Loading, Empty, Error, Limit reached,
    Coach offline, and Offline (mono label "OFFLINE", sentence "Connect
    to the internet to load this.", Secondary "Try again"). The
    `?state=` switch accepts `offline` and `coach`.
8.7 Recipes (10.17): goal strip LOSE / KEEP / GAIN maps to `cut /
    maintain / bulk`. One Secondary "Save these" under the three tiles
    (one recipe id holds all three).
8.8 Stats (10.18): XP total from `/api/xp`; weekly volume from
    `/api/workouts/stats.weekly_volume`; the calories chart has no target
    band (no target exists). The Scans table's Score column prints
    `score` "/ 10" when present, else `calories` "kcal" for food, else
    "—".
8.9 Friends (10.20): the Add field: if the text matches an invite code
    (`^[A-Z0-9-]{6,12}$` after uppercasing) and no user has that
    username, `POST /api/invite/redeem` (instant friend, note "You and
    Sam are friends."); otherwise `POST /api/friends/request` (note
    "Request sent."). "No user has that username" = try the request
    first when the text is also a valid username (`^[a-z0-9_]{3,20}$`
    after lowercasing); on 404 and a code-shaped text, redeem it. The
    TOP 100 list has no ids or `me` flag; the you-row is the row whose
    username equals mine.
8.10 Challenges (10.21): the sheet says "Until Sunday", the table column
     is "Ends" with the week's Sunday date.
8.11 Viewport: `--vh: 100dvh` with `100vh` fallback (§1.11).
8.12 Badge filters (10.6): All, Fitness, Social, Appearance (the
     backend's categories).
8.13 Coach (10.13): the second section is "Recent scans".
8.14 Legal (10.24): the date shown is the route's `updated`, as "UPDATED
     22 SEP 2026". The body is the route's `markdown`, rendered by a small
     renderer in `src/lib/md.ts` (headings, paragraphs, numbered and
     bulleted lists, `**bold**`; no library, no raw HTML). Its first
     `# ` heading and the "**Updated …**" line are dropped (the tile
     already shows the title and date); `## ` renders as the H3 style.
8.15 Pillars (6.10): always in the order Fitness, Mindset, Social,
     Looks; the highest gets the green fill (ties: the first).
8.16 Offline note line (10.25): "OFFLINE. SHOWING WHAT LOADED LAST."
     appears only on a screen that already has data; a screen that
     could not load shows the Offline tile (8.6).
8.17 Usernames that are null print as "—" (leaderboards, friends,
     challenges, You). New users get one automatically (§1.5).
8.18 Live workout sets (10.8) by the exercise's `kind` from `GET
     /api/exercises`: `reps` → Set | KG (or LB) | Reps | Done, with no
     weight column when `bodyweight` is true; `time` and `distance` →
     Set | Sec | Done, sent as `{ reps: 0, seconds }` (the API has no
     distance field). Previous best from `stats.bests` in mono muted,
     "Best 70 kg × 8" (or "Best 20 reps", or "—").
8.19 Limit tile (6.24) sentence by the 429's `metric`: `scan` "Scans
     reset at midnight.", `chat` "Messages reset at midnight.", `voice`
     "Voice sessions reset at midnight.", `recipe` "Recipes reset at
     midnight.", `plan_regen` "Plan changes reset at midnight." The
     Stat small reads "<limit> of <limit>". `POST /api/push/test`'s own
     429 is a note line with its message, not the tile.
8.20 The searches of design spec §14.3–14.4, exactly: in every CSS file
     and every `style` string in `web/src` and `web/dist`, zero matches
     for `border` except `border-radius`, `border-collapse`,
     `border-spacing`, `box-sizing: border-box` and `border: 0` /
     `border:0`; zero `box-shadow`, `gradient`, `backdrop-filter`,
     `text-shadow`; `outline` only inside `:focus-visible`; no `<hr` in
     markup (the `.hr` header class from the look file is allowed).
     Hex colours: only the §3 values plus `#000`, `#fff` (primary hover,
     from the look file) and their `%23`-encoded forms in the favicon.
8.21 Voice (10.15): the left tile's mono label is the prompt's
     `category` and `seconds`, like "STORY · 45 S" (the route returns no
     prompt number). The timer counts up to 01:00 and stops recording
     there.
8.22 Result screen (10.2) facts row, all from the answers: "66" day
     program (the chosen program's days), `minutes_per_day` "min a day",
     `gym_days` "workouts a week", "$0" "no card, no trial".
8.23 Streak calendar (6.31 on `/app/ranks`): active day (`active`)
     `--text` fill with a black number; frozen day (`frozen`) `--muted`
     fill with a black number; today green; no activity `--t2`; future
     `--t1`. Under it a mono label line: an 8x8 `--text` square
     "ACTIVE", an 8x8 `--muted` square "FROZEN". Each day's
     `aria-label` says "Wed 23 Sep, active" / "frozen" / "no activity".
8.24 Task sheet edit mode (10.5): two Quiet buttons "Move up" and "Move
     down" (disabled at the ends of the slot) that send `PUT
     /api/tasks/reorder { date, slot, ids }` with the new order.
8.25 Quiz step 1 (`age_18`): answering No shows 8.1's sentence "This
     app is for adults." in the tile and Next stays disabled.
8.26 Train (10.7): "History" week bars are this week's 7 days, each
     day's `volume_kg` from `GET /api/workouts/calendar` (two months when
     the week crosses one). "Volume by muscle" shows the 6 muscles with
     the most `sets` in `stats.by_muscle`, bar = sets, value = sets.
8.27 Focus "Setup" rows (10.10): Notifications on = Done when this
     browser has a push subscription (`pushManager.getSubscription()`),
     else Open and the row opens Settings; Daily goal set = Done, shows
     "<daily_goal> a day", the row opens a sheet with the number stepper;
     Session length chosen = Done, shows "<default_length> min", the row
     opens a sheet with the 25 / 50 / 90 strip. Both sheets save with
     `PATCH /api/focus/settings`.
8.28 Admin (10.23): the Spark Stat reads ONLINE (green) only when both
     `text_model` and `vision_model` are "online", else OFFLINE.
8.29 Today quests section sub-line (10.4): "<n> goals. 150 XP each."
     with n = the number of this week's quests.
8.30 Today (10.4) quests and plan controls (parity rows 12 and 16;
     manager decision, 23 Sep, during Phase C):
     * Under the quests table, a Quiet "Add a quest" (hidden when 6 are
       active) opens a sheet (6.20): mono label "THIS WEEK · 150 XP",
       H2 "Add a quest", title input ("Quest"), metric as choice tiles
       (Conversations, Workouts, Evening reviews, Focus sessions, Scans,
       Tasks, Breathing → the API's `metric` values), target as the
       number stepper (1–100, default 3), Primary "Add quest" →
       `POST /api/quests { custom_title, metric, target }`.
     * Tapping a quest row opens a sheet with the quest title as H2,
       its progress line, and a Secondary "Remove this quest" with the
       confirm pattern (Cancel / Remove) → `DELETE /api/quests/:key`.
     * In the top-left tile, next to the Quiet "Stats" and "Ranks", a
       Quiet "New plan" opens a sheet: H2 "Plan this week again", a
       textarea labelled "What happened this week" (prefilled from the
       plan's note; saved with `PUT /api/plan/note`), and Primary "Make
       a new plan" → `POST /api/plan/generate { note }` (busy label
       "PLANNING"; a 429 `limit_reached` shows the Limit tile sentence
       "Plan changes reset at midnight." in the sheet). One a day.
8.31 Builder copy and small layout choices (manager decision, 23 Sep,
     at the Phase D check). The copy lines and choices listed in
     PROGRESS.md under Phase D "Copy I added" and "Deviations and
     choices" (routine editor sheet, "Start a workout" picks the next
     routine, picker filters in the browser, breathing rounds) are
     accepted as spec. From Phase E on, a builder MAY add plain copy
     for empty states, labels, confirms and notes, and may compose an
     unlisted sheet from existing components, WITHOUT stopping, provided
     every line is listed under "Copy I added" in its PROGRESS record,
     follows design spec §8 (no "!", no em dash, no banned word) and
     passes the looks-AI list. Tokens, new components, route shapes and
     copy that the specs already fix still need a stop.

=== Manager's notes for this phase ===
- Phases A, B, C, D, E are GREEN (manager-checked). Build on them; do not
  rework earlier screens except to wire links that now have somewhere real
  to go (You, Friends, Challenges, Settings, Admin; Focus's "Notifications
  on" Setup row → Settings).
- Mock first (?mock=1, every ?state= on You, Friends, Challenges, Settings,
  Admin), then live, in this phase.
- Two test accounts: make them through the real front end (quiz → link, as
  web/e2e/flow.ts and magic.ts do). Befriend by username (request → accept
  in the second browser) and by invite code (instant, second pair or after
  removing the friendship), both show on the friends leaderboard.
- Challenge: sent from user 1, accepted by user 2; the Ends cell must equal
  the challenge's week_start + 6 formatted like "Sun 27 Sep" (compute it in
  the test from the API answer, never hard-code a date).
- Admin in the test: make the test user admin with
  POST /api/admin/users/:id/admin and Bearer = the TEST Worker admin token
  from ~/ethan/secrets/test-admin-token (read in the Playwright runner
  only, never in page code or the bundle, never printed). /admin opens for
  that session; a normal user's /admin shows the 404 screen and the API
  answers 403. Never use the live admin token in a test.
- Push (FULL-BUILD §4 Phase F, CHECK-REVIEW 16): the app's own subscribe
  function must be exercised with a subscription whose endpoint is
  /api/test/push-sink/<id> on the test Worker and keys made as in
  app/test/push-client.ts (headless Chromium cannot reach a real push
  service; stub PushManager.subscribe in an init script so it returns
  that subscription, and let the rest of the app's code run unchanged).
  The row must land in push_subscriptions (check through the API or
  wrangler d1 on the TEST database only), the Settings "Turn on
  notifications" button path runs with PushManager present, and
  GET /api/test/push-sink/<id> shows the push after POST /api/push/test.
  Decrypt it with decryptPush and check path "/app". Also check the
  sentence "Add this site to your home screen first, then turn on
  notifications here." when PushManager is missing.
- Avatar: upload shows (256 × 256 centre crop, JPEG q80, §1.6); export
  downloads JSON (check the file parses and contains the user); delete
  with typed DELETE removes the user (the API then 401s that session).
- The two reminder toggles persist (reload, and GET /api/profile).
- Sounds (§1.10): one shared AudioContext resumed on the first tap, two
  Web Audio tones (task done, level up), silent when profile.muted. A unit
  test or an e2e check that muting stops the tone call is enough.
- Every e2e user deleted at the end; the test D1 has 0 of them afterwards.
- Put the Phase F check in web/e2e/phase-f.spec.ts (in npm run e2e) and
  screenshots in web/shots/phase-f/ (every Phase F screen at all 7 widths,
  the six ?state= of Friends at 390 and 1440, the challenge sheet and the
  delete-account confirm at 390 and 1440). Look at every screenshot.
- Watch for error 1102; stop and report if seen. check-style 0 hits, npm
  test green, tsc clean, no .map in dist or dist-test.
- The API suite must stay green: run it with --phase F after the last
  deploy. Wait 75 s after the suite before an e2e run (sign-in rate limit
  10/min per IP).
- Parked for Phase G (do not fix now unless you are in those files): phone
  bottom bar covers the bottom of the running breathing block; the empty
  Train tile adds a second Primary.

Deploy the test Worker with npm run deploy:test and the live Worker with npm run deploy
(both from app/). Run the API suite with --phase F until green. Write your record into
PROGRESS.md under a '## Phase F: ...' heading in the same style as Phase D (What was built,
Verified, Deviations and choices, Copy I added, Not verified). Commit once as
'Phase F: <name>' with the line 'Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>'.
Do not set the phase table row to GREEN; the manager does that.

End your report with what you verified by running and what you could not.
