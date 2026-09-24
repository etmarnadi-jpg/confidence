# Full build spec — finish the front end, finish the backend, plug them in

Version 2.2, 23 September 2026. v2.1 by Fable 5.1 after Astra's review
(ASTRA-REVIEW.md → ASTRA-REVIEW-RESPONSE.md); v2.2 = the manager's check
pass (CHECK-REVIEW.md, 47 items, all blockers and must-fixes applied).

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
| `BACKEND-REST-SPEC.md` v2.1 | The backend work still to do (Phase A) and the by-hand items in Phase G. |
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
## 2. Backend additions
All in BACKEND-REST-SPEC.md v2.1 (R1–R13, R17), done in Phase A. Summary: looks
pillar, plan/today additions, streak calendar + freeze history, focus
result enum, static assets, public quiz, answers-with-link, reminder
switches + time zone, photo budget, cheaper rate limiting, CPU plan,
tunnel recovery measured, notification paths. Verified already done: verify redirect, legal
text, posture words, SSE format.

---------------------------------------------------------------------------
## 3. Screen → route map
| Screen (design spec) | Reads | Writes |
|---|---|---|
| 10.1 Marketing `/` | nothing (static) | — |
| 10.2 Quiz `/start/*` | `GET /api/quiz` (public, R7); invite-only from `GET /api/health` | localStorage only |
| 10.2 Result | local preview: `src/score.ts` copies the backend formula; unit test against `test/fixtures/score-fixtures.json` (R1) | — |
| 10.2 Account | `GET /api/auth/me` (already signed in? §1.5) | `POST /api/auth/magic-link { email, invite_code?, quiz_answers }`, or "save the plan" (§1.5) when signed in |
| shell `/?signed_in=`, `/?invite=` | `GET /api/auth/me` (`onboarding`, `profile.username`) | `POST /api/auth/confirm-age`, `PATCH /api/profile { timezone, units }`, `PUT /api/quiz/answers` (local fallback), `POST /api/quiz/complete`, `PATCH /api/profile { username }`, `POST /api/invite/redeem` |
| `/age` (§8.1) | — | `POST /api/auth/confirm-age` |
| 10.3 Sign in | — | magic-link (no answers), or `POST /api/auth/login` |
| 10.4 Today | `GET /api/plan/today` (R2), `GET /api/quests`, `GET /api/xp` | `POST /api/tasks/:id/complete|uncomplete|skip`, `POST /api/tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id?scope=one|series`, `PUT /api/tasks/reorder`, `POST /api/plan/generate`, `PUT /api/plan/note`, `POST /api/quests`, `DELETE /api/quests/:key` |
| 10.5 Task sheet (§8.2) | task from Today; `GET /api/journal` for journal tasks | complete with `{ journal }`, `PATCH /api/tasks/:id` (title, one_line, minutes, slot, xp), `PUT /api/tasks/reorder` (§8.24), `DELETE` |
| 10.6 Ranks | `GET /api/xp`, `GET /api/badges`, `GET /api/streak`, `GET /api/streak/calendar` (R3) | `POST /api/streak/freeze` |
| 10.7 Train | `GET /api/plan/today.week_totals` (workouts done/goal), `GET /api/routines`, `GET /api/workouts`, `GET /api/workouts/stats` (weekly_volume, by_muscle, bests), `GET /api/workouts/calendar`, `GET /api/bodyweight`, `GET /api/progress-photos` | `POST /api/routines`, `PATCH/DELETE /api/routines/:id`, `POST /api/bodyweight`, `POST /api/progress-photos`, `DELETE /api/progress-photos/:id` |
| 10.8 Live workout | `GET /api/routines/:id`, `GET /api/workouts/:id`, previous best per exercise from `GET /api/workouts/stats.bests` (fetched once at start), `GET /api/exercises` once per app load (each exercise's `bodyweight` and `kind`, §8.18) | `POST /api/workouts`, `POST /api/workouts/:id/sets`, `DELETE .../sets/:setId`, `POST /api/workouts/:id/finish`, `DELETE /api/workouts/:id` |
| 10.9 Exercise picker | `GET /api/exercises?q=&muscle=&equipment=` | — |
| 10.10 Focus | `GET /api/focus/settings`, `GET /api/focus/journey`, `GET /api/focus/sessions` (R4), `pushManager.getSubscription()` (§8.27) | `PATCH /api/focus/settings` |
| 10.11 Focus live (§8.5) | — | `POST /api/focus/sessions`, `.../heartbeat` every 30 s and on every `visibilitychange`, `.../finish`, `.../abandon`, `.../breaks` |
| 10.12 Breathing | — | `POST /api/breathing/sessions` (`plan_task_id` when opened from a task) |
| 10.13 Coach | `GET /api/usage`, `GET /api/coach/scans?limit=10` (section titled "Recent scans") | — |
| 10.14 Scans (§8.3, §8.4) | — | `POST /api/coach/scan/{physique,food,posture,outfit}` with `save`, `DELETE /api/coach/scans/:id`, `POST /api/meals` (food) |
| 10.15 Voice (§8.21) | `GET /api/coach/voice/prompt` | `POST /api/coach/voice { prompt_key, transcript, duration_s }` |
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
  BACKEND-REST-SPEC.md R1–R13 and R17, rollout R15. Suite ≥ 686 checks,
  three green runs on the test Worker.
  Check: live `/` serves the placeholder, `/api` and `/api/x` are JSON
  404s, `/status` reads "Phase A: all checks passed (N checks, 3 runs in
  a row)" with N ≥ 686, `GET /api/plan/today` on a test session shows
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
  the test Worker (`npm run deploy:test` builds `web/dist-test` first)
  and to the live Worker (`npm run deploy` builds `web/dist` first).
  Check: on the test Worker, `/` matches the look file side by side at
  390 and 1440 (screenshots); `/dev/components` shows every component
  and every `?state=`; the network tab shows no external request; the
  searches of §8.20 have zero hits; the live Worker has no
  `/dev/components` (SPA shell showing the 404 screen); with the service
  worker installed (second load), a browser navigation to
  `/api/auth/verify?token=x` still reaches the Worker (it redirects to
  `/?signed_in=0&error=invalid_link`, not the cached shell); `web/dist`
  has no `.map` file and no match for the Mac user's name or `/home/`.

Phase C — Onboarding, sign-in, Today, task sheet, Ranks (5–6 h)
  10.2, 10.3, §1.5, 10.4, 10.5 (§8.2), 10.6. Mock first, then live.
  Check (manager, Playwright against the test Worker): the test helper
  `web/e2e/magic.ts` intercepts the PAGE's own `POST
  /api/auth/magic-link` with `page.route`, adds the `x-test-bypass`
  header (value from `~/ethan/secrets/test-magic-bypass`, read in the
  test runner, never in page code or the bundle), lets the request go
  on, and returns `verify_url` from that response, so the link carries
  the quiz answers. The browser NAVIGATES to that URL, lands on
  `/?signed_in=1`, and the next `GET /api/auth/me` request carries the
  `sid` cookie (proves SameSite=Lax across the redirect). A new email
  walks quiz → result → account → link → `/app` with the Spark's plan
  and a username set; ticking a task moves the summary strip, today's
  week bar and the XP line. Frozen day: through the browser context's
  own request API (same cookie), `POST /api/tasks` dated today − 2,
  complete it, `POST /api/streak/freeze` (200); `/app/ranks` then shows
  yesterday as a frozen day (§8.23). Same flow opened in a second,
  fresh browser context (no local storage) also lands on `/app`.

Phase D — Train, live workout, picker, Focus, focus live, Breathing (5–6 h)
  10.7–10.12 with §8.5.
  Check: a routine with a bodyweight exercise and a time exercise is
  logged and finished: the finish answer has `xp_breakdown.workout` 40
  and the Today XP line rises by the answer's `xp_awarded`. Focus, two
  test users in parallel (about 26 minutes): user 1 runs a 25-minute
  session with the tab "hidden" for 5 minutes (the runner's init script
  overrides `document.visibilityState` / `document.hidden` and fires
  `visibilitychange`; switching tabs does not fire it in headless
  Chromium) and it ends "Left early" with 0 XP; user 2 keeps it visible
  and it ends Done with +30. A session ended by a break shows "Break" and
  +10; a breathing session opened from a task marks it done.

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
     after `clean()`. The word "Critique" (any case) appears nowhere a
     user can see it: `web/src`, `web/dist`, every API response body the
     e2e walk records, email text, legal text. (Repo docs such as
     README and PROGRESS name the folder `critique-clone` and are out of
     scope.) `web/dist` has no source maps.
  3. Parity: RESEARCH.md's 47-row table, "Ours" column: each row marked
     Built / Built differently (one line why) / Not in v1. Only rows 2
     (paid tier: the app is free), 4 (rating prompt), 28, 29, 33 and 44
     may be "Not in v1".
  4. E2E walk `web/e2e/walk.spec.ts` (`npm run e2e`) against the test
     Worker: new user → quiz → plan → task → workout → focus → scan →
     chat → friend → settings → delete. Green three runs.
  5. Deploy live; smoke `/`, `/app` (redirects to `/signin`),
     `/api/health`, `/status`. README gains `dev`, `build`, `e2e`,
     `shots`. PROGRESS.md top rewritten.
  The manager reports "Phase G ready for Ethan", never "green".
  G-Ethan (his phone, his inbox):
  6. On his iPhone, in Safari: signs in on the live site (real mail
     proven or not; if the mail app opens the link in its own browser,
     he copies it into Safari), is made admin and gets his invite code
     (R14), sets a password in Settings (the fallback if the home-screen
     app asks him to sign in again), THEN adds to home screen, opens it
     from there, turns on notifications, receives the test push, ticks a
     task, opens every tab, and says it looks like the look file.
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
Real push on a phone, real inbox delivery, iPhone home-screen install
(and whether the home-screen app keeps the Safari sign-in), links opened
inside a mail app's own browser, Safari speech recognition on iOS,
weekly cron firing on its own, CPU enforcement on the free plan under
real traffic.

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
8.32 Today (10.4) focus line (parity row 13; manager decision, 24 Sep,
     during Phase G-manager). In the top-left tile, directly under the
     program line, one mono label line (6.7) in `--muted`:
     "FOCUS · <focus_label> · <focus_pct>%" from `GET /api/plan/today`
     (`focus_label` through `clean()`, uppercase via CSS). Hidden when
     `focus_label` is null. Mock value: "FOCUS · SOCIAL CONFIDENCE · 85%".
     No other change; `?state=` views unchanged.
8.33 XP caps (manager decision, 24 Sep, fix round; FIX-SPEC-2026-09-24 A1): custom
     quest target 3-100 (stepper default 3) and 150 XP at most once per user, week and
     metric; breathing XP for at most 3 sessions a day, minutes no longer than the time
     since the last one; a focus break pays only after 5 minutes of focus; workout XP
     only with at least one set and 5 minutes, at most 2 a day; user-made task XP at most
     5 a day. Capped actions still save, with 0 XP. Overrides 8.30's "1-100".
8.34 `?mock=` and `?state=` work only in the test build (VITE_DEV_ROUTES=1). Overrides
     §1.3 and design spec §12 for the live build. Ethan reviews states on the test link.
8.35 Settings (10.22) Account group: Secondary "Sign out" above "Sign out everywhere".
     The browser's time zone is sent silently when it differs from the profile's.
8.36 Friends (10.20): the board heading reads "This week" on FRIENDS and "All time" on
     TOP 100.
8.37 Owner dashboard (Ethan's request, 24 Sep): `/admin` opens with the owner password as well
     as with an admin session; see DASHBOARD-SPEC-2026-09-24.md for the tile, the unlock
     route, the cookie and the Users table. The password is stored only as the Worker secret
     ADMIN_DASHBOARD_HASH.
