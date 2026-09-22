# PROGRESS — confidence app backend

The single source of truth for where this build is. Re-read this after any
reset and continue from the last green phase. Spec: `../BACKEND-SPEC.md`.

Live Worker: https://confidence.etmarnadi.workers.dev
Health: https://confidence.etmarnadi.workers.dev/api/health
Status: https://confidence.etmarnadi.workers.dev/status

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
