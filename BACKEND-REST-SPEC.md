# Backend, the rest — everything still to do on the server side

Version 2.1, 23 September 2026. v2 by Fable 5.1 after Astra's review
(ASTRA-REVIEW.md, ASTRA-REVIEW-RESPONSE.md); v2.1 = the manager's check
pass (CHECK-REVIEW.md: R2, R5, R8, R10, R11, R12, R15 changed, R17 new). Companion to
FULL-BUILD-SPEC.md (build order) and to BACKEND-SPEC.md + app/API.md
(everything already built; API.md wins). This file owns only backend work
NOT done yet: Phase A of the full build, plus the by-hand items in Phase G.

State it starts from (verified 22 Sep 2026): 134 routes, 647 checks green
three runs in a row, live and test Workers deployed, both models online
through the gateway and a quick tunnel, photos in D1, no R2, no payments.

Conventions: exactly BACKEND-SPEC.md §2 and API.md "Conventions". Every
new or changed route gets zod on body and query, the right auth (stated
per item), the rate limit, the standard error shape, an API.md example
recorded by the suite, and suite checks. `ops/route-table.ts` must still
report 0 gaps. `npm run typecheck` clean. Migrations are additive only.

Free-plan numbers this file designs against (Cloudflare docs, 2026):
Workers 100,000 requests/day and 10 ms CPU per invocation; D1 5 GB total,
500 MB per database, 5 million rows read and 100,000 rows written per
day, 50 statements per Worker invocation; static assets served without the
Worker are free and do not count.

---------------------------------------------------------------------------
## R1. Four pillars: add "looks"
Why: FRONTEND-DESIGN-SPEC.md 6.10 shows four pillars; the backend has three.

- Migration `0010_phase_a.sql` (one file for all Phase A schema):
  `ALTER TABLE confidence_history ADD COLUMN looks INTEGER;` (NULL for old
  rows) plus the tables in R3, R9, R10.
- `src/lib/score.ts` gets `looksFromQuiz(answers)` with this exact rule:
  * `style = (style_confidence - 1) / 9 * 100` where style_confidence is
    1–10; missing → 50.
  * `posture = 100 - 25 * n` where n = number of selected posture
    complaints excluding "none" (0–4); missing or "none" → 100; clamp 0–100.
  * `looks = clamp(round(0.6 * style + 0.4 * posture), 0, 100)`.
- Weekly rule: `looks_week = round(0.7 * looks_prev + 0.3 * pct)` where
  pct = completion % of tasks with `goal = 'looks'` that week; if there
  were no such tasks, `looks_week = looks_prev`; if `looks_prev` is NULL,
  `looks_week = looksFromQuiz(answers)`.
- The overall score formula does not change (social .35, fitness .35,
  mindset .30). Looks is shown, not weighted. Say so in a comment. The
  existing rule "tasks with goal looks count toward fitness" stays.
- Backfill: no GET ever writes. `ops/backfill-looks.ts` runs once per DB
  after the migration: for every user, set `looks` on their latest
  confidence_history row from `looksFromQuiz`; older rows stay NULL and
  the API returns `null` for them (the front end draws an empty bar).
- Shapes that gain `looks` (number or null): `POST /api/quiz/complete.bars`,
  `GET /api/stats/overview.confidence[].bars`, R2's `confidence.bars`.
  JSON key order: fitness, mindset, social, looks.
- Fixtures: `test/fixtures/score-fixtures.json` holds 5 complete quiz
  answer sets (including: all missing, all maximum, posture "none",
  four posture complaints, a typical set) with the expected overall score
  and all four bars. `test/unit/score.test.ts` asserts them; the front
  end asserts the same file against its copy of the formula.

## R2. `GET /api/plan/today` additions
Why: the Today screen's top row and week panel (design spec 10.4), and the
Train screen's "3 of 4 workouts".
Add two objects to the existing response; nothing existing changes.
```
confidence: {
  score: number,                    // latest confidence_history.score
  delta_vs_last_week: number|null,  // score minus the previous week's score; null if none
  bars: { fitness, mindset, social, looks }   // looks may be null
},
week_totals: {
  streak_days: number,        // streaks.current
  xp_this_week: number,       // sum of xp_events since week_start (user-local)
  workouts_done: number,      // workouts with ended_at since week_start
  workouts_goal: number,      // quiz gym_days; default 3; min 1; max 7
  focus_minutes: number       // sum of min(length_min, minutes between started_at and ended_at) over focus_sessions with status done or broken since week_start
}
```
Statement budget: the whole request, middleware included, must use at
most 20 D1 statements (free plan cap is 50 per invocation). The code calls
`c.env.DB` directly everywhere, so a middleware wraps `c.env.DB` once per
request in a counting wrapper (`src/lib/db.ts`: counts every executed
`prepare(...).first/run/all/raw` and every statement inside `batch`) and
logs the count in the request log line;
the suite asserts the logged count for `/api/plan/today` ≤ 20.
Suite: 6 checks (shape; delta null for a new user; delta numeric after the
suite inserts a second history row; xp, workouts and focus counts move
after the suite creates them).

## R3. Streak calendar and freeze history
Why: the calendar on `/app/ranks` (design spec 6.31, 10.6).
- Table (in 0010): `streak_freezes (id, user_id, date, created_at,
  UNIQUE(user_id, date))`. `POST /api/streak/freeze` inserts the covered
  date (yesterday) in the same batch it updates `streaks`.
- `GET /api/streak/calendar?month=YYYY-MM` (session + 18+): query zod
  `month` matching `^\d{4}-(0[1-9]|1[0-2])$`, default the current month
  in the user's time zone. Response
  `{ month, days: [{ date, tasks_done, active, frozen }] }` for every day
  of the month; `active` = tasks_done ≥ 1; `frozen` = a row in
  streak_freezes; future days tasks_done 0, active false.
- Two statements: completions grouped by date, freezes in range.
- Suite: 5 checks (shape and length; a completed day is active; a frozen
  day after a freeze; a future day is inactive; a bad month is 400).

## R4. `GET /api/focus/sessions` items gain `result`
- `result: 'done' | 'left_early' | 'break' | 'running'` from `status`:
  done→done, failed→left_early, broken→break, running→running. The UI
  prints Done, Left early, Break, Running. Nothing else changes.
- Suite: 3 checks (one per non-running value after the suite creates them).

## R5. Static assets on the Worker
Why: the front end must be served from the same origin (cookies, no CORS).
- `wrangler.toml`, `[assets]` with `directory = "web/dist"` and
  `[env.test.assets]` with `directory = "web/dist-test"` (the test build
  carries dev routes, the live build must not), both `binding = "ASSETS"`,
  `not_found_handling = "single-page-application"`,
  `run_worker_first = ["/api", "/api/*", "/status"]`.
  Array `run_worker_first` needs wrangler ≥ 4.20; pin `"wrangler":
  "^4.136.0"` in package.json (4.136.1 is installed on the Spark).
- Until Phase B, `web/dist/index.html` and `web/dist-test/index.html` are
  one line: `<!doctype html><title>Confidence</title>Confidence`, written
  by `npm run build:web` / `build:web:test` (a small script; Phase B
  replaces them with the Vite builds). `npm run deploy` = `build:web` then
  `wrangler deploy`; `npm run deploy:test` = `build:web:test` then
  `wrangler deploy --env test`. Both folders are in `.gitignore`.
- `wrangler deploy --dry-run` and `--dry-run --env test` both print the
  assets binding before the real deploy.
- Suite: 6 checks: `/` 200 text/html; `/no-such-page` 200 text/html (SPA
  fallback); `/api` 404 JSON; `/api/` 404 JSON; `/api/no-such-route` 404
  JSON; `/api/health.js` 404 JSON; `/status` 200 text/plain.
- Free plan: asset requests that never reach the Worker are free and
  unlimited; only `/api/*` and `/status` count against 100,000/day.
  README says so.

## R6. Confirmed already done (no work; listed so nobody redoes it)
- `GET /api/auth/verify`: browser navigation gets a 302 to
  `${APP_ORIGIN}/?signed_in=1` on success and `/?signed_in=0&error=<code>`
  on failure; JSON when `Accept: application/json`. Cookie `sid` is
  HttpOnly, Secure, SameSite=Lax, Path=/. Phase C proves the cookie
  survives the redirect in a real browser (FULL-BUILD-SPEC Phase C check).
- Legal routes return real text; the front end shows the `updated` date
  the route returns, never a hard-coded one.
- Posture severity stays `mild | moderate | marked`; the front end maps
  to Low / Medium / High.
- Chat stream format (src/lib/llm.ts): `event: delta` `{ text }` per piece,
  then `event: done` `{ content, message_id, user_message_id, thread_id }`,
  or `event: error` `{ code, message }`. Each event is
  `event: <name>\ndata: <json>\n\n`. No change.

## R7. Public quiz definition
Why: onboarding runs before an account exists; today `GET /api/quiz`
sits behind the session + 18+ gate (`gate(quiz, "/api/quiz")`).
- `GET /api/quiz` becomes public (no session), rate limit `api`. The
  answer routes (`GET/PUT /api/quiz/answers`, `POST /api/quiz/complete`)
  stay gated. Route table: exempt only this one path.
- Suite: 2 checks (public 200 without a session; `PUT /api/quiz/answers`
  still 401 without one).

## R8. Quiz answers travel with the sign-in link
Why: the magic link is often opened on another device or in the iOS
home-screen app; browser storage does not follow.
- `POST /api/auth/magic-link` body gains optional
  `quiz_answers: object` (validated with the same per-step zod schemas the
  answers route uses; max 8 KB). The program is already inside the
  answers (quiz step 20, `program`), which `quiz/complete` reads, so there
  is no separate `program` field. Stored on the `magic_links` row
  (`pending_answers TEXT`, in 0010).
- `GET /api/auth/verify`: after creating or finding the user, if the row
  carries pending answers AND the user has no `confidence_score` yet,
  upsert them into `quiz_answers`. It does NOT run
  `quiz/complete` (that needs the 18+ confirmation, which the front end
  sends right after).
- `GET /api/auth/me` gains `onboarding: { has_answers: bool,
  has_score: bool }` so the shell can decide: has_score → `/app`;
  has_answers and not has_score → confirm age, `POST /api/quiz/complete`,
  `/app`; neither → `/start`.
- Suite: 5 checks (answers stored through the link; `me.onboarding`
  states; a link without answers leaves quiz_answers empty; answers are
  not applied to a user who already has a score; body over 8 KB is 400).

## R9. Reminder switches and time zone
Why: Settings (design spec 10.22) shows streak-at-risk and weekly-plan
toggles; nothing stores them. Reminders run on `profiles.timezone`,
which nothing sets.
- `profiles` gains `notify_streak_risk INTEGER NOT NULL DEFAULT 1` and
  `notify_plan_ready INTEGER NOT NULL DEFAULT 1` (0010).
  `PATCH /api/profile` accepts both booleans; `GET /api/profile` returns
  them. `src/hourly.ts` skips `streak_risk` when the first is 0 and
  `plan_ready` when the second is 0.
- Time zone: `PATCH /api/profile { timezone }` already exists. The front
  end sends the browser's IANA zone once, right after the first sign-in
  (FULL-BUILD-SPEC §1.5). Backend validates it against
  `Intl.supportedValuesOf('timeZone')` (already the case if so; else add).
- Suite: 4 checks.

## R10. Photo storage budget (D1 is 500 MB per database)
Why: 1.5 MB photos would fill the free database after about 300 photos.
- Server-side limits, enforced with 413 `photo_too_large` (the existing
  code and status) / 409 `photo_limit` (new code, add it to the error
  table): any photo ≤ 400 KB after the client's resize (1024 px,
  JPEG q75 lands at 100–300 KB); per user at most 24 progress photos and
  24 saved scan photos; the oldest is refused, not deleted (the user
  deletes). Avatars ≤ 200 KB.
- `GET /api/admin/overview` adds `storage: { photos_mb, photos_count,
  users_with_photos, budget_mb: 400 }` from `SUM(LENGTH(bytes))`.
- README states the budget: 400 MB of photos ≈ 1,500 photos ≈ 60 users
  at the caps; beyond that Ethan needs R2 (card) or a second database.
- Suite: 4 checks (oversize 400; 25th photo 409; overview storage shape;
  avatar cap).

## R11. Rate limiting without a D1 write per request
Why: the free plan allows 100,000 D1 row writes a day; the current
limiter writes one row per request, so traffic would exhaust writes
before the request cap.
- Keep the D1 limiter only for the `auth` bucket (magic-link, verify,
  login; key `auth:<ip>`, 10/min) and for the model routes (scans, voice,
  chat messages, recipes, plan generate; key `model:<ip>`, 120/min):
  these are the ones worth protecting and are few.
- Every other route uses an in-memory per-isolate token bucket (best
  effort, 120/min per IP, resets when the isolate recycles) with no D1
  write. Document that it is best effort.
- `ops/route-table.ts` reports which limiter each route has; the audit
  still requires one on every route.
- Suite: the existing 429 checks stay green; add 1 check: after the
  suite deletes the `api:<ip>` row, a plain `GET /api/xp` leaves no row
  with key `api:<ip>` in `rate_limits` (it would be re-created today).

## R12. CPU over 10 ms: the plan
Why: password login (30–45 ms), chat streaming (56–91 ms) and export (up
to 42 ms) exceed the free plan's nominal 10 ms CPU. Cloudflare let all
2,518 recent requests through, but a hard cut would return error 1102.
- Phase A measures again with `wrangler tail` (`ops/cpu-report.mjs`) and
  records p50/max per route in PROGRESS.md.
- Mitigations done in Phase A: export streams table by table with no
  base64 splicing of photos (photos are listed by id and URL, not
  embedded); the chat stream keeps R6's format exactly (the front end
  depends on it) but decodes upstream with one streaming decoder and
  sends one `delta` per ≥ 50 ms or ≥ 64 characters instead of one per
  token. Password login stays (PBKDF2 is the cost of doing it right);
  magic link is the primary sign-in.
- Trip-wire: if any route ever answers 1102 in the suite or in `wrangler
  tail` during Phases A–G, the manager stops that phase and reports;
  the fallback order is: chat becomes non-streaming (one JSON answer),
  then password login is removed from the UI (magic link only).
- Suite: 1 check that no 1102 appears in the run's responses.

## R13. Tunnel recovery
- Measured, not assumed: Phase A restarts ONLY `confidence-tunnel.service`
  once (never the model units), times how long until `/api/health` shows
  both models online again, and writes the number into PROGRESS.md and
  README. The announce timer runs every minute, so expect 60–120 s.
- The front end shows the Coach-offline tile with a "Try again" button;
  the API client retries a 503 `coach_offline` once after 5 s before
  showing the tile.

## R14. Operational items (manager, Phase G, by hand)
1. Make Ethan admin after he signs in once on the live site:
   `POST /api/admin/users/:id/admin` with the ADMIN_TOKEN. Verify with
   `GET /api/admin/overview` on his session.
2. One invite code for Ethan: `POST /api/admin/invites { max_uses: 20 }`;
   write it into PROGRESS.md "Open decisions".
3. Real mail: send a magic link to Ethan's own address (the onboarding
   sender delivers only to the account owner). "Proven" only when Ethan
   says it arrived.
4. Real push: from Ethan's phone, home-screen app, Settings → Turn on
   notifications → `POST /api/push/test`. "Proven" only when he sees it.
5. Weekly cron: `POST /api/ops/cron/weekly` on the TEST Worker proves the
   function; PROGRESS.md notes the next real Monday 12:00 UTC.

## R15. Rollout order and tests for this file
1. `npm run migrate:test` → `npm run deploy:test` → `node
   ops/backfill-looks.ts --env test` → full suite three green runs.
2. `npm run migrate` → `npm run deploy` → `node ops/backfill-looks.ts`
   → smoke: `/api/health`, `/status`, `/`, `/api/plan/today` on a real
   session shows `confidence` and `week_totals`.
3. Suite minimum: 647 + 39 new checks (R2 6, R3 5, R4 3, R5 6, R7 2,
   R8 5, R9 4, R10 4, R11 1, R12 1, R17 1, plus 1 CPU-count log check)
   = 686,
   three green runs in a row; live `/status` reads
   "Phase A: all checks passed (N checks, 3 runs in a row)". The phase
   label comes from a `--phase <X>` flag (default the last used), not
   the `PHASE` constant, and is not part of the green-run fingerprint,
   so later phases relabel `/status` with one green run.
4. `npm run api:docs` regenerated. PROGRESS.md "Phase A" section: what
   changed, both migration outputs, backfill counts, the three run lines,
   the CPU table, the tunnel recovery time.
5. One commit: "Phase A: backend additions and assets" + the
   Co-Authored-By line for the builder's model.

## R17. Notification paths match the front end
Why: push and email notifications carry a `path` that the service worker
opens; today they are `/`, `/friends`, `/challenges`, which are not
front-end routes (`/` is marketing).
- `src/hourly.ts` (morning, evening, streak_risk, plan_ready) and
  `src/routes/push.ts` (test): `path: "/app"`.
  `src/routes/friends.ts` (friend request, new friend, accepted):
  `path: "/app/you/friends"`; challenges: `path: "/app/you/challenges"`.
- Suite: 1 check (the push-sink payload of `POST /api/push/test`,
  decrypted with `decryptPush` from `test/push-client.ts`, has `path`
  "/app").

## R16. Out of scope (do not build)
R2 storage, payments, Google Fonts, any paid API, community posts or
comments, Apple Health or Hevy import, native app blocking, a named
tunnel, a custom domain, an offline write queue.
