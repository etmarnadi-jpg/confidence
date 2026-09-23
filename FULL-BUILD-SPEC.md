# Full build spec — finish the front end, finish the backend, plug them in

Version 2.1, 22 September 2026 (evening, Pacific), by Fable 5.1, after
Astra's review (ASTRA-REVIEW.md → ASTRA-REVIEW-RESPONSE.md). To be checked
once more by an Opus check session (CHECK-PROMPT.md) before execution.

This is the spec an Opus manager session executes on the DGX Spark by
spawning one `builder` subagent per phase and verifying each phase itself.
Models: manager and builders are Opus 5.5 at high effort if `/model`
offers it, otherwise Opus 5 at high effort. The manager edits
`~/ethan/.claude/agents/builder.md`'s model line to match before Phase A.

It joins three things that exist and own their own areas:

| File (all under ~/ethan/critique-clone) | Owns |
|---|---|
| `FRONTEND-DESIGN-SPEC.md` (808 lines) + `looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html` (identical to live /1) | Every pixel: tokens, components, screens, checks. The look file wins over the spec. |
| `BACKEND-SPEC.md` + `app/API.md` (generated, 134 routes) + `app/README.md` | Every route and its exact shape. API.md wins over BACKEND-SPEC.md. |
| `BACKEND-REST-SPEC.md` v2 | The backend work still to do (Phase A) and the by-hand items in Phase G. |
| `WEBSITE-PREFERENCES.md` | Ethan's likes, dislikes, the looks-AI list, the watermark list. |
| `RESEARCH.md` | The 47-feature table; its "Ours" column is the parity checklist (§4 Phase G). |

Precedence: look file → FRONTEND-DESIGN-SPEC.md, EXCEPT the amendments
in §8 of this file, which override the design spec for the items listed
→ API.md → BACKEND-REST-SPEC.md → this file → BACKEND-SPEC.md.

---------------------------------------------------------------------------
## 0. Where things are right now (verified 22 Sep 2026)
- Backend: COMPLETE. Live https://confidence.etmarnadi.workers.dev, test
  https://confidence-test.etmarnadi.workers.dev. 134 routes, 647 checks
  green three runs in a row. Photos in D1 (R2 is off: it wanted a card).
  Models: text gpt-oss-20b, vision Qwen3-VL-8B, through a gateway and a
  Cloudflare quick tunnel. `/api/health` shows both online.
- Front end: NOTHING built. Only the look file and the design spec exist.
- Repo `~/ethan/critique-clone/app` (git, local only). Front end goes in
  `app/web/`; the Worker serves its build output (Phase A adds the binding).
- Keys in `~/ethan/secrets/`: cloudflare-api-token, resend-api-key,
  llm-api-key, session-secret, admin-token, vapid keys. Nothing else needed.

---------------------------------------------------------------------------
## 1. Decisions for the join (fixed)
1. One Worker serves everything. `app/web/dist` is Workers Static Assets
   on both Workers; `/api`, `/api/*` and `/status` run the Worker first;
   every other path is an asset with single-page-app fallback
   (BACKEND-REST-SPEC R5). Free plan. Asset requests are free.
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
   'include'`, the `sid` cookie only, no token stored. Mapping:
   * 401 → save the current path as `return_to` (sessionStorage), go to
     `/signin`.
   * 403 `age_required` → `/age` (§8.1).
   * 403 `invite_required` → the invite-code step of `/start`.
   * 429 `rate_limited` → note line "Slow down. Try again in N seconds."
     (N from `retry_after_seconds`); the action re-enables after N.
   * 429 `limit_reached` → the Limit tile ("Scans reset at midnight").
   * 429 `busy` → retry automatically after `retry_after_seconds` (10),
     up to 3 times, button reads "WAITING"; then the Coach-offline tile.
   * 503 `coach_offline` / `coach_bad_output` → retry once after 5 s,
     then the Coach-offline tile with "Try again".
   * 400 `wrong_photo` / `unsafe_photo` / `bad_photo` /
     `photo_too_large` / 409 `photo_limit` → the Error tile with the
     per-tool sentence (§8.4).
   * network failure → the Offline tile (§8.6).
5. Onboarding and the shell:
   * Quiz answers live in `localStorage.pending_quiz` while the quiz runs.
   * `/start/account` sends `POST /api/auth/magic-link { email,
     invite_code?, quiz_answers, program }` (BACKEND-REST-SPEC R8) so the
     answers travel with the link to whatever device opens it.
   * Landing on `/?signed_in=1`: call `GET /api/auth/me`. If
     `onboarding.has_score` → `return_to` if it is a same-origin path,
     else `/app`. Else if `onboarding.has_answers` → `POST
     /api/auth/confirm-age` (the box was ticked at `/start/account`; if
     `age_confirmed` is still false and no local record of the tick
     exists, show `/age` first) → `POST /api/quiz/complete` → `PATCH
     /api/profile { timezone }` with the browser's IANA zone → `/app`.
     Else → `/start`. Then clear `pending_quiz`.
   * `/?signed_in=0&error=<code>` → `/signin` with the note line
     "That link has expired. Send a new one." (or the code's sentence).
6. Photos: only when the user picked one. Client resizes to max 1024 px
   JPEG q75 (≈100–300 KB; server cap 400 KB) before upload as base64.
   The "Save to my progress" toggle sits BEFORE the Scan button (§8.3),
   because the backend keeps a photo only when the scan request carries
   `save: true`. Saved photos load from the routes in API.md. No R2.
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
9. PWA and offline: `manifest.webmanifest`; a service worker generated at
   build time from Vite's manifest that precaches the shell, every hashed
   JS/CSS file and `/fonts`, never `/api`. Offline: pages load, data
   views show the Offline tile (§8.6). No cached data, no write queue.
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
    em and en dashes become ", " (or ". " between sentences), "!"
    becomes ".", double spaces collapse, and the looks-AI word list is
    checked in the Phase G audit against recorded fixtures.
14. No new colours, fonts, components or copy outside the design spec
    and §8. A builder that needs one stops; the manager edits the owning
    spec first.

---------------------------------------------------------------------------
## 2. Backend additions
All in BACKEND-REST-SPEC.md v2 (R1–R13), done in Phase A. Summary: looks
pillar, plan/today additions, streak calendar + freeze history, focus
result enum, static assets, public quiz, answers-with-link, reminder
switches + time zone, photo budget, cheaper rate limiting, CPU plan,
tunnel recovery measured. Verified already done: verify redirect, legal
text, posture words, SSE format.

---------------------------------------------------------------------------
## 3. Screen → route map
| Screen (design spec) | Reads | Writes |
|---|---|---|
| 10.1 Marketing `/` | nothing (static) | — |
| 10.2 Quiz `/start/*` | `GET /api/quiz` (public, R7); invite-only from `GET /api/health` | localStorage only |
| 10.2 Result | local preview: `src/score.ts` copies the backend formula; unit test against `test/fixtures/score-fixtures.json` (R1) | — |
| 10.2 Account | — | `POST /api/auth/magic-link { email, invite_code?, quiz_answers, program }` |
| shell `/?signed_in=` | `GET /api/auth/me` (`onboarding`) | `POST /api/auth/confirm-age`, `POST /api/quiz/complete`, `PATCH /api/profile { timezone }` |
| `/age` (§8.1) | — | `POST /api/auth/confirm-age` |
| 10.3 Sign in | — | magic-link (no answers), or `POST /api/auth/login` |
| 10.4 Today | `GET /api/plan/today` (R2), `GET /api/quests`, `GET /api/xp` | `POST /api/tasks/:id/complete|uncomplete|skip`, `POST /api/tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id?scope=one|series`, `PUT /api/tasks/reorder`, `POST /api/plan/generate`, `PUT /api/plan/note`, `POST /api/quests`, `DELETE /api/quests/:key` |
| 10.5 Task sheet (§8.2) | task from Today; `GET /api/journal` for journal tasks | complete with `{ journal }`, `PATCH /api/tasks/:id` (title, one_line, minutes, slot, xp, position), `DELETE` |
| 10.6 Ranks | `GET /api/xp`, `GET /api/badges`, `GET /api/streak`, `GET /api/streak/calendar` (R3) | `POST /api/streak/freeze` |
| 10.7 Train | `GET /api/plan/today.week_totals` (workouts done/goal), `GET /api/routines`, `GET /api/workouts`, `GET /api/workouts/stats` (weekly_volume, by_muscle, bests), `GET /api/workouts/calendar`, `GET /api/bodyweight`, `GET /api/progress-photos` | `POST /api/routines`, `PATCH/DELETE /api/routines/:id`, `POST /api/bodyweight`, `POST /api/progress-photos`, `DELETE /api/progress-photos/:id` |
| 10.8 Live workout | `GET /api/routines/:id`, `GET /api/workouts/:id`, previous best per exercise from `GET /api/workouts/stats.bests` (fetched once at start) | `POST /api/workouts`, `POST /api/workouts/:id/sets`, `DELETE .../sets/:setId`, `POST /api/workouts/:id/finish`, `DELETE /api/workouts/:id` |
| 10.9 Exercise picker | `GET /api/exercises?q=&muscle=&equipment=` | — |
| 10.10 Focus | `GET /api/focus/settings`, `GET /api/focus/journey`, `GET /api/focus/sessions` (R4) | `PATCH /api/focus/settings` |
| 10.11 Focus live (§8.5) | — | `POST /api/focus/sessions`, `.../heartbeat` every 30 s and on every `visibilitychange`, `.../finish`, `.../abandon`, `.../breaks` |
| 10.12 Breathing | — | `POST /api/breathing/sessions` (`plan_task_id` when opened from a task) |
| 10.13 Coach | `GET /api/usage`, `GET /api/coach/scans?limit=10` (section titled "Recent scans") | — |
| 10.14 Scans (§8.3, §8.4) | — | `POST /api/coach/scan/{physique,food,posture,outfit}` with `save`, `DELETE /api/coach/scans/:id`, `POST /api/meals` (food) |
| 10.15 Voice | `GET /api/coach/voice/prompt` | `POST /api/coach/voice { prompt_key, transcript, duration_s }` |
| 10.16 Chat | `GET /api/coach/threads`, `.../messages`, `GET /api/coach/suggestions` | `POST /api/coach/threads`, `POST .../messages` (SSE, §1.8) |
| 10.17 Recipes (§8.7) | `GET /api/coach/recipes?saved=1` | `POST /api/coach/recipes { ingredients, goal: cut|maintain|bulk, image? }`, `POST .../:id/save` |
| 10.18 Stats (§8.8) | `GET /api/stats/overview`, `GET /api/xp` (total), `GET /api/workouts/stats` (weekly volume), `GET /api/coach/scans` | — |
| 10.19 You | `GET /api/auth/me`, `GET /api/profile`, `GET /api/xp`, `GET /api/streak`, `GET /api/badges`, `GET /api/friends`, `GET /api/invite` | — |
| 10.20 Friends (§8.9) | `GET /api/friends`, `GET /api/leaderboard/friends`, `GET /api/leaderboard/global` | `POST /api/friends/request { username }`, `POST /api/invite/redeem { code }`, `.../accept`, `.../decline`, `DELETE /api/friends/:id` |
| 10.21 Challenges (§8.10) | `GET /api/challenges`, `GET /api/friends`, `GET /api/quests` | `POST /api/challenges`, `.../accept`, `.../decline` |
| 10.22 Settings | `GET /api/profile` (incl. notify flags, R9), `GET /api/auth/me` | `PATCH /api/profile`, `PUT/DELETE /api/profile/avatar`, `POST /api/auth/password`, `POST /api/auth/logout-all`, `GET /api/export`, `DELETE /api/account`, push subscribe/unsubscribe |
| 10.23 Admin | `GET /api/admin/overview` (incl. storage, R10), `GET /api/admin/invites`, `GET /api/admin/users` | `PATCH /api/admin/settings`, `POST /api/admin/invites` |
| 10.24 Legal | `GET /api/legal/terms|privacy` (show its `updated`) | — |
| Share as image | canvas → PNG; `navigator.share` if present else a download | — |

---------------------------------------------------------------------------
## 4. Phases (one builder each; the manager verifies each before the next)

Phase A — Backend additions and assets (4–5 h)
  BACKEND-REST-SPEC.md R1–R13, rollout R15. Suite ≥ 685 checks, three
  green runs on the test Worker.
  Check: live `/` serves the placeholder, `/api` and `/api/x` are JSON
  404s, `/status` reads "Phase A: all checks passed (N checks, 3 runs in
  a row)" with N ≥ 685, `GET /api/plan/today` on a test session shows
  `confidence` with four bars and `week_totals`, `GET /api/quiz` answers
  without a session, PROGRESS.md has the CPU table and the tunnel
  recovery time.

Phase B — Front-end foundation and marketing (5–6 h)
  `app/web` Vite project; `tokens.css` from design spec §3–5 plus §8.11;
  fonts copied; every component in §6 and §8 as a file, shown on
  `/dev/components` (included in the TEST build via `VITE_DEV_ROUTES=1`,
  absent from the live build); `router.ts`, `api.ts` (§1.4), `text.ts`
  (§1.13), `data/` with `?mock=1` and `?state=`; service worker +
  manifest (§1.9); the marketing page `/` from the look file with the
  three changes in 10.1; `/terms`, `/privacy`, `/age`, 404. Deployed to
  the test Worker (`npm run deploy:test` builds first).
  Check: on the test Worker, `/` matches the look file side by side at
  390 and 1440 (screenshots); `/dev/components` shows every component
  and every `?state=`; the network tab shows no external request; the
  CSS search of design spec §14.3 with its allowlist has zero hits; the
  live Worker has no `/dev/components` (404 → SPA shell without it).

Phase C — Onboarding, sign-in, Today, task sheet, Ranks (5–6 h)
  10.2, 10.3, §1.5, 10.4, 10.5 (§8.2), 10.6. Mock first, then live.
  Check (manager, Playwright against the test Worker): the test helper
  `web/e2e/magic.ts` calls `POST /api/auth/magic-link` with the test
  bypass header from Node (never from page code) and returns the verify
  URL; the browser NAVIGATES to that URL, lands on `/?signed_in=1`, and
  the next `GET /api/auth/me` request carries the `sid` cookie (proves
  SameSite=Lax across the redirect). A new email walks quiz → result →
  account → link → `/app` with the Spark's plan; ticking a task moves the
  summary strip, today's week bar and the XP line; `/app/ranks` shows
  the calendar with a frozen day after `POST /api/streak/freeze`.

Phase D — Train, live workout, picker, Focus, focus live, Breathing (5–6 h)
  10.7–10.12 with §8.5.
  Check: a routine with a bodyweight exercise is logged and finished
  (+40 XP on Today); a 25-minute focus session with the tab hidden for 5
  minutes ends "Left early" with 0 XP; a second kept visible ends Done
  with +30; a session ended by a break shows "Break" and +10; a breathing
  session opened from a task marks it done.

Phase E — Coach: four scans, voice, chat, recipes, Stats (5–6 h)
  10.13–10.18 with §8.3, §8.4, §8.7, §8.8.
  Check: one CC0 photo through each scan returns its result layout; a
  wrong photo shows the per-tool refusal; a scan sent with the toggle on
  shows its photo afterwards, one with it off shows "Photo not kept";
  voice returns feedback from a typed transcript (headless) and from a
  real mic in the manager's browser if one exists; chat streams and
  survives a mid-answer navigation with "Stopped."; recipes render three
  with one "Save these"; Stats charts read the real overview.

Phase F — You, Friends, Challenges, Settings, Admin, push, sounds (4–5 h)
  10.19–10.23 with §8.9, §8.10, §1.9–1.11.
  Check: two test accounts befriend by username (request → accept) and
  by code (instant), both appear on the leaderboard; a challenge is sent
  and accepted and shows "Until Sun 27 Sep"; avatar upload shows; export
  downloads JSON; delete with typed DELETE removes the user; a push
  subscription lands in `push_subscriptions` on the test Worker and the
  fake push sink receives `POST /api/push/test`; `/admin` opens for an
  admin session and 403s a normal one; the two reminder toggles persist.

Phase G — The full check (5–6 h) and Ethan's acceptance (his time)
  G-manager (verifiable without Ethan):
  1. Screenshot manifest, finite: 25 screens × 7 widths in the loaded
     state (175); the 6 data-view states on Today, Train, Focus, Coach,
     Stats, Friends at 390 and 1440 (72); task sheet, finish sheet, break
     sheet, exercise picker at 390 and 1440 (8). Saved under
     `app/web/shots/`. Every one looked at. Design spec §14 items 1–9
     on every screen.
  2. Looks-AI list and watermark list (WEBSITE-PREFERENCES.md): a table
     screen × item, zero hits, including recorded model-output fixtures
     after `clean()`. The word "Critique" appears nowhere in `app/`.
  3. Parity: RESEARCH.md's 47-row table, "Ours" column: each row marked
     Built / Not in v1 (only rows 28, 29, 33, 44 may be "Not in v1").
  4. E2E walk `web/e2e/walk.spec.ts` (`npm run e2e`) against the test
     Worker: new user → quiz → plan → task → workout → focus → scan →
     chat → friend → settings → delete. Green three runs.
  5. Deploy live; smoke `/`, `/app` (redirects to `/signin`),
     `/api/health`, `/status`. README gains `dev`, `build`, `e2e`,
     `shots`. PROGRESS.md top rewritten.
  The manager reports "Phase G ready for Ethan", never "green".
  G-Ethan (his phone, his inbox):
  6. Signs in on the live site (real mail proven or not), is made admin
     and gets his invite code (R14), adds to home screen, turns on
     notifications, receives the test push, ticks a task, opens every
     tab, and says it looks like the look file.
  Only after 6 does PROGRESS.md say "COMPLETE".

Total: 33–40 builder hours, about 6 building days, then Ethan.

---------------------------------------------------------------------------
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
## 6. Open decisions for Ethan (the build does not wait on them)
1. Email sender is Resend's onboarding address: only Ethan's inbox gets
   sign-in links. Others need a domain of Ethan's verified in Resend.
2. Two early commits carry the Mac user's git author name (local repo).
3. Invite-only stays on; Ethan makes codes on `/admin`.
4. Name and domain: "Confidence" on workers.dev until he says otherwise.
5. Photo budget: 400 MB in D1 ≈ 60 users at the caps; beyond that, R2
   (needs a card) or a second database.

## 7. Not proven until Phase G-Ethan
Real push on a phone, real inbox delivery, iPhone home-screen install,
Safari speech recognition on iOS, weekly cron firing on its own, CPU
enforcement on the free plan under real traffic.

---------------------------------------------------------------------------
## 8. Design-spec amendments (override FRONTEND-DESIGN-SPEC.md for these items only)
8.1 New screen `/age` (component 6.18 + 6.6): one tile, H2 "One thing
    first", sentence "This app is for adults.", checkbox "I am 18 or
    older.", Primary "Continue" (disabled until ticked). Shown when a
    route answers `age_required`.
8.2 Task sheet (10.5): no "How" steps table (the backend has no steps).
    Content is the mono label, the H2, "Why it matters" with the task's
    `why`, and for journal tasks the textarea. Edit mode: title, slot,
    XP (10–50 in steps of 5), minutes. Recurrence is set only when
    creating a task; deleting a recurring task asks "This one" or "Every
    time" (`scope=one|series`).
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
    Severity Low/Medium/High | Likely cause), below exercises table and
    the daily habit line. Refusal: "That photo does not look like a side
    view of a person."
    Outfit: Score `score` "/ 10", sub-scores Fit / Colour / Proportion /
    Footwear as pillar bars (a null footwear row reads "—"), "Change"
    table (3), "Keep" line. Refusal: "That photo does not look like an
    outfit."
    All: footer "NOT MEDICAL ADVICE. AI GUESS."
8.5 Focus live (10.11): "Take a break" ENDS the session as a break
    (`POST .../breaks`, +10 XP) after the chosen exercise; the tile then
    shows a 15:00 countdown labelled "BREAK" and a Primary "Start a new
    session" when it reaches zero. Heartbeats: every 30 s and on
    `visibilitychange`; time the tab is hidden or the device asleep
    counts as not visible (the server's 90 % rule decides).
8.6 State tiles (6.24) are six: Loading, Empty, Error, Limit reached,
    Coach offline, and Offline (mono label "OFFLINE", sentence "Connect
    to the internet to load this.", Secondary "Try again"). The
    `?state=` switch accepts `offline` and `coach`.
8.7 Recipes (10.17): goal strip LOSE / KEEP / GAIN maps to `cut /
    maintain / bulk`. One Secondary "Save these" under the three tiles
    (one recipe id holds all three).
8.8 Stats (10.18): XP total from `/api/xp`; weekly volume from
    `/api/workouts/stats.weekly_volume`; the calories chart has no target
    band (no target exists).
8.9 Friends (10.20): the Add field: if the text matches an invite code
    (`^[A-Z0-9-]{6,12}$` after uppercasing) and no user has that
    username, `POST /api/invite/redeem` (instant friend, note "You and
    Sam are friends."); otherwise `POST /api/friends/request` (note
    "Request sent.").
8.10 Challenges (10.21): the sheet says "Until Sunday", the table column
     is "Ends" with the week's Sunday date.
8.11 Viewport: `--vh: 100dvh` with `100vh` fallback (§1.11).
8.12 Badge filters (10.6): All, Fitness, Social, Appearance (the
     backend's categories).
8.13 Coach (10.13): the second section is "Recent scans".
8.14 Legal (10.24): the date shown is the route's `updated`.
8.15 Pillars (6.10): always in the order Fitness, Mindset, Social,
     Looks; the highest gets the green fill (ties: the first).
8.16 Offline note line (10.25): "OFFLINE. SHOWING WHAT LOADED LAST."
     appears only on a screen that already has data; a screen that
     could not load shows the Offline tile (8.6).
