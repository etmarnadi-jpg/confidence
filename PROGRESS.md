# PROGRESS: the Confidence app

## Release 4: every bug-hunt-2 problem fixed. Frozen. (28 September 2026, builder)

Live version `56e9d7ea-d4db-4d58-bc1b-569417917027` (test site `8da9b76f-48ff-46df-ac17-d026192c0b36`). Rollback target: Release 3, `18ac9a1d-9fed-4bd0-a559-d3cb0958f7a9`. The four fixes are the ones listed under "Release 4 check" below (R2-8, R2-9, R2-12, R2-13).

| Check | Result |
|---|---|
| API suite, local, 07:05 UTC Monday (after the time-zone window) | **801 passed, 0 failed, 3 skipped** (532 s) |
| `deploy:test`, `/api/health` | ok, both models online |
| `deploy`, live `/api/health` | ok, text and vision models online (first check) |
| Live landing, read-only, 390 and 1440 | `web/shots/live-final-5/landing-390.png`, `landing-1440.png`, looked at: the page is whole, "Each shows its XP; open one to see how long it takes." on both |

Note: the very first 390 load, right after the deploy, came back nearly blank with one console error (the text was not captured). The next 1 + 8 loads at 390 were whole with no console errors. Cause not proven; most likely the new files had not reached every edge yet.

Frozen: no more bug hunts. Only what Ethan or real users report.

## Release 4 check: stopped before live (28 September 2026, builder)

The four small fixes are made and tested locally. **Not deployed:** the API suite had 5 failures that come from the hour it ran in, not from these fixes (below). Live stays on Release 3, `18ac9a1d-9fed-4bd0-a559-d3cb0958f7a9`.

| Fix | What changed |
|---|---|
| R2-8 | Landing "Get a daily plan": "Each shows its XP; open one to see how long it takes." (the task sheet shows "Morning · 5 min · 15 XP" on every screen size) |
| R2-9 | `/start/account` asks `/api/auth/me` only when the browser has the session hint, as `/signin` and `/age` do: no 401 for a new person |
| R2-12 | `GET /api/auth/invite` names the owner as "Sam (sam_5943)" (first name and username; either one alone when only one is set), so the invite and the friends list show the same username |
| R2-13 | A week two or more ahead: "The plan for 19-25 Oct is made on Mon 19 Oct." (this week and next week unchanged) |

| Check | Result |
|---|---|
| typecheck (server, web) | exit 0, exit 0 |
| unit | 160 tests, 159 pass, 0 fail, 1 skipped (after a test-only fix, below) |
| web `npm test` | 139 pass, 0 fail |
| API suite, local, twice (00:00 and 00:13 UTC Monday) | **795 passed, 5 failed, 3 skipped**, the same 5 both times |
| e2e, local: fix-round-1, calendar-landing, part-a, final-fixes-2, phase-f | **10 passed** (11.8 min) |

The 5 API failures: "E challenges A on workouts_2, A accepts → active" (409 "That week is over."), then the 3 checks that build on it, and "E's morning push arrived intact". E is on America/Los_Angeles (still Sunday), A on Europe/London (already Monday): E's challenge is for the week of 21 Sep, which is over for A. So the suite fails from about 23:00 Sunday to 07:00 Monday UTC; Release 3 passed it (800) at another hour. The morning-push one is in the same run and very likely the same window: not proven. **To go live:** after 07:00 UTC, `node ops/local.mjs start`, the API suite once, `node ops/local.mjs stop`, then steps 3-5 of part 5 (deploy:test, deploy, live read-only screenshots in `web/shots/live-final-5/`).

Test-only fixes (no product change):
- `test/unit/calendar.test.ts` (K, a week with no plan): it looked for today inside yesterday's week, which is not there on a Monday (TypeError). It now checks yesterday's row, and today's only when it is in that week.
- `web/e2e/fix-round-1.spec.ts`: the no-`/api/auth/me` check now covers `/start/account` too (R2-9), the landing line (R2-8), and the invite line is "Sam (<username>) invited you. ..." (R2-12). `test/api.test.ts` and `test/unit/fix-round-1-visitor.test.ts` accept the new invite name.

Later (seen, not fixed; not on this part's list):
- A real edge, not only a test one: someone whose week has already started (London, Monday) cannot accept a challenge sent by a friend whose week has not (Los Angeles, Sunday evening): "That week is over." (`src/routes/friends.ts:401`, the challenge's `week_start` against the accepter's own Monday). The API suite shows it every Sunday night to Monday morning UTC.

## Release 3: the big fixes and ages 13 and up (live) (27 September 2026, builder)

**Live: Worker version `18ac9a1d-9fed-4bd0-a559-d3cb0958f7a9`** (rollback: `9c698883`). Test site: `0c0a3518-6472-4527-b04f-ef7feb286bac`. Migrations 0013 (tick_awards) and 0014 (age_band) applied to the test D1 and the live D1 before each deploy. Parts 1-3 (R2-1..R2-7, ages 13 and up, the quiz notice, sign-in limits R2-4/R2-5) are now live.

| Check | Result |
|---|---|
| git status clean; log | e6612b9, 5fc72bb, cc8d0bf, dc42d20, 90c3541, 1fd274a |
| typecheck (server, web) | exit 0, exit 0 |
| unit | 160 tests, 159 pass, 0 fail, 1 skipped (the BACKEND-SPEC skip) |
| web `npm test` | 139 pass, 0 fail |
| check-style | 0 hits (235 files) |
| local D1 | fresh (the old one moved to `attic/local-d1/`, git-ignored), 14 migrations, 200 exercises |
| API suite, local, once | **800 passed, 0 failed, 3 skipped** (518 s) |
| e2e, local, once | 22 passed, 3 failed (1.2 h). All 3 were test-only (below); after the test fixes the 3 specs rerun: part-b 2/2, part-e 2/2, phase-c-screens 1/1 passed |
| test site | migrate:test (0013, 0014), deploy:test, `/api/health` ok, both models online; final-fixes-1 + final-fixes-2 specs: **4 passed** |
| live | migrate (0013, 0014), deploy, `/api/health` ok at once, text and vision models online |
| live, read-only | `/signin` shows "New here? Take the quiz to sign up."; `/start` question 1 "How old are you?" (Under 13 / 13 to 17 / 18 or older), "Question 1 of 20"; landing 200 at 390 and 1440, no sideways scroll, no page errors. Screenshots `web/shots/live-final/` (looked at) |

Test-only fixes (no product change):
- `part-b.spec.ts` and `part-e.spec.ts`: question 1 is the age question now; they clicked "Yes" / the first choice ("Under 13", which stops the quiz) and waited 15 minutes. They now answer "18 or older", with click and URL timeouts.
- `phase-c-screens.spec.ts`: the old "No → This app is for adults." check is now "Under 13 → Confidence is for ages 13 and up."; and the task-sheet part took the first task of a slot only if it was not a breathing task, so a model plan with breathing first everywhere crashed it (`p.slots[slot] is not iterable`). It now takes the first non-breathing task that can move down, and says the plan's shape if there is none.

Later (seen, not fixed; not on this part's list):
- `/signin`: the words "New here?" are almost invisible (colour `--t2` #131412, a surface colour, on the #0c0d0c card); the link "Take the quiz to sign up." is fine. `web/src/components/AgeQuestion.css` line 5: `var(--t2)` should be a text colour such as `var(--muted)`. Live now.
- A full local e2e run takes 1.2 h with one worker; a hung click waits the whole 15-minute test timeout (only `flow.ts` sets its own click timeouts).

## Final fixes part 3: sign-in limits (R2-4, R2-5) and two text fixes (27 September 2026, builder; not deployed)

| Fix | What changed | Proof |
|---|---|---|
| R2-4 | Sign-in emails: at most **4 an hour per connection** on top of 10 a day per connection and **80 a day for the whole app** (kept). A connection is an IPv4 address or an IPv6 /64 block. Refused: 429 `email_day_limit`, reason `connection_hour`, "Too many sign-in emails from this connection this hour. Try again in N minutes."; the refused send spends nothing. 8 connections flooding for an hour now send 32 at most (before: 80). | unit `final-fixes-3.test.ts` (3 tests); API suite R2-4 check (local) |
| R2-5 | After 20 wrong codes for an address: a **1-hour pause** (was: until 00:00 UTC). While paused, `POST /api/auth/code` answers 429 `code_locked` (reason `wrong_codes`) and **sends no email**, and verify refuses every code; both say "Too many wrong codes for this address. Try again in N minutes." After the hour the count starts at 0; wrong codes older than 24 hours are forgotten. | unit `final-fixes-3.test.ts` (3 tests), `fix-round-1-mail.test.ts` R1-11 updated |
| FOR-ETHAN.md | "up to 100 a day" → 80 (Google allows 100; the app stops at 80). | read |
| Privacy | New line: "To stop abuse, the sign-in limits keep your connection's address (IP address) for at most 2 days, to count sign-in emails and tries." (the hourly clean-up deletes `day:` rows after 2 days, the rest after 20 minutes). | unit test reads the page and the clean-up |

Keys: `day:mailhr:<connection>` (per clock hour) is new; `day:wrong:<email hash>` now holds the count and when it began, or when the pause began. No migration. `x-test-mail-caps` takes an optional 4th number (hourly cap). Web: the code step's fallback text for `code_locked` now says "Try again in an hour." README and API.md updated.

Tests: typecheck (server, web) exit 0; unit **160 tests, 159 pass, 0 fail, 1 skipped** (the BACKEND-SPEC skip); web **139 pass, 0 fail**; check-style 0 hits (235 files); API suite on the local copy (`--local --url http://localhost:8799 --no-write`): **797 passed, 3 failed, 3 skipped**. The 3 failures ("Quest Complete" badge, `GET /api/xp`, R1-5 untick) also fail at cc8d0bf without this part (796 passed, 3 failed): not from this part.

## Final fixes part 2: ages 13 and up, and the quiz notice (27 September 2026, builder; not deployed)

Ethan's two decisions of 27 Sep 2026, in one commit, `Final fixes 2/5: ages 13 and up, photos of the person off under 18, quiz notice`.
Checked on the local copy only (nothing sent to the Cloudflare test site or live). **Migration `0014_age_band.sql` must be applied to the test and live D1 before this Worker is published** (`npm run migrate:test`, `npm run migrate`).

| Change | What changed | Checked by |
|---|---|---|
| Question 1 | "How old are you?" with "Under 13", "13 to 17", "18 or older" (`age_band`, `src/seed/quiz.json`; labels in web `quiz.ts`). An older `age_18: true` (saved, or in a browser mid-quiz) still reads as 18 or older. | unit `final-fixes-2`, web `final-fixes-2` |
| Under 13 | The quiz stops at question 1 with the kind stop screen ("Confidence is for ages 13 and up."); the answers, the age and the invite are dropped from the browser; no code is asked for. The server refuses `under_13` in answers (on the code, and PUT answers) and in confirm-age. On `/age` and the signed-in `/start/account`, "Under 13" deletes the account the sign-in just made (`DELETE /api/account`) and shows the stop screen. | unit, e2e `final-fixes-2` (quiz stop, and `/age` deleting the account) |
| Age band on the account | `users.age_band` ('13_17' or '18_plus'); existing confirmed accounts set to '18_plus' (and a NULL band reads as 18 or older). `POST /api/auth/confirm-age { age_band }`; the older `{ confirmed: true }` = 18 or older; the first answer stays. `GET /api/auth/me` has `user.age_band`. The gate `age_required` opens for either band. | unit |
| Asked one time only (R1-16 kept) | `/age` and the signed-in `/start/account` ask the same three-answer question (no more "I am 18 or older." tick), only when neither the account nor the quiz gave it. | e2e (no age question on the email step; no `/age` after the code for a quiz sign-up) |
| 13 to 17: photos of the person off | Server: `POST /api/coach/scan/physique`, `/scan/posture`, `/scan/outfit` and `/api/progress-photos` answer 403 `photos_18` ("Photo scans of you open at 18.") before reading the photo. App: Coach lists four tools with that line, the three scan screens show only that line, Train's progress photos show only that line. Food and ingredient photos and everything typed stay on. `src/prompts/moderation.ts` unchanged. | unit (all four refused, food not, adult not), e2e (13 to 17 in the app) |
| Terms and Privacy | Terms 1: "You must be 13 or older. If you are under 18, a parent or guardian must agree to these terms."; Terms 4 and Privacy: for 13 to 17 no photos of the person are taken or kept (`src/routes/legal.ts`, the sample copy in web `mock.ts`). | unit |
| The quiz notice | "New here? Take the quiz to sign up." linking to `/start`, on `/signin` (email and code steps) and on question 1 when an unknown email signed in without the quiz. | e2e |
| Tests and docs | e2e helpers (`flow.ts`, `fix-round.spec.ts`, `fix-round-1.spec.ts`, `phase-c-screens.spec.ts`) answer the new question; `API.md` regenerated (`photos_18`, the confirm-age body). | e2e `fix-round-1`, `final-fixes-1`, `fix-round` all pass on the local copy |

## Final fixes part 1: Today (27 September 2026, builder; not deployed)

The Today screen's five findings from `BUGHUNT-2026-09-27-round-2.md`, all in one commit,
`Final fixes 1/5: Today (R2-1, R2-2, R2-3, R2-6, R2-7)` (its hash is in `git log`; a commit cannot name its own).
Checked on the local copy only (nothing sent to the Cloudflare test site or live).

| Fix | What changed | Commit | Checked by |
|---|---|---|---|
| R2-1 | A day tapped and left before its answer came is forgotten (`forgetLoading`, web `data/calendar.ts`, run by `useCalendar`'s clean-up), so tapping it again loads it. | Final fixes 1/5 | web `test/final-fixes-1.test.ts`; e2e `e2e/final-fixes-1.spec.ts` (fails without the fix: the day stays grey, checked) |
| R2-7 | Tapping a task row opens the task; only the tick box ticks (`TickBox`: a `role="checkbox"` button, its tap area the whole tick column of the row). Unticking takes back the XP the tick paid (rule below). | Final fixes 1/5 | unit `test/unit/final-fixes-1.test.ts`, `fix-round-1-xp.test.ts` (R1-5 updated); web test; e2e `final-fixes-1.spec.ts` |
| R2-6 | On a phone (560 wide and under) the day's tasks come right after the plan header; the score card, the week and the quests follow. A new person at 390 x 844 sees the first task and its tick box without scrolling. | Final fixes 1/5 | e2e `final-fixes-1.spec.ts` (no scroll, box inside the window and on top); web test |
| R2-2 | Today moves to the new day by itself: at the device's local midnight, when the page comes back (focus or visibility, at most once in 5 s) and after a failed tick; it says "A new day. <day> is closed; here is today." above the list. A failed tick's message sits under that task's title. | Final fixes 1/5 | e2e `final-fixes-1.spec.ts` (a 500 tick: message by the task; the time zone moved past midnight: the tick's 400 moves Today on; focus moves it back); web test |
| R2-3 | Quests made in the week someone joins are sized to the days left (rule below); Today's quest line says so. | Final fixes 1/5 | unit `final-fixes-1.test.ts` (the formula and a Sunday join through the app); web test |

**The untick rule (R2-7).** XP from a task lives exactly as long as the task stays ticked. Unticking takes back
what that tick paid: the task's XP; the badges that tick earned and their XP; one step off each quest it moved
(a quest that drops below its target is open again and its 150 XP goes); one step off this week's challenges on
the same metrics; and the claim that stopped a second pay, so ticking it again pays again, once. The day's streak
step and its 20 XP go when the last done task of that day is unticked (the streak is put back as it was). What a
tick paid is written down in a new table, `tick_awards` (migration **0013**, additive; removed with the account and
in the export). A tick made before this change has no record, so its untick takes nothing back.
`POST /api/tasks/:id/uncomplete` now also answers `xp_taken_back`.

**The join-week rule (R2-3).** A quest made for the week someone joined, when they joined after its Monday, has
target = ceil(target x days left / 7), at least 1 (the join day counts; joined on the Sunday: 1 day, so "20
tasks" is 3, "5 conversations" 1, "2 workouts" 1). Its XP stays 150. Every later week is whole. Quests already
made before this change keep their targets.

**Before the next deploy:** migration 0013 must be applied to the test and live D1 (the release step does this).
The remote API suite (`test/api.test.ts`, phase 2 section) now expects the untick to take the XP back.

**Fix (27 Sep 2026): the 3 failing API suite checks.** The product was right; the checks tested the old rules.
On a late day of the join week (the run was a Sunday: 1 day left, quest targets of 1) the first ticks already
finish quests, so "Quest Complete" can come before the custom quest and the total can pass Rookie. The badge
check now accepts "earned here, or earlier, never twice"; the `GET /api/xp` check reads the rank from the total
and the `ranks` list. R1-5 now checks the R2-7 rule: the untick takes back what the tick paid, the second tick
pays once more, and the total ends as after one tick. Local suite (`--local --no-write`): **800 passed, 0 failed,
3 skipped**; unit 160 tests, 159 pass, 0 fail, 1 skipped; web 139 pass, 0 fail.

## Release 2 (local test run): the calendar and fix round 1 (LIVE, 27 September 2026, builder)

**Result: live.** The full run was green on a local copy on the Spark, the three new specs were green on
the Cloudflare test site, then the live deploy: version **9c698883-98b2-41b3-87ee-7f44b88cc28d** (18:35 UTC),
health ok with both models online on the first check. Rollback kept: `node ops/wrangler.mjs rollback
7931aa83-dc8b-45b5-b951-584d7e473eaa` (Release 1; not needed).

**Step 1, the local copy (commit 1fd274a, `Tests: a local mode against a local D1 on the Spark`):**
`ops/local.mjs` (`setup` / `start` / `stop` / `sql`): the `[env.test]` Worker under `wrangler dev --local` on
http://localhost:8799 (listening on 127.0.0.1 only, 8 GB scope cap), a local D1 (`.wrangler/local-test`, every
migration 0001-0012 and `test/seed-test.sql`, `llm_base_url` = the gateway on 127.0.0.1:8084), `.dev.vars` from
`~/ethan/secrets` (the TEST Worker's secret names; chmod 600; never printed; no mail key), wrangler always run
with no Cloudflare token. The API suite's `--local` and the e2e's `E2E_LOCAL=1` send every TEST D1 query to the
local D1; the defaults are unchanged. README "The local copy on the Spark" has the commands.

Deviations, each needed for the local copy (all in 1fd274a):
- **`localhost`, not `127.0.0.1`:** in the first local e2e 12 of 21 failed; 11 passed once the address was `localhost` (the 12th was part-e, below): the `sid` cookie is Secure,
  and Playwright's API requests do not send a Secure cookie over http to `127.0.0.1` (a probe: 401), but do to
  `localhost` (200); the browser itself sends it to both.
- **`src/lib/push.ts`, test path only:** the test Worker's own sink origin now matches exactly with its scheme and
  port, and the sink's VAPID check accepts a subject equal to its own origin, so the local copy's http sink works
  (the first local suite had 13 push checks fail on `http:` and `bad_sub`). The live Worker has no
  `TEST_MAGIC_BYPASS`, so neither path exists there; the TEST Worker's origin is https with no port, so it behaves
  as before. Unit tests added (`phase5.test.ts`).
- **Owner dashboard:** the TEST Worker's `ADMIN_DASHBOARD_HASH` has no file on the Spark, so `.dev.vars` gets the
  hash of a random password nobody knows (same "wrong password" answers; the right-password checks stay skipped,
  as on the TEST Worker).
- **The request-log check** (`d1` for `GET /api/plan/today`) reads `log/local-worker.log` under `--local`
  instead of `wrangler tail`.
- The suite's read-only looks at live (health, secret names, the live exercise count, the live push-sink 404) still
  ran from the local runs; nothing wrote to the live or the test D1.

**Test-only failures found and fixed (all in 1fd274a; the calendar and fix-round-1 specs had never run before):**
- `web/e2e/calendar.spec.ts` counted every tap row on Today, the quests table's too (3 tasks + 3 quests = 6):
  now only the day's own table.
- `web/e2e/part-e.spec.ts` expected four links in the Menu sheet; fix round 1 (R1-13) added "Sign in":
  now the four numbered links, and "Sign in" checked on its own.
- API suite R1-14 assumed the invite's owner had a name or username; user X has neither: the check now
  proves "valid, name null" first, then gives X a username and checks the name (one check more).
- API suite "http endpoint → 400" under `--local`: the sink itself is http there, so an http push host
  (`http://fcm.googleapis.com/...`) stands in.
No product failure was found.

**Step 2, the full run on the local copy (all on 1fd274a, `git status` clean, fresh local D1):**
1. `git log --oneline -12`: 1fd274a Tests: local mode, d96504e, f6749fd, 1964cb2, 3104316, b837a5f, e702d7c,
   e35c356 (fix round 1), 87486c1 (calendar merge), 6134a76 (Release), a6e11e2, c29b93a.
2. `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; `npm run test:unit` **142 tests, 141 pass, 0 fail,
   1 skipped** (the BACKEND-SPEC skip); web `npm test` **132 pass, 0 fail**; `check-style` **0 hits** (232 files).
3. API suite, three runs in a row (`--local --url http://localhost:8799 --no-write --phase R2-local`):
   - `Phase R2-local: 799 checks passed, 0 failed, 3 skipped   (518 s)` (17:31-17:40 UTC)
   - `Phase R2-local: 799 checks passed, 0 failed, 3 skipped   (601 s)` (17:40-17:50)
   - `Phase R2-local: 799 checks passed, 0 failed, 3 skipped   (720 s)` (17:50-18:02)
   Skipped: the three owner-password checks (DASHBOARD_PASSWORD not set).
4. `npm run e2e` (`E2E_LOCAL=1 E2E_BASE_URL=http://localhost:8799`, Playwright in an 8 GB scope):
   **`21 passed (30.6m)`** (18:02-18:33 UTC), calendar, calendar-landing and fix-round-1 included; "test D1 users
   left from this run: 0". Logs: `log/r2-local-*.log`.

**Step 3, the Cloudflare test site:** `npm run deploy:test` → version **adfd697a-9910-49b6-b79f-2ca83b18988b**;
`/api/health` `{"ok":true,...,"db":"ok","text_model":"online","vision_model":"online"}`. Then
`calendar.spec.ts`, `calendar-landing.spec.ts`, `fix-round-1.spec.ts` against
https://confidence-test.ethannikhil661.workers.dev: **`4 passed (1.7m)`**, no allowance errors. The page there
answers `X-Frame-Options: DENY` and `frame-ancestors 'none'` (R1-28's `_headers`, first seen on Cloudflare).

**Step 4, live:**
1. `d1 migrations list confidence --remote`: "No migrations to apply!" (0001-0012 applied; none new since 6134a76).
2. Running before: **7931aa83-dc8b-45b5-b951-584d7e473eaa** (100%). `npm run deploy` → **9c698883-98b2-41b3-87ee-7f44b88cc28d**.
3. `/api/health` at 18:35:29 UTC, first try: `{"ok":true,"version":"0.7.0","db":"ok","r2":"not_used","text_model":"online","vision_model":"online"}`.
4. Read only (`node web/scripts/live2-check.mjs`; any non-GET to `/api` would have been stopped; the pages made
   only `GET /api/quiz`): Terms (updated 2026-09-27) has no "invite only"; Privacy (2026-09-27) names Google Apps
   Script; the landing page at 390 and 1440 shows the sample day row (7 days, "Sunday 27 September, today, 4 of 6
   done", "4 of 6 done · 67%", 110 / 155 XP), no sideways scroll; the page answers `X-Frame-Options: DENY`;
   `/start` → `/start/1`, "Question 1 of 20", "Are you 18 or older?". Screenshots `web/shots/live2/`
   (`landing-390.png`, `landing-1440.png`, `landing-day-390.png`, `landing-day-1440.png`, `start-390.png`), looked
   at. (In `landing-day-390.png` the sticky top bar covers the week label: the crop scrolled under the bar; the
   page itself is right.) No sign-up, sign-in or code request on live; no suite or e2e against live.

**Clean-up:** the local Worker stopped by its PID (3106238 and the 5 processes it started; port 8799 free);
`.dev.vars` moved to `attic/release2-local-2026-09-27/` (git-ignored, chmod 600); the trial local D1 moved to
`log/local-d1-trials-2026-09-27/`, the final one left in `.wrangler/local-test` (both git-ignored);
`log/phase.json` set back to F. `API.md` regenerated from the last local run (138 routes, 0 gaps; its examples
are from the local copy).

**Not verified:** a real phone; real mail (nothing was sent); that the local copy equals Cloudflare in every way
(the three specs on the test site and the live look above are the Cloudflare proof); the whole suite and e2e on
the TEST Worker itself (not run: its D1 allowance).

## Fix round 1: calendar merged, bug hunt round 1 fixed (27 September 2026, builder; BUGHUNT-2026-09-26-round-1.md)

**Result: done in code and tests; nothing deployed.** The calendar branch is merged into `master`
(87486c1) and the 30 findings of bug hunt round 1 are answered below. Not run today (the TEST D1 was
near its 100,000 daily writes): the API suite, `npm run e2e`, any deploy. The release step runs them.

**Step 1, the merge (87486c1, a merge commit):** conflicts in `PROGRESS.md` (both entries kept) and
`web/e2e/phase-c.spec.ts` (Fix 1's `landOnApp` / `reachApp` / `signInWait` plus the calendar's
`testD1` frozen-day setup). The calendar's own `freshAuthMinute` and `landOnApp` in
`web/e2e/calendar-days.ts` are gone; `calendar.spec.ts` uses Fix 1's (`quizToCode` waits for a fresh
minute itself, so the old double wait is gone). `API.md` regenerated. The worktree
`~/ethan/critique-clone/app-calendar` was clean (tracked files); its git-ignored files (`log/`,
`node_modules/`, `web/node_modules`, `web/dist-test`, `web/e2e-results`, `web/shots/k`,
`web/shots/k-live`) were **moved** to `app/log/calendar-worktree-2026-09-27/` first, then
`git worktree remove` ran. Branch `calendar` kept. (The app's branch is `master`, not `main`.)

| Bug | Severity | Answer | Commit |
|---|---|---|---|
| R1-1 new person marked down for days before joining | must | Fixed: the join week is planned from the join day on; the Monday rebuild, Stats completion and the week views count only days on or after the join day (older plans' rows are ignored). Reproduced by the new test (score 66 → 49 before; bars 61/82/52 → 73/87/66 after a perfect first day) | e35c356 |
| R1-2 no cap on sign-in emails across addresses | must | Fixed: 80 a day for the whole app, 10 a day per connection, the Gmail script's own "left" wins (20 or fewer = full); plain words. Reproduced (the bug hunt's drain: 120 of 120 accepted before; 80 after) | e702d7c |
| R1-3 Terms "Invite only" | must | Fixed: "Friend invites. Anyone with an email address can join..." (confirmed in code) | b837a5f |
| R1-4 Privacy names Resend and sign-in links | must | Fixed: codes from the owner's Gmail through Google Apps Script (Google), Resend only if that fails and for some reminders and the account-deleted email (confirmed in code) | b837a5f |
| R1-5 re-plan pays a task's XP twice | should | Fixed: unticked tasks stay through a re-plan; a library task pays once per day and task key. Reproduced by the new test (fails on the old code) | f6749fd |
| R1-6 time zone change resets daily limits | should | Fixed: a zone change carries today's counts to the new local date. Reproduced by the new test | f6749fd |
| R1-7 several focus sessions at once | should | Fixed: one guarded INSERT. Reproduced by the new test with the read held 20 ms (as a D1 trip) | f6749fd |
| R1-8 pre-join tasks tickable for XP and streak | should | Already fixed by the calendar merge (ticks on the task's own day only, 87486c1); the R1-1 test checks such a tick → 400, no XP, no streak | 87486c1, e35c356 |
| R1-9 focus % is the model's guess | should | Fixed: counted from the rows (17 of 28 → 61%). Reproduced by the new test | f6749fd |
| R1-10 6 emails across a 15-minute edge | should | Fixed: a sliding window (3 in any 15 minutes); the old test that locked the bug in is replaced. Reproduced (the old code lets the 4th through) | e702d7c |
| R1-11 unlimited code guesses per address | should | Fixed: 20 wrong codes per address a day, then `code_locked` until 00:00 UTC. Reproduced by the new test | e702d7c |
| R1-12 API suite writes the live D1 by default | should | Fixed: `test:api` passes `--no-write`; the suite writes only with `--write-live`; the status line is escaped (confirmed in code) | 1964cb2 |
| R1-13 Sign in hard to find on a phone | should | Fixed: phone Menu sheet, under the hero's buttons (y=515 of 844 at 390), desktop bar (screenshots) | 3104316 |
| R1-14 invite link does not say who invited | should | Fixed: "Sam invited you. Take the quiz and you will be friends." via `GET /api/auth/invite` | 3104316 |
| R1-15 email step does not say what comes next | should | Fixed: "We email you a 6-digit code. No password." | 3104316 |
| R1-16 18+ asked twice | should | Fixed: kept quiz question 1 (the one the server needs, before any personal answer); the email step's checkbox is gone | 3104316 |
| R1-17 wide email step dead space | should | Fixed: "What happens next" tile beside the form at wide widths | 3104316 |
| R1-18 wrong-code message far from the field | should | Fixed: right under the field (8 px), error style, read out | 3104316 |
| R1-19 two workout targets on Today | should | Fixed with words: the person's own number is labelled "Workout goal" (Today, Train); the quest keeps its own target | f6749fd |
| R1-20 "110 / 155 XP · 67%" reads as an XP share | nit | Fixed: "4 of 6 done · 67%" and "110 / 155 XP" (landing and Today) | 3104316 |
| R1-21 caption promises minutes phones hide | nit | Fixed: "...each with the XP it earns." | 3104316 |
| R1-22 signed-in /signin and /age do not move on | nit | Fixed: both go on to /app (or the saved return path) | 3104316 |
| R1-23 404 "Go to Today" for a visitor | nit | Fixed: "Home" when signed out, "Go to today" when signed in | 3104316 |
| R1-24 question 1 shows earlier answers' scores | nit | Fixed: "From your earlier answers." with Start over | 3104316 |
| R1-25 first-friend badge late after invite sign-up | nit | Fixed: both badge checks at sign-up. Reproduced by the new test | f6749fd |
| R1-26 FOR-ETHAN.md contradicts itself | nit | Fixed: the old line marked as history | b837a5f |
| R1-27 TRUTH.md "No Google" | nit | **Not changed here, on purpose:** TRUTH.md must change on the Mac and the Spark together (rule 10); for the manager. Suggested words for the Confidence row: "Spark only for models: the Worker, then a quick tunnel, then the gateway on 8084. No NVIDIA, no Google model. Sign-in codes are emailed through Ethan's Gmail by a Google Apps Script (since 27 Sep 2026); Resend is the fallback." | none |
| R1-28 pages can be framed | nit | Fixed: `X-Frame-Options: DENY` + `frame-ancestors 'none'` on Worker answers and via `web/public/_headers` (not yet seen on Cloudflare) | 1964cb2 |
| R1-29 e2e live guard case-sensitive | nit | Fixed: case-insensitive | 1964cb2 |
| R1-30 weak tests | nit | Fixed: pepper-in-hash, safeEqual use, no bypass in the live vars; part-a / part-b clean-up failures now fail; tests for R1-1, R1-5, R1-6, R1-7, R1-8 added | 1964cb2 and the commits above |

**Choices made alone:**
- R1-2 numbers: 80 a day (20 of Google's 100 spare: Ethan's own `gmail-script-check` emails, and
  Google counts a rolling 24 hours while the Worker counts UTC days) and 10 per connection a day (a
  person needs 1-3; room for a shared home, office or phone-network address; one flooding address
  gets at most an eighth). The test Worker counts only sends that ask with `x-test-mail-caps`, so
  suite and e2e runs from the Spark's one address never use up a day. No paid service, no account.
- R1-6: the limits stay per local day (so "resets at midnight" stays true); a zone change copies
  today's counts to the new date instead of moving limits to UTC days.
- R1-7: a one-statement guarded INSERT instead of a partial unique index: no migration, so no risk
  from a live row that already has two running sessions.
- R1-11: 20 wrong codes a day, then locked until 00:00 UTC, the right code included. This lets a
  stranger lock one address out of codes for the rest of a day (a password still works); judged
  better than about 1,440 guesses a day.
- R1-16: kept question 1 (it gates the quiz before any personal answer, and `/api/quiz/complete`
  refuses without `age_18 = true`); `/age` stays for a sign-in on another device.
- R1-19: words, not one number (the quest picker was left alone).
- R1-22 / R1-23: a local "was signed in" hint (`localStorage.session_hint`), so /signin, /age, the
  404 and the invite landing ask `/api/auth/me` only then (a signed-out visitor makes no request
  that answers 401, which Chromium logs to the console and the e2e watchers count as a problem).
- Terms and Privacy are dated 2026-09-27 (the day the words changed), not the deploy day.
- The Gmail script's own count only raises the day's counter (never lowers it).

**Checks run here (27 Sep 2026), on the final code:**
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; the e2e files type-checked alone: only
  the old `e2e/d1.ts` error (untyped `ops/wrangler.mjs`), nothing new.
- `npm run test:unit`: **137 tests, 136 pass, 0 fail, 1 skipped** (the BACKEND-SPEC skip; was 120 after
  the merge). New: `test/unit/fix-round-1-{join,mail,legal,xp,visitor,safety}.test.ts` (17 tests,
  the whole Worker on an in-memory D1). Run on the code **before** each fix, the join, mail and xp
  tests fail (R1-1, R1-2, R1-5, R1-6, R1-7, R1-9, R1-10, R1-11, R1-25), and pass after.
- web `npm test`: **132 pass, 0 fail** (was 126; new `web/test/fix-round-1.test.ts`).
- `node scripts/check-style.mjs`: **0 hits** (232 files). `node ops/gen-api.ts --check`: up to date
  (138 routes, 0 hardening gaps). `npm run build:web:test` built; its `sw.js` does not list `_headers`.
- `truth-check README.md PROGRESS.md FOR-ETHAN.md`: clean.
- Screenshots: `node web/scripts/x1-shots.mjs` → 33 in `web/shots/x1/` (landing top, menu and sample
  day; question 1 with earlier answers; the email and code steps; Today; Train; /signin's wrong code;
  404; Terms; Privacy; at 390, 360 and 1440), from `web/dist-test` served by the script, 0 requests
  reaching a Worker, no sideways scroll on any. Looked at.
**Not run / not verified:** the API suite (new sections "fix round 1 (R1-2)" and "fix round 1 (R1-5,
R1-6, R1-7, R1-14, R1-28)", the updated first-plan and legal checks), `npm run e2e` (the new
`fix-round-1.spec.ts` and every spec changed here; also the calendar's K2 specs), anything on the TEST
or live Worker, that Cloudflare applies `_headers`, a real phone, real mail and the Gmail limit
really running out. The bug hunt's "Not reproduced" list (hourly batch sizes, scans quest, Resend
notifications reaching only Ethan, invite redeem uses, chat refund, push endpoint takeover) was not
in this round.

## Release: sign-in codes, no invite gate, Aivorlabs mark, landing clean-up (LIVE, 27 September 2026, builder; second try)

**Result: live.** Every check on the TEST Worker was green, then the live deploy: `CODE_PEPPER` on, migration 0012
applied, code deployed, health ok, one real code sent to Ethan's own address (Resend), then the Gmail script
switched on and one real code sent to his second address (through the script).

**Step 1, TEST Worker (commit a6e11e2, `git status` clean):**
- `git log --oneline -7`: a6e11e2 Fix 3, c29b93a Fix 2, 6395cf1 Fix 1, fad3f33 Release check (stopped), 1d4c425
  Part E, 04e0967 Part D, 6b1a5cf Part C.
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; `npm run test:unit` **112 tests, 111 pass, 0 fail,
  1 skipped** (the BACKEND-SPEC skip); web `npm test` **119 pass, 0 fail**; `check-style` **0 hits** (225 files).
- `npm run deploy:test`: version **06ac8b54-11ce-40ee-9731-9e2a9fccc6d4**; TEST health ok, db ok, both models online.
- API suite, three runs in a row, same code (`--phase F --no-write`); the GPU had only the llama servers on it:
  - `Phase F: 763 checks passed, 0 failed, 3 skipped   (656 s)` (01:35-01:47 UTC)
  - `Phase F: 763 checks passed, 0 failed, 3 skipped   (699 s)` (01:47-01:59)
  - `Phase F: 763 checks passed, 0 failed, 3 skipped   (698 s)` (01:59-02:11)
- e2e: Fix 1's two green runs did **not** count (since 6395cf1, `src/lib/email.ts` (Fix 3) and `ops/` (Fix 2)
  changed), so one full run, Playwright in a scope capped at 8 GB, no swap, started 75 s after the suite:
  **`17 passed (30.5m)`**, exit 0 (02:12-02:43 UTC); walk: "test D1 users left from this run: 0".
  Logs: `log/rel2-*.log`.

**Step 2, live (https://confidence.etmarnadi.workers.dev):**
1. `secret put CODE_PEPPER` (from `~/ethan/secrets/confidence-code-pepper`, never printed): `Success! Uploaded
   secret CODE_PEPPER` (this made version ae60766e-9373-48a2-b7cf-e7388e279848: the old code plus the pepper).
2. `npm run migrate`: `0012_sign_in_codes.sql ✅` ("Executed 3 commands"), the only one waiting.
3. `npm run deploy`: version **d121c4f1-2059-4b08-b474-b4957b72c6cb** (02:43 UTC). Running before the release:
   **147ec444-7e3e-43c6-ae24-90c269e09495** (24 Sep 22:14 UTC) = the rollback target for the old code
   (`node ops/wrangler.mjs rollback 147ec444-7e3e-43c6-ae24-90c269e09495`); not needed.
4. `/api/health` at 02:43:54 UTC, first try:
   `{"ok":true,"version":"0.7.0","db":"ok","r2":"not_used","text_model":"online","vision_model":"online"}` (no `invite_only`).
5. Read only: `POST /api/auth/magic-link` → **404**, `GET /api/auth/verify` → 404. Landing page at 390 and 1440:
   200, the Aivorlabs link (https://aivorlabs.etmarnadi.workers.dev, new tab) in the top bar and the footer, the
   menu "How it works / A sample day / Ranks / FAQ", no sideways scroll (390/390, 1440/1440), no "invite code"
   words. `/start` → `/start/1`, "Question 1 of 20, Are you 18 or older?", no invite words. Screenshots
   `web/shots/live/landing-390.png`, `landing-1440.png`, `start-390.png`, looked at: the symbol alone at 390, symbol
   + "AIVORLABS" at 1440, the example tag and "Sun 27 Sep", question 1.
6. One code to `etmarnadi@gmail.com` (02:45:47 UTC, no test headers, sent once):
   `{"sent":true,"expires_in_seconds":900,"resend_after_seconds":60}` HTTP 200, no code in it. Its log lines
   (`wrangler tail --format json` on live): `{"email":"sent","subject":"sign-in code"}` (the Resend path: no `via`)
   and `{"route":"/api/auth/code","method":"POST","status":200,"ms":476,...}`, no exception.
7. `secret put GMAIL_SCRIPT_URL` and `GMAIL_SCRIPT_SECRET` (from the two files, never printed): both `Success!`
   (versions 032f6d65-bf9a-493f-9d3d-61a92f91e0f7 and **7931aa83-dc8b-45b5-b951-584d7e473eaa**, the one running now,
   same code). Live secret names now: ADMIN_DASHBOARD_HASH, ADMIN_TOKEN, CODE_PEPPER, GMAIL_SCRIPT_SECRET,
   GMAIL_SCRIPT_URL, LLM_API_KEY, RESEND_API_KEY, SESSION_SECRET, VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY. Health again ok.
   One code to `etmarnadi8932@gmail.com` (02:46:21 UTC, sent once): `{"sent":true,"expires_in_seconds":900,
   "resend_after_seconds":60}` HTTP 200 in 3.2 s. Log: `{"email":"sent","via":"gmail_script","subject":"sign-in
   code","left":97}`, route 200 in 3,085 ms, no exception.
8. Not done, as told: no sign-in with either code, no other live user, no suite or e2e against live.

**Not verified here:** that either email arrived (the manager checks the two inboxes); a real iPhone.
**Seen, not touched:** a `wrangler tail --env test --format json` from the first release check (pid file
`log/rel-tail.pid`, 1127418) is still running; not started by this step, left alone.

## Fix 3: a slow Gmail script counts as sent, Resend only when it clearly failed (27 September 2026, builder)

**Result: done in code and unit tests; not deployed** (no deploy was allowed; the live Worker runs the old code until
the next approved live deploy).

- **Why:** Ethan's Gmail script is up and proven (two check emails, 26 Sep 20:31-20:32 UTC). Google's reply takes
  4.9 s to over 20 s (the script itself under 2 s). At 8 s the Worker gave up and tried Resend, which reaches only
  Ethan: a stranger could get the code and still read "could not send".
- **Changed, `src/lib/email.ts`:** `GMAIL_SCRIPT_TIMEOUT_MS` 8 s → 20 s. `sendViaGmailScript` now also tells a reply
  that timed out or broke off after Google's 200 (`timeout`, `cut_off`) from the rest. `sendSignInCode`: on
  `timeout`/`cut_off` it answers sent and logs `{"email":"gmail_timeout","via":"gmail_script","counted_as":"sent",
  "fallback":"none"}` (or `gmail_cut_off`), with no Resend, with or without a Resend key; Resend is tried once only
  on `network` (no answer at all), `http_<non-2xx>`, `unreadable` (a Google page, not the script's JSON) or
  `refused` (`ok: false`). `scriptClearlyFailed()` holds that rule.
- **Tests, `test/unit/part-c.test.ts`** (15, network faked, no mail): the 8 s test replaced; new: the 20 s constant
  and the rule; a time-out → sent, `gmail_timeout`, no Resend (with and without a Resend key); a 200 whose body then
  times out or is cut off → sent, no Resend; a slow answer inside the wait is not cut short; the whole Worker's
  `POST /api/auth/code` with a script that never answers → 200 `sent: true` after 20.0 s, no Resend. The old cases
  (refused, 500, 403, a Google page, network → Resend once) still pass. A mutation (every failure to Resend) fails 4
  of the new tests.
- **`ops/gmail-script-check.mjs`:** prints how long Google took; a time-out or cut-off says "not proven, look in the
  inbox". Not run (it sends real mail).
- No `GMAIL_SCRIPT_*` secret was put on either Worker.

## Fix 2: the tunnel heals itself (27 September 2026, builder)

**Result: done.** The heal timer is on; one fault test passed: the test and live Workers said both models online
again **17 s after the fault ended**, with one `RESTARTED` line and nobody touching anything.

**The outage it answers (26 Sep 2026 18:10-19:40 UTC):** live `/api/health` said `text_model: offline` (both models)
for 90 minutes. Cloudflare had dropped the quick tunnel on its side; cloudflared stayed alive printing
`Register tunnel error ... "Unauthorized: Tunnel not found"` (347 lines in `log/tunnel.log`), so `Restart=always`
never fired and the announce kept saying "unchanged". The manager restarted `confidence-tunnel` by hand at 19:40.

**Changed (`ops/`, README, PROGRESS, one new unit test; nothing deployed, no product code):**
- `ops/heal-tunnel.mjs` + `ops/units/confidence-tunnel-heal.{service,timer}` (symlinked into
  `~/.config/systemd/user/`, timer enabled): every minute, `/text/v1/models` and `/vision/v1/models` on the tunnel's
  current public address, with the model key, as the Worker's health does. A miss counts only while the gateway on
  127.0.0.1:8084 answers the same paths. After 3 misses in a row: restart `confidence-tunnel` only (at most once every
  5 minutes), wait up to 90 s for the new address, run the announce once. `log/heal.log`: one `RESTARTED` line per
  restart, one line per failed check, an `ok` line on recovery and at most once an hour. Same pattern as the
  receptionist's `door/heal.mjs` (robot-demo `2e3009f`).
- `ops/announce-tunnel.mjs`: the address reader takes only the address in cloudflared's banner box (never
  `https://api.trycloudflare.com`, never an address from an ERR/WRN line; the latest good one wins); split into
  exported functions (`newestAddress`, `currentAddress`, `runOnce`) so the heal and the tests can use it. The timer
  runs it exactly as before. **Seen for real during the fault test:** `log/tunnel.log` line 1334 is
  `failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel" ...`; on the log up to that line the
  old reader answered `https://api.trycloudflare.com`, the new one the real tunnel address.
- `ops/tunnel-fault-test.mjs`: pauses cloudflared (SIGSTOP by its exact MainPID, and any new cloudflared the heal
  starts, by its own PID) for 240 s, then SIGCONT, watching both Workers' `/api/health` every 15 s.
- `test/unit/heal-tunnel.test.ts` (14 tests): the address reader (banner only, api.trycloudflare.com, error lines,
  latest wins) and the heal (three misses restart once and announce; "Tunnel not found" = Cloudflare 530 while
  cloudflared is alive; a paused tunnel; never twice in 5 minutes; a gateway down here is not counted; a failed
  restart; the key never in the log).

**The fault test (run once, 27 Sep 01:17:24-01:21:42 UTC, `log/tunnel-fault-2026-09-27T01-17-24-*.txt`):**
fault 01:17:25-01:21:26. Test Worker offline 31 s in. Heal: misses at 01:17:41, 01:18:41, 01:19:42 (each
`text: status 530, vision: status 530; the gateway answers here`), then the restart; the old (paused) cloudflared took
systemd's 30 s stop time-out, the new one was paused by the test, and after the SIGCONT it failed its first tunnel
request and systemd started a third one, which got `https://mails-onto-called-eight.trycloudflare.com` at 01:21:34.
`RESTARTED confidence-tunnel after 3 failed checks in a row (text: status 530, vision: status 530); new address
https://mails-onto-called-eight.trycloudflare.com in 114 s; confidence announced, confidence-test announced`
(01:21:36). **Test and live Workers both models online at 01:21:42, 17 s after the fault ended** (limit 360 s).
The heal's next check (01:21:41) missed once with ENOTFOUND (the Spark's DNS did not know the brand-new name yet) and
said `ok: the tunnel answers again` at 01:22:36; no second restart.

**Not proven live:** a real "Tunnel not found" from Cloudflare cannot be made on purpose. The pause is the same class
(cloudflared alive, the public address dead, systemd content), and the unit test feeds the heal Cloudflare's 530 while
the gateway answers. **Open (not mine to change):** `log/heal.log` is not in `~/ethan/tools/logrotate/ethan-logs.conf`;
it grows by about 24 lines a day when all is well.

## Fix 1: e2e sign-ins wait for a fresh rate-limit minute and fail fast (26-27 September 2026, builder)

**Result: done.** The full `npm run e2e` is green twice in a row (27 Sep 00:02-01:06 UTC, below), after a first
pair on 26 Sep was cut off by the TEST account's daily D1 write limit (not the tests, not the app). No test user is
left on the TEST D1.

**Changed (only `web/e2e/` and the docs; no product code, nothing deployed, the rate limit unchanged):**
- **One helper for the fresh minute:** `freshAuthMinute()` in `web/e2e/code.ts` (the `auth` bucket: POST
  `/api/auth/code`, `/api/auth/code/verify`, `/api/auth/login`, 10 a minute per IP in fixed whole minutes kept in
  the D1). `pageCode` and `apiSignIn` call it before their first request, so every sign-in of every spec starts in a
  fresh minute: `quizToCode` (and through it the shared `signUp`, `watch.ts` `newUser`, phase-f's `newUser` for both
  users, fix-round, phase-c, phase-c-screens, phase-d, phase-e, part-b, part-d), every `/signin` send (part-a,
  part-d, phase-c), part-e's quiz test (both sends), and the API sign-ins of `walk.spec.ts` and `shots.spec.ts`.
  The copies in part-a and part-d are gone. `sameMinute: true` skips the wait only for a second send inside a sign-in
  already started (part-a's new code after five wrong tries, part-d's send after the failed offline one).
- **No sign-in wait can hang:** `signInWait()` in `web/e2e/flow.ts` gives every wait of the sign-in steps its own
  limit (page load 60 s, each quiz screen, click and field 30 s, `/age` or `/app` after the code 180 s, Today's plan
  60 s) and fails with what it waited for, the last API answer the page got and the page's address, for example
  `sign-in code: POST /api/auth/code answered 500 server_error (page at …/start/account)`. The code send fails
  after 30 s with no answer, or at once on any status but 200 (with the error code). `landOnApp`, `reachApp` and
  `signUp` are shared; the four copies of the "age or app" steps in the specs are gone.

**The Phase F hang of the release check's run 1 (09:34-10:04 UTC), found in the TEST Worker's own logs** (Workers
Logs, read through the Cloudflare API with the test account's token via `ops/wrangler.mjs`): user A signed up at
09:34:13. For user B the runner's `GET /api/quiz` answered 200 at 09:34:21.329, then B's `page.goto("/start")`
fetched the app's script and style (both 200 at 09:34:21.4), and then **B's page made no request at all for 30
minutes**: not the page's own `/api/quiz`, not the lazy screen file, no code request, no 429 anywhere. (A's page, ten
seconds earlier, made those next requests within 0.2 s.) So the test was stuck in B's first page load or the wait
for `/start/1` after it, and **both had no limit** (Playwright's default for page loads, URL waits and clicks is
none; only the 30-minute test limit). Not a rate limit, not the product. Why the load stalled is **not proven**: at
09:34:21 exactly the Spark was removing a finished Docker container (its network links went down) and starting
another heavy Ethan's Game job; no memory kill is in the journal. With Fix 1 the same stall fails in 60 s with
"sign-in: waited 60 s for /start to load; last API answer: …", and the cleanup then still runs (in run 1 it failed
because the browser was already closed).

**Leftover test users (TEST D1 only), removed through the app's own route** (sign in with the test bypass, then
`DELETE /api/account`, 200 each): `sam_9348` (`c-fa-mui70hor9yx9@test.invalid`) and three more found there,
`a_muhslsqfhwgy`, `b_muhslsqfhwgy`, `e_muhslsqfhwgy` (`p1-muhslsqfhwgy-…`, an API suite run of 02:51 UTC that did not
clean up). Afterwards `SELECT COUNT(*) FROM users WHERE email LIKE '%@test.invalid'` → `[{"n":0}]` (11:12 UTC).
19 old `sign_in_codes` rows for `@test.invalid` addresses stay (codes, not users; not touched).

**Checks:** web `npx tsc --noEmit` exit 0; the e2e files, type-checked on their own (the web tsconfig leaves `e2e/`
out): the same single old error before and after (`e2e/d1.ts`, the untyped `ops/wrangler.mjs` import), nothing
new; web `npm test` **119 pass, 0 fail**.

**`npm run e2e`, full, Playwright in a scope capped at 8 GB, no swap:**
- Run 1 (11:13-11:44 UTC): **`17 passed (30.9m)`**, exit 0.
- Run 2 (11:44-12:01 UTC, started straight after): **`8 failed, 9 passed (16.9m)`**. From 11:54 UTC every
  `POST /api/auth/code` answered **500**: the Worker's log says `D1_ERROR: Your account has exceeded D1's free tier
  daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC)`. The TEST Cloudflare
  account's D1 wrote **104,789 rows** on 26 Sep (limit 100,000; by hour: 15,318 at 02:00, ~11-12,500 an hour
  03:00-05:00, 16,368 at 08:00, 10,572 at 09:00, 11,299 at 10:00, 8,230 at 11:00). One full e2e run writes about
  5,000-6,000 rows; the API suite and the earlier builds wrote the rest. Not the tests, not the product; no money
  spent (no upgrade). Run 2 left user `dee_9563` (part-d; its delete got the same 500).
- Waited for the limit to reset (00:00 UTC). At 00:01 `dee_9563` was deleted the same way (sign in, `DELETE
  /api/account` → 200); `@test.invalid` users on the TEST D1: `[{"n":0}]`.
- **Run 3 (27 Sep 00:02-00:33 UTC): `17 passed (31.0m)`**, exit 0.
- **Run 4 (00:33-01:06 UTC, started straight after run 3): `17 passed (33.0m)`**, exit 0.
  Phase F 4.2 and 5.0 minutes; "rate-limited answers during the run: 0" in both; walk: "test D1 users left from this
  run: 0" in both. The two runs wrote 10,777 D1 rows (00:00-02:00 UTC), about 5,400 each.
- Afterwards: `@test.invalid` users on the TEST D1 `[{"n":0}]`; web `npx tsc --noEmit` exit 0; web `npm test`
  119 pass, 0 fail.

**For the release attempt:** the TEST account allows 100,000 D1 rows written a day (00:00 UTC reset). Three API
suite runs (~11-16k rows each) plus a few e2e runs (~5.4k each) and a day of builds can use it up; read the day's use
first (Cloudflare GraphQL `d1AnalyticsAdaptiveGroups`, `rowsWritten`, with the test token through `ops/wrangler.mjs`).
Logs: `log/fix1-e2e-run1.log`, `-run2.log` (26 Sep), `-run1-b.log`, `-run2-b.log` (27 Sep).

## Calendar (K1): the day row on Today and the landing sample, checked without the Worker (27 September 2026, builder; CALENDAR-SPEC-2026-09-26)

**Status: K1 done; K2 (the API suite and e2e on the TEST Worker) not run.** Built in the worktree
`~/ethan/critique-clone/app-calendar` (branch `calendar`, from fad3f33), so `app/` and the sign-in
release were not touched. **Nothing deployed, no migration (none needed), no D1 touched, no API
suite, no `npm run e2e`.**

**Done:**
- **Server** (`src/routes/plans.ts`, `src/lib/calendar.ts`): `GET /api/plan/day?date=YYYY-MM-DD`
  (default today in the user's time zone), read only (never makes a plan), session + 18+, the
  user's own rows only, zod query, range 52 weeks before this week's Monday to the Sunday 4 weeks
  after this week (else 400), in the route table and the hardening audit (137 routes, 0 gaps),
  3 D1 statements. Answer: the day's tasks by slot with `status` (past: done / skipped / missed;
  today: done / skipped / todo; future: planned) and `xp_earned` (the task's own XP event, so a
  capped user-made task shows 0), the day's `summary`, the whole week's summaries, `plan` or null,
  `joined_on` / `before_joined`, `range`. `GET /api/plan/today` gained `week[].tasks`,
  `week[].done` and `joined_on` (`userCtx` now reads `users.created_at`, no extra statement).
- **Tick, untick and skip on the task's own day only** (`checkTaskDate`, also a breathing session's
  `plan_task_id`): another day → 400 `validation_failed`, "That day is over. Tasks can be ticked
  off only on their own day." / "That day has not come yet. You can tick this off on the day."
  **This is a change:** before, a task could be ticked up to 7 days back (BH-13). The spec asked
  for today-only; BH-13's streak rebuild stays in the code but no route reaches it now.
- **Today** (`web/src/screens/Today.tsx`, `components/DayRow.tsx`, `DayTable.tsx`,
  `day-table-model.ts`, `data/calendar.ts`, `data/day.ts`, `lib/days.ts`): the day row at the top of
  the task tile (a tab list; labels like "Tuesday 22 September, 3 of 6 done"; arrow keys, Home,
  End; today's number in the accent; "3/6" under past days and today). Today = the live list,
  unchanged. Other days look only: past = Task | Min | Earned | Status (Done / Skipped / Missed)
  and the strip from the earned XP; future = "You can tick these off on the day.", Task | Min | XP,
  no status, strip "6 tasks planned · 155 XP to earn"; no plan = "Next week's plan is made on
  Monday."; before joining = "Before you joined." Prev / Next move a whole week (same weekday
  picked), Today goes back. Days load once per visit; offline a day not yet loaded says "Needs a
  connection" with Try again. Sample mode: `mock.ts planDayFor` (Sam joined 1 Sep; this week's
  counts match `planToday.week`; 9 and 10 Sep match the streak calendar).
- **Landing** (`content.ts` `WEEK_PLAN` / `sampleDays`, `Marketing.tsx`): the same row over seven
  made-up days of library tasks (6 a day, evening review last, at most 155 XP): today on open
  (the visitor's date), earlier days done / missed, later days planned only. The earlier days
  reproduce Part E's numbers exactly (done 6, 5, 6, 4, 5, 3, 6; XP 155, 130, 155, 110, 135, 85,
  155; workouts Mon, Thu, Sat), so the chart, "XP this week", workouts and the strip still agree.
  No week buttons on the landing (one sample week). Visitors tick nothing.
- **Tests written for K2:** API suite: new sections "calendar K: tick, untick and skip on the task's
  own day only" (replaces the BH-13 late-tick section) and "calendar K: GET /api/plan/day" (today =
  plan/today's tasks, past = missed with 0 XP, another user's data never returned, no plan made
  for a future week, 4 bad dates → 400, both ends of the range, no session → 401); the phase 2
  freeze setup no longer ticks a day two days back (it expects 400, then writes that day's
  completion and the streak row in the TEST D1, as the suite already does elsewhere).
  `web/e2e/phase-c.spec.ts` frozen-day setup changed the same way. New e2e:
  `web/e2e/calendar.spec.ts` (sign up, tick today, tomorrow look only and refused by the Worker,
  back, yesterday "Before you joined", next / previous week, arrow keys, shots at 390/360/1440)
  and `web/e2e/calendar-landing.spec.ts`, helpers `e2e/calendar-days.ts`.

**Checks run here (27 Sep 2026):**
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0.
- `npm run test:unit` **102 tests, 101 pass, 0 fail, 1 skipped** (was 94; 8 new in
  `test/unit/calendar.test.ts` on the fake D1, including own data only, range, bad dates, 401/403,
  read only, and tick / untick / skip / breathing refused on other days). `test/unit/fake-d1.ts`:
  `batch` now returns each statement's rows (D1 does), which the tick route needs.
- web `npm test` **126 pass, 0 fail** (was 119; `test/calendar.test.ts` 6, `calendar-landing.test.ts` 1).
- `node scripts/check-style.mjs` **0 hits** (226 files); `npm run build:web:test` built;
  `node ops/gen-api.ts --check` "API.md is up to date" (examples from the suite run of
  26 Sep 09:15 UTC, copied read-only from `app/log/`; `/api/plan/day` has no example until K2).
- The new e2e specs: type-checked alone (strict), listed by Playwright. `calendar-landing.spec.ts`
  **passed once against a local preview** of `web/dist-test` (not the Worker; the page makes no
  API request). `calendar.spec.ts` needs the TEST Worker: **not run**.
- Screenshots: `node scripts/k-shots.mjs` against `vite preview` of `web/dist-test` on
  127.0.0.1:4791 (stopped by PID afterwards), sample mode, every `/api` request blocked (0 made):
  30 screens × (page + tile) in `web/shots/k/`: Today (today, Thu future, Tue past, next week,
  before joining) and the landing (real date: today and Tue; clock on Wed 23 Sep: today, Sat, Mon)
  at 390, 360 and 1440. Measured on every one: no sideways scroll, 7 days on 1 row, smallest day
  46.8 × 68 at 390, 42.6 × 68 at 360, 103.2 × 71 at 1440; week buttons ≥ 52.6 × 44; no overlap;
  arrow key from today selects and focuses yesterday. Looked at.

**Choices made alone:**
- Past days show "Earned" (the XP actually paid) instead of the task's XP; a done-then-unticked
  task is Missed with 0 (its XP event stays, XP never goes down).
- A day before the account was made says "Before you joined." even when the week's plan (made for
  the whole week on the first day) put tasks on it. The API still returns those tasks with
  `before_joined: true` (their status reads missed).
- Prev / Next keep the same weekday picked; range 52 weeks back, 4 ahead (the same as the server).
- Week buttons are words (Prev / Today / Next), because the icon set has no arrows.
- The e2e specs wait for a fresh `auth` minute themselves (like part-a at fad3f33). Fix 1's shared
  `freshAuthMinute` / `signInWait` in `app/` were not committed when this branch was made; K2 may
  switch the specs to them after the merge.

**Not verified:** anything on the TEST Worker (the suite's new checks, both e2e specs against it,
D1 statement counts through `wrangler tail`), a real phone or Safari, the "today in this week has
a later day" branch of the unit test on a non-Sunday (today is Sunday, so that branch was skipped).

## Release check: STOPPED before live (26 September 2026, builder; spec SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 "Done when")

**Result: nothing went live.** Every check was green except `npm run e2e`, which failed on all three full runs
(16 passed, 1 failed each). The live Worker, its secrets and the live D1 were not touched: no `CODE_PEPPER`, no
migration, no deploy, no code sent. Live `/api/health` after the stop, unchanged:
`{"ok":true,"version":"0.7.0","db":"ok","r2":"not_used","text_model":"online","vision_model":"online","invite_only":false}`
(the old version, still on 147ec444-7e3e-43c6-ae24-90c269e09495).

**Step 1, on the TEST Worker (commit 1d4c425, `git status` clean):**
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; `npm run test:unit` **94 tests, 93 pass, 0 fail, 1
  skipped** (the BACKEND-SPEC skip); web `npm test` **119 pass, 0 fail**; `check-style` **0 hits** (225 files).
- `npm run deploy:test`: version **86febc4e-2543-48d1-a316-d5c097978eed**. TEST health ok, db ok, both models online.
- API suite, three runs in a row, same code (`--phase F --no-write`):
  - `Phase F: 763 checks passed, 0 failed, 3 skipped   (782 s)` (08:33-08:47 UTC)
  - `Phase F: 763 checks passed, 0 failed, 3 skipped   (891 s)` (08:47-09:02)
  - `Phase F: 763 checks passed, 0 failed, 3 skipped   (769 s)` (09:02-09:15)
  The GPU was at 96 % part of the time (a new Ethan's Game `gen_faces.py` job); no check failed from it.
- `npm run e2e` (every spec, Playwright in a scope capped at 8 GB, no swap): **red three times.**
  - Run 1 (09:17-10:04): **16 passed, 1 failed**: `phase-f.spec.ts` hit its 30-minute limit. It hung while
    making its second user (Leo, the one with the fake push service): user A (`sam_9348`,
    `c-fa-mui70hor9yx9@test.invalid`) was made at 09:34:13, B never asked for a code (no `sign_in_codes` row).
    Which step hung is not known (the page snapshot shows a Today screen). Phase F passed in runs 2 and 3
    (3.0 and 3.5 minutes). **Left behind in the TEST D1: user `sam_9348`** (the cleanup failed with the closed
    browser; no tool here deletes one user; not removed).
  - Run 2 (10:05-10:24): **16 passed, 1 failed**: `phase-c-screens.spec.ts` line 59, `page.waitForURL(/\/app$/)`
    timed out after 180 s, right after typing the code.
  - Run 3 (10:27-10:46): **16 passed, 1 failed**: `phase-c-screens.spec.ts`, the same line.
- **Cause of the phase-c-screens failure, proven** (a fourth, short run of `part-d`, `part-e` and
  `phase-c-screens` with `wrangler tail --env test` open; the same failure): in the minute 10:49 UTC the three
  specs made 11 `auth` requests from this IP (`POST /api/auth/code` 200 ×6, `/verify` 400 ×2, 200 ×2), and the
  11th, phase-c-screens' `POST /api/auth/code/verify` at 10:49:57, got **429** (the `auth` bucket, 10 a minute
  per IP, working as designed). Its code stays unused in `sign_in_codes` (attempts 0), the page never reaches
  `/app`. `part-a.spec.ts` and `part-d.spec.ts` wait for a fresh minute before signing in;
  `phase-c-screens.spec.ts` does not, and Part E's new quiz test (two code sends at :44 and :52) now runs just
  before it in the same minute. Part E ran its e2e specs one at a time, so the full `npm run e2e` was not run
  after Part E until now. **The fix is in the test, not the product:** phase-c-screens (and any spec that
  signs in after part-e) should start its sign-in in a fresh minute, as part-a and part-d do. Not changed here
  (this step may change only PROGRESS.md, README.md and FOR-ETHAN.md).

**Step 2 (live): not started.** Live deployments list: the running version is
147ec444-7e3e-43c6-ae24-90c269e09495 (24 Sep 22:14 UTC); live secrets: ADMIN_DASHBOARD_HASH, ADMIN_TOKEN,
LLM_API_KEY, RESEND_API_KEY, SESSION_SECRET, VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY (no CODE_PEPPER); live
migrations waiting: `0012_sign_in_codes.sql` only (read with `d1 migrations list`, nothing applied).

**For the next release attempt:** after the fix, `npm run deploy:test`, the three suite runs again (the code
changed), then one full `npm run e2e`, then step 2 exactly as in README "Sign-in codes".

## Part E: the landing page clean-up, every point of the outside review (26 September 2026, builder; spec SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section E)

**Done (TEST Worker only; the look kept: black, same type, same tiles):**
1. **Example tag.** "Example: what your day looks like" (mono 11 px on `--t3`) at the top of the score card
   (with the sample's date line, moved there from the headline tile) and above the sample task table. The
   ranks table has no YOU badge and no highlighted row; the sample's XP line ("Silver · 2,340 XP") moved up
   into the sample day, under the tag.
2. **How it works** right under the top: heading "Quiz. Plan. Score.", three numbered steps on the black (a
   green number, a heading, one line): take the quiz (20 questions, about three minutes), get a daily plan (3 to
   6 tasks fitted to your minutes), watch your score change (rebuilt every Monday). No cards, no icons, no circles.
3. **Menu, Menu sheet and footer:** "How it works / A sample day / Ranks / FAQ" → `#how`, `#day`, `#ranks`,
   `#faq` (`shell/site.ts`; the legal, sign-in and 404 pages link to `/#…`). The FAQ section is new (there was
   none to jump to): heading "Questions before you start" (not the bare word, looks-AI list), five answers, each
   checked in the code (sign-in by code, what counts toward the score, XP never goes down and the weekly
   freeze, home-screen app, Delete my account).
4. **Fewer boxes:** the "120 / 66 / 7 / $0" row is gone from the home page (it stays on the sign-in page's side
   tile, which uses it). The four weekly numbers are **one tile, one row** (a `<dl>`), at every width including
   360: on phones the labels drop to 10 px and may wrap to two lines, the values sit on one baseline at the
   bottom (22-24 px). Sections are 40-88 px apart (`main.mk > section + section`) instead of 6 px.
5. **Captions directly under their headings** (landing only: `main.mk .sh` is a column; the app's own
   section heads are unchanged).
6. **Ranks:** columns 72 / 240 / 132 px, XP right-aligned, the motto left-aligned 28 px after it: at 1440 the
   Titan motto starts **40 px** after "15,000" (measured). Under 560 px the motto column was hidden before;
   now the motto shows under the rank name (38 px below its top), so phones see the time words too.
7. **Grey text:** on the landing page table headers and the "Open" status use `--muted` instead of `--faint`;
   the footer (`footer.ft`, shared with the legal, sign-in and 404 pages) is `--muted`. Measured table below.
8. **Numbers:** the sample follows the visitor's calendar and every number is checked (table below;
   `web/test/part-e.test.ts` checks them for all seven weekdays). The rank mottos changed in the server list
   too (`src/lib/xp.ts` RANKS, shown in the app's Ranks screen and `GET /api/xp`), and in `mock.ts`, so the
   app and the page say the same words.
9. **Phones and the quiz:** the landing page and all 20 questions, the result, the email step and the code step
   at 390 and 360: no sideways scroll, nothing past the edges (measured on every screen), looked at.
   **One fault found and fixed:** at 390 with the Menu sheet open, "Close" (59.5 px) is 7.3 px wider than "Menu"
   (52.2 px) and the bar had 5 px spare, so the wordmark's square wrapped to a second line (a Part D state no
   test opened at 390). Up to 420 px the Menu button is now one width (60 px) for both words, paid for by the
   bar's gaps (10 → 4 before the buttons, 6 → 5 between them). Measured: at 390, closed and open, wordmark
   16..150 (20 px tall), Menu 159..219, Take the quiz 224..339, Aivorlabs symbol 344..374 (where Part D put it);
   at 360 wordmark 16..150, Menu 164..224, Take the quiz 229..344, the mark in the Menu sheet; nothing moves
   when the sheet opens. 421 px and up unchanged. The bar is otherwise unchanged (the new menu words are in the
   wide segmented nav only: at 861 px nav 190..557, Take the quiz 589..716, mark 724..833; at 1440 nav
   208..576, Take the quiz 1149..1276, mark 1284..1394).

**The daily XP maximum (spec: "if 155 is not the real maximum, say what is"):** the code has **no daily XP
cap**. Per day: plan tasks, 3 to 6, each 10-50 XP (library 10-50; model-written tasks clamped to 10-50; the
evening review 20), so a plan day pays at most 270; user-made tasks pay for the first 5 a day; workouts 40
each, 2 a day; breathing 10 each, 3 a day; streak-day 20 once a day; **focus sessions 30 XP each with no
daily limit**, breaks 10; scans 15; quests 150; badges 50; challenges 100. So there is no single maximum to
use. **155 XP is the sample's full day** (the sample table's total, every task done), and the page's times
use it and say so: "The times assume a full sample day, 155 XP, every day."

**Contrast, measured** (Chromium, computed colours of every visible text over the first solid background
behind it, WCAG ratio; `e2e/part-e.spec.ts`, the same at 1440, 390 and 360; lowest first):

| Text | Colour on background | Ratio |
|---|---|---|
| Mottos, task titles done, numbers, "Open" on the striped rows | #8b8b86 on #131412 | 5.39:1 |
| Table headers (Task, Min, XP, Status, Lvl, Rank, XP needed, Motto) | #8b8b86 on #0c0d0c | 5.68:1 |
| Mottos, numbers, group labels, chart letters, mono labels, lede, XP line on tiles | #8b8b86 on #0c0d0c | 5.68:1 |
| Footer (© 2026, section links, Terms, Privacy, Sign in, Aivorlabs) | #8b8b86 on #000000 | 6.13:1 |
| Captions, FAQ answers, step lines on the black | #8b8b86 on #000000 | 6.13:1 |
| Summary strip XP | #3ce081 on #0f2117 | 9.73:1 |
| Green on tiles ("Done", "measured", "+4 vs last week", today's letter) | #3ce081 on #131412 / #0c0d0c | 10.70 / 11.28:1 |
| Buttons (black on green) | #000000 on #3ce081 | 12.17:1 |
| Example tag | #f3f3f1 on #1c1d1b | 15.23:1 |
| White text on tiles and the black | #f3f3f1 on #131412 / #0c0d0c / #000000 | 16.63 / 17.52 / 18.90:1 |

Lowest on the page: **5.39:1**. Before: `--faint` #555550 (table headers, "Open", footer) was 2.80:1 on the
black, 2.60:1 on #0c0d0c, 2.47:1 on #131412.

**Every number on the page, checked** (as of Saturday; the week numbers move with the day):

| Number | Check |
|---|---|
| Date line "Sat 26 Sep" | The browser's clock (BH-38 test). |
| "Day 23 of 66" | The three programs are 66 days (`programs.days`, 0004_seed.sql); 23 matches the 23-day streak. |
| Score 71 | round(0.35 × social 64 + 0.35 × fitness 78 + 0.30 × mindset 70) = round(70.7) = 71 (`scoreFromBars`). Looks 59 is shown, not weighted (as the code does). |
| "+4 vs last week" | Possible: a weekly move is 0.3 × (completion − bar) per bar. Not checkable further (no last-week row in a sample). |
| Pillars 78 / 70 / 64 / 59 | 0-100; the highest (Fitness) is the green one. |
| "3-minute quiz", "Three minutes of questions" | 20 questions (`GET /api/quiz`), about 9 s each. The time itself is not measured with a person. |
| "20 questions" (How it works) | `GET /api/quiz` on the TEST Worker: 20 steps. |
| "Three to six small tasks a day" | `MIN_TASKS` 3, `MAX_TASKS` 6 (`src/lib/plan-shape.ts`, the evening review included). |
| "Every Monday" | The weekly cron `0 12 * * 1` runs `recomputeConfidence`. |
| Sample day: 6 tasks, "the most a plan gives" | Was 9 tasks ("Nine small tasks"), above `MAX_TASKS` 6. Now 6, the evening review last, each title, minutes and XP from `task_library`: Wake at the Same Time 1 min 15, Home Workout 20 min 40, Casual Conversation 10 min 30, Ask One Question 5 min 25, Core Circuit 10 min 25, Evening Review 5 min 20. Total 155 XP, 51 min. |
| "4 of 6 done", "110 / 155 XP · 67%" | 15 + 40 + 30 + 25 = 110; the % is tasks done over tasks (`donePct`), 4/6 = 67 %. Before: "45%" was the XP share (70/155), which the app never shows (4 of 9 would be 44 %). |
| Weekly chart | Today's bar is today's weekday (was always Wednesday while the date said Saturday); today's bar = 67 % = the strip; earlier days are finished sample days of 6 tasks (100, 83, 100, 67, 83, 50, 100 % Monday to Sunday); later days empty. |
| "XP this week" | The finished days' task XP (155, 130, 155, 110, 135, 85, 155) plus today's 110: Mon 110 (≤ 155), Tue 265 (≤ 310), Wed 395 (≤ 465), Thu 550 (≤ 620), Fri 660 (≤ 775), **Sat 795 (≤ 930)**, Sun 880 (≤ 1,085). Before: 1,140 on a Wednesday, more than 3 × 155 = 465. |
| "Workouts x of 4" | Monday, Thursday and Saturday's past days plus today's Home Workout: Mon 1, Tue 2, Wed 2, Thu 2, Fri 3, Sat 3, Sun 4 (never over the goal of 4, never more than the days so far). |
| "Focus kept" | The days' focus minutes plus today's 25: Mon 25m, Tue 50m, Wed 1h 40m, Thu 1h 40m, Fri 2h 05m, Sat 2h 55m, Sun 3h 20m. |
| "Streak 23 days" | Every day so far this week has tasks done, and Day 23 of 66. |
| "Silver · 2,340 XP", bar 56 %, "660 to Gold" | floor((2,340 − 1,500) / 1,500 × 100) = 56; 3,000 − 2,340 = 660; 2,340 ≥ this week's most (880) and ≤ 23 × 155 = 3,565. |
| Rank thresholds 0 … 52,000 | The same as `RANKS` in `src/lib/xp.ts` (the test compares every row). |
| Rank times at 155 a day | Bronze 500 = 3 days ("Showing up"); Silver 1,500 = 10 days ("Habits daily"); Gold 3,000 = 19 days ("Weeks of work"); Pro 5,000 = 32 days; **Elite 8,000 = 52 days = 7.4 weeks: "Seven weeks strong"** (was "Months strong"); Prime 12,000 = 77 days; **Titan 15,000 = 97 days = 3.2 months: "About three months"** (was "Half-year consistency"); **Legendary 25,000 = 161 days = 5.3 months: "Five months unbroken"** (was "Nine months unbroken"); **Mythic 52,000 = 335 days = 11.0 months: "Eleven months unbroken"** (was "One-year consistency"). |
| "XP only goes up", "one freeze a week" | Nothing removes an `xp_events` row; `freezeAvailable` is once per ISO week and is spent by the user (FAQ says "spend"). |
| "Free. No card. No trial.", "$0" | No payment code anywhere in `src/`. |
| "6-digit code" (FAQ) | Part A. |
| "© 2026" | This year. |
| Hero line | Was "Tasks, training, focus and scans count." Not true: the weekly score reads only plan tasks done, by pillar (`lastWeekStats`); scans, focus sessions and Train logs do not enter it. Now: "rebuilt every Monday from the tasks you actually did. Talk does not count." |

**Deviations from the spec, and choices made alone:**
- The sample day has 6 tasks, not 9 (the plan's real maximum), so the strip, the XP total and the caption changed.
- The mottos changed in the server's rank list and `mock.ts` as well as on the page (one list for the app and
  the page). The API suite checks only that a motto is there.
- The date line moved from the headline tile into the example score card (it is the sample's date and program day).
- The hero line changed (not a number, but it was not true; above).
- The FAQ section is new (the menu names it). The ranks caption lost "One freeze a week protects the streak"
  (it is in the FAQ now) and says what the times assume.
- On phones the four weekly numbers stay in one row (the spec's ask): labels 10 px, may wrap to two lines,
  values bottom-aligned at 22-24 px; measured at 360: one row, nothing past the edges.
- The Menu button change above (a Part D fault, fixed because it broke the phone bar).
- Footer grey changed for every page that uses the footer, not only the landing page (one component).
- `e2e/fix-round.spec.ts`: the BH-38 date check now looks in the example card (where the date line moved).
- Not run: `e2e/shots.spec.ts` (the Phase G 255-screenshot manifest, ~40 min, left out of `npm run e2e` by the
  config): it deletes and rewrites `shots/g/` and its tracked MANIFEST.md, and drives the vision and text
  models while the GPU was at 96 % with the Ethan's Game face job. Its landing and quiz screens are covered by
  `e2e/part-e.spec.ts` here.

**Results (TEST Worker https://confidence-test.ethannikhil661.workers.dev, run and seen 26 Sep 2026, a Saturday):**
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; `npm run test:unit` **94 tests, 93 pass, 0 fail,
  1 skipped** (the BACKEND-SPEC skip); web `npm test` **119 pass, 0 fail** (5 new in `test/part-e.test.ts`);
  `check-style` **0 hits** (225 files).
- `npm run deploy:test`: last version 564ff53e-416e-4e14-af28-ba953b551f75. No live deploy, no migration, no seed.
- API suite (`--phase E --no-write`), first run: **Phase E: 763 checks passed, 0 failed, 3 skipped (779 s)**
  (skipped: the owner-password checks, DASHBOARD_PASSWORD, run by the manager). The GPU was at 96 % with the
  Ethan's Game face job during the run; the recipe and coach checks passed anyway.
- e2e, one at a time: `part-e.spec.ts` **2 passed** (the landing page at 1440/390/360: menu, sheet and footer
  words and targets, the two tags, no YOU, no facts row, weekly numbers one row, captions under headings,
  Titan motto 40 px from its number, chart today = the date's weekday, every text ≥ 4.5:1 (lowest 5.39:1),
  scrollWidth = clientWidth (1440/1440, 390/390, 360/360), nothing past the edges, audit 0 hits, the bar not
  moving when the Menu opens; the whole quiz at 390 and 360 to the code step: no sideways scroll on any of the
  23 screens). Also green after the change: `part-d` 2 passed, `part-b` 2, `part-a` 3, `phase-c` 1,
  `phase-c-screens` 1, `fix-round` 1 (after the selector move), `phase-f` 1, `walk` 1.
- Screenshots `web/shots/e/` (69, all looked at): the landing page top, how it works, sample day, ranks, FAQ,
  footer and the full page at 1440, 390 and 360; the Menu sheet at 390 and 360; all 20 quiz questions, the
  result, the email step and the code step at 390 and 360.
- Not verified: a real iPhone or Safari (Chromium only); widths other than 360-1440 beyond the bar
  measurements above; how long a person really takes over the quiz ("3 minutes").

## Part D: the Aivorlabs mark on the landing page, sign-in and Settings (26 September 2026, builder; spec SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section D)

**Done:**
- The file: `web/src/assets/aivorlabs-white-96.png`, a 96 × 96 copy of
  `~/ethan/vpp/products/aivorlabs-site/public/assets/img/logo-white-tight.png` (720 × 720, untouched,
  only read), **4,310 bytes**. It is imported through the CSS, so Vite names it
  `/assets/aivorlabs-white-96-<hash>.png`: the service worker's precache list (`sw.js`, written from the
  build) holds it, a fresh visit loads it from the network (cache first, network on a miss), and an
  update ships a new name with the new worker, never a stale copy.
- One component, `web/src/components/AivorMark.tsx` (+ `.css`): the symbol and the word "Aivorlabs",
  one link to https://aivorlabs.etmarnadi.workers.dev, `target="_blank" rel="noopener"`,
  `aria-label="Aivorlabs, opens in a new tab"`. The symbol is drawn as a mask over the text colour, so
  symbol and word are always one colour (no second colour, and a colour change around it carries over).
- Marketing page: the top bar, last on the right after "Take the quiz" (`Header brand`), in the nav
  links' own type: Barlow Condensed 14 px, upper case, .1em, `--muted`, at 500 (the links are 600: "not
  bold"), white on hover; 38 px tall like the bar's buttons. The footer (`Footer brand`): symbol +
  word last, in the footer's own mono type and colour (inherited, so part E's brighter footer grey
  carries to it).
- Inside the app: the small mark (mono 12 px, `--muted`) at the foot of the email and code steps of
  `/start/account` and `/signin`, and as the last line of Settings. Nowhere else (the test checks Today,
  You, Coach, Train, Stats and Ranks have none). The legal pages, the 404 page and their Menu sheets do
  not pass `brand`, so they have none (read in the code, not tested).
- Carry-over from part A: error words are no longer green. `Note` has an `err` style, the field-error
  style (`.fe`: the text colour, `rgb(243, 243, 241)`). On the code step: wrong code, expired, too many
  tries, a failed send and offline; on the email step of `/signin` and `/start/account` (and the signed-in
  "Save my plan" tile): every failure. Informational notes stay green ("New code sent to ...", "A code was
  sent to this address a moment ago. Type that one.", "Signed out on every device.").

**The phone top bar, measured in the browser (Chromium, fonts loaded) before choosing:**
- Before part D: wordmark 134 px, Menu 60, "Take the quiz" 119, side padding 16 + 16, gaps 10 + 8. At
  390 that left 27 px spare; **at 360 it was already 3 px short: the wordmark's green square wrapped to a
  second line** (a pre-part-D fault).
- Even the symbol alone (a 30 px target + a gap) did not fit in 27 px, so on the marketing bar only, at
  560 px and under, the Menu and "Take the quiz" side padding go 14/12 → 10 px and the right-hand gap 8 → 6
  (16 px back). Results (header children left..right, px):
  - 1440: wordmark 46..180, nav 208..496, Take the quiz 1149..1276, mark (symbol + word) 1284..1394.
  - 561 to 860: symbol + word (561: mark 433..543).
  - 390: wordmark 16..150, Menu 165..217, Take the quiz 223..338, symbol 344..374 (30 × 38 target),
    right edge 374 of 390. 414: symbol 368..398. 560: symbol 512..542.
  - **360 (and anything under 390): no room even for the symbol** (it needs 385 px of bar), so the bar has
    none and the mark (symbol + word) is the last line of the Menu sheet. 360: wordmark 16..150 on one
    line (the square no longer wraps), Menu 171..223, Take the quiz 229..344.
  - Every width 360 to 1440: bar one 60 px row, wordmark 20 px tall (one line), no overlap, no sideways
    scroll.

**Deviations from the spec:**
- Under 390 px the mark is in the Menu sheet, not in the bar (the spec's fallback, "the symbol alone",
  does not fit at 360 even after tightening; measured above). Part E: if the bar changes (for example the
  Menu words), recheck the 390 width: it has 5 px to spare.
- The word is upper case ("AIVORLABS" on screen, "Aivorlabs" in the page) because every word of the
  bar, the footer and the app's small labels is set upper case; "the bar's own font" read as its whole type.
- The symbol takes the word's colour (a mask) rather than being a white picture.
- On the marketing bar the Menu and "Take the quiz" buttons are 8 px and 4 px narrower on phones (above).
- Also changed, not asked: the signed-in "Save my plan" tile of `/start/account` shows its failures in the
  error style too (same screen as the email step).

**Results (TEST Worker https://confidence-test.ethannikhil661.workers.dev, run and seen 26 Sep 2026):**
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; `npm run test:unit` **94 tests, 93 pass, 0 fail,
  1 skipped** (the BACKEND-SPEC skip); web `npm test` **114 pass, 0 fail**; `check-style` **0 hits**
  (225 files).
- `npm run deploy:test`: version 9b377e81-93ea-40f0-8c29-eacb095ae7a8. No live deploy, no migration, no seed.
- `npx playwright test e2e/part-d.spec.ts`: **2 passed** (about 1 minute). The audit (`e2e/audit.ts`) on `/`
  at 390 and 1440, the four sign-in steps at 1440 and Settings at 390 and 1440: **0 hits** in all. Symbol
  file `/assets/aivorlabs-white-96-BuYNiFlM.png`, 4,310 bytes, 200 image/png, in `sw.js`, in the worker's cache.
- API suite (`--phase D --no-write`): runs 1 to 3 failed only in the recipe checks (the model timed out,
  `coach_offline` reason `timeout`, then the two checks that count recipes): the GPU was at 96 % with the
  Ethan's Game face job (`gen_faces.py`, SDXL) sharing it; nothing of part D is on that path. Run 4, with
  the GPU idle: **Phase D: 763 checks passed, 0 failed, 3 skipped (635 s)**. Skipped: the BACKEND-SPEC route
  table and the owner-password checks (DASHBOARD_PASSWORD, run by the manager).
- Screenshots `web/shots/d/` (26), all looked at: the landing top bar and footer, the Menu sheet at 360,
  the email and code steps of `/start/account` and `/signin`, the bottom of Settings, at 390, 360 and 1440,
  plus the wrong-code and failed-send states at 390. Each fits, nothing wraps, nothing overlaps; the error
  words are white, not green.
- Not verified: a real iPhone or Safari (Chromium only; the mask has the `-webkit-` form for Safari); the
  Aivorlabs site itself (only that the new tab opens its address).

## Part C: codes go out through Ethan's Gmail script, Resend as the fallback (26 September 2026, builder; spec SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section C)

**Only Ethan's inbox gets codes until he puts up the script** (`FOR-ETHAN.md`, about five minutes on
his Mac), and until the manager then puts its two secrets on the live Worker at an approved live deploy.

**Done:**
- `sendSignInCode` (`src/lib/email.ts`), ported from the Bible site (`auth-core.mjs` `sendViaGmailScript`):
  when the Worker secrets `GMAIL_SCRIPT_URL` and `GMAIL_SCRIPT_SECRET` are **both** set (the Bible needs
  only the URL; the spec says both), the code email is posted to Ethan's Apps Script (text/plain JSON,
  follows Google's redirect, 8 s timeout `GMAIL_SCRIPT_TIMEOUT_MS`). Subject `123456 is your Confidence
  code`, the plain-text body Part A wrote (no links).
- **"Fails" means any failure, and then Resend is tried once with the same email:** no answer in 8 s, a
  network error, a non-200, a reply that is not the script's JSON (a Google sign-in or error page), or
  the script answering `ok: false`. Why: Resend still reaches Ethan's own inbox, so a Google outage never
  leaves him worse off than before Part C, and for a stranger the fallback costs at most one extra
  failed call. If both fail (or there is no Resend key), the route answers 503 `email_failed` and lifts
  the 60 s wait, as in Part A. The one double-send case (Google slow but sends after 8 s, then Resend
  also sends) can only reach Ethan's own inbox and carries the same code.
- Logs: `via: gmail_script`, a reason word (`timeout`, `network`, `http_500`, `unreadable`, `refused`),
  `fallback`, and the script's `left` (emails left today). Never the secret, the code, the address,
  the script address or the script's own error words (they can name an address).
- Only sign-in codes use the script; notifications and the admin test email stay on Resend (they would
  spend the 100-a-day Gmail allowance that sign-ins need).
- `tools/gmail-sender.gs`: the Bible's script changed for Confidence: name "Confidence", the secret read
  from Script Properties (`CONFIDENCE_SECRET`, refused if missing or under 32 characters, compared
  without stopping early), and it sends **only** a Confidence code (one address, subject exactly
  `NNNNNN is your Confidence code`, body at most 1000 characters), so a leaked secret cannot send other
  mail as Ethan.
- The shared secret: 32 random bytes as 64 hex characters (no newline) in
  `~/ethan/secrets/confidence-gmail-script-secret` (chmod 600, never printed). `grep -c` of its value
  in `FOR-ETHAN.md`: 0; in every app file: none.
- `FOR-ETHAN.md` (new; the Bible site and the Aivorlabs site have their own under `~/ethan/vpp/...`,
  untouched): nine steps, the secret goes to his clipboard over ssh and into Script Properties without
  being shown; step 8 saves the web app address to `~/ethan/secrets/confidence-gmail-script-url` from
  his clipboard; step 9 is "tell the manager". The manager's part is at the bottom and in README
  "Sign-in mail (Part C)".
- `ops/gmail-script-check.mjs <address>`: sends one check email through the script from the Spark
  (subject `000000 is your Confidence code`, body "only a check"), prints `works (N emails left today)`
  or `does not work: <reason>`. Only its no-network paths were run (no URL file yet).
- Suite: one new check, "test Worker has no GMAIL_SCRIPT_URL / GMAIL_SCRIPT_SECRET".
- Nothing on the live Worker, live D1 or live secrets. API.md unchanged (no route changed:
  `npm run api:docs` 136 routes, 0 hardening gaps, no diff).

**Results (run and seen 26 Sep 2026):**
- `npm run typecheck` exit 0; web `npx tsc --noEmit` exit 0; `npm run test:unit` **94 tests, 93 pass, 0 fail,
  1 skipped** (the same BACKEND-SPEC skip; 11 new in `test/unit/part-c.test.ts`: script set → script only;
  not set, or only one of the two, or blank → Resend; script refuses / 500 / 403 / Google page / network
  → Resend once with the same email; both fail → not sent; script fails with no Resend key → not sent,
  not "skipped"; a hanging script given up on; a real sign-in waits about 8 s then Resend; the whole
  Worker: code through the script then verified, both down → 503 and the wait lifted, the test-Worker
  path unchanged (no fetch at all, the code in the body only with the bypass); `gmail-sender.gs` run
  with Google's services faked). No log line in those tests holds the secret, code, address or URL.
  `check-style` 0 hits.
- `npm run deploy:test`: version 3d67999f-c00b-4a94-9657-86ad420ee1ba. TEST Worker secret names:
  ADMIN_DASHBOARD_HASH, ADMIN_TOKEN, CODE_PEPPER, LLM_API_KEY, SESSION_SECRET, TEST_MAGIC_BYPASS,
  VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY (no RESEND_API_KEY, no GMAIL_SCRIPT_*).
- API suite (`--phase C --no-write`): **762 checks passed, 0 failed, 3 skipped** (775 s), then with the new
  check **763 checks passed, 0 failed, 3 skipped** (762 s). Skipped: the three owner-password checks.
- Not verified (cannot be from here): a real email through Google (no script exists until Ethan's
  steps), Google's redirect answer from a Worker, the real Script Properties and permission screens as
  FOR-ETHAN.md words them, and `ops/gmail-script-check.mjs` against a real script.

## Part A: sign in with an emailed 6-digit code (26 September 2026, builder; spec SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section A)

**Done:** people sign in (and sign up) by typing their email, then the 6-digit code that arrives
(subject `123456 is your Confidence code`), in the same tab. The magic link is retired.
- `POST /api/auth/code { email, invite_code?, quiz_answers? }` → `{ sent: true, expires_in_seconds: 900,
  resend_after_seconds: 60 }`, the same answer for a known or unknown address (users is never read).
  `POST /api/auth/code/verify { email, code }` → `{ session_token, user }` + the `sid` cookie; a new address
  gets an account with the quiz answers and the friend invite the code carried (as the link did).
- Stored: only SHA-256 of code, email and the Worker secret `CODE_PEPPER`, in the new D1 table
  `sign_in_codes` (migration 0012; one row per address, a new code replaces the old). 15 minutes; single use
  (the row is deleted); 5 wrong tries kill it (`code_wrong` with `tries_left`, then `code_used_up`); 60 s
  between two codes (429 `rate_limited`, reason `resend_wait`); BH-12 (3 emails per address in 15 min,
  reason `email_limit`) and the `auth` bucket kept. The mail goes through `sendSignInCode` in
  `src/lib/email.ts` (Resend today; part C adds the Gmail route there). Rules in `src/lib/signin-code.ts`.
- Test Worker only: with `x-test-bypass` the code comes back in the body, and `x-test-code-ttl`,
  `x-test-resend-after`, `x-test-count-email` change that one request's rules. `isTestRequest` is the one
  place that decides; `test/unit/part-a.test.ts` runs the whole Worker on an in-memory D1 set up like the
  live one (no `TEST_MAGIC_BYPASS`) and proves the code never comes back in a body or a log line and the
  x-test-* headers are ignored.
- Retired: `POST /api/auth/magic-link`, `GET /api/auth/verify`, the `/?signed_in=0` failure page, the
  service-worker note and the link tests. Copies in `attic/sign-in-link-2026-09-26/` (NOTE.md). The
  `magic_links` table stays (nothing writes it; the hourly cleanup clears its last rows). Password login unchanged.
- Front end: `/start/account` and `/signin` are one email field ("Send my code"), then the code screen
  (`web/src/components/CodeStep.tsx`): one input (`inputmode="numeric"`, `autocomplete="one-time-code"`),
  "Send a new code in 0:59" counting down, "Use a different email", plain words for wrong (tries left),
  expired, and too many tries (the field empties and turns off until a new code).
- `CODE_PEPPER`: 32 random bytes in `~/ethan/secrets/confidence-code-pepper` (chmod 600, never printed), on
  the TEST Worker only. The live Worker gets it at the live deploy (README "Sign-in codes", steps 1-4).
  Migration 0012 applied to the TEST D1 only (`npm run migrate:test`: "No migrations to apply" on recheck).
- Carry-overs from Part B: the two DELETE `?scope=` suite checks now use a daily task (passed on a
  Saturday, 26 Sep); the manager's live D1 reading is under the Part B iPhone cause below.

**Results (TEST Worker https://confidence-test.ethannikhil661.workers.dev, run and seen 26 Sep, Saturday UTC):**
- `npm run typecheck` clean; web `npx tsc --noEmit` exit 0; `npm run test:unit` 83 tests, 82 pass, 0 fail,
  1 skipped (the BACKEND-SPEC route check, skipped before too); web `npm test` 114 pass; `check-style` 0 hits;
  `npm run build:web:test` built.
- API suite (`--phase A --no-write`), two runs in a row: **762 passed, 0 failed, 3 skipped** (814 s) and
  **762 passed, 0 failed, 3 skipped** (803 s). Skipped: the three owner-password checks (DASHBOARD_PASSWORD,
  run by the manager). Part A checks in it: same answer known/unknown, right code signs in and sets `sid`,
  new email makes a user with the quiz answers, wrong code, expired (a 1 s test code), 5 wrong tries kill
  it, 60 s resend limit, BH-12, single use, no code in the body without (or with a wrong) bypass, the two
  retired routes 404.
- e2e, one at a time: `part-a.spec.ts` 3 passed (sign-up with a code + sign-in with a code in a fresh
  browser; wrong code + 5 wrong tries; expired code), `part-b.spec.ts` 2 passed (no invite step at 390/360;
  a friend's invite link makes friends), `phase-c.spec.ts` 1, `phase-c-screens.spec.ts` 1,
  `fix-round.spec.ts` 1, `phase-f.spec.ts` 1, `walk.spec.ts` 1 passed.
- Screenshots `web/shots/a/` (21): the email and code steps on `/start/account` and `/signin`, plus the
  wrong, dead and expired states, at 390, 360 and 1440. Looked at: nothing wraps badly, nothing overlaps, no
  sideways scroll; the spec checks the numeric and one-time-code attributes.
- `npm run api:docs`: 136 routes (the two link routes out, the two code routes in), 0 hardening gaps.
- Not done here (not in this part): the live deploy, the live secret, a real code by email (Resend reaches
  only Ethan's inbox until part C).

## Part B: anyone can join (26 September 2026, builder; spec SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section B)

**Done:** the invite-only gate is gone everywhere (the D1/admin.json switch, `/start/invite`, the 403 for a
stranger, the `/admin` toggle and `PATCH /api/admin/settings`, the health and overview field). Anyone with an
email signs up. Friend invites stay: `/?invite=<CODE>` rides on the sign-in link and makes the two people
friends; `POST /api/invite/redeem` unchanged. Admin codes (`POST/GET /api/admin/invites`) kept: they still
count who came through a link (Uses column, `users.invite_code_used`) but let no one in and keep no one out.
An old `/start/invite` bookmark now lands on question 1. Removed code: `attic/invite-gate-2026-09-26/` (NOTE.md).
TEST Worker only; the live Worker was not deployed (it still has the gate until a live deploy).

**Why Ethan's iPhone asked for a code while `/api/health` said `invite_only: false` (not proven; one step proves it):**
- Ruled out, the page guessing "invite only" when health fails or is slow: the old front end guessed the
  opposite (`web/src/data/onboarding.ts` lines 28-37 at 97c2c08: a failed health call returned `false`), and
  `/start` waited on the answer before moving (`web/src/screens/Quiz.tsx` line 75 at 97c2c08).
- Ruled out, an old front end from the service worker: `sw.js` sends every page load to the network first and
  never answers `/api/*`, and the invite logic did not change between Phase C (49b0fd6) and 97c2c08.
- Ruled out, a cached health answer: `/api/health` has no cache headers, no ETag, no Last-Modified.
- Ruled out, the server and health disagreeing: sign-up (`src/routes/auth.ts` line 48 at 97c2c08) and health
  both read the same D1 row fresh on every call (`src/lib/settings.ts` lines 36-41, `getSetting(..., true)`).
  At any one moment the page and health gave the same answer.
- **Most likely: the gate really was on when Ethan tried, and was switched off before health was read.** With
  no D1 row the default was ON (`admin.json` `"invite_only": true`, settings.ts line 41). The manager's own
  curls of the live `/api/health` said `invite_only: true` on 23 Sep 22:04 and 24 Sep 04:06 and 08:24 UTC.
  The handoff (above, "What you do" step 1) told Ethan to "sign in with your email" before he had an account
  or a code: a new email on `/signin` got 403 `invite_required`, and the page jumped to the invite step
  (`web/src/api.ts` lines 111 and 224 at 97c2c08). That is exactly "asked for an invite code". A second way to
  the same screen: an iPhone tab or home-screen app left open on `/start/invite` from earlier is shown again
  as it was, without reloading.
- **The one step that proves it:** read `SELECT value, updated_at FROM settings WHERE key = 'invite_only'` in
  the live D1 (read only; not run here: builders may not touch the live D1). If `updated_at` is later than
  Ethan's try, this is the cause. Part B removes the step either way.
- **Read by the manager (live D1, read only; added in Part A):** `settings.invite_only = "0"`,
  `updated_at = 2026-09-24T23:41:29Z`. The gate was switched off at 24 Sep 23:41 UTC (16:41 in California).
  So a try on 25 Sep after that time points to an old tab or home-screen app still on the invite step, not
  the server.

**Results (TEST Worker https://confidence-test.ethannikhil661.workers.dev, run and seen 26 Sep):**
- `npm run typecheck` clean; web `npx tsc --noEmit` clean; `npm run test:unit` 68 pass, 0 fail, 1 skipped (the
  BACKEND-SPEC route check, skipped before this part too); web `npm test` 111 pass; `check-style` 0 hits;
  `npm run build:web:test` built.
- `/api/health` on the TEST Worker: `{"ok":true,"version":"0.7.0","db":"ok","r2":"not_used","text_model":"online","vision_model":"online"}`.
- API suite (`--phase B --no-write`: no line to the live `/status`), run 1: 739 passed, 4 failed, 3 skipped. Two
  failures were mine (the admin-route list still named the removed settings route; fixed). Run 2: **741 passed,
  2 failed, 3 skipped**. The 2 left are not Part B: "DELETE ?scope=everything → 400" and "DELETE ?scope=series"
  make a "weekdays" task dated today, and today is Saturday UTC, so it has no copies this week
  (`src/lib/plan-shape.ts` line 298) and the list is empty (`{"had":0}`). They pass on a weekday. The 3 skipped:
  the owner-password checks (DASHBOARD_PASSWORD, run by the manager) and the unit skip above.
- e2e, one at a time against the TEST Worker: `part-b.spec.ts` 2 passed (no invite step at 390 and 360, old
  invite-step link → question 1; A signed up with no code; B through A's `/?invite=` link → friends both sides,
  code uses 1); `phase-c.spec.ts` 1 passed; `phase-f.spec.ts` 1 passed; `fix-round.spec.ts` 1 passed;
  `phase-c-screens.spec.ts` 1 passed; `walk.spec.ts` 1 passed.
- Screenshots `web/shots/b/start-{1,2}-{390,360}.png`: question 1 and question 2, looked at: no invite step,
  nothing cut off, no sideways scroll.
- `npm run api:docs`: 136 routes (137 before: `PATCH /api/admin/settings` gone), 0 hardening gaps.

## For Ethan (24 September 2026, 09:00 UTC, from the manager)

**What works (seen, not assumed):** the whole app is built and on the web. A brand-new
person can take the quiz, get the sign-in link, get a plan from the Spark, tick tasks, train,
use focus and breathing, use the coach (four photo checks, voice with typing, chat, recipes),
see stats and ranks, add friends, set up challenges, change settings and delete their account.
I walked it myself as a new user, twice. An outside bug hunt found 40 problems; all the
important ones are fixed and checked. Every test passes (731 server checks, four runs in a
row; all seven browser test runs, including the full walk).

**The one link:** https://confidence.etmarnadi.workers.dev  (owner dashboard: /admin, your password)

**What is broken right now:**
- The free database has used up today's allowance of saves, because of all the testing
  tonight. Until midnight UTC (5 pm in California, 8 pm in New York), nothing on the site can
  be saved: sign-in, ticking tasks and scans will fail. It resets by itself. No card needed.
  Wait until after that time before you try it.
- Finishing a very short workout says "+40" and then "+0 XP" (new rule: a workout must last
  5 minutes to earn points). Small, fixed next.
- Talking to the voice coach, a notification on a phone, the sounds and the sign-in email are
  not tested (no phone, speaker or microphone here).

**What you do (after midnight UTC, on your iPhone, in Safari):**
1. Open the link and sign in with your email. If the mail app opens the link in its own
   browser, copy it into Safari.
2. Tell me you are in: I make you admin and give you your invite code.
3. In Settings, set a password.
4. Add the site to your home screen, open it from there, turn on notifications, send the
   test notification.
5. Tick a task, open every tab, and say whether it looks right.

**Small things left for later (not blocking):** the weekly plan arrives on Monday UTC, not
your Monday; changing the password does not ask for the old one; older chats are not listed;
Astra (Codex) could not run on the Spark, so a separate Claude reviewer did the bug hunt.
---

## Full build: manager run (started 23 September 2026)

Spec: `../FULL-BUILD-SPEC.md` v2.2 (phases A–G) + `../BACKEND-REST-SPEC.md` v2.1.
Check pass done by the manager: `../CHECK-REVIEW.md` (3 blockers, 26 must-fixes,
13 should-fixes, 5 nits, all applied; spec folder commit `380d150` "Spec check:
fixes applied"). One builder per phase; the manager verifies each phase itself.

| Phase | State |
|---|---|
| A backend additions and assets | GREEN (manager checked 23 Sep, 37/37 own checks, suite 686 ×3, commit 00f408a) |
| B front-end foundation and marketing | GREEN (manager checked 23 Sep: home page pixel-matches the look file at 390/1440, sign-in link not swallowed by the offline cache, zero style/watermark hits; commit b8bc9b0) |
| C onboarding, sign-in, Today, task sheet, Ranks | GREEN (manager checked 23 Sep: both e2e specs green in the manager's run; commits 49b0fd6, 5356c77) |
| D Train, workout, Focus, Breathing | GREEN (manager checked 23 Sep: suite 686/686 on the test Worker, no 1102; phase-d spec green (workout 40, XP +90 = xp_awarded, break +10, breathing task done); focus spec green (hidden user Left early 0 XP, visible user Done +30); commits effa499, 3ea31bf) |
| E Coach, scans, voice, chat, recipes, Stats | GREEN (manager checked 23 Sep: suite 686/686, no 1102; phase-e spec green in the manager's run (4 scans, refusal, photo kept/not kept, typed voice, chat stream + Stopped., 3 recipes + one Save these, Stats from real overview); commit 7ae171f) |
| F You, Friends, Challenges, Settings, Admin, push | GREEN (manager checked 24 Sep: suite 686/686, no 1102; phase-f spec green in the manager's run (friends by username and code, challenge Ends Sun 27 Sep, admin 200/404+403, avatar, export, push via sink path /app, toggles persist, delete 401); commit 52e210b) |
| G-manager full check | CHECKED by manager 24 Sep (walk 3/3 green in the manager's run, 255 shots + AUDIT 0 hits + PARITY 31/11/5, live smoke ok; suite 686/686 on rerun after one unexplained failure at 04:14Z). Fix round from the bug hunt + manager walk in progress (FIX-SPEC-2026-09-24.md). |

---

## Where the build is (22 September 2026, end of Phase 6)

**All seven backend phases (0–6) are green.** Last three API suite runs, back to back,
same code: 647 checks passed, 0 failed, 0 skipped each. Live `/status` says
`Phase 6: all checks passed (647 checks, 3 runs in a row)`.

- Live: https://confidence.etmarnadi.workers.dev — `/status`, `/api/health` (both models online)
- Test: https://confidence-test.etmarnadi.workers.dev (the suite runs only here)
- Every route: `API.md` (generated by `node ops/gen-api.ts`, 134 routes). How to run it: `README.md`.

**Not proven**
- Real mail delivery to an inbox (Resend accepted the one Phase 5 test email; the inbox was not read).
- A push to a real phone or browser push service (only the RFC-checked fake push service).
- The real Monday 12:00 UTC weekly trigger (not yet fired; its function is run on demand).
- `coach_offline` / `coach_bad_output` against a stopped model (the models must not be touched).
- `unsafe_photo` with a real unsafe photo (none may be used).
- Scan judgement on real photos (the JSON is right; samples are CC0 photos and drawn figures).
- Free-plan CPU: password login (PBKDF2, ~30–45 ms), coach chat stream (56–91 ms) and export
  (up to 42 ms) are still over the nominal 10 ms; Cloudflare let every request through
  (2,518 requests in the last three runs, all outcome `ok`).

**Open decisions for Ethan**
- Commits ed5b5c4 (Phase 1) and d34ba21 (Phase 2) carry the Mac user's name as git author
  (local repo, no remote). Rewriting them needs Ethan's OK; nothing was changed.
- R2 stays off (no card). Photos live in D1, max 1.5 MB each.
- The email sender is Resend's onboarding address, which only delivers to the account
  owner. Real users need a domain of Ethan's in Resend.
- Invite-only is on. Ethan makes codes with `POST /api/admin/invites`.
- BH-11 (fix round, 24 Sep, accepted as is by FIX-SPEC B10): with invite-only on, the sign-in form tells
  whether an email has an account (403 `invite_required` for a stranger, 200 for a member), because the
  invite step of /start needs that answer.

---

## Phase 0: infrastructure — DONE 22 September 2026

Phase 0: infrastructure ready. Both models online. Test suite starts in Phase 1.

### What was built

**Repo.** `~/ethan/critique-clone/app`, git, TypeScript strict, Hono on
Workers, zod installed. `npm run typecheck` clean.

**Cloudflare (free plan, account 369bac6cfd5d0c04f2f36548687986d8).**
- Worker `confidence` deployed → https://confidence.etmarnadi.workers.dev
- D1 database `confidence`, id `ed3bfadb-4c02-47ef-ba3e-74dc221510a4`,
  migration `0001_settings.sql` applied to the remote database.
- Secrets set with `wrangler secret put`, read from `~/ethan/secrets/`:
  `LLM_API_KEY`, `SESSION_SECRET`, `ADMIN_TOKEN`, `RESEND_API_KEY`.
  Generated this phase and saved to `~/ethan/secrets/`: `session-secret`,
  `admin-token`, `llm-api-key`.
- **R2 is NOT created.** `wrangler r2 bucket create confidence-photos` is
  refused with `[code: 10042] Please enable R2 through the Cloudflare
  Dashboard`. R2 has never been switched on for this account. The
  `[[r2_buckets]]` block in `wrangler.toml` is commented out and
  `/api/health` reports `"r2":"not_enabled"` honestly. Nothing before
  Phase 3 needs it. Ethan has to switch R2 on in the dashboard; if that
  screen asks for a card, stop and tell Ethan (no money is to be spent).

**The Spark side.**
- Vision model: `Qwen/Qwen3-VL-8B-Instruct-GGUF`, `Q4_K_M` (5.0 GB) plus
  `mmproj-...-F16.gguf` (1.16 GB), in
  `~/ethan/llm/models/qwen3-vl-8b/`.
- `confidence-vision.service` — a THIRD llama-server on 127.0.0.1:8083,
  `--parallel 2`, `--ctx-size 16384`, same `--api-key-file`. The 120b
  (8081) and 20b (8082) units were never stopped, restarted or edited.
- `confidence-gateway.service` — `~/ethan/llm/bin/llm-gateway.mjs` on
  127.0.0.1:8084. One door, two routes: `/text/*` → 8082, `/vision/*` →
  8083, everything else 404. It holds no key; the Authorization header is
  passed through and llama-server checks it.
- `confidence-tunnel.service` — `cloudflared tunnel --url
  http://127.0.0.1:8084`, a free quick tunnel. **A named tunnel is not
  possible: the Cloudflare account has no domain (zero zones), so no DNS
  hostname can be made.** A quick tunnel needs no domain and no card, and
  its address changes on every restart, so:
- `confidence-announce.service` + `.timer` — every minute,
  `ops/announce-tunnel.mjs` reads the newest address out of the tunnel log
  and, when it has changed, writes it into D1 `settings.llm_base_url`.
  The Worker reads that row (30 s cache) for every model call, so a
  restarted tunnel heals itself with no deploy.
- Units live in `~/ethan/units/`, symlinked into
  `~/.config/systemd/user/`, all enabled so they come back after a reboot.
- `cloudflared` is already on this machine at `~/ethan/tools/cloudflared`
  (2026.9.1); `~/ethan/bin/cloudflared` is a symlink to it. Nothing was
  downloaded twice.

**Worker code.** `src/index.ts` (Hono, one JSON log line per request,
typed errors), `src/routes/health.ts` (`GET /api/health`, `GET /status`
plain text), `src/lib/llm.ts` (model URL + 3 s liveness ping, 30 s cache),
`src/lib/settings.ts` (D1 settings with 30 s cache),
`src/lib/errors.ts` (the §2 error shape). No HTML, no CSS anywhere.

### How it was verified (all seen, not assumed)

1. `wrangler whoami` → Account API Token, account 369bac…86d8.
2. `wrangler d1 migrations apply confidence --remote` → `0001_settings.sql ✅`.
3. `wrangler deploy` → https://confidence.etmarnadi.workers.dev.
4. `wrangler secret list` → ADMIN_TOKEN, LLM_API_KEY, RESEND_API_KEY,
   SESSION_SECRET.
5. Text model on 8082 with the tunnel key → `"OK"`, model `gpt-oss-20b`.
6. Vision model on 8083, a 512×512 JPEG of three apples on a plate and a
   blue mug → *"The picture shows a plate with three red apples and a blue
   mug beside it."* Right objects, right count.
7. The same JPEG through the public tunnel
   (`<tunnel>/vision/v1/chat/completions`) → the same sentence.
8. `<tunnel>/vision/v1/models` with **no** key → HTTP 401. The door is shut
   to anyone without the llama-server key.
9. `curl https://confidence.etmarnadi.workers.dev/api/health` →
   `{"ok":true,"db":"ok","r2":"not_enabled","text_model":"online",
   "vision_model":"online","invite_only":true}` ← **the Phase 0 Check**.
10. Self-healing proved: `systemctl --user restart confidence-tunnel`, the
    address changed from `merger-tub-recognize-pen` to
    `direct-detail-inches-angle`, the announce timer wrote the new one to
    D1, and `/api/health` was back to both models online about two minutes
    later with no deploy.
11. `curl .../status` → the Phase 0 line, plain text.

### Open / not done
- **R2 not enabled** (above). Needed by Phase 3 (scan photos) and the
  avatar route in Phase 1 (`PUT /api/profile/avatar`) — that route will
  have to return a clear error until R2 exists.
- No test suite yet; `test/api.test.ts` with the `TEST_MAGIC_BYPASS`
  arrives in Phase 1, and from then on `/status` carries its last line.
- Cron triggers not added yet (Phase 2 and Phase 5).

### Deviations from the spec, and why
- Units are in `~/ethan/units/` as §8 says; the three older llama units
  stay where they were, in `~/ethan/llm/units/`.
- §5.1 describes two tunnel hostnames (`text.<tunnel>`, `vision.<tunnel>`).
  That needs a domain in the Cloudflare account and there is none, so the
  split is done by path on one address — `/text/...` and `/vision/...` —
  which is the URL shape §5.1's own call examples already use.
- `LLM_BASE_URL` in `wrangler.toml` is empty on purpose; the live value is
  the D1 `settings.llm_base_url` row, because a quick tunnel's address
  changes.

### 22 September 2026 — R2 needs a card
Opened the R2 page in Ethan's Chrome (signed in). "Add R2 subscription" leads
to "Activate R2", which asks for a card / Apple Pay / Google Pay / PayPal, a
billing address and permission to charge for use over the free limits.
Stopped there, nothing entered. Waiting on Ethan: give a card, or keep saved
photos in the D1 database instead (free, no card).

### DECISION 22 September 2026 (Ethan): no card, no R2
Ethan said "no card". R2 is never switched on. Every photo the spec sends to
R2 (avatars, progress photos, saved scan photos) is stored in D1 instead: a
`photos` table (id, user_id, kind, mime, bytes BLOB, created_at), each photo
re-encoded client-side to ≤1024 px JPEG and refused over 1.5 MB (D1 rows cap
at 2 MB). Read back through an authenticated route; "signed URLs" become a
short-lived signed token on that route. Deleting the user or the scan deletes
the rows. `/api/health` reports `r2` as `"not_used"` → photos live in D1.
The rule "never store a photo unless save: true" is unchanged.

---

## Phase 1: auth, users, profile, export, delete — DONE 22 September 2026

### Routes done (all zod-validated, all rate-limited, one JSON log line each)
| Route | Auth | Verified by |
|---|---|---|
| `POST /api/auth/magic-link` `{ email, invite_code? }` | none | API suite: bad email/unknown field 400, no/disabled/used-up/expired/unknown code 403 `invite_required`, bypass returns `verify_url`, wrong bypass value returns plain `{ sent: true }`, existing user needs no code |
| `GET /api/auth/verify?token=` | none | JSON mode → `{ session_token, user }`; browser mode → 302 `APP_ORIGIN/?signed_in=1` + `sid` cookie (HttpOnly, Secure, SameSite=Lax, 30 days); unknown token 400 / 302 `signed_in=0`; second use 400 (single use) |
| `POST /api/auth/password` `{ password }` | session | <8 chars 400, no session 401, set → `{ ok: true }` |
| `POST /api/auth/login` `{ email, password }` | none | no password yet / wrong / unknown email all 401 `invalid_login`; right → session + cookie |
| `POST /api/auth/logout`, `POST /api/auth/logout-all` | session | logged-out token 401, other sessions survive logout; logout-all ends ≥2 sessions, both dead |
| `GET /api/auth/me` | session | exact user keys `id,email,username,age_confirmed,is_admin,created_at` + profile; Bearer and cookie both work |
| `POST /api/auth/confirm-age` `{ confirmed: true }` | session | false → 400, sets `age_confirmed_at`, second call keeps the first timestamp |
| `GET /api/profile`, `PATCH /api/profile` | session | defaults; every §4.3 field saved and read back; 8 bad inputs → 400; username clash (any case) → 409 `username_taken` |
| `PUT /api/profile/avatar` (base64, data: URL, or multipart `image`) | session | JPEG and PNG stored in D1 `photos`, old one removed on replace, not-an-image / broken base64 → 400 `bad_photo`, 1.6 MB → 413 `photo_too_large`, 1.45 MB stored and read back byte-for-byte |
| `GET /api/profile/avatar`, `DELETE /api/profile/avatar` (added) | session | bytes + content type back; B cannot reach A's photo; delete → 404 afterwards |
| `GET /api/export` | session | streamed JSON attachment: users (no password_hash), sessions (no token_hash), profiles, photos (base64), magic_links (no token_hash), invite_codes; no other user's rows |
| `DELETE /api/account` `{ confirm: "DELETE" }` | session | wrong/missing confirm 400; deletes every row in one D1 batch; `deletions` row with HMAC hashes only; confirmation email (skipped on the test Worker, which has no Resend key); session, password and email all dead afterwards |

`requireAge` middleware (403 `age_required`) is written in `src/lib/auth.ts`; no
Phase 1 route uses it (§4.2 exempts profile/delete). Phase 2 routes mount it.

### Rate limits and logging
- D1 `rate_limits`, fixed 60 s windows per IP. **auth** bucket = the three
  routes usable without a session (`magic-link`, `verify`, `login`): 10/min.
  Everything else (including `/api/auth/me`, logout, etc.): 120/min. Every
  response carries `X-RateLimit-Limit/Remaining/Reset`; 429 carries
  `retry_after_seconds` and `Retry-After`. Verified: 10 logins answered, the
  11th 429; `/api/health` in the same second still 200.
- One `console.log` JSON line per request: `route, method, status, ms, user_id`.
  Seen in `wrangler tail`: `{"route":"/api/profile","method":"GET","status":401,"ms":68,"user_id":null}`.
  No bodies, no query strings (so no tokens), no IPs, no photos.

### Test Worker and harness
- Test Worker `confidence-test` (`wrangler.toml [env.test]`) →
  https://confidence-test.etmarnadi.workers.dev, its own D1 `confidence-test`
  (id `fc52a0c0-d30f-49e7-8b37-88daad7ae8df`). Secrets there: `TEST_MAGIC_BYPASS`,
  `SESSION_SECRET` (its own, `secrets/test-session-secret`), `LLM_API_KEY`.
  **No `RESEND_API_KEY` on the test Worker**, so it cannot send any mail.
- The live Worker has **no** `TEST_MAGIC_BYPASS` (the suite checks this with
  `wrangler secret list` every run).
- Test invite codes (`TEST-OPEN` unlimited, `TEST-OFF` disabled, `TEST-FULL`
  used up, `TEST-OLD` expired) exist only in the test D1: `npm run test:seed`.
- `npm test` → unit tests (8, `test/unit/`). `npm test -- --url <test worker>`
  → unit tests, then `test/api.test.ts`. The suite refuses the live URL, paces
  itself to the auth limit (waits for the window), deletes both users, then
  checks the test D1 has 0 users/links/photos/sessions/profiles left from the
  run, and writes its line to this file and to `/status` on the **live** Worker
  (D1 `settings.status_line` via `wrangler d1 execute`). About 2.5 minutes.

### Deviations from the spec, and why
- **Passwords: PBKDF2-SHA256, 100 000 iterations** (Web Crypto, native), not
  argon2id/scrypt. Pure-JS argon2/scrypt would be far over the free plan's CPU
  budget; 100 000 is the most Workers allows. Measured in `wrangler tail`: a
  login costs ~30 ms CPU (free plan nominal limit 10 ms), outcome `ok` every
  time. **Risk:** if Cloudflare starts enforcing 10 ms strictly, password login
  fails with a 1102 error; magic links are unaffected. Fix then: lower
  `PBKDF2_ITERATIONS` (hashes carry their iteration count, so old ones still verify).
- CPU per request, measured with `wrangler tail` over a full suite run (106
  requests, every outcome `ok`): avatar upload of 1.45 MB up to 80 ms, export
  with that photo up to 71 ms, login up to 49 ms, everything else under 30 ms,
  most under 10 ms. Base64 uses the native `Buffer` (nodejs_compat); the first
  plain-JS version cost 222 ms on export. Same free-plan risk as above.
- Photos in D1 `photos` (Ethan's decision), refused over 1.5 MB, not 2 MB.
  `deletions.r2_deleted` is named `photos_deleted`.
- Avatar read-back is `GET /api/profile/avatar` (session) instead of a signed
  R2 URL; added `DELETE /api/profile/avatar`.
- Magic-link returns 503 `email_failed` (not `sent: true`) if Resend refuses —
  saying "sent" when it was not would strand the user.
- New users get `units: "imperial"` (default timezone is Los Angeles); the
  spec gives no default.
- `/status` reads D1 uncached so a finished run shows at once.

### Not done / not verified
- Real email delivery through Resend (magic link, deletion confirmation) is
  not tested: the onboarding sender only delivers to the Resend account
  owner, and the suite must not mail made-up addresses.
- The test Worker's D1 has no `llm_base_url`, so its `/api/health` says both
  models offline. Phase 2 needs the Spark's address copied there (the
  announce timer only writes the live D1; it was not touched).

### Test runs

- 2026-09-22T02:07:10.769Z test run against confidence-test.etmarnadi.workers.dev: Phase 1: 115 checks passed, 0 failed, 0 skipped

- 2026-09-22T02:12:09.831Z test run against confidence-test.etmarnadi.workers.dev: Phase 1: 115 checks passed, 0 failed, 0 skipped

- 2026-09-22T02:18:09.750Z test run against confidence-test.etmarnadi.workers.dev: Phase 1: 115 checks passed, 0 failed, 0 skipped
- Manager check 22 September 2026: suite re-run by the manager (115/0/0),
  live /api/health both models online, live /status shows the Phase 1 line,
  repo clean of keys, home paths, HTML/CSS. Phase 1 GREEN. Waiting for "next".

### DECISION 22 September 2026 (Ethan): run the rest without stopping
Ethan: "next, you should be autonomous, and not need me". Phases 2–6 run back
to back: one builder per phase, the manager verifies each phase with the full
suite, fixes until green, then starts the next. Stop only for a card, a
missing key, or a product choice.

- 2026-09-22T03:07:11.684Z test run against confidence-test.etmarnadi.workers.dev: Phase 2: 239 checks passed, 0 failed, 0 skipped

---

## Phase 2: quiz, programs, plans, tasks, XP, ranks, streaks, badges, quests, crons — DONE 22 September 2026

Check: live `/status` → `Phase 2: 239 checks passed, 0 failed, 0 skipped`, and the
test output prints a 7-day plan the Spark wrote (focus label, each date, each task),
with `plans.source = 'model'` asserted in the test D1.

### Tunnel address for the test Worker
`ops/announce-tunnel.mjs` now writes `settings.llm_base_url` into BOTH D1s
(`confidence` and `confidence-test`), each with its own "last told" file
(`log/ADDRESS.txt`, `log/ADDRESS-test.txt`). Run once with `--force`; the test
Worker's `/api/health` then showed `text_model: online`. The units and the tunnel
were not touched; the timer runs the edited script every minute (seen in `log/announce.log`).

### Seed files (`src/seed/`, loaded into D1 by `migrations/0004_seed.sql`)
tasks.json 120 (30 each social/fitness/mindset/looks), programs.json 3 × 66 days
(Foundation Fitness, Social Starter, Mindset Reset; three 3-week phases each, every
day 3–5 library keys incl. the evening review → 198 `program_days` rows), quests.json 30,
badges.json 24 (8 fitness, 8 social, 8 appearance/mindset), quiz.json 20 steps.
`npm run seed:build` rebuilds the SQL from the JSON; `npm run seed` / `seed:test`
re-applies it. Counts seen in the live D1: 120 / 3 / 198 / 30 / 24.

### Routes done (all: session + `age_required` gate, zod bodies, rate-limited, logged)
| Route | Verified by (API suite) |
|---|---|
| gate on all 27 routes below | every one → 401 without session, 403 `age_required` for a user who has not confirmed age |
| `GET /api/quiz` | 20 steps, every §4.4 key |
| `GET /api/quiz/answers` (added), `PUT /api/quiz/answers` | 6 bad inputs → 400, all 20 saved, upsert of one keeps the rest |
| `POST /api/quiz/complete` | missing answers → 400 with list; score = §6.1 formula; profile goals/minutes/program/score set; **first plan from the Spark, source `model`**; second call reuses it (no model call) |
| `GET /api/programs`, `GET /api/programs/current`, `POST /api/programs/:slug/start` | 3 × 66 days; day 1/66 → pct 2; unknown → 404 |
| `GET /api/plan/today` | date, focus, completion_pct, week ×7, slots, program, rank, streak; instant program plan when none exists |
| `GET /api/plan/week?week_start=` | 7 days; not a Monday → 400; a week with no plan → plan null |
| `POST /api/plan/generate { note?, fallback? }` | `{fallback:true}` → source `fallback`, done/skipped/custom tasks kept, note saved; 2nd in a day → 429 `limit_reached` with retry_after_seconds (quota refunded if generation throws) |
| `PUT /api/plan/note` (added) | "what happened this week", read by the next plan |
| `POST /api/tasks` | daily recurrence → one copy per day to Sunday; one-off; 6 bad inputs → 400 |
| `PATCH /api/tasks/:id` | XP edited on a model task (45 paid on completion); xp 51 / empty → 400; other user → 404 |
| `DELETE /api/tasks/:id[?scope=series]` | one → 1; again → 404; series → every copy from that day, and it stops recurring |
| `PUT /api/tasks/reorder` | reversed order read back; wrong id set → 400 |
| `POST /api/tasks/:id/complete` | task XP + streak day 20 + badge 50; twice → 0 (idempotent); journal saved; wrong date / unknown / other user → 400/404/404 |
| `POST /api/tasks/:id/uncomplete`, `/skip` | back to todo, XP stays; re-complete pays nothing; skipped shows as skipped |
| `GET /api/journal?from=&to=` | entry with task title; bad date → 400 |
| `GET /api/xp`, `GET /api/xp/events?limit=&cursor=` | totals match the sum of events; paging; kinds task/streak/badge/quest |
| `GET /api/streak`, `POST /api/streak/freeze` | nothing missed → 409 `nothing_to_freeze`; missed yesterday → covered, streak kept; 2nd → 409 `no_freeze_left`; next day → 2 |
| `GET /api/badges` | 24, 8 per category, earned_at on earned ones |
| `GET /api/quests`, `POST /api/quests`, `DELETE /api/quests/:key` | 3 per week auto; duplicate 409; unknown 404; custom quest; 7th → 409 (max 6); delete/re-add; custom quest completes → 150 XP + "Quest Complete" badge |
| `POST /api/ops/cron/weekly` (added, ADMIN_TOKEN only) | no token / user session → 403; not a Monday → 400; made next week's plan from the Spark, carried the daily custom task into all 7 days, did not revive a deleted series, wrote next week's confidence_history; second run → nothing to do |

Export and account delete cover all 12 new per-user tables (checked: exported rows,
then 0 rows left in the test D1 for both users after delete).

### Model gateway (§5.1 text) and plan prompt (§5.2)
`callText` in `src/lib/llm.ts`: `<base>/text/v1/chat/completions`, gpt-oss-20b,
temperature 0.4, reasoning_effort low, `response_format: json_schema` (strict); 60 s
timeout per attempt; one retry on network error / HTTP error / bad JSON (the retry adds
"Return only valid JSON"); zod validation; every attempt logged in `model_calls`
(no prompt text); then 503 `coach_offline` or `coach_bad_output`.
Plan schema pins `task_key` to an enum of the 120 library keys, so the grammar can only
emit real keys; 7 days; 1–2 items per slot. Code then enforces §5.2 (3–6 tasks, ≤ 2 new
titles, exactly one evening review, minutes_per_day, dates by position).
**Measured:** direct 12–17 s (576–779 completion tokens, ~48 tok/s, 2 214 prompt
tokens); through the Worker 10.5–31 s; twice 71–72 s = one attempt timed out and the
retry succeeded. The 20b server is shared with two other Spark services (slot busy
when checked), so time varies. The quiz and the cron fall back to the program plan
if both attempts fail; `POST /api/plan/generate` without `fallback` answers 503.

### Crons
`[triggers] crons = ["0 12 * * 1"]` on both Workers; the deploy printed
`schedule: 0 12 * * 1` for each (free plan accepted it). `scheduled()` → `runWeekly()`
in `src/cron.ts`: for each user with no plan this week (or only the instant one):
recompute confidence (§6.1 weekly), plan from the Spark (fallback on failure), quests.

### CPU (wrangler tail over the final suite run, 260 requests, all outcome `ok`)
Phase 2 routes max: task complete 23 ms, cron 20 ms, quiz complete 19 ms, plan today
15 ms, generate 15 ms, others ≤ 12 ms. Same free-plan 10 ms risk as noted in Phase 1.

### Deviations from the spec, and why
- **Weekly cron does at most 3 users per run** (`WEEKLY_BATCH`): the free plan gives one
  invocation 50 D1 queries, 50 subrequests and 10 ms CPU. Everyone else gets an instant
  plan from their program when they first open the app (source `program`), and the
  hourly cron (Phase 5) should call `runWeekly()` to work through the rest. Not yet true
  for many users.
- **Streak-day XP (20) is paid when the day's first task is done** (ref = the date), not
  by the hourly cron at local midnight. Same once-per-day guarantee (unique key); the
  hourly cron does not exist until Phase 5.
- Tasks can be ticked up to 7 days back (so a forgotten day can be filled in); future
  days are refused.
- `looks` tasks count toward the fitness bar in the weekly score recompute (§6.1 has
  three bars and four goals).
- Added: `plan_tasks.goal`, `plan_tasks.series_id`, `quest_progress.metric/target/xp`,
  completion status `removed` (uncomplete), routes `GET /api/quiz/answers`,
  `PUT /api/plan/note`, `POST /api/ops/cron/weekly`. Test Worker got its own
  `ADMIN_TOKEN` (`secrets/test-admin-token`, new, chmod 600).
- `{ fallback: true }` goes straight to the fallback (no model call).
- `callText` has no `stream` option yet; chat streaming arrives with Phase 3.
- Seed data is bundled into the Worker as well as loaded into D1, so requests spend no
  D1 queries on it.

### Not verified
- The real Monday 12:00 UTC trigger has not fired yet (next: 28 September 2026); its
  function was run on demand through `/api/ops/cron/weekly`.
- The 503 `coach_offline` / `coach_bad_output` paths were not exercised against a
  stopped model (the model must not be touched); the fallback path was.
- Badges fed by later phases (workouts, focus, scans, voice, friends) cannot be earned
  yet; their counts read 0 until those tables exist.

- 2026-09-22T03:13:10.369Z test run against confidence-test.etmarnadi.workers.dev: Phase 2: 239 checks passed, 0 failed, 0 skipped
- Manager check 22 September 2026: suite re-run by the manager (Phase 2:
  239/0/0, 7-day plan source=model printed), live health both models
  online, repo clean of keys, home paths, HTML/CSS, banned vendors.
  Phase 2 GREEN. Starting Phase 3.

- 2026-09-22T04:00:11.065Z test run against confidence-test.etmarnadi.workers.dev: Phase 3: 319 checks passed, 1 failed, 0 skipped

- 2026-09-22T04:10:11.473Z test run against confidence-test.etmarnadi.workers.dev: Phase 3: 320 checks passed, 0 failed, 0 skipped
  (The 319/1 run above: the one failure was the test, not the Worker — every
  photo's moderation answer was still in the 1 h cache from the run before, so
  no moderation call was logged. Fixed: the suite now empties the test D1's
  moderation cache first, and the isolate-memory copy of the cache was removed.)

---

## Phase 3: coach — DONE 22 September 2026

Check: live `/status` → `Phase 3: 320 checks passed, 0 failed, 0 skipped` (every Phase 1
and Phase 2 check still in the run), and the test output prints one result JSON per scan
kind (physique, posture, outfit, food photo, food text), the voice feedback, 3 + 3 recipes
and the streamed coach reply.

### Routes done (all: session + `age_required`, zod bodies, rate-limited, logged; model routes count against limits)
| Route | Verified by (API suite) |
|---|---|
| gate on all 24 routes below | 401 without a session; 403 `age_required` for a fresh user C who has not confirmed age (C then deleted) |
| `POST /api/coach/scan/physique { front, side?, save? }` | result: overall 1–10, `body_fat_range` "a–b%" (range made by code, 3–6 points, never one number), strengths ×3, priorities ×3, four_week_focus, disclaimer; save:false → **0 scan photos in the test D1** |
| `POST /api/coach/scan/food { image?, text?, save? }` | photo → vision model; text only → text model (gpt-oss-20b); items/grams/calories/macros/confidence/tip; save:true → 1 photo row, read back byte-for-byte |
| `POST /api/coach/scan/posture { side, save? }` | issues (severity mild/moderate/marked, likely causes), exercises ×3, daily habit |
| `POST /api/coach/scan/outfit { image, occasion, save? }` | score, fit/colour/proportion/footwear {score, note} (footwear null when shoes not visible), changes ×3, keep |
| moderation pre-check (every image) | food photo → outfit scan: 400 `wrong_photo` (category food); food photo → physique: 400; same photo again answered from the 1 h cache (0.2 s) |
| bad input | 11 cases → 400 `validation_failed` / `bad_photo`, 1.6 MB → 413 `photo_too_large`; nothing spent |
| `GET /api/coach/scans?kind=&limit=&cursor=` | saved + last 30 days, newest first, kind filter, paging, bad kind 400 |
| `GET /api/coach/scans/:id`, `POST …/:id/save`, `DELETE …/:id` | B gets 404; save → saved; delete removes the scan and its photo (0 scan photos left in D1) |
| `GET /api/coach/scans/:id/photos/:photoId` (added) | the saved photo's bytes; B → 404 |
| `POST /api/meals { scan_id } \| { name, calories, … }`, `GET /api/meals?date=`, `DELETE /api/meals/:id` | macros copied from a food scan; physique scan → 400; manual; totals; B → 404 |
| `GET /api/coach/voice/prompt`, `POST /api/coach/voice`, `GET /api/coach/voice` | 60 seeded prompts; pace_wpm and filler count computed in code and matched exactly by the test; clarity, confidence, fixes ×3, better_version from the model; history |
| `POST /api/coach/recipes { ingredients, goal, image? }`, `POST …/:id/save`, `GET …?saved=1` | 3 recipes with macros (text); a photo of ingredients → vision lists them → 3 recipes; save; filter |
| `POST /api/coach/threads`, `GET /api/coach/threads`, `GET …/:id/messages` | titled from the first message; paging |
| `POST /api/coach/threads/:id/messages { content }` → SSE | `text/event-stream` through the tunnel; the test reads the stream: ≥ 1 `delta`, ends with `done` whose content = the deltas joined; question and reply stored when done |
| `GET /api/coach/suggestions` | 6 chips from the goals |
| `GET /api/usage` | today's counters vs limits (scan 10, chat 60, voice 5, plan_regen 1, recipe 5) |
| limits | A's scan counter set to 10 in the TEST D1 → scan 11 = 429 `limit_reached` (metric, limit, retry_after_seconds) and **no model call** |
| concurrency guard | 4 vision rows put in the TEST D1 `inflight` table → scan = 429 `busy`, retry_after_seconds 10, the use given back, logged |
| model_calls | rows for every kind: moderation, 4 scans, text food, voice, recipes, ingredients, chat |

Export and account delete cover the 6 new per-user tables (0 rows left for both users).

### Gateway (§5.1)
- `src/lib/model-body.ts` builds every request body (shared with the tuning script):
  text = gpt-oss-20b, temperature 0.4, reasoning_effort low; vision = qwen3-vl-8b,
  temperature 0.2, images as `data:` URL parts. Both use `response_format: json_schema` (strict).
- `callVision` and `callText`: 60 s timeout per attempt, one retry (network, HTTP, bad JSON,
  schema mismatch; the retry adds "Return only valid JSON"), zod, one `model_calls` row per
  attempt (no prompt, photo or key), then 503 `coach_offline` / `coach_bad_output`.
- `streamText` (chat): opens the upstream stream first (60 s to first byte, one retry, 120 s
  cap), so offline/busy come back as normal JSON errors; then `event: delta {text}` …
  `event: done {content, tokens, message_id}`; reasoning is never forwarded. If the model
  stops half way: `event: error`, nothing stored, the chat use given back.
- Concurrency guard: D1 `inflight` table, one INSERT … SELECT … WHERE count < max
  (4 vision, 8 text), 90 s expiry, released in `finally`.
- Moderation: `{category, unsafe}` classifier on the vision model; unsafe includes nudity,
  sexual content, anyone who may be under 18, violence, weapons, drugs → 400 `unsafe_photo`.
  Cached by SHA-256 for 1 h in D1 `moderation_cache` (hash + answer only).

### Prompt tuning (§8: 5 sample photos per scan until 5/5 validate)
`ops/tune-scans.ts` sends each scan prompt, with the same body and zod schemas as the
Worker, to the Spark's vision model, one call at a time. Samples: `test/fixtures/`, sources
and licences in `test/fixtures/SOURCES.md` (CC0 / public-domain Wikimedia Commons food,
ingredient and mannequin photos; the people are drawn by `test/fixtures/draw_figures.py`, no
real person). Final run, first try, no retry:
- physique: 5/5 valid, moderation 5/5 accepted, scan 5.7–6.1 s (median 6.1 s)
- food: 5/5 valid, moderation 5/5 accepted, scan 6.6–12.7 s (median 7.9 s)
- posture: 5/5 valid, moderation 5/5 accepted, scan 13.1–16.5 s (median 16.3 s)
- outfit: 5/5 valid, moderation 5/5 accepted, scan 9.5–10.1 s (median 9.7 s)
Tuning changes: body-fat range formatted by code from two whole numbers; food prompt counts
every piece and ties macros to calories; outfit footwear may be null; clip() strips JSON
debris the 8b model sometimes leaves at the end of a string.

### Times measured through the Worker (final suite run, calls one at a time)
Moderation ~1–1.5 s; physique 8.1 s; posture 17.8 s; outfit 10.9 s; food photo 9.2 s; food
text 11.3 s; voice ~3–5 s; recipes 10–47 s (the 20b server is shared with two other
services; one recipes attempt took 47 s, under the 60 s timeout); recipes from a photo
~25 s; chat first bytes 1.4 s, whole reply 3.7 s.

### CPU (wrangler tail, final run, 376 requests, all outcome `ok`)
Coach routes: chat stream 71 ms (116 ms before deltas were batched per upstream read and
reasoning chunks skipped unparsed), posture 45 ms, physique 28 ms, food 25 ms, recipes 18 ms,
outfit 15 ms, everything else ≤ 10 ms. Same free-plan 10 ms risk as Phases 1–2.

### Deviations from the spec, and why
- Photos in D1 `photos` (kind `scan`), never R2 (Ethan). Saved scan photos are read back
  through `GET /api/coach/scans/:id/photos/:photoId` (added), not a signed URL.
- A refused photo (`wrong_photo` / `unsafe_photo`) still counts as a scan (it used the vision
  model). Model failures (`coach_offline`, `coach_bad_output`, `busy`) give the use back.
- `POST /api/coach/scans/:id/save` keeps the result past 30 days; it cannot keep a photo
  that was not sent with `save: true` (that photo was never stored).
- `DELETE /api/coach/scans/:id` removes the row (not a soft delete) and its photos; a meal
  logged from it keeps its numbers (scan_id set to null).
- The concurrency guard counts in-flight calls in D1 across all instances of a Worker (the
  spec says "per Worker instance"); each Worker (live, test) has its own D1, so each counts
  alone.
- Chat: only the last 40 messages go to the model; older ones are not summarised (the
  thread title comes from the first message, no model call). Workouts in the chat context
  start working when Phase 4 creates the table.
- Outfit results also carry `occasion`; scan answers also carry summary, model, ms, xp.
- Food text-only scans use the text model (no photo, no vision call).
- Scan XP ref is "<local date>#<scan id>", so the 15 XP for the first 3 scans a day is one
  statement and can never pay twice.
- Added tables: `inflight`, `moderation_cache`. Seed: `src/seed/prompts.json` (60 voice
  prompts) → `migrations/0006_voice_prompts.sql` (built by `npm run seed:build`).

### Not verified
- `unsafe_photo`: no unsafe sample was sent (none may be used); the rule is in the prompt
  and the code path is unit-tested only for the category rules.
- `coach_offline` / `coach_bad_output` / a stream breaking half way were not exercised
  against a stopped model (the models must not be touched).
- Scan quality: the samples are CC0 photos and drawn figures; the scores are plausible but
  the model repeats the few-shot wording a lot, and it read "two pizza slices" as one. The
  JSON is right 20/20; the judgement of real photos is not proven.
- The CPU numbers above exceed the free plan's nominal 10 ms on the heavy routes; Cloudflare
  let every one through (outcome `ok`).

- 2026-09-22T04:21:13.154Z test run against confidence-test.etmarnadi.workers.dev: Phase 3: 320 checks passed, 0 failed, 0 skipped
- Manager check 22 September 2026: suite re-run by the manager (Phase 3:
  320/0/0; one result JSON per scan kind, recipes, voice, chat stream seen),
  0 photos kept without save: true, fixtures are CC0/public domain or drawn.
  Phase 3 GREEN. Starting Phase 4.
- Open: commits ed5b5c4 (Phase 1) and d34ba21 (Phase 2) carry the Mac
  user's name as git author (local repo, no remote). The repo's own git
  config is now "Confidence builder <noreply@anthropic.com>" so no new
  commit will. Rewriting the two old commits needs Ethan's OK.

- 2026-09-22T04:59:11.445Z test run against confidence-test.etmarnadi.workers.dev: Phase 4: 473 checks passed, 1 failed, 0 skipped
  (The one failure was the test harness, not the Worker: this run started less than a minute
  after the previous run's 11-login rate-limit check, so its first magic-link got 429 from
  that still-full window. Fixed: the suite now waits out and retries once any 429 it did not
  ask for; the rate-limit check itself does not pace, so it still sees its 429.)

---

## Phase 4: workout, focus, breathing, stats — DONE 22 September 2026

Check: live `/status` → the Phase 4 line below (every Phase 1–3 check still in the run).

### Seed
`src/seed/exercises.json`: 200 exercises (16 muscle groups, all 7 kinds of equipment,
177 reps / 14 time / 9 distance). `npm run seed:build` writes `migrations/0008_exercises.sql`
(200 rows); the tables are in `migrations/0007_workout_focus.sql`. Both applied to both D1s;
live D1 `SELECT COUNT(*) FROM exercises` → 200 (the suite reads it every run, read-only).

### Routes done (all: session + `age_required`, zod bodies, rate-limited, logged)
| Route | Verified by (API suite) |
|---|---|
| gate on all 32 routes below | 401 without a session; 403 `age_required` for a fresh user D (then deleted) |
| `GET /api/exercises?q=&muscle=&equipment=` | 200 items; chest / kettlebell / "squat"+barbell filters; unknown muscle or equipment → 400 |
| `GET/POST /api/routines`, `GET/PATCH/DELETE /api/routines/:id` | unknown exercise / no exercises → 400; order, rest 90 default; PATCH replaces the list; B → 404 ×3; delete → 404 after |
| `POST /api/workouts { routine_id? }` | 201 open with the routine's targets, stamps last_used_at; unknown routine 404; second open one → 409 with its id |
| `POST /api/workouts/:id/sets` (upsert), `DELETE …/sets/:setId` | upsert keeps the id; 5 bad bodies → 400; B → 404; finished workout → 409 |
| `POST /api/workouts/:id/finish { notes? }` | totals 1000 kg / 3 sets / 2 exercises; xp_event `workout` 40 (one row in the test D1); twice → 0; empty workout → 400; PRs on the 2nd workout (bench 70 > 65 kg, push-ups 20 > 15), not on a first-time exercise; `is_pr` on those sets only |
| workout badges | First Workout (1st), Ten Workouts (10th), Fifty Workouts (50th) each fired by a real finish; the counts in between were made with 0-XP placeholder `workout` events in the TEST D1 |
| quest `workouts` | +1 per finish (3), completes and pays at its target |
| `DELETE /api/workouts/:id`, `GET /api/workouts?limit=&cursor=`, `GET /api/workouts/:id` | sets gone with it; paging newest first; limit 500 → 400 |
| `GET /api/workouts/calendar?month=`, `GET /api/workouts/stats` | today 3 workouts 2060 kg; bad month 400; 12 weeks, by_muscle (chest 5 sets …), bests (bench 70×8, squat 100×5), a past-week row shows in week 8 |
| `GET/POST /api/bodyweight` | upsert per day; future / 5 kg → 400; B sees none |
| `POST/GET /api/progress-photos`, `DELETE /api/progress-photos/:id` | drawn fixture stored in D1 `photos` (kind physique / posture), bytes checked in the test D1; 1.6 MB → 413; bad kind / not an image / future date → 400; kind filter; B lists none, cannot delete |
| `GET /api/signed/progress-photos/:id?exp=&sig=` (added, no session) | same bytes back; tampered signature, stretched expiry, another photo's signature, no signature → 403 `bad_link`; a correctly signed link 10 s past expiry → 403 `link_expired` (and the same scheme with a future expiry → 200); deleted photo → 404 |
| `GET/PATCH /api/focus/settings` | defaults 6 / 25; saved; length 30 / empty → 400 |
| `POST /api/focus/sessions`, `…/heartbeat`, `…/finish`, `…/abandon` | running; one at a time (409); visible heartbeats add the real seconds, hidden add 0; finish rule tested by moving `started_at` back in the TEST D1: 96 % → done 30 XP, 80 % → failed, length−55 s → done, length−90 s → failed, 88 % + a visible last heartbeat → 90 % done, 88 % + hidden → failed; first done → "Locked In" badge; a session left running 3 h is closed as failed by the next start; abandon → failed, again 409 |
| `POST /api/focus/sessions/:id/breaks` | 201, xp 10, session broken, exercises_done 1, break_until = now + 15 min, counts for the focus_sessions quest; second break 409; bad kind / no reps → 400 |
| `GET /api/focus/sessions`, `GET /api/breathing/sessions` (added) | history, newest first |
| `GET /api/focus/journey` | today / goal / total / streak_days / encouragement / last_exercise_at; breathing counts as an exercise |
| `POST /api/breathing/sessions { pattern, minutes, plan_task_id? }` | no task → 10 XP; with a task → the task is done and pays its own 20 (no extra 10), breathing quest +1 exactly once; again on the done task → 10; B with A's task → 404 |
| `GET /api/stats/overview` | 12 weeks; with past rows written into the TEST D1 (a workout and 77 XP three weeks ago, a 640 kcal meal 10 days ago, a score of 55 four weeks ago): xp_per_week 77 in week 8 and the rest this week (sum = XP total); workouts_per_week 3 / 1; calories_per_day 30 days, today = today's meals, 640 on day −10; confidence rows oldest first, none from next week; completion_pct this week = done / tasks up to today, earlier weeks null; scans = A's scans; B sees none of it |

Export and account delete cover all 10 new tables (0 rows left for both users; A's delete
now removes 2 photos: avatar + progress photo).

### Deviations from the spec, and why
- **No R2 (Ethan).** Progress photos go in D1 `photos` with kind physique/posture/outfit;
  `progress_photos.r2_key` is named `photo_id`. Refused over 1.5 MB (not 4 MB). "Signed
  URLs, 1 h" = `GET /api/signed/progress-photos/:id?exp=&sig=`, HMAC-SHA256 with
  SESSION_SECRET over the id and expiry, no session needed (so it works in an image tag).
- The progress-photo upload stores the photo without a `save: true` flag: that route has
  no other purpose, and §4.9 gives its body exactly (like the avatar in Phase 1). No
  moderation call on it (this phase adds no model calls).
- Added columns: `workouts.date`, `focus_sessions.date/visible_seconds/last_heartbeat_at/last_visible`,
  `focus_breaks.date`, `breathing_sessions.date/xp_awarded`; UNIQUE (workout, exercise, set
  number) so sets upsert. Added routes: signed photo read, focus and breathing history.
- One open workout at a time (409 with its id), like focus sessions.
- A PR = beating the best earlier set of that exercise (heavier, or as heavy with more reps,
  or longer hold). An exercise's first time is not a PR (nothing to beat).
- Heartbeats count at most 60 s each; the gap before finish counts only if the last
  heartbeat said visible. Visible % is of the elapsed time, capped at the length.
- A focus break pays 10 and the session no 30 (it ended early); a broken session still
  counts for the focus_sessions quest (§6.3). Breathing without a task pays 10 as a
  `focus_break` XP event (the §3 kinds have no `breathing`).
- A running focus session more than 1 h past its length is closed as failed when the next
  one starts, so a closed app cannot block focus forever.
- Stats: completion is counted only up to today; weeks with no tasks are `null`. XP weeks
  use the user's local midnight (`localMidnightUtc`, unit-tested incl. DST and +5:30).
- Task completion moved from `routes/plans.ts` to `lib/tasks.ts` (shared with breathing);
  behaviour unchanged, every Phase 2 check still passes.
- No time override exists anywhere in the Worker: the finish rule and stale-session tests
  write `started_at` straight into the TEST D1 with wrangler.

### Not verified
- Real 25/50/90-minute sessions in a browser (the rule was tested with shifted times).
- Workouts 2–9 and 11–49 are 0-XP placeholder events in the test D1, not real workouts.
- CPU per request for the new routes was not measured with `wrangler tail` this phase.

- 2026-09-22T05:09:11.065Z test run against confidence-test.etmarnadi.workers.dev: Phase 4: 474 checks passed, 0 failed, 0 skipped

- 2026-09-22T05:19:11.523Z test run against confidence-test.etmarnadi.workers.dev: Phase 4: 474 checks passed, 0 failed, 0 skipped
- Manager check 22 September 2026: suite re-run by the manager (Phase 4:
  474/0/0), live health both models online, no Mac user name in the repo.
  Ruling on the progress-photo deviation: uploading a progress photo IS the
  user's explicit save, so no extra save flag is needed; the save: true rule
  stays for scans. Phase 4 GREEN. Starting Phase 5.

- 2026-09-22T06:02:16.722Z test run against confidence-test.etmarnadi.workers.dev: Phase 5: 640 checks passed, 0 failed, 0 skipped

---

## Phase 5: friends, invites, challenges, push, admin — DONE 22 September 2026

Check: live `/status` → the Phase 5 line (every Phase 1–4 check still in the run), and one
test email sent from the live Worker's notifications path (below).

### The test email (the §8 Phase 5 check)
- Sent ONCE from the LIVE Worker: `POST /api/admin/notifications/test-email { "to": "etmarnadi@gmail.com" }`
  with the ADMIN_TOKEN (read from the secrets folder, not printed). It goes through the same
  `deliver()` as every notification (no push subscription → email via Resend).
- Resend accepted it on the first attempt: HTTP 200, message id `01a0c7ab-8b47-7061-bf50-15df7be4ccc1`,
  recipient `etmarnadi@gmail.com`. No second attempt was made.
- Logged in the live D1 `notifications`: id `01M33TQ2W85K8AAMPFZYPTRZ2Q`, kind `test`, channel
  `email`, sent_at `2026-09-22T05:51:43.496Z`, error null, provider_id = the message id above.
- NOT verified: that it reached the inbox (the Gmail connector's session had expired). Ethan
  should look for "Confidence test notification" from onboarding@resend.dev (check spam too).

### Migration `0009_social_push.sql` (applied to both D1s)
`friendships` (one row per side, A→B and B→A), `challenges` (+ metric, target, settled_at),
`push_subscriptions`, `notifications` (+ body, provider_id, to_address; UNIQUE (user, kind,
scheduled_for) so a scheduled send happens once). The fake push inbox `test_push_inbox` is in
`test/seed-test.sql` and exists ONLY in the test D1.

### Secrets
VAPID key pair generated (P-256, web-push format), saved to `secrets/vapid-public-key` and
`secrets/vapid-private-key` (chmod 600), set as `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` on both
Workers (the suite checks `wrangler secret list` each run).

### Routes done (all zod, rate-limited, logged; user routes: session + `age_required`)
| Route | Verified by (API suite) |
|---|---|
| gate on all 18 §4.12/§4.14 user routes | 401 without session; 403 `age_required` for fresh user G (deleted) |
| `GET /api/invite` | 8-char code, link `APP_ORIGIN/?invite=CODE`, 10 uses, same code twice, uses counts sign-ups |
| sign-up with a friend's code | new user E signed up with A's code under invite-only → E and A friends at once |
| `POST /api/invite/redeem { code }` | friend's code → friends; again → already_friends; own code 400; unknown 404; admin code → ok, no friend; blocked → 403 |
| `POST /api/friends/request { username \| code }` | 201 pending (username any case); push to E "…wants to be your friend."; again 409; self 400; unknown 404; both/neither 400; asking back accepts |
| `POST /api/friends/:id/accept`, `/decline` | requester cannot accept (404); decline removes both rows; accept → both rows accepted, "first friend" badge |
| `POST /api/friends/:id/block`, `DELETE /api/friends/:id` | blocked user cannot ask again by username or code, redeem, or challenge (403); blocker cannot ask either; B no longer sees E; DELETE lifts a block / withdraws / unfriends |
| `GET /api/friends` | friends `{ id, username, rank_name, xp_week }`, pending_in, pending_out, blocked |
| `GET /api/leaderboard/friends?week_start=` | me + friends, positions, sorted by week XP; past week → 0 for a new user; not a Monday → 400 |
| `GET /api/leaderboard/global` | top 100; every row exactly `{ username, rank_name, xp }`; no "@", no user id, no ULID anywhere in the body; A's XP = A's /api/xp total |
| `POST /api/challenges`, `/:id/accept`, `/:id/decline`, `GET /api/challenges` | 201 pending + push to opponent; duplicate 409; unknown quest 404; self 400; non-friend 403; only the opponent answers (403/404); accept twice 409; progress moves from the same events as quests (A's task → 1–0 on tasks_10); `{ active, pending, history }` from both sides |
| challenge settling (hourly cron) | three challenges moved 2 weeks back in the TEST D1: 1–0 → done, winner A, +100 XP exactly; 0–0 → done, tie, 0 XP, no event; never accepted → declined; second run pays nothing more; accepting after the week → 409 |
| `GET /api/push/vapid-public-key` | = the saved public key, 65-byte point |
| `POST /api/push/subscribe`, `DELETE /api/push/subscribe` | 7 bad bodies → 400 (http, non-push host, look-alike host, bad p256dh/auth, extra field, no keys); upsert by endpoint; other user cannot delete (404); delete → 200, again 404 |
| `POST /api/push/test` | see Web Push below; 4th in 10 min → 429 |
| `POST /api/ops/cron/hourly { weekly? }` (added, ADMIN_TOKEN) | 403 without token / with user session; no time override (unknown field 400) |
| `GET /api/admin/overview` | 401 no auth, 401 wrong token, 403 normal user; token → users, signups_7d, active_today, scans_today, chat_today, model_calls_24h {ok, failed, p50_ms}, models online, invite_only |
| `PATCH /api/admin/settings { invite_only }` | off → health says false at once, stranger gets a link without a code; on → 403 invite_required; bad bodies 400; original value restored (checked) |
| `POST /api/admin/invites`, `GET /api/admin/invites` | code + link; duplicate 409; past expiry 400; max_uses 0 → 400; unlimited with expiry; list shows admin codes and users' codes with owner; the new code opens sign-up |
| `GET /api/admin/limits`, `PUT /api/admin/limits` | limits.json when no override; `{ voice: 7, recipe: 2 }` → /api/usage shows them at once; null → back; -1 / unknown metric 400; original restored (checked) |
| `GET /api/admin/users?q=`, `POST /api/admin/users/:id/admin` | this run's 3 users with xp = /api/xp; `%` matched literally; B made admin → B's own session opens admin routes, me shows is_admin; B removes own admin → 403 again; bad body 400; unknown 404 |
| `POST /api/admin/notifications/test-email { to }` (added) | 401/403 for non-admins (suite); used once on the live Worker (above) |

All 9 admin routes: 401 without auth and 403 for a normal user, checked one by one.
Export covers friendships (own side), challenges (both directions), push_subscriptions,
notifications; deleting a user removes both sides of friendships and challenges (checked: 0 rows
for E, and A's list no longer shows E), then 0 rows in every Phase 5 table for A and B.

### Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID, Web Crypto only, `src/lib/push.ts`)
- Unit test: encryption reproduces the RFC 8291 Appendix A test vector byte for byte.
- Independent check: `test/push-client.ts` is the browser side written with node:crypto only
  (ECDH, HKDF by HMAC, AES-128-GCM, ES256 verify) — not the Worker's code.
- End to end without a phone: the suite makes its own P-256 keys + auth secret, subscribes an
  endpoint on the TEST Worker's fake push service `/api/test/push-sink/:id` (exists only where
  TEST_MAGIC_BYPASS is set; the suite checks the live Worker answers 404). The sink checks the
  VAPID JWT (signature, k = our key, aud, exp, sub) and keeps the encrypted body; the suite reads
  it back, verifies the JWT again with node:crypto and decrypts with its own private key.
  Seen: test push, friend request, challenge, morning ("Your plan is ready: N tasks"),
  plan_ready and streak_risk texts all arrived intact.
- 410 from the push service → subscription deleted; 500 → failed_count + 1; at 3 failures the
  Worker stops trying push and emails instead (checked: nothing new reached the sink).
- Allowed push hosts: FCM, Mozilla, Apple, Windows push; anything else refused at subscribe time.

### Hourly cron (`src/hourly.ts`, trigger `0 * * * *`)
One run: clean-up (expired sessions, magic links > 1 day, usage counters > 35 days = the
counter rollover, old rate-limit windows, expired in-flight and moderation-cache rows,
notifications > 90 days) → challenge settling → §6.2 streak day at local midnight → the weekly
work (`runWeekly`, 1 user per run; skipped at Monday 12:00 UTC when the weekly trigger runs) →
scheduled notifications (morning / evening in the hour of notify_morning / notify_evening,
streak_risk at 20:00 local, plan_ready once per week per model/fallback plan; muted users get
nothing; claimed in D1 first so a repeat run sends nothing twice). Tested on demand through
`/api/ops/cron/hourly`, with times shifted in the TEST D1 only:
- expired session + 40-day-old usage counter deleted; A's live session still works;
- E (no plan) got this week's plan from the Spark in the hourly run (source model), then
  morning + plan_ready by push in the same run; a second run sent nothing twice;
- muted A got no scheduled notification;
- B (no subscription) → evening review logged as email, `no_subscription; no_resend_key`;
- local midnight (E moved to an Etc/GMT zone where it was 00:xx): an unpaid done day yesterday
  → 20 streak XP once, streak moved; second run → still once;
- 20:00 local, nothing done today, 3-day streak alive → streak_risk push.
Live trigger: the deploy printed `schedule: 0 * * * *` for the live Worker (the free plan
accepted it, no card asked). Seen firing: `wrangler tail` on the live Worker caught the
`0 * * * *` event at 2026-09-22T06:00:01Z, outcome ok, 7 ms CPU, logs `cron: weekly` (0 users)
and `cron: hourly` (0 notifications; the live D1 has no users).

### Deviations from the spec, and why
- The hourly trigger is on the LIVE Worker only. On the test Worker it would act on the suite's
  users in the middle of a run; the suite runs the same function through the ops route.
- The test Worker has the compatibility flag `global_fetch_strictly_public`: without it a
  Worker's fetch to its own workers.dev address (the fake push service) got 404. Live is unchanged.
- Streak day XP stays as in Phase 2 (paid with the day's first task); the midnight step pays
  only a done day that was somehow not paid (same unique key, never twice).
- Challenge progress counts events after the challenge is accepted; a week is "over" at
  Monday 14:00 UTC (Sunday midnight in UTC−12 plus two hours); pending challenges then become
  declined. Blocking someone ends open challenges between the two.
- User invite codes: 10 sign-ups each (spec gives no number). Signing up or redeeming a
  friend's code makes the two friends at once.
- `notifications.user_id` may be NULL only for the admin test email (it goes to `to_address`);
  kinds include `test`. Admin test email route and `/api/ops/cron/hourly` are additions.
- Free plan budget per run: at most 20 sends, 25 challenges settled, 1 weekly plan. Users past
  the cap in one hour miss that hour's message. Challenge winners' badges are checked on their
  next event, not in the cron.
- Push text is sent as JSON `{ title, body, kind, url }`; the front end's service worker shows it.
- `invite_only` and `limits` settings are now read fresh from D1 (no 30 s cache) so an admin
  change holds on every isolate at once.

### Not verified
- That the test email reached the Gmail inbox (Resend accepted it; the inbox could not be read).
- A push to a real browser's push service (FCM / Mozilla / Apple); only the fake push service,
  which follows the same RFCs and was checked by an independent implementation.
- Resend delivery to any address other than the account owner's (onboarding sender limit).

### Test runs (Phase 5)
- Unit tests: 49 pass, 0 fail (7 new in `test/unit/phase5.test.ts`).
- Run without writing (development): Phase 5: 640 checks passed, 0 failed, 0 skipped (652 s).
- Recorded run (`npm test -- --url <test Worker>`, line written just above this section and to the live `/status`): Phase 5: 640 checks passed, 0 failed, 0 skipped (615 s).

- 2026-09-22T06:16:16.706Z test run against confidence-test.etmarnadi.workers.dev: Phase 5: 637 checks passed, 3 failed, 0 skipped

- 2026-09-22T07:02:16.729Z test run against confidence-test.etmarnadi.workers.dev: Phase 5: 640 checks passed, 0 failed, 0 skipped

- 2026-09-22T07:16:18.109Z test run against confidence-test.etmarnadi.workers.dev: Phase 5: 640 checks passed, 0 failed, 0 skipped

### 22 September 2026 — fix: recipes-from-photo timeout (manager's re-run was RED)
Manager's run: `POST /api/coach/recipes (photo)` → 503 `coach_offline` (reason `timeout`), and two
checks that follow from it; Phase 5: 637 passed, 3 failed. The run's `model_calls` rows were gone
(deleted with the test users), so the path was re-measured directly on the Spark with
`ops/time-recipes.ts` (the Worker's own bodies, one request at a time, key never printed).
- Old path: the vision ingredient list 2.5–7 s (fine). The single recipes call to the shared 20b
  server wrote 1,621 tokens in 86 s at ~19 tokens/s, and most of those tokens were thinking. So
  it was over the 60 s timeout by itself.
- Fix:
  - The 3 recipes are now 3 small text calls in parallel, one style each (pan / oven / bowl).
  - Each call gets a pre-filled short thinking line (`reasoning_content: "Simple. Write it
    now."` on a last assistant turn), because `reasoning_effort: "low"` did not cut the thinking.
  - Each call is capped at 900 tokens, with a 30 s timeout per attempt.
  - The model no longer writes calories; code works them out as 4P + 4C + 9F.
  - Ingredient and step lines are tidied before validation (split on newlines, empties dropped).
  - The vision list is capped at 12 items.
- Measured after, directly on the Spark: 5 runs, every recipe call valid (15/15), calls
  6.2–19.5 s. The 3 recipes take 8.5–19.5 s in total, and the vision list 3.8–5.4 s.
- Through the Worker (suite): recipes from a photo 8.5 s (run 1) and 29.8 s (run 2), with each
  recipes attempt at most 4.95 s and 19.8 s; text recipes 5.3 s and 9.8 s.
- The test was not weakened; it still requires 3 valid recipes.
- Two runs back to back after deploying both Workers:
  - Phase 5: 640 checks passed, 0 failed, 0 skipped (694 s)
  - Phase 5: 640 checks passed, 0 failed, 0 skipped (838 s)

- 2026-09-22T07:27:16.459Z test run against confidence-test.etmarnadi.workers.dev: Phase 5: 640 checks passed, 0 failed, 0 skipped
- Manager check 22 September 2026: first manager re-run of Phase 5 was RED
  (637/3: recipes-from-photo timed out on the shared 20b). Sent back to the
  builder, fixed in d5e4950. Manager re-run after the fix: Phase 5:
  640/0/0, recipes from a photo 9.3 s, live health both models online, no
  Mac user name in the repo. Phase 5 GREEN. Starting Phase 6.

- 2026-09-22T08:15:13.278Z test run against confidence-test.etmarnadi.workers.dev: Phase 6: 644 checks passed, 3 failed, 0 skipped — green run 0 in a row (code e405fedb149f)

- 2026-09-22T08:27:16.003Z test run against confidence-test.etmarnadi.workers.dev: Phase 6: 647 checks passed, 0 failed, 0 skipped — green run 1 in a row (code fd7b986cc1bb)

- 2026-09-22T08:39:16.335Z test run against confidence-test.etmarnadi.workers.dev: Phase 6: 647 checks passed, 0 failed, 0 skipped — green run 2 in a row (code fd7b986cc1bb)

- 2026-09-22T08:50:17.023Z test run against confidence-test.etmarnadi.workers.dev: Phase 6: 647 checks passed, 0 failed, 0 skipped — green run 3 in a row (code fd7b986cc1bb)

---

## Phase 6: hardening and handoff — DONE 22 September 2026

Check: live `/status` → `Phase 6: all checks passed (647 checks, 3 runs in a row)` (seen with curl).

### Three green runs in a row
- The suite now counts green runs in `log/green-streak.json`, keyed by a SHA-256 of `src/`,
  `test/`, `migrations/`, `ops/` and the config files (PROGRESS.md, README.md, API.md and
  `log/` are left out, because the runs and the docs write them) and by the check count. Any
  failed run, code change or different check count starts the count again. The third green
  run writes `Phase 6: all checks passed (N checks, 3 runs in a row)`; runs before it write
  the normal line plus "(green run k of 3 in a row)".
- First attempt: run 1 was RED (644/3): the export with two photos failed with D1
  `too many terms in compound SELECT` (my new photo read used one UNION term per chunk).
  Fixed in the product (a recursive CTE for chunk numbers, photos page 2), redeployed both
  Workers, and the count started again.
- Then, back to back, nothing changed between them (same code hash fd7b986cc1bb, checked
  again after the runs):
  - 08:27:16Z Phase 6: 647 passed, 0 failed, 0 skipped (646 s)
  - 08:39:16Z Phase 6: 647 passed, 0 failed, 0 skipped (717 s)
  - 08:50:17Z Phase 6: 647 passed, 0 failed, 0 skipped (658 s) → live `/status` "all checks passed"
- Unit tests: 52 pass, 0 fail (3 new in `test/unit/routes.test.ts`).

### Slow model routes made to fit (the shared 20b runs ~18 tokens/s)
Measured on the Spark with `ops/time-text.ts` (the Worker's own request bodies, one at a time):
| call | before | after |
|---|---|---|
| weekly plan (quiz complete, crons) | one call, 31–50 s (560–970 tokens) | two calls at once (days 1–4, 5–7), pre-filled thinking: 16–27 s total, 8/8 parts valid |
| food scan from text | 19–21 s (335–428 tokens) | pre-filled: 7 s (117–122 tokens), 3/3 valid |
| voice feedback | 5–12 s | pre-filled: 3.5–6.7 s, 3/3 valid |
| chat | 4.7–5.4 s | pre-filled: 3.5–4.3 s |
Through the Worker in the three runs: quiz complete 26.5 / 18.9 / 15.1 s (was 27.5 and 30.1 s),
weekly cron plan 29.8 / 22.3 / 11.3 s, text food 6.6 / 6.6 / 3.8 s (was 27.4 s), voice
6.4 / 7.5 / 4.6 s (was 11.4 s), recipes from a photo 24.6 / 17.4 / 14.0 s. All under the 60 s
per-attempt timeout with room. The pre-filled line is `PREFILL` in `src/prompts/common.ts`
(the Phase 5 recipes fix, now shared). Weekly cron batch lowered 3 → 2 users per run (a plan
now costs 2 model calls and ~15 D1 queries; free plan: 50 per invocation).

### CPU (`wrangler tail --format json`, `node ops/cpu-report.mjs`)
Before = the Phase 5 code, one full run (834 requests). After = the three final runs (2,518
requests). All outcomes `ok` both times.
| route | before max | after max | how |
|---|---|---|---|
| `PUT /api/profile/avatar` (1.45 MB) | 148 ms | 38 ms (most 5–9 ms) | photo written as hex chunks: `CAST(unhex(?) \|\| unhex(?) AS BLOB)` |
| `GET /api/export` | 131 ms (p50 66) | 42 ms (p50 29) | photos read as hex chunks and spliced in as base64; first page of every table in one D1 batch |
| `GET /api/profile/avatar` | 35 ms | 19 ms | hex read |
| `POST /api/coach/scan/food` | 37 ms | 40 ms | unchanged (one cold start) |
| `POST /api/coach/threads/:id/messages` (stream) | 110 ms | 56–91 ms | NOT cut: lines split once per read and fewer thinking tokens did not move it; the cost is per streamed chunk |
| all requests | p50 3, mean 4.9 ms | p50 3, mean 4.2 ms | |
Cause of the photo cost (benchmarked in Node): D1 moves a BLOB as a JSON array of numbers,
~90 ms each way for 1.5 MB; as hex it is ~2 ms. D1 caps one value at 2,000,000 bytes, so the
hex goes in 700,000-byte chunks (`src/lib/photos.ts`: `blobSql`, `readPhotosBytes`).
Still over 10 ms: login/password (PBKDF2, by design, Phase 1 note), chat stream, export,
and single cold starts (the first request on a new isolate, 20–40 ms on any route).

### Hardening pass (every route: zod, auth, age gate, rate limit, error shape)
`ops/route-table.ts` bundles `src/app.ts` with esbuild, reads Hono's real route table and the
middleware in front of each route, and reads each handler's source; `test/unit/routes.test.ts`
fails on any gap. Result: 134 routes, 0 gaps. Gaps found and fixed:
1. **§4.1 legal routes were missing**: added `GET /api/legal/terms` and `/api/legal/privacy`
   (`{ title, updated, markdown }`, no auth, no prices); 4 new suite checks.
2. **Query strings were checked by hand, not zod, in 20 handlers** (verify, plan week, task
   delete, journal, xp events, scans, voice, threads, thread messages, recipes, meals,
   exercises, workouts, calendar, bodyweight, progress photos, signed photo link, focus and
   breathing history, leaderboard, admin users). All now go through zod (`query()` and `q.*`
   in `src/lib/validate.ts`). Behaviour changes, each now a 400 `validation_failed`:
   `xp/events?limit` over 200 (was silently clamped), a malformed `cursor` on xp events and
   workouts (was passed to SQL as-is, bound, so never unsafe), `DELETE /api/tasks/:id?scope=`
   anything but one/series (was read as one), admin users `limit` out of range or `q` over 100
   characters (were clamped / cut). 3 new suite checks.
3. The ops-token middleware was an anonymous function; named `requireAdminToken` so the audit
   can see it.
4. Every other route already had: the global rate limit (auth bucket 10/min on magic-link,
   verify, login; 120/min else), a session (or admin / ops token), the 18+ gate on everything
   except §4.2's auth, profile, export and delete, zod on every JSON body, and only `fail()`
   error answers (§2 shape). Public without a session: health, status, the two legal pages,
   magic-link, verify, login, the signed photo link, and the test-only push sink.

### Handoff files
- `API.md`: generated by `node ops/gen-api.ts` (`npm run api:docs`) from the route table:
  every route with method, path, auth, rate limit, source file, the zod schema text of its
  body and query, and a request + response example recorded from the third green run
  (`log/api-examples.json`, redacted by the suite: tokens, signatures, keys, the push JWT,
  photo bytes; emails replaced). 130 of 134 routes have an example; the other 4 are never
  called with success by the suite (quiz answers GET, the SSE chat — its stream is tested but
  not recorded as JSON, the test push sink POST, the admin test email).
- `README.md`: the five commands for both Workers, the tunnel and announce timer, what to do
  when a model shows offline.
- Added: `src/app.ts` (the Hono app; `src/index.ts` is now only the Worker entry and crons),
  `src/routes/legal.ts`, `ops/route-table.ts`, `ops/gen-api.ts`, `ops/cpu-report.mjs`,
  `ops/time-text.ts`, npm scripts `logs:test`, `api:docs`; `seed` / `seed:test` now re-apply
  all three seed files.

### Deployed and verified (all seen)
- `wrangler d1 migrations apply` on both D1s → "No migrations to apply" (none new this phase).
- Both Workers deployed with the final code (live `39c9bb40…`, test `f4e95cb4…`); live printed
  both cron schedules.
- `npm run seed:test` and `npm run seed` ran (375 + 60 + 200 statements each); live D1 counts
  120 tasks, 200 exercises, 60 voice prompts, 198 program days. `npm run logs:test` streamed.
- `curl` live `/api/health` → `{"ok":true,"version":"0.6.0","db":"ok","r2":"not_used","text_model":"online","vision_model":"online","invite_only":true}`.
- `curl` live `/status` → `Phase 6: all checks passed (647 checks, 3 runs in a row)`.
- Repo scan: no key value from the secrets folder in any file, no Mac user name, no home path.

### Deviations
- Weekly plan = two model calls (days 1–4 and 5–7), each with the whole week's context; the
  focus label comes from the first, focus % is the average. `model_calls` now logs 2 `plan` rows per plan.
- Weekly cron batch 2 users per run (was 3).
- `xp/events` and admin users refuse an out-of-range `limit` instead of clamping it.

- 2026-09-22T09:04:16.327Z test run against confidence-test.etmarnadi.workers.dev: Phase 6: 647 checks passed, 0 failed, 0 skipped — green run 4 in a row (code fd7b986cc1bb)
- Manager check 22 September 2026: suite re-run by the manager on the
  Phase 6 code (fourth green run in a row, 647/0/0). Live /status: "Phase 6:
  all checks passed (647 checks, 4 runs in a row)". Live health both models
  online. No Mac user name in any file. BACKEND COMPLETE. Next is the
  front-end spec.

- 2026-09-23T06:17:13.630Z test run against confidence-test.etmarnadi.workers.dev: Phase A: 686 checks passed, 0 failed, 0 skipped — green run 1 in a row (code ca9147c49ef1)

- 2026-09-23T06:25:15.527Z test run against confidence-test.etmarnadi.workers.dev: Phase A: 686 checks passed, 0 failed, 0 skipped — green run 2 in a row (code ca9147c49ef1)

- 2026-09-23T06:34:15.543Z test run against confidence-test.etmarnadi.workers.dev: Phase A: 686 checks passed, 0 failed, 0 skipped — green run 3 in a row (code ca9147c49ef1)

---

## Phase A: backend additions and assets — GREEN 23 September 2026 (manager checked)

**For Ethan, in plain words:**
- Works (seen): the server behind the app now has everything the screens need, and all 686 of its self-checks passed three times in a row.
- Link: https://confidence.etmarnadi.workers.dev (only a placeholder page until the screens are built).
- Broken: nothing found. The chat and password sign-in still use more computer time than the free plan allows; so far it lets them through.

(Builder's own record follows.)

Spec: `../BACKEND-REST-SPEC.md` v2.1 R1–R13, R17, rollout R15. Suite: 686 checks (647 + 39).

### What changed
| Item | Change |
|---|---|
| R1 looks | `confidence_history.looks`; `looksFromQuiz` / `weeklyLooks` / `quizResult` in `src/lib/score.ts` (looks shown, not weighted); quiz/complete, stats overview and plan/today give bars in the order fitness, mindset, social, looks; weekly cron computes looks from last week's `looks` tasks. `test/fixtures/score-fixtures.json` (5 sets) + `test/unit/score.test.ts`. `ops/backfill-looks.ts`. |
| R2 plan/today | `confidence { score, delta_vs_last_week, bars }` + `week_totals { streak_days, xp_this_week, workouts_done, workouts_goal, focus_minutes }` (2 statements in one batch). `countingDb` in `src/lib/db.ts` wraps `c.env.DB` per request; every request log line now has `d1`. Measured: plan/today = 8 statements. |
| R3 calendar | table `streak_freezes`; the freeze writes it in the same batch as the streak; `GET /api/streak/calendar?month=`. |
| R4 focus | `GET /api/focus/sessions` items carry `result` done / left_early / break / running. |
| R5 assets | `[assets]` (`web/dist`) and `[env.test.assets]` (`web/dist-test`), SPA fallback, `run_worker_first = ["/api", "/api/*", "/status"]`; `ops/build-web.mjs` writes the one-line placeholder; `deploy` / `deploy:test` build first; wrangler pinned `^4.136.0`; both folders git-ignored. |
| R7 quiz | `GET /api/quiz` public (on the audit's public list); answers and complete stay gated. |
| R8 link answers | `magic-link { email, invite_code?, quiz_answers? }` (same per-step zod, ≤ 8 KB) stored on `magic_links.pending_answers`; verify copies them into `quiz_answers` only when the user has no score, then clears them; `GET /api/auth/me` has `onboarding { has_answers, has_score }`. Shared code: `src/lib/quiz-answers.ts`. |
| R9 reminders | `profiles.notify_streak_risk`, `notify_plan_ready` (default on); PATCH/GET profile; hourly skips streak_risk / plan_ready when off. Time zone check unchanged (see deviations). |
| R10 photos | photos ≤ 400 KB, avatars ≤ 200 KB (413 `photo_too_large`), 24 progress + 24 saved scan photos per user (409 `photo_limit`, checked before any model call); `GET /api/admin/overview.storage`. |
| R11 rate limits | D1 limiter only for `auth:<ip>` (10/min) and `model:<ip>` (120/min: scans, voice, chat messages, recipes, plan generate); every other route an in-memory token bucket per isolate (best effort, no D1 write); API.md shows the limiter per route. |
| R12 CPU | export lists photos by id, size and URL (no bytes, no base64); chat sends one `delta` per ≥ 64 characters or ≥ 50 ms, one streaming decoder, same event format; suite fails on any 1102 response. |
| R13 tunnel | measured below. |
| R15 | `--phase <X>` flag (kept in `log/phase.json`, outside the fingerprint). |
| R17 | notification paths `/app`, `/app/you/friends`, `/app/you/challenges`; the push payload now carries `path` (and still `url`). |

Migration `0010_phase_a.sql` (additive only): `confidence_history.looks`, `streak_freezes`, `magic_links.pending_answers`, `profiles.notify_streak_risk`, `profiles.notify_plan_ready`, index `idx_photos_user_kind`. VERSION 0.7.0.

### Rollout (R15), in this order, all seen
1. `npm run migrate:test` → `0010_phase_a.sql ✅` ("Executed 7 commands", remote `confidence-test`).
2. `npm run deploy:test` → placeholder built, 1 asset uploaded, bindings show `env.ASSETS`, version `97739348-ac93-4fb3-8e1b-c49a2b4b13ab`.
3. `node ops/backfill-looks.ts --env test` → `0 users, 0 with a confidence history, 0 latest rows without looks, 0 written` (the suite deletes its users).
4. One development run (`--no-write`): 686 passed, 0 failed. Then the three recorded runs back to back, same code `ca9147c49ef1`:
   - 2026-09-23T06:17:13.630Z Phase A: 686 checks passed, 0 failed, 0 skipped — green run 1 (378 s)
   - 2026-09-23T06:25:15.527Z Phase A: 686 checks passed, 0 failed, 0 skipped — green run 2 (479 s)
   - 2026-09-23T06:34:15.543Z Phase A: 686 checks passed, 0 failed, 0 skipped — green run 3 (538 s) → live `/status` "Phase A: all checks passed (686 checks, 3 runs in a row)"
5. `npm run migrate` → `0010_phase_a.sql ✅` ("Executed 7 commands", remote `confidence`).
6. `npm run deploy` → bindings show `env.ASSETS`, both crons printed, version `e78dec84-5f52-4944-af5b-14e1171986f3`.
7. `node ops/backfill-looks.ts` → `0 users, 0 with a confidence history, 0 latest rows without looks, 0 written` (the live D1 has no users).
8. Live smoke (curl, after edge propagation of about a minute): `/` 200 text/html placeholder; `/no-such-page` 200 text/html; `/api`, `/api/`, `/api/x`, `/api/health.js` 404 JSON `not_found`; `/api/quiz` 200 without a session; `/status` "Phase A: all checks passed (686 checks, 3 runs in a row)"; `/api/health` version 0.7.0, both models online.
9. `npm run api:docs` → 135 routes, 132 with an example, 0 hardening gaps. Unit tests 55/55.

### CPU (`wrangler tail --format json` + `node ops/cpu-report.mjs`)
Two captures of the Phase A code: the first part of recorded run 1 (261 events) and a full extra `--no-write` run with a tail restarted every 75 s (763 events; the tail misses a few seconds while it reattaches). 1,024 requests, every outcome `ok`, no 1102. All requests: p50 2 ms, mean 3.5 ms, 53 over 10 ms. Routes with a max of 5 ms or more (the rest are under 5 ms):

| route | n | p50 ms | max ms |
|---|---|---|---|
| `POST /api/coach/threads/:id/messages` | 3 | 2 | 78 |
| `POST /api/auth/login` | 20 | 30 | 42 |
| `POST /api/auth/password` | 6 | 1 | 35 |
| `POST /api/quiz/complete` | 10 | 4 | 34 |
| `GET /api/xp/events` | 11 | 1 | 32 |
| `POST /api/ops/cron/hourly` | 13 | 3 | 30 |
| `POST /api/push/test` | 8 | 6 | 26 |
| `GET /api/auth/me` | 25 | 2 | 23 |
| `POST /api/tasks/:id/complete` | 22 | 7 | 23 |
| `POST /api/ops/cron/weekly` | 5 | 1 | 23 |
| `PATCH /api/tasks/:id` | 8 | 3 | 22 |
| `POST /api/coach/scan/food` | 2 | 22 | 22 |
| `POST /api/coach/recipes` | 2 | 22 | 22 |
| `POST /api/coach/scan/outfit` | 1 | 20 | 20 |
| `POST /api/coach/scan/posture` | 1 | 18 | 18 |
| `POST /api/workouts/:id/finish` | 6 | 4 | 17 |
| `POST /api/breathing/sessions` | 8 | 3 | 13 |
| `POST /api/coach/voice` | 1 | 12 | 12 |
| `GET /api/stats/overview` | 5 | 11 | 12 |
| `POST /api/invite/redeem` | 9 | 2 | 12 |
| `PUT /api/profile/avatar` | 18 | 3 | 11 |
| `GET /api/plan/today` | 28 | 6 | 11 |
| `POST /api/plan/generate` | 8 | 3 | 11 |
| `POST /api/focus/sessions/:id/finish` | 10 | 4 | 10 |
| `POST /api/focus/sessions/:id/breaks` | 6 | 2 | 10 |
| `GET /api/auth/verify` | 19 | 4 | 9 |
| `GET /api/export` | 10 | 4 | 9 |
| `POST /api/tasks` | 25 | 3 | 9 |
| `POST /api/challenges` | 12 | 3 | 9 |
| `PATCH /api/profile` | 41 | 3 | 8 |
| `PUT /api/quiz/answers` | 22 | 2 | 8 |
| `GET /api/quests` | 17 | 3 | 8 |
| `POST /api/tasks/:id/uncomplete` | 2 | 8 | 8 |
| `DELETE /api/account` | 8 | 5 | 8 |
| `POST /api/auth/magic-link` | 33 | 2 | 7 |
| `GET /api/profile` | 15 | 3 | 7 |
| `POST /api/quests` | 21 | 5 | 7 |
| `POST /api/coach/scan/physique` | 2 | 7 | 7 |
| `POST /api/progress-photos` | 10 | 3 | 7 |
| `POST /api/friends/request` | 14 | 2 | 7 |
| `POST /api/friends/:id/accept` | 4 | 1 | 7 |
| `GET /api/profile/avatar` | 12 | 3 | 6 |
| `GET /api/coach/scans/:id/photos/:id` | 2 | 6 | 6 |
| `POST /api/routines` | 6 | 3 | 6 |
| `GET /api/plan/week` | 10 | 3 | 5 |
| `GET /api/journal` | 8 | 3 | 5 |
| `POST /api/tasks/:id/skip` | 2 | 5 | 5 |
| `PATCH /api/routines/:id` | 5 | 2 | 5 |
| `POST /api/workouts` | 8 | 4 | 5 |
| `GET /api/friends` | 10 | 4 | 5 |
| `POST /api/challenges/:id/accept` | 7 | 2 | 5 |

Against Phase 6: export max 42 → 9 ms (photos no longer embedded); avatar upload 38 → 11 ms (smaller photos). Still over 10 ms: password login and set-password (PBKDF2, by design), the chat stream (78 ms for the one streamed reply captured; 56–91 ms in Phase 6, so the 64-character batching did not move it), and first requests on a new isolate (cold starts, 20–35 ms on any route). Cloudflare let every request through.

Found while measuring: the first capture went silent at 06:12, when the suite's own short `wrangler tail` (the R2 check) was stopped. By hand, a tail stopped receiving after a second tail on the same Worker was killed (one try; a second try and a control with one tail both showed the tail also simply misses some events). So a CPU capture beside the suite must restart its tail (as above), and tail counts are samples, not totals.

### Tunnel recovery (R13)
Restarted ONLY `confidence-tunnel.service`, once, at 2026-09-23T06:09:29Z (no model unit touched). Live `/api/health` read offline at 31 s; the announce timer wrote the new address into both D1s at 41 s; test `/api/health` both online at 41 s; **live `/api/health` both models online at 64 s**. The timer runs every minute and the Worker caches the address 30 s, so the worst case is about 2 minutes.

### Deviations from BACKEND-REST-SPEC, and why
- R2 `week_totals.streak_days` is the current streak as the existing `streak` field computes it (0 once a day is missed), not the raw `streaks.current`, which stays stale after a missed day. Same number while the streak is alive.
- R2 `confidence` for a user with no confidence row (never finished the quiz): `score` and `delta` null, all four bars null. The spec shape has `score: number`; such a user is sent to `/start` by the shell anyway.
- R2 "latest confidence row" = the latest with week_start ≤ this week (the weekly cron can write next week's row first).
- R2 statement-count check reads the log line through `wrangler tail` inside the suite (the check is +1, as R15 counts it).
- R9 time zone: kept the existing check (`Intl.DateTimeFormat` accepts the zone), not `Intl.supportedValuesOf('timeZone')`: that list leaves out `UTC` and the `Etc/GMT±N` zones the suite and some browsers use.
- R10: photos written before Phase A (up to 1.5 MB) still read back whole. The scan photo cap is checked before the moderation and model calls, so a refused save spends nothing.
- R12 export: the first page of every table is still read in one D1 batch (Phase 6, fewer statements); each table is then written out page by page. Photos carry `size_bytes` and `url`: `/api/profile/avatar?v=<id>`, `/api/coach/scans/<scan>/photos/<id>`, or a 1 h signed progress-photo link.
- R17: the push payload keeps `url` (absolute) next to the new `path`.
- Existing suite checks changed only where Phase A changed the behaviour: the avatar sizes (1.45 MB → 195 KB), the export photo check (bytes → URL), `GET /api/quiz` out of the gated list (now public), quiz bars with looks.

### Not verified
- `GET /api/plan/today` on a real LIVE session: making one needs a real sign-in mail (the live Worker has no test bypass, and no more test mail may be sent). Proven on the test Worker (the suite, three runs) and the live route answers 401 JSON without a session.
- The backfill on real rows: both databases had 0 users, so it wrote nothing; its update logic is covered by the unit tests of `looksFromQuiz`, not by a real row.
- CPU of every request: the tail captures 1,024 requests of two runs, not all of them.

- 2026-09-23T07:28:14.562Z test run against confidence-test.etmarnadi.workers.dev: Phase B: 686 checks passed, 0 failed, 0 skipped — green run 1 in a row (code 1ee8335407d8)

---

## Phase B report for Ethan (manager checked, 23 September 2026)
- Works (seen): the home page is live and matches the chosen look exactly on phone and computer; the terms, privacy and 404 pages work.
- Link: https://confidence.etmarnadi.workers.dev
- Broken: nothing found. The quiz and the app screens are not built yet (next phases).

## Phase B: front-end foundation and marketing

Builder's record, 23 September 2026. Spec: `../FULL-BUILD-SPEC.md` §4 Phase B, §1, §8;
`../FRONTEND-DESIGN-SPEC.md`; the look file.

### What was built (`web/`, Vite 8 + TypeScript + Preact, no UI library)
- `index.html` shell: title, description, `theme-color #000000`, the look file's favicon,
  `apple-mobile-web-app-*` (black-translucent), `manifest.webmanifest`, `/fonts/fonts.css`.
- `public/fonts`: the 7 files of the three families (barlow-condensed-0/1/2, ibm-plex-mono-3/4,
  barlow-5/6) and a `fonts.css` with only those 7 rules.
- `public/manifest.webmanifest`: name Confidence, `start_url /app`, `scope /`, standalone,
  theme and background `#000000`, icons 192 and 512 (`public/icons`, the favicon bars on
  black, square corners, drawn by `scripts/icons.mjs`).
- `src/sw.js` → `dist/sw.js`, written after each build from the files the build produced
  (vite.config.ts plugin): precaches `/`, every hashed JS/CSS file, `/fonts`, icons, manifest.
  Never answers `/api`, `/api/*`, `/status` (navigations included). Other navigations:
  network first, the cached shell offline. `push` shows the notification;
  `notificationclick` opens its same-origin `path`.
- `src/styles/tokens.css` (§3–5 + `--vh: 100dvh` with the `100vh` fallback, safe areas) and
  `base.css` (the look file's page rules, the type scale).
- `src/components/`: one file per component (43 `.tsx`, each with its `.css`): Tile, Header,
  SegNav, MenuSheet, BottomBar, Button, Mono, BigNumber, Fact, KeyValues, Bar, Bars,
  Pillars (§8.15 order, null bars), XpLine, Table, Status, SummaryStrip, Tag, WeekBars,
  LineChart, MacroSplit, Checkbox, Field (input, textarea, select, "Check:" errors),
  ChoiceTiles, Scale, Stepper, Strip, Sheet (focus trap, Escape, scrim), ConfirmDialog
  (typed DELETE), Chips, Toggle, Note, StateTile (six states, §8.19 limit sentences),
  Upload, ResultBlock (§8.3 action row), Timer, Breathing, RankMark, BadgeGrid, Calendar
  (§8.23 frozen look, key, aria-labels), Chat, PhotoCompare, Icons (the six), SectionHead,
  Footer.
- `src/router.ts` (History API, link interception, `/api`/`/status` always to the network,
  titles "<Screen> · Confidence"), `src/api.ts` (§1.4 mapping in full, busy/coach retries,
  return_to, §1.8 SSE reader), `src/text.ts` (`clean()`, §1.13), `src/units.ts` (§1.15),
  `src/lib/md.ts` (§8.14), `src/data/` (`?mock=1` kept in sessionStorage, `?state=` six
  values, `useData` + `DataView`, `legal.ts`), `src/mock.ts`, `src/shell/landing.ts`
  (`?signed_in=` and `?invite=` stubs for Phase C: they call nothing).
- Screens: `/` (the look file with 10.1's three changes), `/terms` and `/privacy` (live from
  `GET /api/legal/*`, date from `updated`), `/age` (§8.1), 404, and `/dev/components` in the
  TEST build only (`VITE_DEV_ROUTES=1`; the live bundle does not contain it).
- `ops/build-web.mjs` now runs the Vite builds: `npm run build:web` → `web/dist`,
  `npm run build:web:test` → `web/dist-test`; `deploy` / `deploy:test` unchanged.

### How to run it
In `web/` (`export PATH="$HOME/.local/bin:$PATH"`): `npm run dev` (dev server with
`/dev/components`; `/api` proxied to the test Worker), `npm run build`, `npm run build:test`,
`npm test` (33 unit tests). Checks: `node scripts/check-style.mjs`,
`node scripts/shots.mjs <url> <out> <paths> [widths]`, `node scripts/sw-check.mjs <url>`,
`node scripts/phase-b-check.mjs <url> [--live]`. Deploy from the app folder:
`npm run deploy:test`, `npm run deploy`. README "Front end" has the table.

### Verified (all run and seen)
- `/` on the test Worker against the look file served locally, full-page screenshots at
  320, 360, 390, 768, 1024, 1440, 1920: same page height at every width and pixel-identical
  except one 8 px band in the footer (the changed links row). Side by side:
  `web/shots/phase-b/compare/home-vs-look-390.png` and `-1440.png`.
- 6 pages × 7 widths on the test Worker (`/`, `/terms`, `/privacy`, `/age`, 404,
  `/dev/components`): no sideways scroll, no console output, no request to another origin.
  Every `?state=` on `/dev/components` and `/terms` at 390 and 1440.
- `node scripts/check-style.mjs` over src, public, dist, dist-test: 0 hits (§8.20 border /
  shadow / gradient / backdrop-filter / text-shadow / outline / `<hr` / hex; plus logs,
  TODO, watermarks, Critique, the Mac user's name, `/home/`, source maps).
- Live Worker: `/dev/components` → the 404 screen ("Not found · Confidence"); the live JS has
  no `DevComponents`.
- `sw-check.mjs` on both Workers: worker installed and controlling on the second load; a
  navigation to `/api/auth/verify?token=x` got the Worker's 302 (not from the service worker)
  and landed on `/?signed_in=0&error=invalid_link`; `/status` and `/api/health` from the
  Worker; offline, `/terms` came from the cached shell with the Offline tile.
- `phase-b-check.mjs`: menu sheet, scroll-following nav, links to `/start`, footer links,
  in-app navigation, `/age` (disabled until ticked; 401 → `/signin` with `return_to`),
  sheet focus trap and focus return, task row tick, `?mock=1` kept.
- `web/dist` and `web/dist-test`: no `.map` file. Served `index.html` and `sw.js` on both
  Workers equal the local builds (md5).
- API suite once with `--phase B`: 686 passed, 0 failed, 0 skipped (fingerprint changed by
  `ops/build-web.mjs`, so green run 1 in a row); unit tests 55/55.

### Deviations and choices the specs left open
- 403 `invite_required` sends the visitor to `/start/invite` (`INVITE_STEP` in `src/api.ts`);
  Phase C must make that the invite-code step of `/start`.
- Titles: `/` keeps the look file's "Confidence"; others "Terms · Confidence",
  "Privacy · Confidence", "Age · Confidence", "Not found · Confidence", "Components · Confidence".
- 404: one full-width hero tile (no right tile), header with the wordmark only, marketing footer.
- `/age`: header wordmark only; after `confirm-age` it returns to `sessionStorage.age_return`
  (set by the API client on `age_required`) or `/app`; the busy label is "SAVING".
- Limit tile: Stat small + the §8.19 sentence only ("Come back tomorrow" in design spec 6.24's
  copy column is not drawn).
- Mono labels are weight 400 as in the look file (design spec §4 says 500; the look file wins).
- `Strip` (segmented choice strip: 25/50/90, LOSE/KEEP/GAIN, KG/LB, FRIENDS/TOP 100) is the 6.3
  nav look as its own component; inside a tile it steps to --t2 so it stays visible.
- Side-by-side choice tiles (task sheet slots) stack at 560 px and under: "AFTERNOON" does not
  fit a third of a phone.
- Legal markdown: inline `code` shows as plain text; body in --muted with bold in --text (the
  lede style); headings `##` in the H3 style.
- CSS is minified with esbuild: Vite 8's default (lightningcss) rewrote the scrim
  `rgba(0,0,0,.72)` as `#000000b8`, which the §8.20 hex search forbids.
- Line-chart end labels are HTML under the SVG so they stay 11 px at any width.
- Bars on `/` do not animate (the look file has no motion); elsewhere they fill once.
- Nulls print "—" as the specs ask (§1.5, §8.4, §8.17); `looks/check.mjs`'s copy scan would
  flag that character.

### Not verified
- Real iPhone behaviour (safe areas, home-screen install, push display): no device here.
- A push shown by the service worker: the handler is written, no push was sent this phase.
- Keyboard-open layout at 390 px: no screen in this phase has a pinned action row with a field.
- One run of `phase-b-check.mjs` against the test Worker, made while the API suite was running,
  stopped on a Playwright TimeoutError (which step was not captured; the cause is not known);
  the three runs after it passed, and the live run passed.

- 2026-09-23T08:14:15.526Z test run against confidence-test.etmarnadi.workers.dev: Phase C: 686 checks passed, 0 failed, 0 skipped — green run 2 in a row (code 1ee8335407d8)

---

## Phase C report for Ethan (manager checked, 23 September 2026)
- Works (seen): a new person takes the quiz, gets the sign-in link, lands on their own plan made by the Spark, ticks tasks, adds or removes weekly goals, asks for a new plan, and sees ranks, badges and the streak calendar.
- Link: https://confidence.etmarnadi.workers.dev
- Broken: nothing found. Training, focus, coach and profile screens come next.

## Phase C: onboarding, sign-in, Today, task sheet, Ranks

Builder's record, 23 September 2026. Spec: `../FULL-BUILD-SPEC.md` §4 Phase C, §1.4, §1.5, §8
(8.1, 8.2, 8.12, 8.15, 8.17, 8.22–8.25, 8.29); design spec 10.2–10.6. Mock first, then live.

### What was built (`web/src`)
- Onboarding (10.2): `/start` (invite step first when `GET /api/health` says invite-only, else
  question 1), `/start/invite` (the invite-code step; also where 403 `invite_required` lands,
  prefilled from `localStorage.pending_invite`), `/start/1`…`/start/20` from the public
  `GET /api/quiz` (answers in `localStorage.pending_quiz`; boolean / multi / single as choice
  tiles, scale 1–10, number stepper, text, height + weight in the quiz unit, kept in kg;
  "Pick any" on multi; optional steps have Skip; step 1 "No" shows "This app is for adults."
  and Next stays disabled; over 1100px a live pillar preview tile), `/start/result` (local
  score from `src/score.ts`, "Average 62", four pillars, the §8.22 facts row), `/start/account`
  (email + 18+ tick → `POST /api/auth/magic-link { email, invite_code?, quiz_answers }`; the
  signed-in variant "Save my plan" runs "save the plan" directly).
- Shell (§1.5): `/?signed_in=1` → `screens/Landing.tsx` + `shell/save.ts` (me → confirm-age or
  `/age` → `PATCH /api/profile { timezone, units }` → `PUT /api/quiz/answers` when the server
  has none → `POST /api/quiz/complete` with the Loading tile → username from the quiz name +
  4 digits, 3 tries on 409 → `/app`; has_score → `return_to` or `/app`; nothing → `/start`);
  `/?signed_in=0&error=` → `/signin` with the note; `/?invite=` keeps the code and, when signed
  in, redeems it with the note "You and <username> are friends." in the start tile.
- Sign in (10.3) `/signin`: magic link, or "Use a password instead" → `POST /api/auth/login`
  (sent as a probe so a wrong password is a note, not a jump to /signin) → `return_to` or `/app`.
- App shell: header with the five-area nav following the route, "Start workout" primary,
  bottom bar at 860px and under; Train/Focus/Coach/You/Stats links land on the 404 screen
  until their phases. Offline note line (§8.16) when a loaded screen goes offline.
- Today (10.4) `/app`: plan/today + quests + xp; top row (date · day of program, program ·
  % today, Stats / Ranks links; score, change, four pillars, nulls as "—" and empty bars); task
  table with checkbox rows (tick = complete / untick = uncomplete, title opens the sheet),
  summary strip, "Add a task", week bars and the four week-total key-values; quests
  ("<n> goals. 150 XP each."); XP line; "Level 04. Gold." note on a level-up.
- Task sheet (10.5, §8.2, §8.24): view (label, H2, Why it matters, journal textarea, Edit /
  Skip today / Mark done), edit (title, slot, XP 10–50 by 5, minutes, Move up / Move down →
  `PUT /api/tasks/reorder`, Delete, Save → PATCH), new (+ repeat Every day / Weekdays /
  Once), delete ("This one" / "Every time" for a repeating task).
- Ranks (10.6) `/app/ranks`: rank mark 88, level, name, motto; Current XP + XP line; the rank
  table with 28px marks and the you-row; badges with All / Fitness / Social / Appearance
  chips; streak key-values, "Freeze yesterday" → `POST /api/streak/freeze`, and the month
  calendar from `GET /api/streak/calendar` with Prev / Next and the ACTIVE / FROZEN key.
- Data: `src/data/{onboarding,today,ranks,types}.ts` (each with a `?mock=1` implementation
  that changes a copy of `src/mock.ts`), `src/quiz.ts`, `src/score.ts`.
- Tests: `web/test/score.test.ts` (the five backend fixtures, `npm test` 41/41);
  `web/e2e/magic.ts`, `web/e2e/flow.ts`, `web/e2e/phase-c.spec.ts` (the Check),
  `web/e2e/phase-c-screens.spec.ts` (sheet on the live API + screenshots); `npm run e2e`.

### Verified (run and seen)
- `npm run e2e` against the test Worker: 2 passed (phase-c 33.9 s, screens 2.3 min). The Check:
  page's own magic-link request caught, verify_url navigated, `/?signed_in=1`, the next
  `GET /api/auth/me` carried `sid`, `/app` with plan `source: "model"`, username `sam_NNNN`;
  task dated today − 2 added (201) and completed (200), freeze 200 with `frozen_date` =
  yesterday, `/app/ranks` shows yesterday with aria-label "<day>, frozen" and class `fz`;
  ticking a row changed the summary strip, the XP line and grew today's week bar; the second
  email's link opened in a fresh context (no `pending_quiz`) went through `/age` and landed on
  `/app` with `maya_NNNN`. Every user deleted (DELETE /api/account 200 each); the test D1 had
  0 users matching the e2e emails afterwards.
- Screens spec: sheet view/edit/save, move down (position read back), delete, add a daily task
  and delete "every time" (no copy left this week), journal text saved with Mark done, skip,
  badge filter 24 → 8; 125 screenshots in `web/shots/phase-c/live` (Today, Ranks, the signed-in
  account tile at 320/360/390/768/1024/1440/1920; quiz invite / boolean / scale / multi / stepper
  / height-weight / text, result, account, signin at the same 7 widths; six `?state=` of Today
  and Ranks and four sheet modes at 390 and 1440): no sideways scroll, no console output
  except Chromium's own log of the expected 401 of the signed-out probe on /start/account, no
  request to another origin. Mock screens and mock `?state=` views in `web/shots/phase-c/mock*`.
- `node scripts/check-style.mjs`: 0 hits (152 files). `phase-b-check.mjs` and `sw-check.mjs` on
  the test Worker: all passed.
- API suite `--phase C`: see the run line above (686 passed, 0 failed, 0 skipped, green run 2).

### Deviations and choices
- The frozen-day part of the Check runs before any task of today is ticked: the server's freeze
  needs the last active day to be today − 2, so a tick today first makes it `nothing_to_freeze`.
- The second browser goes through `/age` before `/app`: the 18+ tick is local (§1.5 step 1).
- Quiz questions without a pillar (age, goals, name, confident you, program) carry the mono
  label "About you". Option keys are shown as words ("Talking to strangers", "10 min",
  "Foundation fitness"). A number stepper counts as answered with the number it shows.
- `pending_invite` is cleared after "save the plan" (the code went with the sign-in link).
- Not built (no design for them yet): adding or removing quests, regenerating the plan, the
  week note. Sounds are Phase F; a level-up shows only the note.
- Streak key-values sit beside the calendar over 1100px (7fr 5fr), stacked under it.
- Component CSS: choice tiles, the scale and strips step to `--t2` inside a tile or a sheet
  (they were invisible `--t1` on `--t1`); badge tiles are at least 110px tall and long names
  wrap (they were clipped at 320px). Router: `useLoc` catches up with a navigation a child
  made before the parent subscribed (`/?signed_in=0` rendered nothing without it).
- `check-style.mjs`: TODO is matched in upper case only (the API's task status is "todo");
  `sw-check.mjs`: a bad link now ends on `/signin` with the note (Phase C behaviour).

### Not verified
- Keyboard-open layout of the sheet's pinned action row at 390px (headless has no keyboard).
- A real sign-in on the LIVE Worker (no bypass there, no test mail may be sent).
- Real iPhone behaviour; the `/?invite=` redeem path with a friend's code in a browser (the
  handler is written; no e2e covers it).

### Phase C addition: quests and new-plan controls (FULL-BUILD-SPEC §8.30, manager decision)
- Today: Quiet "Add a quest" under the quests table (hidden at 6 active) → sheet "THIS WEEK ·
  150 XP" / "Add a quest": Quest input, metric choice tiles (Conversations, Workouts, Evening
  reviews, Focus sessions, Scans, Tasks, Breathing), target stepper 1–100 default 3, Primary
  "Add quest" → `POST /api/quests { custom_title, metric, target }`. A quest row opens a sheet
  with the title, its progress line and Secondary "Remove this quest" → confirm (Cancel /
  Remove) → `DELETE /api/quests/:key`. Quiet "New plan" beside Stats / Ranks → sheet "Plan
  this week again", textarea "What happened this week" prefilled from `GET /api/plan/week`
  `plan.note`, Primary "Make a new plan" → `PUT /api/plan/note` then `POST /api/plan/generate
  { note }`, busy "PLANNING"; a 429 `limit_reached` shows the Limit tile content with "Plan
  changes reset at midnight." in the sheet. Files: `screens/QuestSheet.tsx`,
  `screens/PlanSheet.tsx`, `data/today.ts` (with mock versions).
- Verified: `npm run e2e` 2 passed (screens 2.5 min, check 32.8 s). The screens spec added a
  quest (in the table; API: metric workouts, target 2, custom), removed it (gone from table
  and API), and made one new plan: `POST /api/plan/generate` answered 200, `plan.note` read
  back from `GET /api/plan/week`. Sheet shots at 390 and 1440 in `web/shots/phase-c/live`
  (`sheet-quest-add|view|remove-*`, `sheet-plan-*`), looked at. tsc clean, `npm test` 41/41,
  check-style 0 hits (154 files).
- Not verified in a browser: the limit sentence in the sheet (the run got 200, so the 429
  branch did not happen).

- 2026-09-23T09:55:13.813Z test run against confidence-test.etmarnadi.workers.dev: Phase D: 686 checks passed, 0 failed, 0 skipped — green run 3 in a row (code 1ee8335407d8)

---

## Phase D report for Ethan (manager checked, 23 September 2026)
- Works (seen): making a workout routine, logging sets and finishing a workout, the focus timer (stay on the page and you get the points, leave it and you do not), breaks, breathing, weight log and progress photos.
- Link: https://confidence.etmarnadi.workers.dev
- Broken: nothing found. Two small layout fixes are noted for the final check (the phone menu bar covers the bottom of the breathing bar while it runs; the empty Train screen shows two green buttons).

PROGRESS: Phase D verified by manager

## Phase D: Train, live workout, picker, Focus, focus live, Breathing

Builder's record, 23 September 2026. Spec: `../FULL-BUILD-SPEC.md` §4 Phase D, §1, §8 (8.5, 8.6,
8.16, 8.18, 8.20, 8.26, 8.27); design spec 10.7–10.12, 6.27, 6.28, 6.33. Mock first (`?mock=1`,
every `?state=`), then live.

### What was built (`web/src`)
- Train (10.7) `/app/train`: "THIS WEEK" / H2 "Train" / "N of M workouts done." (plan/today
  `week_totals`), Primary "Start a workout" (the next routine: never used first, else used longest
  ago; an empty session when there is none), Secondary "Empty session"; key-values Volume (this
  week), Workouts, Best lift (top of `stats.bests`, exercise name under it), Bodyweight. Routines
  table Routine | Exercises | Last done (hidden ≤ 560 px) | Start; the name opens the routine sheet
  (name, Exercise | Sets | Reps with inputs in the cells, "Add exercise" = the picker in the same
  sheet, "Remove", Secondary "Delete" with confirm, Primary "Save routine"). History: this week's 7
  days of volume from `workouts/calendar` (two months when the week crosses one) beside the month
  calendar with Prev / Next; "Volume by muscle": the 6 muscles with the most sets, bar = value = sets
  (§8.26). Bodyweight: line chart (90 days) + last 7 entries + Primary "Log weight" (sheet, one input
  in the user's unit, converted to kg, §1.15). Progress photos: photo compare (6.33; one photo takes
  the full width), "Add photo" sheet (upload tile, Physique / Posture / Outfit, resized in the browser
  to ≤ 1024 px JPEG q0.75, `src/lib/resize.ts`), Delete with confirm; empty state tile.
- Live workout (10.8) `/app/train/live`: `?routine=` / `?next=1` / nothing (empty session); after
  start the address becomes `?workout=<id>` (reload resumes; a 409 from POST /api/workouts resumes the
  open one). No bottom bar; header Secondary "Finish". Top tile "PUSH DAY · 00:34:12", the rest timer
  (6.27, the routine's rest, Quiet "Skip rest") or the next set in H2. One tile per exercise with the
  previous best ("Best 70 kg × 8" / "Best 20 reps" / "—") and the set table by `kind` (§8.18): reps →
  Set | KG/LB | Reps | Done, no weight column when `bodyweight`; time and distance → Set | Sec | Done,
  sent as `{ reps: 0, seconds }`. Tick = save (upsert) + rest; untick = DELETE set; editing a done set
  saves it again. Quiet "Add set". Pinned action row on phones (Secondary "Add exercise", Primary
  "Finish workout"). Finish sheet: Time, Volume, Sets, XP +40, note line, Secondary "Delete workout"
  (confirm, DELETE /api/workouts/:id), Primary "Save workout" → Train with the note "Workout saved.
  +N XP.". `GET /api/exercises` is fetched once per app load (`src/data/exercises.ts`).
- Exercise picker (10.9, `screens/Picker.tsx`): search, muscle chips, equipment chips, table
  Exercise | Muscle | Equipment (Equipment hidden ≤ 560 px), rows in chunks of 40 on scroll.
- Focus (10.10) `/app/focus`: H2, the honest sentence, 25 / 50 / 90 MIN strip (default length),
  Primary "Start session"; key-values Today n of goal, Total done, Streak, Last exercise (time today,
  else the day). Setup table (§8.27): Notifications on (Done when `pushManager.getSubscription()`
  finds one, else Open → `/app/you/settings`), Daily goal set ("6 a day", stepper sheet), Session
  length chosen ("25 min", strip sheet), both PATCH /api/focus/settings. Past sessions: Date | Length
  | Result (R4: Done / Left early / Break / Running) | XP ("+30", "+10", "0").
- Focus live (10.11) `/app/focus/live?length=`: wordmark + Quiet "End" (abandon) only, no bottom bar;
  one tile: timer "FOCUS · 25 MIN", "TODAY'S EXERCISES n OF goal", Secondary "Take a break" at the
  bottom. Heartbeats exactly §8.5 (30 s `true` while visible; `true` on hide and the timer stops;
  `false` on return and it restarts; a `false` beat before finish if the timer ends while hidden).
  At 00:00 the client calls finish. Break sheet ("10 push-ups" / "2 minutes of breathing") → push-up
  stepper + "Mark done", or 2 minutes of box breathing (6.28) → POST .../breaks → "BREAK" 15:00
  countdown, note "+10 XP.", Primary "Start a new session" at zero. Done: "Session done", Stat
  "+30 XP" (`xp_breakdown.focus`), "Back to focus". Ended early: the design copy, "Start again".
- Breathing (10.12) `/app/breathe[?task=<id>]`: pattern strip BOX / 4-7-8 / COHERENCE, length strip
  1 / 3 / 5 MIN, Primary "Begin" (Secondary "Stop" while running), the breathing block full width,
  "ROUND n OF N", `navigator.vibrate(40)` on each phase change where it exists. From a task the label
  is the task, pattern and length follow it, and POST /api/breathing/sessions carries `plan_task_id`
  (the server ticks the task). A breathing task's title on Today opens this screen.
- Header primaries now go to real routes: Today and Ranks "Start workout" → `/app/train/live?next=1`,
  Train "Start a workout" → the same, Focus "Start session" → `/app/focus/live`.
- Data: `src/data/{train,workout,exercises,profile,focus,breathe}.ts` (each with its `?mock=1`
  store), `src/lib/{breath,resize,sets}.ts`; mock data added to `src/mock.ts` (75 of the 200
  exercises, routines, workouts, stats, bodyweight, photos, focus). Components changed: Breathing
  (`idle`), PhotoCompare (one photo), AppShell (`bar={false}`).
- Tests: `web/test/phase-d.test.ts` (10 unit tests), `web/e2e/phase-d.spec.ts`,
  `web/e2e/phase-d-focus.spec.ts`, `web/e2e/watch.ts`; `npm run e2e:focus`.

### Verified (run and seen)
- `npx playwright test e2e/phase-d.spec.ts` against the test Worker: passed (2.7 min; again 2.5 min
  inside `npm run e2e`). Routine "Core and push" built with the picker (40 rows, 80 after scrolling to
  the end), POST /api/routines exercises `push_up`, `plank`; Push-Up headers Set | Reps | Done, Plank
  Set | Sec | Done; set bodies `{ push_up, 1, reps 10 }` (no weight) and `{ plank, 1, reps 0,
  seconds 45 }`; finish answer `xp_breakdown.workout` 40, `xp_awarded` 90 (40 + a badge), the Today
  XP line 0 → 90 (= xp_awarded). Focus break: POST .../breaks 201, tile "Break" 14:59, note
  "+10 XP.", /app/focus first row "Break" "+10", API `result: "break"`, `xp_awarded: 10`. Breathing
  task (POST /api/tasks kind breathing, 1 min) → its title opened `/app/breathe?task=<id>` with Box and
  1 MIN selected, "Round 1 of 4"; Begin → POST /api/breathing/sessions `{ box, 1, plan_task_id }` 201
  after the 4 rounds, answer `task.status` done, plan/today says done, the Today row shows Done.
  Bodyweight 172 lb sent as 172 × 0.45359237 kg (checked to 2 decimals; the new user is imperial); two progress photos uploaded as
  JPEG base64 (201), compared, one deleted (API lists 1). Empty session with Barbell Bench Press:
  Set | LB | Reps | Done; deleted from the finish sheet (DELETE 200). Daily goal 6 → 7 saved (API 7).
  No console output, no request to another origin, no sideways scroll on any screenshot. User
  deleted (200).
- `npx playwright test e2e/phase-d-focus.spec.ts`: passed (25.5 min). Two users started at
  09:01:39Z in parallel. User 1 (init script): hidden 09:06:39Z, visible 09:11:39Z; 41 heartbeats,
  exactly 1 `false`; finish `failed`, reason `not_visible`, visible_pct 78; tile "Session ended
  early" + the sentence; /app/focus "Left early" and "0"; API `left_early`, xp 0. User 2: 50
  heartbeats, all `true`; finish `done`, visible_pct 98, `xp_breakdown.focus` 30; tile "Session
  done" "+30 XP"; /app/focus "Done" "+30"; API `done`, xp 30. Both users deleted (200 each).
  (Mid-run, the test D1 showed both sessions running with visible_seconds 975 and 1266 at 21.5 min.)
- `npm run e2e` (phase-c, phase-c-screens, phase-d): first run phase-c and phase-d passed,
  phase-c-screens timed out at 15 min: its page loaded while the test Worker was being redeployed
  and got `index-<old hash>.js` answered as text/html (log line "Failed to load module script"), so
  it never rendered. Re-run of phase-c-screens alone on the settled deploy: passed (2.5 min).
- `npm test` in web/: 51 pass (10 new in `test/phase-d.test.ts`). `tsc --noEmit` clean.
  `node scripts/check-style.mjs`: 0 hits (176 files). No `.map` in dist or dist-test.
- Screenshots in `web/shots/phase-d/` (90 files, plus 16 in `mock/`), looked at: Train, live workout, Focus, focus live
  running / break / ended early / done, Breathing at 320, 360, 390, 768, 1024, 1440, 1920; the picker,
  finish and break sheets at 390 and 1440; the six `?state=` of Train and Focus at 390 and 1440;
  sample-mode (`?mock=1`) screens in `shots/phase-d/mock`. Fixed after looking: Secondary buttons on
  odd table rows (invisible `--t2` on `--t2`, now `--t3`), set inputs spread across 1440 px (the last
  input column takes the spare width now), "Take a break" pinned to the tile bottom, sheet shots.
- API suite `npm test -- --url https://confidence-test.etmarnadi.workers.dev --phase D`: see the run
  line above (686 passed, 0 failed, 0 skipped; live `/status` "Phase D: all checks passed (686
  checks, 3 runs in a row)").

### Deviations and choices
- "Start a workout" (header and Train tile, and Today's "Start workout") starts the next routine
  (never used, else used longest ago), or an empty session with no routines; "Empty session" starts
  one without a routine. The design spec does not say which routine.
- A routine editor sheet was needed for POST/PATCH/DELETE /api/routines (§3 route map) and has no
  design; it is built only from existing components (Sheet, Field, Table, the picker, ConfirmDialog).
  Time and distance exercises have no reps in it (target_reps is sent as 1).
- The picker filters the once-loaded exercise list in the browser with the API's own rule (name or
  key contains the text, muscle, equipment) instead of calling `GET /api/exercises?q=&muscle=&
  equipment=` per keystroke.
- A new set row is prefilled from the row above (or the routine targets); seconds default to 30.
- Live workout header keeps the five-area nav on wide screens (the design lists only the Finish
  button); the bottom bar is off.
- Focus live: "End" abandons the session (no XP) and shows the ended-early tile. The mono line is
  "TODAY'S EXERCISES n OF goal" from GET /api/focus/journey (read once at start).
- The break's 15:00 countdown runs on the browser clock for the length the server gives
  (`break_until` − the session's `ended_at`).
- Breathing: a session is a whole number of rounds (1 min box = 4 rounds = 64 s); "Stop" saves
  nothing. From a task, the pattern comes from the title ("4-7-8", "coherence", else box) and the
  length is the strip value nearest the task's minutes.
- On Today a breathing task's title opens `/app/breathe?task=<id>` instead of the task sheet (a done
  breathing task still opens the sheet). `phase-c-screens.spec.ts` now picks non-breathing tasks for
  its sheet checks.
- Sample mode only: `/app/focus/live?mock=1&at=done|early|break` shows that end state (for review).
- `e2e/watch.ts` shoots `sheet-*` screenshots as the view (a fixed sheet over a full-page shot hid
  nothing and looked wrong).

### Copy I added (not word for word in the specs)
Train: "Build one from the exercise list, or start an empty session." (no routines), "No routines
yet", "New routine", "Start an empty session, or build a routine first." (Empty tile), "Volume by
muscle · sets, 12 weeks", "No sets logged in the last 12 weeks.", "This week, volume · KG",
"Bodyweight · KG", "No weight logged yet.", "Weight (KG)", "Enter a weight between 20 and 400 kg."
(lb: 45–880), "Add photo", "Add a progress photo", "Save photo", "Photo", "Physique / Posture /
Outfit", "No photos yet", "One photo a week shows the change better than the mirror.", "Delete this
photo" / "The photo is removed for good.", "Saved." / "Deleted.", "Workout saved. +N XP.",
"Workout deleted.". Routine sheet: "Routine", "New routine", "Name", "Remove", "Save routine",
"Delete this routine" / "Workouts you logged with it stay.". Picker: "Add exercise", "N exercises",
"Search", "Muscle", "Equipment", "No exercise matches that.". Live workout: "Workout" (label of an
empty session), "Rest", "Skip rest", "All sets done", "Add an exercise", "Delete workout", "Delete
this workout" / "The sets you logged in it are removed.". Focus: "Step", "Setting", "This browser",
"No sessions yet", "Start your first session.", "Your sessions show here with their result.", "Daily
goal", "Exercises a day", "Session length", "Save". Focus live: "Break · +10 XP" (sheet label), "The
break ends this session. Pick one.", "Break" (push-up label), "N push-ups", "Push-ups", "Back",
"+10 XP.", "Break · round n of N". Breathing: H2 "Breathe", "Stop", "Done. +N XP.", "Done. <task> is
ticked. +N XP.".

### Not verified
- Keyboard-open layout of the live workout's pinned action row and the sheets at 390 px (headless
  has no on-screen keyboard).
- `navigator.vibrate` on a phone (headless has none; the call is guarded).
- Real iPhone behaviour: a real hidden tab / locked phone during focus (only the init-script
  override), the 1024 px resize of a real camera photo (HEIC is refused by the upload tile unless the
  browser converts it), safe areas.
- The Notifications-on "Done" state (no push subscription exists until Phase F).
- The imperial/metric display of the Train key-values for a metric user (the e2e user was imperial;
  metric is only seen in sample mode).

- 2026-09-23T22:13:14.638Z test run against confidence-test.etmarnadi.workers.dev: Phase D: 686 checks passed, 0 failed, 0 skipped — green run 4 in a row (code 1ee8335407d8)

- 2026-09-23T23:15:14.419Z test run against confidence-test.etmarnadi.workers.dev: Phase E: 686 checks passed, 0 failed, 0 skipped — green run 5 in a row (code 1ee8335407d8)

---

## Phase E report for Ethan (manager checked, 23 September 2026)
- Works (seen): the four photo checks (body, food, posture, outfit), a wrong photo is turned down, photos are kept only when you say so, the voice coach with typed answers, the chat, three recipes you can save, and the charts on the Stats page.
- Link: https://confidence.etmarnadi.workers.dev
- Broken: nothing found. Talking into the voice coach with a real microphone is not tested yet (no microphone here); you can try it on your phone at the end.

PROGRESS: Phase E verified by manager

## Phase E: Coach, four scans, voice, chat, recipes, Stats

Builder's record, 23 September 2026. Spec: `../FULL-BUILD-SPEC.md` §4 Phase E, §1 (1.4, 1.6, 1.7, 1.8, 1.13),
§8 (8.3, 8.4, 8.6, 8.7, 8.8, 8.13, 8.19, 8.20, 8.21, 8.31); design spec 10.13–10.18, 6.24–6.27, 6.32.
Mock first (`?mock=1`, every `?state=`), then live.

### What was built (`web/src`)
- Coach (10.13) `/app/coach`: section head "Coach" / "Seven tools. Every result is yours to keep or delete.";
  tools table Tool | What it does | Today ("2 of 10" from `GET /api/usage`; scans share one counter), the
  whole row opens the tool; on phones the What-it-does column hides and wraps under the name. "Recent scans"
  (§8.13) Date | Tool | Result | Saved from `GET /api/coach/scans?limit=10`; a row opens that scan. Header
  primary "Scan" → the physique scan.
- Scan screens (10.14, §8.3, §8.4) `/app/coach/physique|food|posture|outfit` (`screens/Scan.tsx`, one
  pattern): input row 7fr 5fr (H2, sentence, upload tiles: physique front + optional side, posture side,
  outfit photo + occasion chips, food photo or "Or type what you ate"), the "Save to my progress" toggle
  (default off) above Primary "Scan"; right tile "What you get" + "NOT MEDICAL ADVICE. AI GUESS.". Checking:
  the photo stays, the right tile is the Loading state, the button reads CHECKING (WAITING during busy
  retries). Photos are resized in the browser (1024 px JPEG q0.75, §1.6) and sent with `save`. Result: the
  result block with each tool's §8.4 layout (physique score / 10 + body-fat Stat small, Strengths,
  Priorities, 4-week focus; food kcal, macro split, items, tip, Primary "Log this meal" → `POST /api/meals`;
  posture "N issues" in Stat size, Issue | Severity Low/Medium/High | Likely cause, Exercise | Reps, daily
  habit; outfit score / 10, Fit/Colour/Proportion/Footwear pillar bars (null footwear "—"), the notes table,
  Change, Keep), the kept photo loaded back from its API URL, footer, Secondary "Share as image", Quiet
  "Delete" (confirm → `DELETE /api/coach/scans/:id`), "Photo kept" / "Photo not kept". The address becomes
  `?scan=<id>`; a past scan opens through `GET /api/coach/scans/:id`. Refusal (`wrong_photo`): the Error tile
  with the tool's sentence; limit / coach offline / offline: that tile in the right-hand place.
- Voice (10.15, §1.7, §8.21) `/app/coach/voice`: label "<CATEGORY> · <seconds> S", prompt H2, Secondary
  "New prompt"; timer counting up to 01:00 with Primary "Record" → "Stop" (stops itself at 01:00), a live
  10px level bar while recording (a local AnalyserNode on the microphone), the sentence "Your voice is
  turned into text by your browser. No audio reaches our server." Transcript from SpeechRecognition /
  webkitSpeechRecognition (`lib/speech.ts`); the "Type what you said" box shows when the API is missing, the
  mic is denied (plus the Error tile "The microphone is blocked. Allow it in the browser bar, then try
  again."), recognition fails, or the browser is offline. Duration measured in the browser. Result:
  transcript with filler words in green, Confidence / 10, Pace / Fillers / Clarity, "3 fixes", "Better
  version".
- Chat (10.16, §1.8) `/app/coach/chat`: the chat component fills the view between header and bottom bar;
  the latest thread (`GET /api/coach/threads?limit=1` + messages), Quiet "New chat" (the thread is made on
  the first send); empty: "Ask the coach" + the six suggestion chips; the reply streams with the caret
  (`api.ts` `stream()`: status + content-type check, streaming TextDecoder, SSE framing); limit and coach
  offline replace the input. Markdown marks are taken out and `clean()` applied (`lib/coach.ts` `plain`).
- Recipes (10.17, §8.7) `/app/coach/recipes`: textarea "What's in your kitchen?" or an ingredients photo,
  goal strip LOSE / KEEP / GAIN → cut / maintain / bulk, Primary "Make 3 recipes"; three tiles (stacked at
  860 px and under) with the title, kcal / protein, ingredients and numbered steps; ONE Secondary "Save
  these" → `POST /api/coach/recipes/:id/save`; "Saved recipes" table (a row shows that set again).
- Stats (10.18, §8.8) `/app/stats`: score line chart (12 weeks) + key-values Score, Best week, XP total
  (`GET /api/xp`), Workouts; completion % and XP per week (12 bars, this week green); workouts and volume per
  week (`GET /api/workouts/stats.weekly_volume`, user's unit) and calories per day (30 bars, no target band);
  Scans table Date | Tool | Score (§8.8 rule). Each chart: mono label, latest value as Stat small, chart.
- Share as image (`lib/share.ts`): the result drawn on a canvas in the app's look → PNG; `navigator.share`
  with the file where possible, else a download.
- Data: `src/data/{coach,voice,chat,recipes,stats}.ts` (each with its `?mock=1` store), pure helpers
  `src/lib/coach.ts`; sample data added to `src/mock.ts`. Routes added in `App.tsx`; Today's "Stats" link and
  the Coach nav / bottom-bar item now land on real screens.
- Components changed (no new component): ResultBlock (optional Delete, Stat size, note slot, table padding
  for the right tile), DataView (`limitSample` so a forced `?state=limit` shows chat 60 / voice 5 / recipe 5),
  WeekBars (more than 7 bars fit one 560-wide box; 7 and fewer are unchanged).
- Tests: `web/test/phase-e.test.ts` (8), `web/e2e/phase-e.spec.ts` (in `npm run e2e`),
  `web/scripts/phase-e-mock.mjs` (sample-mode walk + every `?state=`).

### Verified (run and seen)
- `npm run e2e` against the test Worker: 4 passed (8.7 min): phase-c-screens, phase-c, phase-d, phase-e (2.5
  min). Phase E, from its log:
  - scans (real Spark models): physique 3.7 s (5/10, body fat "18–23%" shown as "18-23%"), food 3.8 s (590
    kcal), posture 7.4 s, outfit 5.6 s (4/10, job interview). Each result layout asserted against its answer
    (score, units, table row counts, severity words, 4 outfit bars with the footwear value or "—").
  - save toggle: physique and outfit requests carried `save: true`, answered 1 photo, page says "Photo kept"
    and the `<img>` loaded from `/api/coach/scans/<id>/photos/<id>` (naturalWidth > 0), again when reopened
    from Coach's Recent scans; food and posture carried `save: false`, answered 0 photos, "Photo not kept",
    no photo tile; `GET /api/coach/scans/:id` shows 1 / 0 photos.
  - refusal: food-1.jpg through the physique scan → 400 `wrong_photo`, the Error tile reads "That photo does
    not look like a person. Try a clear full-body photo."
  - "Log this meal" → `POST /api/meals` 201, "Meal logged."; Stats then showed today's calories 590.
  - delete: the posture scan's Delete → confirm → DELETE 200, back to the input with "Scan deleted.", the
    API answers 404 for it.
  - voice, typed (speech recognition removed by an init script): Record, typed transcript, 12 s, Stop →
    `POST /api/coach/voice` `duration_s` 12, 200; Confidence 3, pace 200, 5 fillers shown in green, 3 fixes,
    Better version.
  - chat: the POST answered 200 `text/event-stream`; 20 different text lengths were seen while the caret
    showed; reply 335 characters. Second message: after the first delta the test clicked Today while the
    caret was still there; back through Coach → Chat (in the app) the partial answer (7
    characters) stood with "Stopped." and no caret. So the partial answer shows when you come back to the
    chat in the same visit (kept in memory, `data/chat.ts`); a reload shows what the server kept. The server
    kept NO reply for the cut-off message (8 s later its messages were user 91, assistant 351, user 92
    characters).
  - recipes: request `{ ingredients, goal: "cut" }` (LOSE), three `.rc-card`, exactly one "Save these",
    save 200, "Saved.", one row under Saved recipes.
  - Stats against the real answers: XP total = `/api/xp` total (95), Workouts = sum of `workouts_per_week`,
    XP chart value and aria-label = the last `xp_per_week`, calories = today's `calories_per_day`, completion
    = the last `completion_pct`, 12 volume bars from `weekly_volume`, every Scans row's Score by the §8.8 rule.
  - no console output (except Chromium's own log of the expected 400 on the refused photo), no request to
    another origin, no sideways scroll, no 1102. User deleted (200). Afterwards the test D1 had 0
    `@test.invalid` users, 0 users, 0 photos.
- The first phase-e run failed only on `coach-320` scrolling sideways (339 > 320, the Recent scans table);
  fixed by hiding the Saved column at 560 px and under, then the full run above passed.
- Screenshots `web/shots/phase-e/` (107, looked at): Coach, the four scan inputs, voice, chat, recipes,
  Stats at 320, 360, 390, 768, 1024, 1440, 1920; each scan result, the refusal, voice result, chat (empty,
  answered, stopped) and recipes result at 390 and 1440; the six `?state=` of Coach and Stats at 390 and
  1440. Sample mode: `web/shots/phase-e/mock/` (every scan result, voice, chat streaming and stopped,
  recipes, and all six `?state=` of Coach, physique scan, voice, chat, recipes, Stats at 390 and 1440;
  `phase-e-mock.mjs` reported 0 problems). Fixed after looking: the tool table's widths, the chat page 6 px
  too tall and 473 px wide at 390, posture's squeezed Likely cause column, bold mono units, the 12-bar
  charts' height.
- Share as image (sample mode, headless has no `navigator.share`): a 1080 × 1350 PNG downloaded, looked at.
- `npm test` in web/: 59 pass (8 new). `tsc --noEmit` clean. `node scripts/check-style.mjs`: 0 hits (195
  files). No `.map` in dist or dist-test; the live bundle has no DevComponents.
- Deployed: test Worker version 378497d4-7816-4199-9e94-e2934fae3f82, live Worker version
  38d9ed56-8b55-4b1d-8058-78beefd4d272; served `index.html` on both equals the local builds (md5); live
  `/app/stats` 200 text/html, live `/api/health` both models online.
- API suite `npm test -- --url https://confidence-test.etmarnadi.workers.dev --phase E` after the last
  deploy: 686 passed, 0 failed, 0 skipped (the R12 "no 1102" check passed); live `/status` "Phase E: all
  checks passed (686 checks, 5 runs in a row)".

### Deviations and choices
- Header primary: "Scan" on Coach only (→ the physique scan). The scan, voice, chat and recipes screens show
  none, so each view keeps one primary. Stats sits under TODAY in the nav with "Start workout", like Ranks.
- Food items table is Item | Grams | Kcal: the API has no per-item macros (§8.4 "only returned fields").
- A text-only food scan shows neither "Photo kept" nor "Photo not kept" (there was no photo).
- The kept photo shows in a tile under the result (the design has no place for it); physique labels them
  Front / Side photo. Quiet "New scan" sits in the footer to start over.
- Voice typed flow: Record starts the 60 s timer, the user types, Stop (or 01:00) sends. If speech gives no
  text, the typed box opens with a note. Voice sessions cannot be deleted (no route), so the voice result
  has no Delete; it keeps the footer line.
- Chat opens the latest thread; older threads are not listed (no design). The "Stopped." copy lives in
  memory for the visit (see Verified); the server does not keep a cut-off reply.
- Recipes: the photo upload is its own tile to the right of the input tile; after saving, the button reads
  "Saved" (disabled). The upload tile's fixed sentence "JPG or PNG. Kept only if you save it." (6.25) also
  shows there although a recipe photo is never kept.
- Stats: Best week = the best weekly completion %; Workouts = the 12 weeks' total; bar charts with more than
  7 bars show the first and last date under the chart instead of a letter per bar.
- Coach Recent scans: "Saved" reads Yes / No and hides at 560 px and under (320 px overflowed).
- `?state=` on a scan screen draws the tile in the right-hand place (`empty` = the plain input, `error` =
  the tool's refusal); on chat `limit` and `coach` replace the input; Coach `?state=empty` shows a new
  user's Coach (0 used, no scans).
- Occasion is sent in lower case ("job interview").

### Copy I added (not word for word in the specs)
Coach: tool lines "A score, a body-fat range and what to work on.", "Calories and macros from a photo or a
few words.", "Issues from a side photo, with three exercises.", "A score for the occasion and three
changes.", "Speak for a minute. Get pace, fillers and fixes.", "Ask the coach about your plan, your week,
anything.", "Three recipes from what is in your kitchen."; "Saved ones stay. The rest go after 30 days.",
"Result", "Saved", "Yes", "No", "N issues" / "1 issue", "No scans yet", "Your scan results show here. Pick a
tool above.". Scans: "A front photo in fitted clothes, standing straight, head to feet in frame. A side
photo adds detail.", "A photo of the plate, or a few words about what you ate.", "A side photo, standing as
you normally do, head to feet in frame.", "A full-length photo of what you are wearing, and where you are
going."; What you get rows "A score out of 10", "A body-fat range", "Three strengths", "Three priorities",
"A 4-week focus", "Calories", "Protein, carbs and fat", "Each item and its weight", "One tip", "Log it as a
meal", "The issues seen, with severity", "Their likely causes", "Three exercises", "One daily habit", "Fit,
colour, proportion, footwear", "Three changes", "What to keep"; "Front photo", "Side photo · optional",
"Side photo", "Outfit photo", "Food photo", "Or type what you ate", placeholder "Two eggs on toast and a
latte", "Occasion", chips "Work", "Job interview", "Date", "Wedding", "Party", "Casual"; busy "Checking",
"Waiting", "Logging", "Deleting"; result labels "<Tool> · <day>", "Body fat", "Strengths", "Priorities",
"Items", "Item", "Grams", "Kcal", "Issue", "Severity", "Likely cause", "Exercise", "Reps", "Daily habit",
"Part", "Score", "Note", "Change", "Keep", "Your photo", "New scan", "Meal logged.", "Image saved.", "That
did not work. Try again.", "Scan deleted.", confirm "Delete this scan" / "The result and its photo are
removed for good." / "The result is removed for good.". Share card: "Body fat <range>", "Protein N g ·
Carbs N g · Fat N g", "<item> · N kcal", "Fit N · Colour N · Proportion N · Footwear N". Voice: "Up to 01:00",
"Recording · up to 01:00", "Press Record, type your answer, then Stop.", "Type what you said first.",
"Nothing was heard. Try again, or type what you said.", "What you said", "Pace", "wpm", "Fillers",
"Clarity", "3 fixes", "Better version", "Voice coach · <category>". Chat: "Chat with the coach", "New chat",
"About your plan, your week, food, training or talking to people.", busy "Sending" / "Waiting", "The coach
stopped half way. Try again." (when the stream's error has no message). Recipes: "Recipes", "Three recipes
from what you have, with the calories and protein of each.", placeholder "Chicken, rice, broccoli, garlic,
a lemon", "Goal", "Lose", "Keep", "Gain", "Ingredients photo", "Or a photo of what you have. The coach lists
what it sees.", "From your photo", "Recipe N · N min", "Kcal", "Protein", "Ingredients", "Steps", busy
"Making", "Saving", "Saved" (button), "Saved.", "Saved recipes", "Every set you save stays here.", "Date",
"Recipes", "None saved yet", "Make three recipes, then save the set you like.". Stats: "Stats", "Twelve
weeks of what you did, one chart at a time.", "Confidence score · 12 weeks", "Score", "Best week", "XP
total", "Workouts", "Completion · per week", "XP · per week", "Workouts and volume · KG/LB", "N workouts",
"Calories · per day", "Scans", "Saved ones and the last 30 days.", "No scans yet", "Scan results from the
coach show here.", empty "Nothing to chart yet" / "Tick a few tasks and your weeks fill in here." / "Go to
today".

### Not verified
- real mic: not proven, no microphone on the Spark (`arecord -l` lists no capture device). The speech
  recognition path and the level bar never ran; only the typed fallback did.
- The Coach-offline tile after a real 503 `coach_offline` (models not touched): only `?state=coach` and the
  unit-tested mapping. The busy "WAITING" retry in a browser (no 429 `busy` happened).
- A real daily limit in a browser (only `?state=limit` and the mapping unit test).
- `navigator.share` on a phone (only the download fallback ran).
- Keyboard-open chat at 390 px and real iPhone behaviour (safe areas, Safari speech recognition, camera
  photo resize).
- Scan judgement on real photos (drawn figures and CC0 photos only).

- 2026-09-23T23:24:15.440Z test run against confidence-test.etmarnadi.workers.dev: Phase E: 686 checks passed, 0 failed, 0 skipped — green run 6 in a row (code 1ee8335407d8)

- 2026-09-24T00:26:13.730Z test run against confidence-test.etmarnadi.workers.dev: Phase F: 686 checks passed, 0 failed, 0 skipped — green run 7 in a row (code 1ee8335407d8)

---

## Phase F report for Ethan (manager checked, 24 September 2026)
- Works (seen): your profile page, adding friends by name or by invite code, the friends leaderboard, challenges that end on Sunday, settings (photo, reminders, sound, download your data, delete account), the admin page, and a test notification reaching the app's notification box.
- Link: https://confidence.etmarnadi.workers.dev
- Broken: nothing found. A notification on a real phone and the sounds through a speaker are not tested yet (no phone or speaker here); you try those at the end.

PROGRESS: Phase F verified by manager

## Phase F: You, Friends, Challenges, Settings, Admin, push, sounds

Builder's record, 23–24 September 2026. Spec: `../FULL-BUILD-SPEC.md` §4 Phase F, §1 (1.4, 1.6, 1.9–1.11), §8
(8.9, 8.10, 8.17, 8.19, 8.28, 8.31); design spec 10.19–10.23, 6.20, 6.22, 7. Mock first (`?mock=1`, every
`?state=`), then live.

### What was built (`web/src`)
- You (10.19) `/app/you`: top row 7fr 5fr: the 64x64 avatar (the photo from `/api/profile/avatar?v=`, or the
  initials in cond on --t3), the name in H2 (profile name, else the username), `@username` in mono muted, rank
  mark 56 + rank name + motto; key-values Streak, XP, Badges ("1 of 24"), Friends. Link tiles in the 6.4 look
  with green index: Ranks and badges, Stats, Friends, Challenges, Settings (+ Admin for an admin). Invite tile:
  "YOUR INVITE CODE", the code in Stat small, "N of 10 used", Secondary "Copy link" → "Link copied.". No header
  primary (§11).
- Friends (10.20, §8.9) `/app/you/friends`: top tile with the Add row ("Username or code" + Primary "Add").
  The §8.9 rule is `addFriendWith` in `data/friends.ts`: a text that is a valid username goes to
  `POST /api/friends/request` ("Request sent.", or "You and X are friends." when they had asked me); on a 404
  and a code-shaped text it is redeemed with `POST /api/invite/redeem` ("You and X are friends."); a code-shaped
  text that is not a username is redeemed at once. "This week": strip FRIENDS / TOP 100, table # | Name | Rank |
  XP (fixed columns), you-row with the YOU tag (FRIENDS: `me`; TOP 100: the row with my username). A friend's
  row opens a sheet (XP this week, Friends since, Secondary "Remove friend" with the Cancel / Remove confirm →
  `DELETE /api/friends/:id`, Primary "Challenge" → Challenges with that friend chosen). "Requests": groups
  "Asked you" (Secondary "Accept", Quiet "Decline") and "You asked" (Quiet "Cancel" → DELETE). The view reloads
  in place after a change (no Loading tile).
- Challenges (10.21, §8.10) `/app/you/challenges`: top row: "THIS WEEK", H2, sentence, Primary "New challenge";
  key-values Active, Waiting, Won, Lost. "Asked of you" (received pending): friend with the quest under it, Ends,
  Accept / Decline. "This week": Friend | Quest | You | Them | Ends (week_start + 6 as "Sun 27 Sep"), groups
  Active and Waiting for them, the leading side's number green. "Finished": ... | Result Won / Lost (tie "—").
  Sheet: label "UNTIL SUNDAY · 100 XP", friend choice tiles, quest choice tiles (this week's non-custom quests
  from `GET /api/quests`), "Until Sunday." sentence, Primary "Send challenge". `?to=<friend id>` opens it with
  the friend chosen.
- Settings (10.22) `/app/you/settings`: four group tiles (two columns over 1100 px), rows in alternating tones,
  label left, control right (stacked at 560 px and under). Every control saves on its own with `PATCH
  /api/profile` and the group's note says "Saved." (field errors "Check: …" under the input): name, username
  (on change), photo (`lib/avatar.ts`: centre crop 256 × 256, JPEG q0.8, ≤ 200 KB → `PUT /api/profile/avatar`;
  Remove → DELETE), goals (4 choice tiles), units (KG / LB strip; the kept profile is replaced so Train and
  Stats follow), morning and evening times, "Streak at risk" and "Weekly plan ready" toggles (R9), mute toggle,
  notifications (below). Account: "Set a password" (sheet → `POST /api/auth/password`), "Sign out everywhere"
  (`POST /api/auth/logout-all` → /signin with a note), "Export my data" (`GET /api/export` as a blob → a
  `confidence-export-YYYY-MM-DD.json` download), "Delete my account" (ConfirmDialog, typed DELETE →
  `DELETE /api/account { confirm: "DELETE" }` → `/`).
- Push (§1.9, `lib/push.ts`): offered only with a service worker + `PushManager` + `Notification`; otherwise the
  row says "Add this site to your home screen first, then turn on notifications here." The VAPID key is read
  when Settings loads; in the tap, `Notification.requestPermission()` is the first thing awaited, then
  `pushManager.subscribe({ userVisibleOnly, applicationServerKey })` and `POST /api/push/subscribe`. On: Secondary
  "Send a test" (`POST /api/push/test`; its own 429 shows its message as the note, §8.19) and Quiet "Turn off"
  (`DELETE /api/push/subscribe` + unsubscribe). Blocked: a sentence. The service worker's push and
  notificationclick handlers are the Phase B ones (unchanged). Focus's "Notifications on" row now opens a real
  Settings screen and reads Done once subscribed.
- Admin (10.23, §8.28) `/admin`: facts Sign-ups ("sign-ups, N this week"), Scans today, Coach messages today,
  Spark "ONLINE" (green) only when both models are online, else "OFFLINE"; key-values photo storage (R10), photos,
  failed model calls in 24 h, median model time; "Sign-ups" table (User with the email under it | Joined | Last
  seen | XP, `GET /api/admin/users?limit=50`); "Invites": the invite-only toggle (`PATCH /api/admin/settings`),
  Secondary "New code" (sheet with a Uses stepper, default 20 → `POST /api/admin/invites`), codes table Code |
  Owner | Uses | Expires. A 403 while loading (a normal user) renders the 404 screen itself, not the app shell.
- Sounds (§1.10, `lib/sound.ts`): one shared AudioContext, made and resumed on the first pointerdown / keydown
  (listener set in `main.tsx`); two tones built from oscillators ("done": two notes; "level": four rising
  notes); `play()` returns false and makes nothing when muted. The mute switch comes from the profile, read once
  per app load (`primeProfile()` in AppShell) and updated by Settings. Played on: a task ticked on Today (row or
  sheet; the level tone instead on a level-up), a breathing task ticked, a workout finish with a level-up.
- Data: `data/{you,friends,challenges,settings,admin}.ts` (each with its sample store), `data/profile.ts` now
  keeps the whole profile (units + muted). Types in `data/types.ts`, sample data in `mock.ts`. Screens
  `screens/{You,Friends,Challenges,Settings,Admin,Avatar}.tsx` + CSS. Routes in `App.tsx`.
- Tests: `web/test/phase-f.test.ts` (8: the §8.9 Add rule with a fake poster, Ends / Won / Lost / leader,
  §8.28, initials, export name, avatar crop box, VAPID key bytes, sounds with a fake AudioContext: one context,
  tones, silent when muted); `web/e2e/phase-f.spec.ts` (in `npm run e2e`); `web/scripts/phase-f-mock.mjs`.

### Verified (run and seen)
- `npx playwright test e2e/phase-f.spec.ts` against the test Worker, final run after the last test deploy:
  passed (3.1 min). From its log:
  - two users made through the real front end (quiz → the page's own sign-in link → /app): `sam_4051` (A),
    `leo_2442` (B).
  - by username: B's Add → `POST /api/friends/request` 201, "Request sent."; A's Requests → Accept 200, "You and
    leo_2442 are friends."; both usernames on both users' FRIENDS boards. A removed B from the friend sheet
    (DELETE 200, `GET /api/friends` empty).
  - by code: B typed A's code as shown on A's You page (`RTCRTP6N`, = `GET /api/invite`); the page sent
    `POST /api/friends/request { username: "rtcrtp6n" }` → 404, then `POST /api/invite/redeem { code: "RTCRTP6N" }`
    → 200, note "You and sam_4051 are friends."; both on both boards.
  - challenge: A sent `conversations_5` to B (201), B accepted (200), note "Challenge on. Ends Sun 27 Sep.";
    the Ends cell on both sides equals the test's own week_start (2026-09-21) + 6 = "Sun 27 Sep".
  - admin: A made admin with `POST /api/admin/users/:id/admin` and the TEST admin token (read in the runner);
    `/admin` shows 4 facts, Spark ONLINE (overview: online/online), A in Sign-ups. B's `/admin` shows the 404
    screen ("Not here."); B's `GET /api/admin/overview` → 403.
  - avatar: the picked photo went up as a 5,480-byte JPEG (`ffd8`, < 200 KB), "Photo saved.", and You shows it
    with naturalWidth × naturalHeight 256 × 256.
  - reminder toggles: both turned off (PATCH 200 each), still off after a reload, `GET /api/profile` says
    `notify_streak_risk: false, notify_plan_ready: false`.
  - export: a download `confidence-export-2026-09-24.json` that parses, `user_id` = A, `tables.users[0].email` =
    A's email, 39 tables.
  - push: B's context had `PushManager.prototype.subscribe` / `getSubscription` replaced by an init script (keys
    from `newBrowserKeys()` of `test/push-client.ts`, endpoint `<test Worker>/api/test/push-sink/<id>`) and the
    notifications permission granted; the page showed "Turn on notifications", the click made one `subscribe()`
    call with a 65-byte application server key and `POST /api/push/subscribe` 201 with exactly that endpoint and
    those keys; the TEST D1 had 1 `push_subscriptions` row for that endpoint and user (wrangler); "Send a test"
    → `POST /api/push/test` channel push, sent true; `GET /api/test/push-sink/<id>` (bypass header, read in the
    runner) held 1 item, VAPID ok, which `decryptPush` opened to "Test notification: it works." with path
    "/app". Focus's Setup row then read "Notifications on, This browser, Done". A context without `PushManager`
    showed the home-screen sentence and no button.
  - delete: Delete disabled until DELETE was typed; `DELETE /api/account { confirm: "DELETE" }` 200, the page
    went to `/`, `GET /api/auth/me` on that session → 401. B deleted (200). The TEST D1 had 0 users with the
    run's emails. 0 rate-limited answers, no console output (other than the expected 404 of the code tried as
    a username and B's 403 on /admin), no request to another origin, no sideways scroll, no 1102.
- `npm run e2e` (all five specs) against the same code (before the last CSS change on the Friends board):
  5 passed (12.0 min): phase-c-screens, phase-c, phase-d, phase-e, phase-f.
- `node scripts/phase-f-mock.mjs http://localhost:5199 shots/phase-f/mock` (vite dev server, sample mode):
  0 problems. It adds a friend by username and by code, accepts a request, opens a friend's sheet and TOP 100,
  sends and accepts a challenge, saves a toggle, turns notifications on, opens the password sheet and the
  delete confirm, makes an admin code, and shoots every `?state=` of the five screens at 390 and 1440 (84 files).
- Screenshots `web/shots/phase-f/` (51, looked at, most as contact sheets per width): You, Friends,
  Challenges, Settings, Admin at 320, 360, 390, 768, 1024, 1440, 1920; the six `?state=` of Friends at 390 and
  1440; the challenge sheet and the delete confirm at 390 and 1440. Fixed after looking: Secondary buttons,
  inputs and the units strip invisible on --t2 settings rows (stepped to --t3 / --t1), the dark time-picker icon,
  the Spark fact drawn small, admin key-values wrapping at 390, the challenge answer table 8 px too wide at 390
  (friend and quest now share one cell; answer buttons stack at 400 px and under), usernames cut off and the YOU
  tag split at 320 (name wraps, the tag moves under it, narrower columns at 400 px), "1 users".
- `npm test` in web/: 67 pass (8 new). `tsc --noEmit` clean. `node scripts/check-style.mjs`: 0 hits (after the
  live build too). No `.map` in dist or dist-test; the live bundle has no DevComponents.
- Deployed: test Worker version da2f2ab0-19bb-4cd6-9e75-a07113c36323, live Worker version
  4a8fd4ce-f52d-4ead-8fda-ec523a2078ee; served `/app/you` equals the local `index.html` on both (md5); live
  `/admin` 200 text/html; live `/api/health` both models online.
- API suite `npm test -- --url https://confidence-test.etmarnadi.workers.dev --phase F` after the last deploy:
  686 passed, 0 failed, 0 skipped (the R12 "no 1102" check passed); live `/status` "Phase F: all checks passed
  (686 checks, 7 runs in a row)".

### Deviations and choices
- No header primary on You, Friends, Challenges, Settings or Admin (§11 "on You none"). Admin uses the app
  header and bottom bar with no area marked current.
- Friends: a friend's sheet (remove, challenge) and a "You asked" group with Cancel were composed from existing
  components (Sheet, KeyValues, Table groups); the design lists only Accept / Decline for requests.
- Challenges: key-values on the top row; received challenges in their own "Asked of you" table; "This week" in
  two groups; finished ones in a "Finished" table with a Result column (the design says "Finished ones show
  Won/Lost status"). A tie shows "—"; declined challenges are not listed. The quest choices are this week's
  library quests from `GET /api/quests` (custom quests are left out: `POST /api/challenges` only knows library
  keys).
- Settings: no Save button; each control saves itself. Name and username save on change (blur / Enter). The
  groups sit two across over 1100 px. `color-scheme: dark` on the time inputs (a CSS property, not a colour)
  so the picker icon is light.
- Push state is read with the Permissions API when present: headless Chromium reports `Notification.permission`
  as "denied" while the permission is granted (checked: `permissions.query` "granted", `requestPermission()`
  "granted"). A closed prompt ("default") keeps the button with a note; "denied" shows the blocked sentence.
- After "Delete my account" the page goes to `/`; after "Sign out everywhere" to `/signin` with the note.
- Sounds also play for a ticked breathing task and a workout level-up (the spec names task done and level up).
- `data/profile.ts` keeps the whole profile (it kept only units); every app screen reads `GET /api/profile` once
  per app load for the mute switch.
- Sample data uses a few more plain first names (Nora, Ben, Ava, Zoe, Omar) for the TOP 100 and admin lists.
- The e2e screenshot loop waits 2.5 s between screens and reopens one that shows the Error tile after a minute:
  35 screens of 4–7 requests each go past the API's 120-a-minute per-IP limit. The first full Phase F run
  failed there (the Challenges screen showed "Did not load" at one width; the answer code was not captured, so
  a 429 is likely but not proven); the three runs after the change passed with 0 rate-limited answers.

### Copy I added (not word for word in the specs)
You: "Ranks and badges", "Admin" (link), "N of M used", "Copy this link: <link>" (when the clipboard is
blocked), alt "Your photo", label "No photo yet". Friends: "You" (label), "Friends", "Add a friend by their
username, or by the invite code on their You page.", "Type a username or an invite code.", busy "Adding",
"You and your friends, by XP this week.", "Everyone, by all-time XP. Top 100.", "Friends" / "Top 100", "No
friends yet" / "Add your first friend." / "Type their username or their invite code above. Yours is on the You
page." / "Your invite code", "Top 100" / "No one yet." / "The board fills as people earn XP.", "Requests",
"Friends see each other's week and can challenge each other.", "Asked you", "You asked", "Asked", "Answer",
"Cancel", busy "Cancelling", "Request declined.", "Request cancelled.", "<name> is no longer a friend.",
"Friend · <rank>", "XP this week", "Friends since", "Remove friend", "Challenge", "Remove", busy "Removing",
"You stop seeing each other's week. You can add each other again later.", "That did not work. Try again.".
Challenges: "This week" (label), "Pick a friend and one of this week's quests. Most progress by Sunday wins
100 XP.", "Active", "Waiting", "Won", "Lost", "Asked of you", "Accept and the week's progress starts counting.",
"Friend and quest", busy "Saving", "Challenge on. Ends <date>.", "Challenge declined.", "Until Sunday. The
leader's number is green.", "Waiting for them", "No challenges yet" / "Challenge a friend." / "Pick a friend and
one of this week's quests." / "Add a friend first, then challenge them here." / "Find a friend", "Finished",
"The winner of each week gets 100 XP.", "Result", "Until Sunday · 100 XP", "Friend", "Quest", "Add a friend
first. Challenges are between friends.", "No quests this week yet. They start with the week's plan.", "Until
Sunday. Whoever makes more progress on the quest by then wins.", busy "Sending", "Challenge sent to <name>.".
Settings: "Each change saves as you make it.", "Name", "Username", "Photo", "Goals", "Units", "Social",
"Fitness", "Mindset", "Looks", "Morning plan", "Evening review", "Streak at risk", "Weekly plan ready",
"Notifications", "Notifications · on", "Mute sounds", "Password", "Devices", "Your data", "Account", "Upload
photo", "Change photo", "Remove", "Send a test", "Turn off", busy "Saving" / "Removing" / "Turning on" /
"Turning off" / "Sending" / "Signing out" / "Exporting" / "Deleting", "Saved.", "Photo saved.", "Photo
removed.", "Pick a JPG or PNG photo.", "That photo could not be read. Try another.", "Notifications on. Send a
test to check.", "Notifications were not allowed. Try again and choose Allow.", "Notifications could not be
turned on here. Try again.", "Notifications off in this browser.", "Test sent. It shows in a few seconds.",
"Test sent by email.", "The test did not go out. Try again.", "Notifications are blocked for this site. Allow
them in the browser's site settings, then come back.", "Signed out on every device.", "Your data is
downloading.", "Password saved. Use it with your email to sign in.", confirm "Delete my account" / "Your plan,
your history, your photos and your friends list are removed for good. This cannot be undone.", password sheet
"Account" / "Set a password" / "A password lets you sign in without a link, for example in the home-screen
app." / "New password" / "At least 8 characters." / "Use at least 8 characters." / "Save password". Admin:
"Admin", "Sign-ups, usage, the Spark and invite codes.", "sign-ups, N this week", "scans today", "coach
messages today", "the Spark, both models", "Photo storage · of 400 MB", "N MB", "Photos · N users" (/ "user"),
"Model calls failed · 24 h", "N of M", "Median model time", "N.N s", "Sign-ups", "N active today. Newest
first.", "User", "Joined", "Last seen", "XP", "No sign-ups yet" / "New accounts show here, newest first.",
"Invites", "Codes let new people in while invite only is on.", "Sign-up", "Invite only", "New code", "Invite
only is on. New people need a code.", "Invite only is off. Anyone can sign up.", "New code <CODE>.", "Code",
"Owner", "Uses", "Expires", "Admin" (owner), "N of any", "No codes yet" / "Make one with New code.", sheet
"Invites" / "New code" / "The code works until it has been used this many times." / "Uses" / "Make code",
busy "Making".

### Not verified
- A push on a real phone or a real browser push service, the notification shown by the service worker and a
  tap on it opening `/app` (only the fake push service; `subscribe()` itself was replaced in headless Chromium).
- iOS home-screen behaviour (permission prompt inside the tap, standalone push), safe areas, keyboard-open
  layout of the settings rows and sheets at 390 px.
- A tone being heard: no audio device here; only the unit test with a fake AudioContext (one context, tones
  made, none when muted).
- In a browser on the live API: "Copy link" (clipboard), "Set a password", "Sign out everywhere", the units
  and goals controls, "Remove" photo, the invite-only toggle and "New code" (left out of the e2e so the TEST
  D1's invite settings and codes stay as they are); they ran only in sample mode.
- The cause of the one failed screenshot-loop run (see Deviations).

- 2026-09-24T00:35:16.601Z test run against confidence-test.etmarnadi.workers.dev: Phase F: 686 checks passed, 0 failed, 0 skipped — green run 8 in a row (code 1ee8335407d8)

---

## Phase G: full check (G-manager items 1 to 5)

Builder's record, 24 September 2026. Spec: `../FULL-BUILD-SPEC.md` §4 Phase G (G.1–G.5), §1, §5, §8
(8.31, and 8.32 added by the manager during this phase). G-Ethan (item 6) is not part of this record.

### What was built
- Fixes: the running breathing block and its "Round n of N" line now sit above the phone tab bar
  (Begin scrolls the block under the header, `screens/Breathe.tsx`); the empty Train and Focus tiles
  use a Secondary button (one Primary per view, as the other empty states); badge names with a word of
  10 letters or more take both columns at 400 px and under, so no word is cut in two
  (`components/BadgeGrid.*`); the scan result has the page's one h1 (hidden, the tool name); sheets
  are left-aligned even when opened over the centred focus tile (`Sheet.css`); a sheet now takes its
  opener and first focus in a layout effect (`Sheet.tsx`), because a Tab pressed right after opening
  could run first and focus did not return to the opener on Escape (seen 6 of 12 times in the
  keyboard check, 0 of 12 after); chat and voice draw a real `?state=empty` (a new chat with the six
  suggestions; a "No prompt yet." tile) instead of the Error tile.
- §8.32 (manager decision, parity row 13): Today's focus line "FOCUS · SOCIAL CONFIDENCE · 85%" under
  the program line, from `plan/today.focus_label` / `focus_pct` through `clean()`, none when the label
  is null (`src/lib/focus.ts`, `screens/Today.tsx`, sample value in `mock.ts`, `test/focus.test.ts`).
- G.1 `e2e/shots.spec.ts` (`npm run shots`, left out of `npm run e2e`): a test user with a Spark plan
  and data made through the API, 255 screenshots in `web/shots/g/`, the page audit on every one, and
  per screen the §14 checks; `scripts/g-report.mjs` writes `web/shots/g/MANIFEST.md` and `web/AUDIT.md`
  from `web/log/g-audit.json` and the notes in `web/log/g-notes.json`.
- G.2 `e2e/audit.ts` (looks-AI and watermark items from computed styles, DOM, text, style sheets,
  requests; keyboard, sheet, reduced-motion and listener checks); `scripts/record-model-output.mjs`
  (22 real answers in `web/test/fixtures/model-output/`); `test/model-output.test.ts`.
- G.3 `PARITY.md`: 47 rows, 31 Built, 11 Built differently, 5 Not in v1 (rows 2, 4, 28, 33, 44).
- G.4 `e2e/walk.spec.ts` (in `npm run e2e`; `npm run e2e:walk` alone): new user → quiz → plan (with
  the §8.32 focus line asserted on the live test Worker's Today) → task → workout → focus → scan →
  chat → friend → settings → delete; every API body the page receives goes to
  `web/log/walk-<time>.jsonl` and is searched for Critique.
- G.5 README: the four commands (dev, build, e2e, shots) and the Phase G tools.

### Verified (run and seen)
- Walk, three runs in a row after the last test deploy (test Worker version
  e51c69a2-0da3-420a-8b60-c2591e437b10), each passed and each deleted its two users (test D1: 0 left):
  - run 1, 2026-09-24T03:42:50Z: passed (25.8 s), focus line "FOCUS · SOCIAL CONFIDENCE · 80%", 68 API bodies, 0 Critique
  - run 2, 2026-09-24T03:43:24Z: passed (27.5 s), focus line "FOCUS · SOCIAL CONFIDENCE · 88%", 68 API bodies, 0 Critique
  - run 3, 2026-09-24T03:43:52Z: passed (26.5 s), focus line "FOCUS · SOCIAL CONFIDENCE · 88%", 68 API bodies, 0 Critique
  (Two earlier passing runs, before the last fixes, are not counted.)
- Shots: `npx playwright test e2e/shots.spec.ts` passed (24.4 min), 255 files; `node scripts/g-report.mjs`:
  AUDIT.md total hits 0, MANIFEST.md 255 rows, every row looked at with a note. No sideways scroll on any
  of the 255; 0 external requests; 0 rate-limited answers; fonts only Barlow Condensed, IBM Plex Mono,
  Barlow; keyboard: every tab stop on the 23 screens with a page of their own has the green 2 px ring in
  DOM order; 14 sheets (task, finish, break, picker, quest, new plan, add task, log weight, routine,
  daily goal, challenge, password, delete confirm, admin code) trap Tab, close on Escape and give focus
  back to the opener; the phone menu opens with Enter and closes with Escape; reduced motion: no
  animation running on any screen; every control has a listener; 23 of 23 internal links open a real
  screen; all six `?state=` on 21 data views show their tile. Breathing while running at 320/360/390 ×
  568/640/844: block and round line between the header and the tab bar every time (e.g. 320×568: block
  top 103, round line ends 496, bar at 502). One console line in the whole run, a Chromium network log of
  the API's 409 "one session already running" when the reduced-motion check reloaded the running focus
  page (by design; the page carries on with that session).
- Model output: 22 fixtures recorded from the test Worker (plan ×3 kinds, 4 scans + a typed food scan,
  voice, chat, recipes; two rounds, users deleted 200). Before clean() they hold "!" and em/en dashes;
  after clean(): 0 looks-AI words, 0 "!", 0 dashes, 0 emoji, 0 Critique (23 tests pass).
- Critique (any case): 0 in web/src, web/dist, web/dist-test, the walk's recorded API bodies, the model
  fixtures, the email and notification templates, the legal text, and the rendered pages (AUDIT.md).
  web/dist: no `.map`, no Mac user's name, no `/home/`.
- `npm test` in web/: 93 pass. `tsc --noEmit` clean. `node scripts/check-style.mjs`: 0 hits (216 files,
  after the live build).
- API suite `npm test -- --url https://confidence-test.etmarnadi.workers.dev --phase G` after the last deploy:
  686 passed, 0 failed, 0 skipped (427 s), the R12 "no 1102" check passed; live `/status` "Phase G: all
  checks passed (686 checks, 9 runs in a row)" (run line below).
- 75 s after the suite, the full `npm run e2e` (all six specs, walk included) against the same test build:
  6 passed (12.0 min): phase-c-screens 2.4 min, phase-c 24.6 s, phase-d 3.1 min, phase-e 2.6 min, phase-f
  3.0 min, walk 29.9 s. Afterwards the test D1 had 0 users with an @test.invalid email (wrangler).
- Deployed: test Worker e51c69a2-0da3-420a-8b60-c2591e437b10, live Worker
  5e1e37d0-2f2a-4234-9b25-98d14fd309a0 (live `/app` serves the new index.html, md5 equal). Live smoke:
  `/` 200 text/html "Confidence, measured daily."; `/app` → `/signin` ("Sign in · Confidence",
  return_to /app); `/api/health` ok, both models online; `/dev/components` → the 404 screen; 0 external
  requests.

### Deviations and choices
- The 25 screens are design spec 10.1–10.25 one each: 10.2 is shot as question 2 of the quiz (result and
  account were shot in Phase C), 10.12 as it runs (the view, not the full page), 10.14 as a saved
  physique result.
- The sheet screenshots (and 10.5 / 10.9) are the view: a sheet is fixed to the view. The task sheet and
  the picker at 390 and 1440 appear twice (in 10.5 / 10.9 and as `sheet-*`), as §4 G.1 counts them.
- Screenshots and logs stay local (`web/shots/` and `web/log/` are git-ignored, as in earlier phases);
  `web/shots/g/MANIFEST.md` is committed with `git add -f`.
- A forced `?state=limit` on Train, Focus, Stats and Friends shows the scans sentence (the DataView
  default sample); those screens have no daily limit of their own.
- Page-audit rules that the design itself breaks were narrowed, not the design: choice tiles inside a
  settings group or sheet (6.19) are not "cards inside cards"; plain class names like `sc-row` are not
  tool prefixes; "©" is not an emoji; a "© 2026 Confidence" line is not a wrong-year credit.

### Copy I added (not word for word in the specs)
Voice `?state=empty` tile: label "Voice coach", "No prompt yet.", "Get a prompt, then speak for up to a
minute.", Secondary "New prompt". (The Today focus line is §8.32's own copy.)

### Not verified
- G-Ethan (item 6): real sign-in mail in his inbox, the iPhone home-screen app, a push on a real phone,
  Safari speech recognition, the look on his phone.
- Keyboard-open layouts at 390 px (headless has no on-screen keyboard).
- A real `?state=limit` / coach-offline answer from the API in a browser (only the forced states).

- 2026-09-24T03:52:13.630Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 686 checks passed, 0 failed, 0 skipped — green run 9 in a row (code 1ee8335407d8)

- 2026-09-24T04:14:14.969Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 685 checks passed, 1 failed, 0 skipped — green run 0 in a row (code 1ee8335407d8)

- 2026-09-24T04:34:16.371Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 686 checks passed, 0 failed, 0 skipped — green run 1 in a row (code 1ee8335407d8)

PROGRESS: Phase G-manager checked by manager (24 Sep). Walk green 3 of 3, suite 686/686 (one earlier run 685/686, cause not captured). Independent bug hunt (BUGHUNT-2026-09-24.md, 40 findings) and the manager's fresh-user walk (MANAGER-WALK-2026-09-24.md) feed the fix round (FIX-SPEC-2026-09-24.md).

- 2026-09-24T06:16:13.575Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 727 checks passed, 5 failed, 0 skipped — green run 0 in a row (code f8f886807aea)

- 2026-09-24T06:25:13.446Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 730 checks passed, 1 failed, 0 skipped — green run 0 in a row (code f8f886807aea)

- 2026-09-24T06:34:13.415Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 731 checks passed, 0 failed, 0 skipped — green run 1 in a row (code f8f886807aea)

- 2026-09-24T06:43:12.765Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 728 checks passed, 4 failed, 0 skipped — green run 0 in a row (code f8f886807aea)

- 2026-09-24T06:52:13.115Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 725 checks passed, 6 failed, 0 skipped — green run 0 in a row (code 2176104a681d)

- 2026-09-24T07:03:14.107Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 731 checks passed, 0 failed, 0 skipped — green run 1 in a row (code 2176104a681d)

- 2026-09-24T07:12:14.055Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 730 checks passed, 1 failed, 0 skipped — green run 0 in a row (code 2176104a681d)

- 2026-09-24T07:21:13.096Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 731 checks passed, 0 failed, 0 skipped — green run 1 in a row (code 241505eb1f20)

- 2026-09-24T07:30:14.237Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 731 checks passed, 0 failed, 0 skipped — green run 2 in a row (code 241505eb1f20)

- 2026-09-24T07:39:12.843Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 731 checks passed, 0 failed, 0 skipped — green run 3 in a row (code 241505eb1f20)

---

## Fix round 24 Sep: bug hunt and walk findings

Builder's record, 24 September 2026. Spec: `../FIX-SPEC-2026-09-24.md` (items A1–A5, B6–B20, C), with
`../BUGHUNT-2026-09-24.md`, `../MANAGER-WALK-2026-09-24.md` and `../FULL-BUILD-SPEC.md` 8.33–8.36.

### What was fixed, per id
- **BH-01, BH-06 (8.33, XP caps, backend).** New additive migration `0011_xp_caps.sql`: table `xp_caps`
  (user, kind, local date, ref), one row per payment a daily cap counts; `takeXpSlot` in `src/lib/progress.ts`
  takes a slot in one statement (`INSERT … SELECT … WHERE count < cap`), so deleting a task or workout gives no
  slot back. In `USER_TABLES` (export, delete).
  - Custom quests: `target` 3–100 (the body schema is picked by the body's shape, so the 400 names `target`);
    the 150 XP event's ref is `custom:<week_start>:<metric>`, so a removed and re-made quest pays 0 (`questRef`).
    Today's Add-a-quest stepper is 3–100, default 3.
  - Breathing: a slot per session (3 a day); later sessions save with `xp_awarded` 0 and move no quest or
    challenge (a plan task they complete is still completed). `minutes` may not exceed the minutes since the
    previous session ended, rounded up (409 `conflict`, "That session is longer than the time since your last one.").
  - Focus break: pays 10 and counts as a session only after 5 minutes of focus; earlier it still ends the
    session (broken) with 0 XP and no count.
  - Workouts: 40 XP and the count only with ≥ 1 set, ≥ 5 minutes, and a slot (2 a day, the workout's local day).
  - User-made tasks (`custom = 1`): a slot per completion, 5 a day (the task's own date); later ones complete with 0.
  - Response shapes unchanged. API.md conventions and the route comments say all of it.
- **BH-02.** `outcome(c)` reads `winner` "me" | "opponent" | "tie" | null; tie and not-done → none. Mock and
  `Challenge` type use the same values. API.md (GET /api/challenges) documents them.
- **BH-03.** `startWorkout` returns a workout, `{ over }` (`?workout=` is finished or 404: the screen
  replace-navigates to /app/train, nothing is posted) or `{ blocked }` (a routine asked for while another
  workout is open: note "Finish or delete the open workout first." and Secondary "Open it"). An empty session
  still carries on with the open one. The screen's data key includes the address, so "Open it" loads it.
- **BH-04 (8.34).** `DEV_SWITCHES` (`VITE_DEV_ROUTES === "1"`) gates `readSwitches`, `isMock`, `forcedState`
  and every forced-empty sample (You, Ranks, Settings, Chat). In the live build a Vite plugin
  (`vite.config.ts`, `liveWithoutMock`) swaps `src/mock.ts` for a module of `undefined` exports; the home
  page's look-file tiles moved to `src/content.ts` (live content, not sample data). `data/train.ts` no longer
  reads the sample at module load.
- **BH-05.** Chat textarea `maxLength` 2000; a send that failed with an API answer puts the text back into the
  box. §1.4 rule: `plainMessage()` in `api.ts` turns zod's default texts into plain sentences for every field
  error and note ("Check: Keep it under 2,000 characters."); the note line of a `fields` failure now reads
  "Check: <sentence>".
- **BH-07.** Focus live: "Back to focus" replace-navigates. The router records whether a screen came from
  history (popstate, or a full load that was back_forward / reload); such a mount never POSTs a session: it
  carries on with a running one (GET /api/focus/sessions) or replaces itself with /app/focus.
- **BH-08.** A failed break save: push-ups clear busy, the button reads "Try again", Back works; the breathing
  break shows Back and "Try again" after its save fails.
- **BH-09, MW-2.** Quiz step 11 for imperial: "Height · FT" and "Height · IN", converted to cm; out-of-range
  height, inches or weight shows a "Check: …" line and is not kept (`ftInToCm`, `heightCheck`, `weightCheck`).
- **BH-10.** `myCode` only hands out a code with uses left; otherwise a fresh one is made.
- **BH-11.** Accepted as is (FIX-SPEC B10); see Open decisions.
- **BH-12.** Per-address limit on sign-in emails: 3 per fixed 15-minute window, D1 key `ml:<hmac of email>`,
  429 `rate_limited` with `retry_after_seconds` and `Retry-After`. A test-bypass link (no mail) is not
  counted. The hourly clean-up now keeps `rate_limits` rows 20 minutes (was 10).
- **BH-13.** Completing a task on a day before `last_active_date` rebuilds current and longest from the done
  days and freeze days of the last 400 days (`rebuildStreak`, never lowers); that day's streak XP is paid once.
- **BH-14.** Friends Add with a sign-up code (redeem → `friend: null`): "That code is for signing up, not for
  adding a friend."
- **BH-15.** Settings goals in local state, updated at once; saves run one at a time with the latest set; a
  failed save puts back the last saved set.
- **BH-16.** One shared wait (`api.ts` keeps it, `lib/wait.ts` `useWait`): any 429 `rate_limited` turns the
  actions off for N seconds (Scan, Voice, Recipes, Chat, Friends, Challenges, Settings, Admin, New plan, Sign in,
  Account); 429 `busy` makes the button read "Waiting" on every model call (scan, voice, chat, recipes, and now
  New plan and save-the-plan).
- **BH-17, BH-18.** Recognition that ends by itself restarts (up to 40 times a take) keeping the words; on a
  failure the words heard so far go into the typed box.
- **BH-19.** Picker takes JPG, PNG, WebP; else the note "Pick a JPG, PNG or WebP photo."
- **BH-20.** Legal text in plain words (Settings, Export my data / Delete my account; "only if you turn on
  Save to my progress"; "one-way hash"); `updated` 2026-09-24.
- **BH-21 (8.35).** Settings Account: Secondary "Sign out" (POST /api/auth/logout, then `/`) above "Sign out
  everywhere". On each app load the browser's IANA zone is PATCHed silently when it differs from the profile's.
- **MW-1.** Macro split bar and percentages by calories (P, C × 4, F × 9); labels keep grams.
- **C:** BH-22 (password sign-in forgets the kept profile), BH-23 (Focus "Today n of goal" uses the saved goal),
  BH-24 (a failed tick puts back only its task), BH-25 (/age shows a note on a 5xx), BH-26 (the ?invite= note
  sits at the top of the hero), BH-27 (Ranks' today is the profile zone's day), BH-29 (future meal dates → 400),
  BH-32 (unfriending declines open challenges; accepting re-checks friendship → 403), BH-34 (`/assets/*` runs
  the Worker first; a missing file → 404 text/plain; `public/robots.txt`), BH-35 (sample emails on
  example.com; the sample link uses `location.origin`), BH-36 (username shows the saved value; empty → put
  back), BH-37 (8.36: "This week" / "All time"), BH-38 + MW-4 (hero label is today's date from the browser),
  BH-39 (/start/account without answers → /start), BH-40 (in-memory bucket per user when signed in, 240/min;
  the session read by the limiter is reused by requireAuth, no extra D1 read), MW-3
  (`<meta name="mobile-web-app-capable">`).

### Checks added (the id is in each test name)
- `test/unit/fix-round.test.ts` (6): BH-13, BH-01, BH-06, BH-40, BH-12, BH-34.
- `web/test/fix-round.test.ts` (13): BH-04, BH-03 ×2, BH-07, BH-09/MW-2, BH-14, BH-16, BH-17/18, BH-19, BH-21,
  BH-27, BH-38/MW-4, MW-1; `web/test/api.test.ts` BH-05 (plain messages); `web/test/phase-f.test.ts` BH-02.
- API suite section "fix round" (user X, deleted at the end): BH-01, BH-06, BH-10, BH-12, BH-13, BH-29,
  BH-32, BH-34, BH-40, BH-20 (legal), plus X's deletion leaves 0 `xp_caps` rows.
- `web/e2e/fix-round.spec.ts` (in `npm run e2e`): MW-3, BH-38, BH-39, BH-09, BH-21 (zone, Sign out), BH-24,
  BH-23, BH-07, BH-08, BH-03, BH-05, BH-19, BH-37, BH-14, BH-16, BH-15, BH-36, BH-25, BH-26, BH-22; shots of
  the changed screens in `web/shots/fix-round/`.

### Verified (run and seen)
- API suite `npm test -- --url https://confidence-test.etmarnadi.workers.dev --phase G` on the final Worker code
  (fingerprint 241505eb1f20, test version 22e3eb73-…, same backend as the later front-end-only deploy
  5f6c54dd-…): 731 passed, 0 failed, 0 skipped, three runs in a row (07:21, 07:30, 07:39 UTC; 448–538 s each),
  R12 "no 1102" passed in each; live `/status` "Phase G: all checks passed (731 checks, 3 runs in a row)".
  The 45 new checks include the whole "fix round" section (user X) and the adapted checks listed under
  Deviations. Earlier runs on 24 Sep are in the run lines above: the red ones are explained under Deviations.
- `npm test` in web/: 107 pass (14 new: `test/fix-round.test.ts` 13, BH-05 in `test/api.test.ts`; BH-02 in
  `phase-f.test.ts` rewritten). `npm run test:unit` (backend): 62 pass (7 new in `test/unit/fix-round.test.ts`).
  `tsc --noEmit` clean (web and backend). `node scripts/check-style.mjs`: 0 hits. `node ops/gen-api.ts --check`:
  API.md up to date (135 routes, 0 hardening gaps).
- `npm run e2e` (7 specs) after the last test deploy: phase-c-screens, phase-c, phase-d, phase-e, phase-f and walk
  passed (12.2 min); fix-round failed there on a test-script race (it set local storage while /start was still
  moving on to /start/invite); fixed in the spec, then `npx playwright test e2e/fix-round.spec.ts` passed twice
  in a row (1.0 and 1.1 min), both users deleted (200, 200). The previous full run (before the last deploy,
  which only moved the chat note line) had the other six green too, and fix-round green on its own.
- The fix-round spec's log (last run): BH-38 hero "Thu 24 Sep · Day 23 of 66"; BH-39 /start/account → /start/invite;
  BH-09 5 ft 10 in, 170 lb → {"height_cm":178,"weight_kg":77.1}; BH-21 profile zone Pacific/Auckland → UTC on app
  load; BH-24; BH-23 "n of 7"; BH-08; BH-07 (both paths, no new POST); BH-03 (blocked → Open it; Back → Train,
  1 workout, none open); BH-05; BH-19; BH-37; BH-14; BH-16 (Add off 3 s); BH-15 (two slow taps both saved);
  BH-36; BH-25; BH-26 (note at y 120 of 844); BH-22 (KG, no LB); BH-21 Sign out (/, 401 here, the other session 200).
- Shots of the changed screens, `web/shots/fix-round/` (20: 10 screens × 390 and 1440), looked at: marketing hero
  and invite note, quiz 11 imperial with a Check line, focus break failed, workout blocked, chat Check line, food
  upload note, Friends TOP 100 "All time", Friends sign-up-code note, Settings Account group. Fixed after looking:
  the chat note sat under the phone tab bar at 390; it now sits inside the chat tile above the input.
- BH-04: `web/dist` (live build) has 0 hits for SAM4821K, sam_4821, u-nora, "Lemon garlic", mail.com and the
  chat sample questions, no `.map`, no Mac user's name, no `/home/`; `web/dist-test` still has them (the test
  link keeps ?mock=1). `node scripts/live-build-check.mjs` against `vite preview` of `web/dist` (its /api
  proxied to the test Worker), with a real test user: 25 screens opened, ?mock=1 and ?state=empty change
  nothing, 0 page errors, 0 other-origin requests, user deleted 200.
- Migrations: `0011_xp_caps.sql` applied to the TEST D1 and then the live D1 (both ✅).
- Deployed: test Worker 5f6c54dd-effd-436c-be8b-7680861ac0d9, live Worker 85c059ba-aa3e-48ae-9698-eb06afd48545.
  Live smoke (read-only, signed out): `/` 200 text/html, hero "Thu 24 Sep · Day 23 of 66"; `/app` → `/signin`
  ("Sign in · Confidence"); `/?mock=1` then `/app` → `/signin`; `/app?state=empty` → `/signin`; `/api/health` ok,
  both models online; `/status` 200; `/robots.txt` 200 text/plain; `/assets/nope.js` 404 text/plain;
  `/dev/components` the 404 screen; privacy `updated` 2026-09-24 and no "/api/" in the page; live `/app` =
  local `web/dist/index.html` (md5 1206d60a…); 0 other-origin requests, 0 page errors.
- Test D1 after everything: 0 users with an @test.invalid email (0 users at all), 0 `xp_caps` rows, 0 `fx-`
  magic links.

### Deviations and choices
- **"2,340" is still in `web/dist` once**: the home page hero's XP line ("Silver · 2,340 XP"), look-file content
  shown on the live marketing page, now in `src/content.ts`. It is not sample data from `mock.ts` (every
  mock.ts row is out of the live bundle). Removing it would change the home page's design: manager's call.
- **D1 read retry (not in FIX-SPEC).** Runs 1, 2, 5 and 7 of the day failed on 500s. The Workers logs of the test
  Worker (observability API) show each was `D1_ERROR: internal error; reference = …` on the request's first
  query (e.g. 8 requests within one second at 06:50 UTC) — Cloudflare's side, the same kind as the unexplained
  04:14Z failure before this round. `src/lib/db.ts` now tries a READ-ONLY statement (SELECT / WITH, nothing that
  writes) again up to twice, 150 ms then 500 ms later; writes are never repeated; each try counts toward the
  50-statement budget and is logged (`d1_retry`). In the three green runs it fired twice and both requests
  succeeded. A write that meets the same error still answers 500.
- **Suite harness:** `d1Query` tries `wrangler d1 execute` up to 3 times and prints why (runs 1 and 4 each had one
  wrangler command fail, the command, not a check).
- **Checks changed, not weakened (all in the suite unless named):** custom quest "target 1 → 201" became
  "target 1 → 400 on target" + "target 3 → 201", and its completion uses progress 2 of 3 set in the TEST D1;
  workouts w1, w2, w3 and focus session s10 get their start moved back 6 minutes (TEST D1) before finish/break,
  so their XP asserts stand; before w3 (the 3rd workout that day) the day's two workout slots are freed in the
  TEST D1 so "the 50th earns Fifty Workouts" still tests the badge rule (the cap has its own checks for user X);
  breathing sessions 2 and 3 of user A get the previous session's end moved back 10 minutes; focus_minutes
  range 73–76 → 79–82 (the break session now ran 6 minutes); legal "must include" `save: true` → the plain
  phrases, plus a BH-20 check; R11's signed-in X-RateLimit-Limit 120 → 240 (BH-40). E2E: phase-c-screens'
  quest target step now presses "more" (3 → 4; "less" is off at 3) and expects 4; phase-d and walk move the
  workout (and phase-d the focus session) start back 6 minutes before finishing, then assert 40 / +10 as before.
- The workout finish sheet still shows "+40" (the design's line); the server may now pay 0 (under 5 minutes, or
  the day's third). The note after saving shows what was really paid.
- User-made task and workout caps count per the item's own local date (the task's date, the workout's date);
  breathing per today. A capped user-made task moves no quest (like a capped breathing session).
- The late-day streak rebuild (BH-13) also pays that day's 20 streak XP once (every active day earns it, §6.2).
- `/assets/*` now runs the Worker first (BH-34), so those requests count toward the 100,000 a day; the service
  worker caches hashed files after the first visit.
- The per-email sign-in limit counts only mail-sending requests; a test-bypass link is not counted.
- Custom quest POST: the schema is picked by the body's shape (quest_key or not) instead of a zod union, so a
  field error names its field.
- Upload shows its note only when set (an empty note line would take 8 px from the 220 px tile).
- BH-07: "from history" = a popstate, or (before any in-app navigation) a full load whose navigation type is
  back_forward or reload. A reload of a running session carries on with it without a 409.
- Screens shot for this round are the fix-round spec's own set (`web/shots/fix-round/`), not a re-run of
  `npm run shots` (it has no per-screen filter; 24 minutes for all 255).
- New small modules: `src/content.ts`, `src/lib/wait.ts`, `src/lib/macros.ts`, `src/lib/photo-types.ts`,
  `web/e2e/d1.ts`, `web/scripts/live-build-check.mjs`, `test/unit/fix-round.test.ts`, `web/test/fix-round.test.ts`,
  `web/e2e/fix-round.spec.ts`. No new tokens or components; `Chat` gained a `note` prop and `disabled`.

### Copy I added (not word for word in the specs)
Quiz: "Height · FT", "Height · IN", "Enter a height between 1 ft 8 in and 8 ft 6 in.", "Enter inches from 0 to 11.",
"Enter a height between 50 and 260 cm.", "Enter a weight between 45 and 880 lb." / "Enter a weight between 20 and
400 kg." Upload: "JPG, PNG or WebP. Kept only if you save it." Focus break: "Try again" (push-ups and breathing).
Plain field sentences (`plainMessage`): "Keep it under N characters.", "Fill this in.", "Use at least N
characters.", "Use exactly N characters.", "Use N or less.", "Use N or more.", "Use less than N.", "Use more than
N.", "Pick at most N.", "Pick at least N.", "Use a whole number.", "Enter a valid email address.", "Pick one of the
choices.", "Check this and try again." Server messages: "Pick a target of 3 or more.", "Too many sign-in emails to
this address. Wait a few minutes and try again.", "You can only accept a challenge from a friend.", "That day has
not come yet." (meals, same as body weight). Legal: "in Settings, Export my data and Settings, Delete my
account", "stored only as a one-way hash", "A scan photo is stored **only if you turn on Save to my progress**.",
"Settings, Export my data gives you everything the app holds about you, as one file.", "Settings, Delete my
account deletes everything and every photo at once." (The other lines are FIX-SPEC's own.)

### Not verified
- The D1 internal errors themselves: their cause is Cloudflare's; the retry covers reads only, a write hit by one
  still answers 500 (seen once: GET /api/auth/verify at 06:10 UTC, run 1).
- BH-18 on a real phone (Android Chrome / iOS Safari ending recognition after a pause): only the unit test with a
  fake recogniser. BH-17 likewise.
- BH-16 "Waiting" on New plan and save-the-plan with a real 429 `busy` (the model was never busy in these runs).
- BH-12 with real mail (the test Worker has no Resend key; only the count and the 429 were seen).
- The live site signed in (the live Worker has no bypass; only the signed-out smoke above).
- MW-1 in the browser with a real food scan (unit test only; the e2e scans in phase-e do not assert the split).

- 2026-09-24T08:32:13.612Z test run against confidence-test.etmarnadi.workers.dev: Phase G: 731 checks passed, 0 failed, 0 skipped — green run 4 in a row (code 241505eb1f20)

PROGRESS: Fix round verified by manager (24 Sep, 08:55 UTC). Manager's own runs: suite 731/731 (4 in a row on /status), npm run e2e 7/7 incl. walk, tsc, npm test 107, check-style 0, live bundle free of mock data, live ?mock=1 goes to /signin, /assets 404. Manager's second fresh-user walk: quiz height in ft/in (5'10" → 178 cm, 170 lb → 77.1 kg), name and username set, Back after Save workout stays on Train with 0 open workouts, chat capped at 2,000. Found: finish sheet shows "+40" while a <5 min workout pays 0 (follow-up). STOPPED testing: Cloudflare D1 free daily row-write limit exceeded (account-wide, so live writes fail too) until 00:00 UTC 25 Sep; cause: tonight's test volume. One test user (me-walk2-…@test.invalid) could not be deleted while writes are blocked; delete it after the reset. Food scan macro split (MW-1) not seen in a browser (500 from the write limit); unit test only.

## Owner dashboard and finish-sheet XP (24 Sep)

Builder's record, 24 September 2026 (about 19:00 UTC by this machine's clock). Specs: `../DASHBOARD-SPEC-2026-09-24.md`,
FULL-BUILD-SPEC 8.31, 8.33, 8.37, design spec 10.23, 10.8 and §6. The D1 daily write limit was used up, so nothing
here wrote to D1: no suite run, no e2e sign-up.

### What was built
- **`POST /api/admin/unlock { password }`** (no session): `verifyPassword(password, env.ADMIN_DASHBOARD_HASH)`. Right:
  200 `{ ok: true }` and the cookie `adm=<expiry>.<hmac>` (HMAC-SHA256 with SESSION_SECRET over `"adm:"+expiry`, expiry
  in unix seconds, 12 h, HttpOnly, Secure, SameSite=Strict, Path=/api/admin). Wrong (or no secret on the Worker): 401
  `invalid_login` "That password is wrong." after a fixed 1 s. In-memory bucket per IP, 5 tries a minute, then 429
  `rate_limited` with `retry_after_seconds` and Retry-After. No D1 statement at all (unit test counts 0).
- **`POST /api/admin/lock`** (open): clears the cookie (`adm=; Max-Age=0; Path=/api/admin; HttpOnly; Secure; SameSite=Strict`).
- **Every other `/api/admin/*` route**: Bearer ADMIN_TOKEN, then a valid unexpired `adm` cookie (no D1 read), then the
  session (`is_admin` / admin.json emails). Cookie helpers `signAdm` / `checkAdm` in `src/lib/signed.ts`.
- **`GET /api/admin/overview`** adds `users_total` (= users), `new_week` (= signups_7d), `active_today` (any activity
  since 00:00 UTC) and `active_week` (any activity in 7 days). Activity = last seen, a task done, a workout, a scan, a
  focus session, a user chat message. Still one statement for the counts.
- **`GET /api/admin/users`**: zod `{ q?, cursor?, limit ≤ 100 (default 100) }`; each row adds `last_active` (the latest
  of the six above), `tasks_7d`, `workouts_7d`, `scans_7d`, `focus_7d`; the answer adds `next_cursor` (null on the last
  page). ONE statement (`ADMIN_USERS_SQL`: the page, then each count grouped over the page's ids). Newest first,
  ordered by (created_at, id).
- **`/admin`**: without access (signed out, or a normal user's session) ONE tile: mono "OWNER", H2 "Dashboard", input
  "Password", Primary "Open dashboard" (off until something is typed, busy "CHECKING"); wrong → "Check: That password is
  wrong." under the input. With access: header Quiet "Lock"; facts rows Users / New this week / Active today / Spark and
  Active this week / Scans today / Coach messages today / Photo storage; section "Users" / "Everyone who signed up. Newest
  first." with Username | Joined | Last active | XP | Tasks 7d | Workouts 7d | Scans 7d | Focus 7d (null username "—",
  email in mono muted under it; optional columns hide at 560 px), Quiet "Show more" for the next 100; Invites unchanged.
  All admin calls are "probe" calls: a 401/403 shows the lock tile, never /signin or the 404 screen. The app shell does
  not read the profile on /admin (`AppShell prime={false}`).
- **Finish sheet (10.8)**: `finishXp(doneSets, elapsed)` in `web/src/lib/sets.ts`. XP reads "+40" only with ≥ 1 done set
  and 5 minutes; otherwise "0" and the note line says "Workouts under 5 minutes earn no XP." (or, at 5 minutes with no
  set, "Workouts with no sets earn no XP."). An error still takes the note line. After saving, Train's note still uses
  the server's `xp_awarded`.
- API.md regenerated: 137 routes, 0 hardening gaps; the admin auth label and conventions line name the `adm` cookie.

### Verified (run and seen)
- `npm run test:unit` (backend): 67 pass (5 new in `test/unit/dashboard.test.ts`: the real Hono app on an in-memory
  SQLite built from `migrations/` — cookie sign/check incl. expired, tampered, malformed, other secret; unlock right →
  cookie with all attributes, wrong → 401 after ≥ 1 s, 400s, no secret → 401, lock clears, 0 D1 statements; 5 tries then
  429 with no 1 s wait, other IP unaffected; overview's four numbers and the users rows' counts / last_active / paging /
  limit 101 → 400 / bad cursor → 400 / q, no D1 write, ≤ 20 statements; expired/tampered cookie → 401; Bearer still
  works; route table: unlock and lock open, the rest admin). `tsc --noEmit` clean (backend and web).
- `npm test` (web): 111 pass (4 new in `web/test/dashboard.test.ts`: 401 and 403 load as locked with one call and no
  navigation; open load hits overview, users?limit=100, invites; unlock/lock/429/expired-cookie action; `finishXp`).
- `node scripts/check-style.mjs`: 0 hits. `node ops/gen-api.ts --check`: up to date.
- Deployed: test Worker 1a7327d4-bde2-48b6-9300-ed17d250a7e1, live Worker bf51d0e8-c319-4e8e-9fa8-7a8bda9f9761. Both
  Workers list a secret named ADMIN_DASHBOARD_HASH (names only were listed; the value was never read).
- Test Worker, read-only (no password): wrong password → 401 invalid_login "That password is wrong." in 1.2 s, no
  Set-Cookie; no password → 400; lock → 200 with the clearing cookie; a cookie signed with the test SESSION_SECRET opens
  `GET /api/admin/users` (the real D1 ran the new statement; rows carry the new keys; `next_cursor` null with the one user
  there); limit 101 → 400; expired and tampered cookies → 401; overview without a cookie → 401.
- `npx playwright test e2e/dashboard.spec.ts` against the test Worker (DASHBOARD_PASSWORD unset): passed (5 s). Lock
  tile at 390 and 1440 (exactly one tile, still on /admin, button off until typed), wrong password shows the Check line
  and sets no cookie; right-password part printed as SKIPPED. Shots `web/shots/dashboard/lock-390|1440.png`,
  `wrong-390|1440.png`, looked at.
- Local `vite` (test build, `?mock=1`): the dashboard at 320, 360, 390, 561–700, 768, 861, 1024, 1440, 1920 has no
  sideways scroll, 8 facts, 3 columns at 390, 8 from 861; screenshots at 390 and 1440 looked at. The finish sheet in
  sample mode (34 min, 0 sets): XP "0", note "Workouts with no sets earn no XP." (screenshot looked at).
- Live, read-only: `/admin` 200 and is the lock tile (headless: OWNER, 1 tile, button off, 0 other-origin requests, 0 page
  errors); `/api/admin/overview` 401; a wrong password 401 invalid_login (the very first try right after the deploy got
  the old version's 401 "Please sign in."; the next ones the new answer); `/api/health` ok, both models online; live
  `/admin` = local `web/dist/index.html`; `web/dist` has 0 hits for the sample names, no `.map`, no `/home/`.

### Deviations and choices
- Admin auth is per route (`requireAdmin` on each handler) instead of `admin.use("/api/admin/*")`, so unlock and lock
  can share the prefix; an unknown `/api/admin/x` now answers 404, not 401.
- `active_today` changed meaning: any activity since 00:00 UTC (it was last seen in the last 24 h). "Today" is the UTC
  day, like `scans_today`. `users` and `signups_7d` stay beside the new names.
- Counts: Tasks 7d = task completions with status done, completed in 7 days; Workouts 7d = finished workouts started in
  7 days; Scans 7d = scans made in 7 days, deleted ones included; Focus 7d = ended focus sessions started in 7 days.
- `GET /api/admin/users` `limit` max 100 (was 200), default 100 (was 50).
- The page no longer shows the key-values (photo count, model calls failed, median model time): the spec lists the two
  facts rows only; the numbers stay in the API. "Photo storage" became the eighth fact.
- A normal user on /admin now gets the lock tile, not the 404 screen (8.37); `e2e/phase-f.spec.ts` updated (B sees
  "Dashboard" + Password; `.facts .f` 8; table "Users").
- Lock shows the tile at once. For someone who is ALSO an admin by session, a reload shows the dashboard again (the
  session still opens it).
- Users table from 561 to 860 px: "Joined" hides and the cells take the 560 px padding early, or the eight columns
  scroll sideways (seen at 600 px before the change). Small layout choice under 8.31.
- Finish sheet: at 5 minutes with no done set the note reads "Workouts with no sets earn no XP." rather than the
  5-minute sentence (which would be untrue there). Under 5 minutes it is always the 5-minute sentence.
- The unlock bucket counts every try (right ones too); it is per isolate (best effort), like the "api" bucket.
- Suite: the right-password checks read `DASHBOARD_PASSWORD` from the environment only; unset, they count as 3 skipped
  (so such a run is not "green"). The other cookie checks sign cookies with the test Worker's own SESSION_SECRET
  (`secrets/test-session-secret`, already used by the suite). The example recorder now writes `<password>` for any
  `password` field, so the real one can never reach `log/api-examples.json` or API.md (the old "long enough 123"
  examples in API.md become `<password>` at the next regeneration).
- `e2e/phase-d.spec.ts`: the sheet is checked first under 5 minutes (XP "0", the 5-minute note, no "+40"), then Close,
  the start moves back 6 minutes, the page reloads, and the sheet shows "+40" before saving.

### Copy I added
"Users, usage, the Spark and invite codes." (Admin sub-line; was "Sign-ups, …"), fact captions "users", "new this
week", "active today", "active this week", "photo storage, of <N> MB"; busy labels "Checking" (Open dashboard) and
"Loading" (Show more); finish sheet "Workouts with no sets earn no XP." (the 5-minute sentence is the manager's);
server "Too many tries. Wait a moment and try again." (unlock 429; the page shows §1.4's "Slow down. Try again in N
seconds."). The rest is the spec's own ("OWNER", "Dashboard", "Password", "Open dashboard", "Check: That password is
wrong.", "Lock", "Users", "Everyone who signed up. Newest first.", the column names, "Show more").

### Not verified / left for after the reset (after 00:05 UTC 25 Sep; the manager runs these)
1. With `DASHBOARD_PASSWORD` set in the shell (never in a file):
   `npm test -- --url https://confidence-test.etmarnadi.workers.dev --phase G` — the new section "owner dashboard
   (8.37)" has 18 checks (15 + 3 that need the password), so the total should be 749 with 0 skipped; three runs in a row
   as usual.
2. `cd web && DASHBOARD_PASSWORD=… npm run e2e` (all specs; `phase-d` and `phase-f` changed, `dashboard` new). The
   dashboard spec then also opens the dashboard, checks the cookie's attributes, reloads, and Locks.
3. Not seen at all yet: the right password (unknown to me), `GET /api/admin/overview` with the new SQL on real D1 (I did
   not call it with a valid cookie: it pings the models; unit-tested on SQLite only), users paging over more than one
   page on real D1 (the test D1 holds one user), the dashboard with real data in a browser, the finish sheet's under-5
   and "+40" states in a browser against the Worker (unit test and sample mode only).
4. Delete the manager's leftover test user `me-walk2-…@test.invalid` (from the note above).
5. The 2-a-day workout cap cannot be seen by the client: a third qualifying workout still shows "+40" on the sheet
   and "+0 XP" after saving.

PROGRESS: Owner dashboard checked by manager on LIVE (24 Sep 19:00 UTC): the owner password unlocks (200, adm cookie), overview and users read (0 users on live, correct), Lock 200. Left for after the D1 reset: suite with DASHBOARD_PASSWORD (749 expected), npm run e2e, delete the leftover test user.

---

## Test account move (24 Sep 2026, builder; spec `../TEST-MOVE-SPEC-2026-09-24.md`)

Why: the tests shared the live account's free D1 allowance (100,000 row writes a day) and used
it up. The test Worker now lives on its own free Cloudflare account.

### Done
- New test account 2b7c420593f22b06066c0c16be449f9e (subdomain `ethannikhil661`), token
  `~/ethan/secrets/cloudflare-api-token-test`. Test Worker `confidence-test` at
  https://confidence-test.ethannikhil661.workers.dev, D1 `confidence-test`
  e3e81f6c-242c-4767-8888-d64338b3cb1e (region WNAM).
- `wrangler.toml` `[env.test]`: `account_id` of the test account, the new `database_id`,
  `APP_ORIGIN` the new URL. Live settings unchanged.
- `ops/wrangler.mjs` (new): `node ops/wrangler.mjs <args>` runs wrangler with
  `cloudflare-api-token-test` for any `--env test` call and `cloudflare-api-token` otherwise
  (read at the moment of the call, only in wrangler's environment; a CLOUDFLARE_API_TOKEN in the
  shell is ignored). Every npm script that calls wrangler uses it; `test/api.test.ts`,
  `web/e2e/d1.ts` (walk, shots and phase-f now import its `testD1` instead of three copies) and
  `ops/backfill-looks.ts` use its `wranglerEnv()`. `ops/announce-tunnel.mjs` carries the account
  and token file per database.
- All 11 migrations applied, `npm run seed:test` + `npm run test:seed`, `node
  ops/backfill-looks.ts --env test` (0 users, 0 written). Row counts of every seed table equal
  the old test D1's (compared read-only); the schema has the same 115 tables and indexes.
- Secrets on the new test Worker (names checked with `secret list`): LLM_API_KEY,
  SESSION_SECRET (test-session-secret), ADMIN_TOKEN (test-admin-token), TEST_MAGIC_BYPASS,
  VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY. No RESEND_API_KEY. **ADMIN_DASHBOARD_HASH is NOT on it:
  the manager puts it.**
- Deployed with `npm run deploy:test` (version 0734f44a-fefb-4dd1-a1a2-ed2f3361589a); cron
  `0 12 * * 1` only (read back from the API).
- `node ops/announce-tunnel.mjs --force`: "announced" for both `confidence` (live) and
  `confidence-test` (new). New test `/api/health`: both models online.
- Old test URL replaced as the default target in `test/api.test.ts`, `package.json` test:api,
  `web/playwright.config.ts`, `web/vite.config.ts` (dev proxy), web scripts, README, `ops/gen-api.ts`
  and API.md's header line. The suite still refuses the live URL, and now also refuses the old
  test URL; `npm run e2e` refuses both.
- The old test Worker and old test D1 on the live account are untouched (last deployment still
  1a7327d4 from 18:55 UTC); with `[env.test]` pinned to the test account nothing deploys there
  any more. A `--env test` call with the live token fails ("not authorized", code 7403, seen).

### Verified on the new test Worker
- Unit tests 67/67, `tsc --noEmit` backend and web clean, `node ops/gen-api.ts --check` up to date.
- API suite `--phase G --no-write`, three runs back to back (no live /status write: the manager asked
  for no live D1 writes today; the three lines are copied here by hand):
  - run 1: Phase G: 745 checks passed, 1 failed, 3 skipped (437 s)
  - run 2: Phase G: 745 checks passed, 1 failed, 3 skipped (507 s)
  - run 3: Phase G: 745 checks passed, 1 failed, 3 skipped (539 s)
  The 3 skipped are the right-password checks (DASHBOARD_PASSWORD unset). The one failure, every
  run: "unlock: over 5 tries a minute → 429". The unlock limiter is in memory per isolate and
  Cloudflare spreads the tries over isolates: 10 wrong tries by hand gave 10 × 401 on the new test
  Worker, and 8 × 401 on the OLD test Worker too, so it is not the move. This check had never run
  on a real Worker before (added in 9001333 while the D1 was over its limit).
- `npm run e2e` (twice): 7 of 8 green both times (dashboard, phase-c-screens, phase-c, phase-d,
  phase-e, phase-f, walk). `fix-round.spec.ts` failed: first run a 429 on its first sign-in (right
  after the suite), second run and a rerun alone hang at BH-24. Cause, seen in a trace: user A's
  profile zone is set to Pacific/Auckland, the page loads Today for Auckland's date (screenshot:
  "FRI 25 SEP"), the zone then syncs to UTC and the spec reads UTC's plan (Thu 24 Sep) and looks for
  a task that is not on the page. So the spec fails whenever Auckland's date differs from UTC's
  (12:00–24:00 UTC); the manager's green runs were at about 08:00 UTC. Not the move.
- Test users: the failed fix-round runs left 3 `@test.invalid` users; deleted through the API
  (bypass sign-in, DELETE /api/account → 200 each); the new test D1 has 0 users, 0 sessions.
- Live `/api/health` ok, both models online; live Worker still on bf51d0e8 (not deployed by me).

### Not done / for the manager
1. Put ADMIN_DASHBOARD_HASH on the new test Worker.
2. Decide on the unlock-limit check (the in-memory limiter does not hold on Cloudflare) and the
   fix-round spec's Auckland-date problem (or run it before 12:00 UTC).
3. The old test Worker and D1 on the live account: remove or keep (untouched).

### Follow-up (24 Sep, 21:00–23:00 UTC): unlock limiter on D1, Today reloads after the time-zone sync

Manager decisions on the two open failures above, both fixed.

- **Unlock limit (8.37).** `POST /api/admin/unlock` now counts tries in D1 (`rate_limits`, one
  row per IP per minute, key `unlock:<ip>:<minute start ms>`; `takeUnlock` in
  `src/lib/ratelimit.ts`): at most 5 in any minute, as a sliding window (this minute plus last
  minute weighted by how much of it is still inside the past 60 s), then 429 `rate_limited`
  with `retry_after_seconds` and Retry-After. The fixed 1 s wait on a wrong password stays. If
  D1 throws (for example the daily write limit), the old in-memory bucket counts instead, so
  the owner can still get in. Two D1 statements per try (one write, one read).
  - Deviation: first built as a plain fixed 60 s window (the existing limiter). It held on
    the test Worker (7 tries by hand: 401 ×5, then 429 ×2) and passed 3 suite runs, but a 4th run
    failed the 429 check: the 8 tries straddled a minute boundary (fewer than 6 in either
    window). Hence the sliding window; a unit test covers exactly that burst.
  - Unit tests: unlock writes only the try count (5 writes, 10 statements for 5 tries);
    5 tries then 429, and the count lives in D1 (the same IP on an empty D1 gets in); a burst
    over a minute boundary is refused at the 6th try, and `unlockVerdict`'s numbers; D1
    failing → the owner still gets in, wrong still waits 1 s, the 6th try is 429 from memory,
    nothing written. API.md regenerated with the new description.
- **Today after the silent time-zone sync (8.35).** After `PATCH /api/profile { timezone }`
  succeeds, `syncZone` (`web/src/data/profile.ts`) bumps a zone counter; `useData(..., { zone:
  true })` (Today, Ranks, Train, Focus) loads again quietly (the screen stays until the new
  answer replaces it; a failed reload keeps it). Ranks' view is keyed by its `today`, so its
  calendar month starts from the new date.
  - `fix-round.spec.ts`: after the sync it reads `/api/plan/today` (now in the browser's
    zone) and waits until Today's top label shows that plan's date, then goes on; no UTC
    assumption.
  - Proof: `npx playwright test e2e/fix-round.spec.ts` at 21:12 UTC (the window where it
    hung before): passed in 1.5 min, "8.35 Today shows Thu 24 Sep (the plan date 2026-09-24 in
    UTC) after the sync". I did not watch the label change from Fri 25 to Thu 24 in that run;
    earlier today's trace showed the page stuck on "FRI 25 SEP" for the whole 25 minutes.
- Deployed: test Worker 42f816c2-e4ea-4def-8112-788ef79114a0, live Worker
  147ec444-7e3e-43c6-ae24-90c269e09495 (earlier the same evening 3e0d3a3b / 042f8b22 with
  the fixed-window version). Live `/api/health` ok, both models online.

Runs on the new test Worker with the final code (`--phase G --no-write`, three in a row):
  - 22:24Z Phase G: 746 checks passed, 0 failed, 3 skipped (484 s)
  - 22:33Z Phase G: 746 checks passed, 0 failed, 3 skipped (542 s)
  - 22:42Z Phase G: 746 checks passed, 0 failed, 3 skipped (539 s)
  (the 3 skipped are the right-password checks; DASHBOARD_PASSWORD not set). Then 75 s, then
  `npm run e2e`: 8 passed (13.6 min), fix-round included. Unit 69/69, web 111/111, tsc clean.
  With the fixed-window version before: 746/0/3, a run cut off by a network "fetch failed"
  from this machine in phase 5 (522 passed), 746/0/3, then 745/1/3 (the boundary), 746/0/3;
  and `npm run e2e` 8 passed.
- Test users: the new test D1 has 0 users, 0 sessions, 0 profiles after the last run.
- Live D1: one write I caused beyond the announce row: a probe `POST /api/admin/unlock {}` on
  live after the first live deploy (a rate_limits row, 400 answer).

PROGRESS: Manager check after the test move (24 Sep 23:10 UTC): suite on the NEW test Worker with DASHBOARD_PASSWORD: 749 passed, 0 failed, 0 skipped; the password appears in no log or file. dashboard.spec with the password: the dashboard opened (Lock, eight facts, empty Users state, invites), but the spec asserts a Users TABLE, which only shows when users exist; the test D1 had 0 users. Test gap, not an app bug: the spec should create a user first (small follow-up).
