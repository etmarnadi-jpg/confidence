# Check review — FULL-BUILD-SPEC v2.1 and BACKEND-REST-SPEC v2

23 September 2026, by the manager session (Opus 5.5, high effort) on the Spark,
doing the check pass itself as MANAGER-PROMPT-FULL asks (Ethan asleep, no separate
checker). Read against API.md (134 routes), the code in `app/src`, the look file,
the live and test Workers (`/api/health` both models online, `/status`
"Phase 6: all checks passed (647 checks, 4 runs in a row)").

Each item: [severity] [file §] problem. Fix. Then **Applied:** what was changed.

## Blockers

1. [blocker] [FULL-BUILD §1.1, §4 Phase B; BACKEND-REST R5] Both Workers serve the one `web/dist`, but the test build carries `/dev/components` and the live build must not, so whichever build ran last ships to both Workers. Fix: two output folders, each deploy script builds its own first.
   **Applied:** FULL-BUILD §1.1 and R5: live `web/dist`, test `web/dist-test` (`[env.test.assets] directory = "web/dist-test"`); `npm run deploy` = `build:web` then `wrangler deploy`; `deploy:test` = `build:web:test` then `wrangler deploy --env test`.

2. [blocker] [FULL-BUILD §1.9] A service worker with a navigation fallback answers the email link `/api/auth/verify?token=` (a navigation) from the cache, so after the first visit sign-in never reaches the Worker. Fix: the service worker never handles `/api/*` or `/status`, navigations included.
   **Applied:** FULL-BUILD §1.9 rule added, and a Phase B check line.

3. [blocker] [FULL-BUILD §4 Phase C, §1.5] The Phase C helper asks for a second link from Node without the quiz answers, so the shell sees `has_answers: false` and sends the new user to `/start`; the check cannot pass as written. Fix: intercept the page's own magic-link request in the test runner, and let the shell fall back to the answers in local storage.
   **Applied:** Phase C check rewritten (`page.route` on `POST /api/auth/magic-link` adds `x-test-bypass` in the runner, reads `verify_url` from that response); §1.5 local fallback (`PUT /api/quiz/answers` from `pending_quiz` when the server has none).

## Must-fix

4. [must-fix] [FULL-BUILD §1.4; BACKEND-REST R10] `photo_too_large` is 413 in API.md and the code, not 400. Fix: 413 everywhere.
   **Applied:** §1.4 and R10.
5. [must-fix] [BACKEND-REST R8; FULL-BUILD §1.5, §3] R8 adds a separate `program` field, but the program is already quiz step 20 (`answers.program`), which `quiz/complete` reads; two sources can disagree. Fix: drop the separate field.
   **Applied:** R8, §1.5, §3 now send `{ email, invite_code?, quiz_answers }` only.
6. [must-fix] [BACKEND-REST R12 vs R6] "Chat stream forwards raw bytes" contradicts R6's `event: delta` format (the upstream bytes are OpenAI SSE). Fix: keep R6's format; save CPU by batching deltas.
   **Applied:** R12 mitigation rewritten (one `delta` per ≥ 50 ms or ≥ 64 characters, one streaming decoder).
7. [must-fix] [backend `hourly.ts`, `friends.ts`, `push.ts`; FULL-BUILD §1.9] Notification paths are `/`, `/friends`, `/challenges`; the front-end routes are `/app`, `/app/you/friends`, `/app/you/challenges`, so a tapped notification opens marketing or a 404. Fix: backend paths match the front end; manifest `start_url` `/app`.
   **Applied:** new R17 (+1 check), §1.9 `start_url: "/app"`.
8. [must-fix] [FULL-BUILD §1.5; FRONTEND §10.19] The invite link `/?invite=CODE` (from `GET /api/invite` and admin invites) is handled nowhere. Fix: define it.
   **Applied:** §1.5 bullet: stored as `pending_invite`, prefills `/start`'s invite step; if signed in, `POST /api/invite/redeem` and the note "You and <name> are friends."
9. [must-fix] [FULL-BUILD §1; API §4.3, §4.9] The backend is kg only and `units` defaults to `imperial`; no conversion rule exists. Fix: define it.
   **Applied:** new §1.15 (display in the user's units, send kg, 1 lb = 0.45359237 kg, rounding, labels KG/LB).
10. [must-fix] [FULL-BUILD §1.6; BACKEND-REST R10] Avatars are capped at 200 KB but the only client resize rule makes 1024 px (up to 300 KB), so avatar uploads fail. Fix: separate avatar resize.
    **Applied:** §1.6: avatars 256 × 256 centre crop, JPEG q80.
11. [must-fix] [FULL-BUILD §3 10.8; FRONTEND §10.8] The live workout needs each exercise's `bodyweight` and `kind`, which routine and workout responses lack; 23 of 200 exercises are `time` or `distance` and have no layout (the set route has no distance). Fix: read `GET /api/exercises` once; time and distance sets log seconds.
    **Applied:** §3 row; amendment 8.18.
12. [must-fix] [FULL-BUILD §8.5; code `focus.ts`] The server credits the interval before each heartbeat by that heartbeat's `visible` flag, and the finish adds the tail only if the last beat said visible. A client that sends "the state now" loses about 30 s per hide and credits up to 60 s of hidden time. Fix: define the flag.
    **Applied:** 8.5: the flag describes the time since the previous beat (true on the hide event, false on the return event).
13. [must-fix] [FULL-BUILD §4 Phase D] The focus check needs a hidden tab in headless Chromium (switching tabs does not fire `visibilitychange` there) and about 55 minutes if run one after the other. Fix: say how.
    **Applied:** Phase D check: visibility overridden by an init script in the test runner; the two 25-minute sessions run in parallel on two test users.
14. [must-fix] [FULL-BUILD §4 Phase D] "+40 XP on Today" fails on a first workout (badges add +50 each). Fix: check the workout part.
    **Applied:** check reads `xp_breakdown.workout === 40` and the XP line rising by `xp_awarded`.
15. [must-fix] [FULL-BUILD §4 Phase F; §8.10] The check hard-codes "Until Sun 27 Sep", which is wrong in any other week, and the table shows "Ends". Fix: compute the date.
    **Applied:** check: the Ends cell shows `week_start + 6` as `Sun 27 Sep` format.
16. [must-fix] [FULL-BUILD §4 Phase F] Headless Chromium cannot subscribe to a real push service, so "a push subscription lands" cannot be shown as written. Fix: use the fake push sink.
    **Applied:** check: the app's own `subscribe()` runs with a subscription pointing at `/api/test/push-sink/<id>` (keys from `test/push-client.ts`); the sink shows the push; the display on a phone stays a G-Ethan item.
17. [must-fix] [FULL-BUILD §1.4; FRONTEND 6.24] The Limit tile says "10 of 10" and "Scans reset at midnight." but `limit_reached` also comes from chat, voice, recipes and plan changes. Fix: use the error's `metric` and `limit`.
    **Applied:** §1.4: Stat small `<limit> of <limit>`; sentence per metric (amendment 8.19).
18. [must-fix] [FULL-BUILD §1.4] No UI for `username_taken`, `no_freeze_left`, `nothing_to_freeze`, `conflict`, `not_found`, `forbidden`, `email_failed`, `validation_failed`, `server_error`. A builder would invent copy or stop. Fix: one rule.
    **Applied:** §1.4: field errors under the input as "Check: <message>"; other 4xx and `email_failed` → the note line with the server's `message` after `clean()`; 403 `forbidden` → the 404 screen; 404 on a data view and 500 → the Error tile.
19. [must-fix] [FULL-BUILD §1.5] The time zone is sent after `quiz/complete`, so the first plan is dated in the default `America/Los_Angeles`. Fix: send it first.
    **Applied:** order is confirm-age → `PATCH /api/profile { timezone }` → answers → complete.
20. [must-fix] [FULL-BUILD §1.5; FRONTEND 10.2] A user who is already signed in and reaches `/start/account` has no defined flow (it would email them a pointless link). Fix: define it.
    **Applied:** §1.5: same tile without the email field, Primary "Save my plan" runs the save directly.
21. [must-fix] [FULL-BUILD §3 10.20; API §4.12] `username` stays null for every user made through the front end (nothing sets it), so "befriend by username" (Phase F) is impossible and leaderboards show nulls. Fix: set one after onboarding.
    **Applied:** §1.5: after the first `quiz/complete`, if `username` is null, `PATCH /api/profile { username }` from the quiz name + 4 digits (retry on 409); names that are still null print as "—".
22. [must-fix] [FULL-BUILD §1.13] `clean()` turns every dash into ", ", which breaks number ranges from the model: `body_fat_range` "19–25%" would read "19, 25%". Fix: a dash between digits becomes "-".
    **Applied:** §1.13.
23. [must-fix] [FULL-BUILD §4 Phase G.2] "The word Critique appears nowhere in `app/`" fails on the repo's own README and PROGRESS (the folder is `critique-clone`). Fix: scope the search to what users see.
    **Applied:** G.2 scope = `web/src`, `web/dist`, API responses, emails, legal text; build has `sourcemap: false`; `web/dist` also searched for the Mac user's name and home path.
24. [must-fix] [FRONTEND §14.3–14.4; FULL-BUILD Phase B] The raw searches hit things the look file itself uses: `box-sizing: border-box`, the `.hr` class, `#000` and `#fff` (primary hover). Fix: exact patterns and allowlist.
    **Applied:** amendment 8.20 (the patterns; allowlist adds `border-box`, `#000`, `#fff`; `hr` means the `<hr>` element).
25. [must-fix] [FRONTEND 10.15] "PROMPT 14 OF 60" cannot be built: the prompt route returns `key`, `text`, `seconds`, `category`, no index. Fix: use the category.
    **Applied:** amendment 8.21: label "<CATEGORY> · <seconds> S".
26. [must-fix] [FRONTEND 10.2 result] The facts row "9 tasks a day · 12 min a day" cannot be known before the plan exists (real plans have about 5 tasks). Fix: use answers.
    **Applied:** amendment 8.22.
27. [must-fix] [FRONTEND 6.31; BACKEND-REST R3] The calendar has no look for a frozen day. Fix: define it with existing tokens.
    **Applied:** amendment 8.23 (`--muted` fill, black number, key line under the calendar).
28. [must-fix] [FULL-BUILD §4 Phase C] A fresh user cannot freeze (409 `nothing_to_freeze`), so the frozen-day check needs a recipe. Fix: the suite's own recipe.
    **Applied:** Phase C check: via the browser context's request API, add a task dated today − 2, complete it, then freeze.
29. [must-fix] [FULL-BUILD §4 G.3; RESEARCH.md] Parity allows only rows 28, 29, 33, 44 to be "Not in v1", but row 2 (a paid tier) and row 4 (rating prompt) are out by design, and row 15 (reorder tasks) has no UI anywhere in the design. Fix: allow rows 2 and 4; add reorder.
    **Applied:** G.3 allows 2 and 4 ("free app"); amendment 8.24 adds Quiet "Move up" / "Move down" in task edit mode (`PUT /api/tasks/reorder`).

## Should-fix

30. [should-fix] [BACKEND-REST R11] Which limiter key the model routes use is not said, and "a plain GET does not increase `rate_limits` row count" passes even today (the row is updated, not added). Fix: model routes use key `model:<ip>`; the check asserts no `api:<ip>` row is written.
    **Applied:** R11.
31. [should-fix] [test/api.test.ts `PHASE = 6`] The phase label is a constant inside the green-run fingerprint, so relabelling means three fresh runs. Fix: `--phase <X>` flag outside the fingerprint.
    **Applied:** R15.
32. [should-fix] [FRONTEND 10.2; quiz step 1] Answering "No" to step 1 (`age_18`) has no defined result. Fix: show 8.1's sentence, Next stays disabled.
    **Applied:** amendment 8.25.
33. [should-fix] [FRONTEND 10.7] "History: week bars of volume" and "Volume by muscle (6 muscles)" are ambiguous. Fix: this week's days from `workouts/calendar`; top 6 muscles by sets.
    **Applied:** amendment 8.26.
34. [should-fix] [FRONTEND 10.24] Legal routes return markdown; no renderer is allowed from a library. Fix: a small renderer.
    **Applied:** amendment 8.14 extended.
35. [should-fix] [FULL-BUILD §7, G-Ethan] On iPhone the home-screen app has its own cookies, and mail apps may open links in their own browser. Fix: order the G-Ethan steps and list it as not proven.
    **Applied:** §7 and G.6 (sign in in Safari first, then add to the home screen; password as the fallback).
36. [should-fix] [BACKEND-REST R2] "`db.ts` counts statements" — the code calls `env.DB` directly everywhere. Fix: wrap the binding once per request.
    **Applied:** R2 note (a counting wrapper around `c.env.DB` in middleware).
37. [should-fix] [FULL-BUILD §1.4] "401 → /signin" read literally would bounce the marketing page. Fix: only app and admin screens call session routes.
    **Applied:** §1.4.
38. [should-fix] [FRONTEND 10.10] The Focus "Setup" rows have no data source. Fix: define.
    **Applied:** amendment 8.27.
39. [should-fix] [FRONTEND 10.14, 10.18] Posture `likely_causes` is a list; Stats "Score" is null for posture and food. Fix: join; print kcal or "—".
    **Applied:** amendment 8.4 and 8.8 extended.
40. [should-fix] [FRONTEND 10.23] "Spark ONLINE/OFFLINE" with two models. Fix: ONLINE only when both are.
    **Applied:** amendment 8.28.
41. [should-fix] [BACKEND-REST R5] `web/dist` is build output; the Phase A placeholder must be made by a script, not by hand. Fix: `build:web` writes it until Phase B replaces the script.
    **Applied:** R5.
42. [should-fix] [FRONTEND 10.4] Quests sub-line "Three goals." is wrong when 4–6 are active. Fix: "<n> goals. 150 XP each."
    **Applied:** amendment 8.29.

## Nits

43. [nit] [FULL-BUILD §0] Says three green runs; `/status` now says 4. No change needed.
44. [nit] [FRONTEND 10.5] Repeat labels map Every day → `daily`, Weekdays → `weekdays`, Once → `none` (`weekly` unused). **Applied:** 8.2.
45. [nit] [look file] Mono 600 is used but only Plex Mono 400/500 load; the browser synthesises bold. The look file does the same and wins. No change.
46. [nit] [~/ethan/.claude/agents/builder.md] Says keys live in the Mac Keychain and to read SPEC.md; on the Spark keys are in `~/ethan/secrets`. **Applied:** builder.md secrets line.
47. [nit] [FRONTEND 10.20] The TOP 100 list has no ids or `me`; the you-row is matched by username. **Applied:** 8.9 extended.

## Counts

3 blockers, 26 must-fixes, 13 should-fixes, 5 nits. All blockers and must-fixes
applied; all should-fixes applied (all were cheap); nits 44, 46, 47 applied, 43 and
45 need no change. Nothing is left for Ethan from this pass.
