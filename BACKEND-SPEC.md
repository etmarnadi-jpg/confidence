# Backend spec — our confidence app (free, local models, free hosting)

Written 21 September 2026 by Fable 5.1, alone. This is the ONLY thing being
built right now: the backend. No screens, no CSS, no front end. When the
backend passes its test suite, a separate front-end spec follows.

Companion files: SPEC.md (the whole product, for context only), RESEARCH.md
(the 47 features). Where they disagree with this file, this file wins.

Built by ONE Opus 5 session at high effort on the DGX Spark, one phase at a
time, stopping after each phase for Ethan's "next". No subagents.

---------------------------------------------------------------------------
## 0. Decisions (fixed)
- Free for everyone. No payments, no Stripe, no prices anywhere in the code.
- Hosting: Cloudflare FREE plan. One Worker (API), D1 (database), R2
  (photos), Cron Triggers. Account 369bac6cfd5d0c04f2f36548687986d8. Deploys
  to `<name>.workers.dev`. Free limits: 100k requests/day, 10 ms CPU per
  request average (fine for an API that mostly proxies), D1 5 GB, R2 10 GB.
- AI: local models on the Spark behind a free Cloudflare Tunnel.
  * Text: `gpt-oss-20b`, already running at 127.0.0.1:8082, key file
    ~/ethan/llm/secrets/llama-api-keys.txt. Do not use the 120b.
  * Vision: one small open vision model added in Phase 0 at 127.0.0.1:8083.
    First choice Qwen3-VL-8B-Instruct GGUF Q4_K_M + its mmproj. Second
    choice Gemma 4 vision GGUF. Third: Qwen2.5-VL-7B. Whatever llama.cpp on
    the Spark actually runs.
  * Never Google Gemini, never ElevenLabs, never any paid API.
- Voice-to-text happens in the browser later (front end). The backend only
  receives a transcript and returns feedback. No audio is stored.
- Photos are never stored unless the request says `save: true`.
- Age 18+ is a boolean the user asserts at sign-up; stored with timestamp.
- Invite-only sign-up switch, on by default.
- Per-user daily limits in `limits.json`: scans 10, chat messages 60,
  voice sessions 5, plan regenerations 1, recipes 5.

---------------------------------------------------------------------------
## 1. Stack, exactly
- Repo `~/ethan/critique-clone/app`. git init in Phase 0. One commit per
  phase: "Phase N: <name>" + "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>".
- Node `~/.local/bin/node` (v22). `npx wrangler` (v4). TypeScript strict.
- Framework: Hono on Workers. Validation: zod on every request body.
  DB: D1 via `env.DB.prepare`, migrations in `migrations/0001_*.sql` ...
  applied with `wrangler d1 migrations apply`. R2 via `env.PHOTOS`.
- Layout:
  ```
  app/
    wrangler.toml
    package.json
    limits.json            daily limits (editable by Ethan)
    admin.json             { "invite_only": true, "admin_emails": [...] }
    migrations/
    src/
      index.ts             Hono app, routes mounted, cron handler
      env.ts               typed Env
      lib/db.ts, lib/auth.ts, lib/session.ts, lib/email.ts,
      lib/llm.ts (model gateway), lib/limits.ts, lib/xp.ts,
      lib/push.ts, lib/r2.ts, lib/errors.ts, lib/ids.ts
      routes/auth.ts, users.ts, quiz.ts, programs.ts, plans.ts,
      tasks.ts, quests.ts, xp.ts, workouts.ts, focus.ts, breathing.ts,
      coach.ts, meals.ts, recipes.ts, friends.ts, challenges.ts,
      stats.ts, push.ts, admin.ts, health.ts, legal.ts
      prompts/             one .ts per model prompt, with JSON schema
      seed/tasks.json (120), exercises.json (200), programs.json (3),
           quests.json (30), badges.json (24), prompts.json (60 voice)
    test/
      api.test.ts          runs against a URL, prints "N checks passed"
    PROGRESS.md
    API.md                 generated list of every route (Phase 6)
  ```
- Secrets (`wrangler secret put`, values from `~/ethan/secrets/<name>`):
  `RESEND_API_KEY` (resend-api-key), `LLM_API_KEY` (copy of
  ~/ethan/llm/secrets/llama-api-keys.txt first line → ~/ethan/secrets/llm-api-key),
  `SESSION_SECRET` (generate 32 random bytes hex, save to
  ~/ethan/secrets/session-secret), `VAPID_PRIVATE_KEY` + `VAPID_PUBLIC_KEY`
  (generate in Phase 5, save to ~/ethan/secrets/vapid-*), `ADMIN_TOKEN`
  (generate, save to ~/ethan/secrets/admin-token). Cloudflare token is used
  as `CLOUDFLARE_API_TOKEN=$(cat ~/ethan/secrets/cloudflare-api-token)` for
  wrangler and cloudflared, never stored in the Worker.
- wrangler.toml vars: `LLM_BASE_URL` (the tunnel hostname), `APP_ORIGIN`,
  `FROM_EMAIL` ("Confidence <onboarding@resend.dev>" until a domain exists).
- Cron triggers: `0 12 * * 1` weekly plans; `0 * * * *` hourly
  notifications + counter rollover + expired session cleanup.

---------------------------------------------------------------------------
## 2. Conventions
- All routes under `/api`. JSON in, JSON out. `Content-Type: application/json`.
- Auth: cookie `sid` (HttpOnly, Secure, SameSite=Lax, 30 days). Also accept
  `Authorization: Bearer <session token>` for tests and the future app.
- IDs: `ulid()` strings. Times: ISO 8601 UTC strings. Dates: `YYYY-MM-DD`
  in the user's timezone (stored on profile, default `America/Los_Angeles`).
- Errors: `{ "error": { "code": "string_snake", "message": "plain words" } }`
  with status 400 (validation), 401 (no session), 403 (not allowed), 404,
  409 (conflict), 429 (limit, with `retry_after_seconds`), 503 (model
  offline, code `coach_offline`).
- Pagination: `?limit=50&cursor=<id>`; response `{ items, next_cursor }`.
- Every mutating route is idempotent where sensible (task completion twice
  = one completion). Every route is rate-limited per IP: auth routes 10/min,
  everything else 120/min, via a D1 `rate_limits` table (no paid KV needed).
- Logging: one structured `console.log` JSON line per request: route,
  status, ms, user id (no bodies, no photos, no keys).

---------------------------------------------------------------------------
## 3. Database (D1, SQLite). Every table, every column.

Common columns unless noted: `id TEXT PRIMARY KEY`, `created_at TEXT NOT NULL`,
`updated_at TEXT NOT NULL`. `user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
on every per-user table, with an index on `(user_id, created_at)`.

```
users            email TEXT UNIQUE NOT NULL, username TEXT UNIQUE, password_hash TEXT,
                 age_confirmed_at TEXT, invite_code_used TEXT, timezone TEXT DEFAULT 'America/Los_Angeles',
                 is_admin INTEGER DEFAULT 0, last_seen_at TEXT, deleted_at TEXT
sessions         user_id, token_hash TEXT UNIQUE, expires_at TEXT, ip TEXT, user_agent TEXT
magic_links      email TEXT, token_hash TEXT UNIQUE, expires_at TEXT, used_at TEXT, invite_code TEXT
rate_limits      key TEXT PRIMARY KEY, count INTEGER, window_start TEXT
profiles         user_id UNIQUE, name TEXT, avatar_key TEXT (R2), goals TEXT (JSON array of
                 'social'|'fitness'|'mindset'|'looks'), units TEXT ('metric'|'imperial'),
                 height_cm REAL, weight_kg REAL, notify_morning TEXT ('07:30'), notify_evening TEXT ('20:00'),
                 muted INTEGER DEFAULT 0, confidence_score INTEGER, current_program_id TEXT,
                 program_started_on TEXT, minutes_per_day INTEGER
quiz_answers     user_id, step INTEGER, question_key TEXT, answer TEXT (JSON), UNIQUE(user_id, question_key)
programs         (seeded) name TEXT, slug TEXT UNIQUE, days INTEGER (66), goal TEXT, description TEXT
program_days     program_id, day INTEGER, task_keys TEXT (JSON array of task_library keys), UNIQUE(program_id, day)
task_library     (seeded, 120) key TEXT UNIQUE, title, one_line, why, minutes INTEGER, slot TEXT
                 ('morning'|'afternoon'|'evening'), xp INTEGER, icon TEXT, goal TEXT, kind TEXT
                 ('do'|'journal'|'breathing'|'social'|'workout')
plans            user_id, week_start TEXT (Monday YYYY-MM-DD), source TEXT ('model'|'fallback'|'program'),
                 focus_label TEXT ('Social Confidence'), focus_pct INTEGER, note TEXT (user's "what happened"),
                 model_raw TEXT, UNIQUE(user_id, week_start)
plan_tasks       plan_id, user_id, date TEXT, slot TEXT, position INTEGER, title, one_line, why, minutes,
                 xp INTEGER, icon, kind, task_key TEXT (nullable), custom INTEGER DEFAULT 0,
                 recurrence TEXT ('none'|'daily'|'weekdays'|'weekly'), INDEX(user_id, date)
task_completions plan_task_id, user_id, date TEXT, status TEXT ('done'|'skipped'), completed_at TEXT,
                 UNIQUE(plan_task_id, date)
journal_entries  user_id, plan_task_id, date, body TEXT
xp_events        user_id, amount INTEGER, kind TEXT ('task'|'workout'|'focus'|'focus_break'|'scan'|'quest'|
                 'streak'|'challenge'|'badge'), ref_id TEXT, UNIQUE(user_id, kind, ref_id)
streaks          user_id UNIQUE, current INTEGER, longest INTEGER, last_active_date TEXT,
                 freeze_available_week TEXT, freezes_used INTEGER
badges           (seeded, 24) key UNIQUE, name, description, category ('fitness'|'social'|'appearance'),
                 rule TEXT (JSON: {"kind":"count","event":"workout","n":1})
user_badges      user_id, badge_key, earned_at, UNIQUE(user_id, badge_key)
quests           (seeded, 30) key UNIQUE, title, description, target INTEGER, metric TEXT
                 ('conversations'|'workouts'|'evening_reviews'|'focus_sessions'|'scans'|'tasks'|'breathing'),
                 xp INTEGER (150), goal TEXT
quest_progress   user_id, quest_key, week_start, progress INTEGER, completed_at TEXT, removed INTEGER DEFAULT 0,
                 custom_title TEXT, UNIQUE(user_id, quest_key, week_start)
exercises        (seeded, 200) key UNIQUE, name, muscle_group, secondary_muscles TEXT (JSON), equipment
                 ('barbell'|'dumbbell'|'machine'|'cable'|'bodyweight'|'kettlebell'|'band'), kind ('reps'|'time'|'distance'),
                 bodyweight INTEGER (0/1)
routines         user_id, name, notes, last_used_at
routine_exercises routine_id, user_id, exercise_key, position, target_sets, target_reps, target_weight_kg,
                 rest_seconds INTEGER DEFAULT 90
workouts         user_id, routine_id (nullable), started_at, ended_at, notes, total_volume_kg REAL, total_sets INTEGER
workout_sets     workout_id, user_id, exercise_key, set_number, reps INTEGER, weight_kg REAL (0 for bodyweight),
                 seconds INTEGER, is_pr INTEGER DEFAULT 0
bodyweight_log   user_id, date, weight_kg REAL, UNIQUE(user_id, date)
progress_photos  user_id, r2_key, kind ('physique'|'posture'|'outfit'), taken_on, note, scan_id (nullable)
focus_sessions   user_id, length_min INTEGER (25|50|90), started_at, ended_at, visible_pct INTEGER,
                 status ('running'|'done'|'failed'|'broken'), xp_awarded INTEGER, exercises_done INTEGER
focus_breaks     focus_session_id, user_id, kind ('pushups'|'breathing'), reps INTEGER, seconds INTEGER,
                 started_at, ended_at, xp_awarded
focus_settings   user_id UNIQUE, daily_goal INTEGER DEFAULT 6, default_length INTEGER DEFAULT 25
breathing_sessions user_id, pattern ('box'|'478'|'coherence'), minutes INTEGER, started_at, ended_at, plan_task_id
scans            user_id, kind ('physique'|'food'|'posture'|'outfit'), input_text TEXT, result TEXT (JSON),
                 model TEXT, ms INTEGER, saved INTEGER DEFAULT 0, photo_keys TEXT (JSON, only if saved),
                 summary TEXT (one line for the coach memory), deleted_at
meals            user_id, date, scan_id (nullable), name, calories, protein_g, carbs_g, fat_g, items TEXT (JSON),
                 logged_at
recipes          user_id, ingredients TEXT, goal TEXT, result TEXT (JSON), saved INTEGER DEFAULT 0
coach_threads    user_id, title, last_message_at
coach_messages   thread_id, user_id, role ('user'|'assistant'), content TEXT, tokens INTEGER
voice_sessions   user_id, prompt_key, prompt_text, transcript TEXT, duration_s INTEGER, result TEXT (JSON), model
voice_prompts    (seeded, 60) key UNIQUE, text, seconds INTEGER (30|45|60), category
friendships      user_id, friend_id, status ('pending'|'accepted'|'blocked'), requested_by,
                 UNIQUE(user_id, friend_id)
invite_codes     code TEXT UNIQUE, owner_user_id (nullable = Ethan-made), uses INTEGER, max_uses INTEGER,
                 expires_at, disabled INTEGER DEFAULT 0
challenges       creator_id, opponent_id, quest_key, week_start, status ('pending'|'active'|'done'|'declined'),
                 creator_progress, opponent_progress, winner_id, xp_awarded INTEGER
usage_counters   user_id, date, metric ('scan'|'chat'|'voice'|'plan_regen'|'recipe'), count INTEGER,
                 UNIQUE(user_id, date, metric)
push_subscriptions user_id, endpoint TEXT UNIQUE, p256dh, auth, user_agent, failed_count INTEGER DEFAULT 0
notifications    user_id, kind ('morning'|'evening'|'streak_risk'|'plan_ready'|'challenge'|'friend'),
                 scheduled_for, sent_at, channel ('push'|'email'), error TEXT
confidence_history user_id, week_start, score INTEGER, social INTEGER, fitness INTEGER, mindset INTEGER,
                 completion_pct INTEGER, UNIQUE(user_id, week_start)
deletions        user_id_hash TEXT, email_hash TEXT, requested_at, completed_at, rows_deleted INTEGER, r2_deleted INTEGER
model_calls      user_id (nullable), kind, model, ms, ok INTEGER, error TEXT, prompt_tokens, completion_tokens
```

---------------------------------------------------------------------------
## 4. API. Every route. Bodies are zod-validated; shapes below are exact.

### 4.1 Health and legal (no auth)
- `GET /api/health` → `{ ok, version, db: "ok", r2: "ok", text_model: "online"|"offline", vision_model: "online"|"offline", invite_only }`.
  Pings both models with a 3 s timeout, cached 30 s.
- `GET /api/legal/terms`, `GET /api/legal/privacy` → `{ title, updated, markdown }`.
- `GET /status` → plain text: last test run line from PROGRESS.md ("Phase 3: 71 checks passed").

### 4.2 Auth
- `POST /api/auth/magic-link` `{ email, invite_code? }` → 200 `{ sent: true }` always
  (never reveals whether the email exists). If invite_only and no valid code and email
  not already a user → 403 `invite_required`. Sends Resend email with
  `${APP_ORIGIN}/api/auth/verify?token=...`, 15 min expiry, single use.
- `GET /api/auth/verify?token=` → creates user if new (with `age_confirmed_at` = null),
  creates session, sets cookie, redirects to `${APP_ORIGIN}/?signed_in=1`
  (or returns `{ session_token, user }` when `Accept: application/json`).
- `POST /api/auth/password` `{ password }` (auth) → sets password (argon2id via
  `@noble/hashes` scrypt if argon2 unavailable on Workers).
- `POST /api/auth/login` `{ email, password }` → session.
- `POST /api/auth/logout` → clears this session. `POST /api/auth/logout-all`.
- `GET /api/auth/me` → `{ user: { id, email, username, age_confirmed, is_admin, created_at }, profile }`.
- `POST /api/auth/confirm-age` `{ confirmed: true }` → sets `age_confirmed_at`. Every
  route below except profile/delete returns 403 `age_required` until this is set.

### 4.3 Users and profile
- `GET /api/profile`, `PATCH /api/profile` `{ name?, username?, goals?, units?, height_cm?,
  weight_kg?, timezone?, notify_morning?, notify_evening?, muted?, minutes_per_day? }`.
- `PUT /api/profile/avatar` (multipart or base64 ≤ 2 MB) → R2 `avatars/<user>/<ulid>.jpg`.
- `GET /api/export` → JSON of every row the user owns (all tables), streamed.
- `DELETE /api/account` `{ confirm: "DELETE" }` → deletes every row (cascade), every R2
  object under `*/<user>/`, sessions; writes `deletions`; sends confirmation email; 200.

### 4.4 Quiz and onboarding
- `GET /api/quiz` → the 20 steps `{ steps: [{ step, key, type, question, options?, required }] }`
  from a static file. Keys: age_18, goals, confidence_now, scary_situations, gym_days,
  sleep_hours, phone_hours, distraction, height_weight, style_confidence, posture,
  speaking_confidence, chronotype, minutes_per_day, confident_you_text, program.
- `PUT /api/quiz/answers` `{ answers: { [key]: any } }` (partial ok, upserts).
- `POST /api/quiz/complete` → computes `confidence_score` (§6.1), sets profile goals,
  program, minutes; writes `confidence_history`; generates the first plan (§4.6);
  returns `{ confidence_score, average: 62, bars: { social, fitness, mindset }, plan_id }`.

### 4.5 Programs
- `GET /api/programs` → the 3 seeded programs. `POST /api/programs/:slug/start` → sets
  profile program + started_on = today. `GET /api/programs/current` → `{ program, day, days, pct }`.

### 4.6 Plans and tasks
- `GET /api/plan/today` → `{ date, focus_label, focus_pct, completion_pct, week: [{ date, done_pct }×7],
  slots: { morning: [task], afternoon: [...], evening: [...] }, program: {...}, rank: {...}, streak }`.
  task = `{ id, title, one_line, why, minutes, xp, icon, kind, position, status: 'todo'|'done'|'skipped', journal? }`.
- `GET /api/plan/week?week_start=` → 7 days of tasks.
- `POST /api/plan/generate` `{ note? }` → regenerates this week (limit `plan_regen` 1/day);
  see §5.2. Returns the plan. 429 if over limit; 503 `coach_offline` if model down AND
  no fallback requested; with `{ fallback: true }` uses the program/library fallback.
- `POST /api/tasks` `{ title, one_line?, why?, minutes, slot, xp (10–50), date, recurrence }` → custom task
  (expanded into plan_tasks for the recurrence within this week; future weeks on generation).
- `PATCH /api/tasks/:id` `{ title?, one_line?, minutes?, slot?, xp?, position? }`.
- `DELETE /api/tasks/:id`.
- `PUT /api/tasks/reorder` `{ date, slot, ids: [...] }` → positions rewritten.
- `POST /api/tasks/:id/complete` `{ date?, journal? }` → completion row, xp_event
  (`task`, ref=completion id), streak update, quest progress (metric by kind), badge check;
  returns `{ xp_awarded, xp_total, rank, streak, quests_advanced: [...], badges_earned: [...], level_up: bool }`.
- `POST /api/tasks/:id/uncomplete`, `POST /api/tasks/:id/skip`.
- `GET /api/journal?from=&to=` → entries.

### 4.7 XP, rank, streaks, badges
- `GET /api/xp` → `{ total, level, rank_name, motto, next_rank, xp_to_next, pct, ranks: [10] }`.
- `GET /api/xp/events?limit=` → history.
- `GET /api/streak` → `{ current, longest, last_active_date, freeze_available }`.
- `POST /api/streak/freeze` → uses this week's freeze for yesterday if missed; 409 if none.
- `GET /api/badges` → all 24 with `earned_at` or null.

### 4.8 Quests
- `GET /api/quests` → this week's `{ items: [{ key, title, target, progress, xp, completed_at, custom }] }`.
- `POST /api/quests` `{ quest_key }` or `{ custom_title, metric, target }` (max 6 active).
- `DELETE /api/quests/:key` (this week). Progress advances automatically from events (§6.3).

### 4.9 Workout
- `GET /api/exercises?q=&muscle=&equipment=` → seeded list.
- `GET/POST /api/routines`, `GET/PATCH/DELETE /api/routines/:id`,
  body `{ name, notes?, exercises: [{ exercise_key, target_sets, target_reps, target_weight_kg?, rest_seconds? }] }`.
- `POST /api/workouts` `{ routine_id? }` → starts. `POST /api/workouts/:id/sets`
  `{ exercise_key, set_number, reps, weight_kg?, seconds? }` (upsert). `DELETE /api/workouts/:id/sets/:setId`.
  `POST /api/workouts/:id/finish` `{ notes? }` → totals, PR flags, xp_event `workout` 40,
  quest `workouts`, badges; returns summary. `DELETE /api/workouts/:id`.
- `GET /api/workouts?limit=` (history), `GET /api/workouts/:id`,
  `GET /api/workouts/calendar?month=YYYY-MM`, `GET /api/workouts/stats` →
  `{ weekly_volume: [12 weeks], by_muscle: {...}, bests: [{ exercise_key, weight_kg, reps }] }`.
- `GET/POST /api/bodyweight` `{ date, weight_kg }`.
- `POST /api/progress-photos` (base64 ≤ 4 MB, `{ kind, taken_on, note?, image }`) → R2
  `photos/<user>/<ulid>.jpg`; `GET /api/progress-photos?kind=` (signed URLs, 1 h);
  `DELETE /api/progress-photos/:id`.

### 4.10 Focus and breathing
- `GET/PATCH /api/focus/settings` `{ daily_goal, default_length }`.
- `GET /api/focus/journey` → `{ today_exercises, goal, total_exercises, streak_days, encouragement, last_exercise_at }`.
- `POST /api/focus/sessions` `{ length_min }` → running session (one at a time; 409 otherwise).
- `POST /api/focus/sessions/:id/heartbeat` `{ visible: bool }` every 30 s → accumulates visible time.
- `POST /api/focus/sessions/:id/finish` → status done if visible ≥ 90 % and elapsed ≥ length − 60 s,
  xp 30; else failed, xp 0.  `POST /api/focus/sessions/:id/abandon`.
- `POST /api/focus/sessions/:id/breaks` `{ kind: 'pushups'|'breathing', reps?, seconds? }` →
  break row, xp 10, exercises_done+1, session status `broken` (ended early with XP, then a
  15-minute break window returned as `break_until`).
- `POST /api/breathing/sessions` `{ pattern, minutes, plan_task_id? }` → row; if plan_task_id,
  completes that task; counts as a focus exercise; xp via task or 10.

### 4.11 Coach (all count against limits; all 503 `coach_offline` if the model is down)
- `POST /api/coach/scan/physique` `{ front: base64, side?: base64, save?: bool }` →
  `{ scan_id, result: { overall: 1–10, body_fat_range: "15–18%", strengths: [3], priorities: [3],
  four_week_focus: string, disclaimer } }`.
- `POST /api/coach/scan/food` `{ image?: base64, text?: string, save?: bool }` →
  `{ scan_id, result: { items: [{ name, grams, calories }], calories, protein_g, carbs_g, fat_g,
  confidence: 'low'|'medium'|'high', tip } }`.  `POST /api/meals` `{ scan_id? | name, calories, protein_g, carbs_g, fat_g, date }`,
  `GET /api/meals?date=` → `{ items, totals }`, `DELETE /api/meals/:id`.
- `POST /api/coach/scan/posture` `{ side: base64, save?: bool }` →
  `{ scan_id, result: { issues: [{ name, severity: 'mild'|'moderate'|'marked', likely_causes: [] }],
  exercises: [{ name, reps_or_time, how }×3], daily_habit } }`.
- `POST /api/coach/scan/outfit` `{ image: base64, occasion: string, save?: bool }` →
  `{ scan_id, result: { score: /10, fit: { score, note }, colour: {...}, proportion: {...}, footwear: {...},
  changes: [3], keep: string } }`.
- `GET /api/coach/scans?kind=&limit=` (saved + last 30 days), `GET /api/coach/scans/:id`,
  `DELETE /api/coach/scans/:id` (also deletes its R2 photos), `POST /api/coach/scans/:id/save`.
- `GET /api/coach/voice/prompt` → random `{ key, text, seconds }`.
  `POST /api/coach/voice` `{ prompt_key, transcript, duration_s }` →
  `{ session_id, result: { clarity: 1–10, pace_wpm, filler_count, fillers: [], confidence: 1–10,
  fixes: [3], better_version } }`. `GET /api/coach/voice?limit=`.
- `POST /api/coach/threads` → thread. `GET /api/coach/threads`, `GET /api/coach/threads/:id/messages`.
  `POST /api/coach/threads/:id/messages` `{ content }` → SSE stream of the assistant reply
  (`text/event-stream`, events `delta` and `done`), stored when done. System prompt = §5.4.
  `GET /api/coach/suggestions` → 6 chips from goals.
- `POST /api/coach/recipes` `{ ingredients: string, goal: 'cut'|'bulk'|'maintain', image?: base64 }` →
  `{ recipe_id, result: { recipes: [{ name, minutes, ingredients: [], steps: [], calories, protein_g, carbs_g, fat_g }×3] } }`.
  `POST /api/coach/recipes/:id/save`, `GET /api/coach/recipes?saved=1`.
- `GET /api/usage` → today's counters vs limits.

### 4.12 Friends, invites, leaderboard, challenges
- `GET /api/invite` → my code + link. `POST /api/invite/redeem` `{ code }` (also accepted at magic-link).
- `POST /api/friends/request` `{ username | code }`, `POST /api/friends/:id/accept`,
  `POST /api/friends/:id/decline`, `DELETE /api/friends/:id`, `POST /api/friends/:id/block`,
  `GET /api/friends` → `{ friends: [{ id, username, rank_name, xp_week }], pending_in, pending_out }`.
- `GET /api/leaderboard/friends?week_start=` → me + friends by week XP.
- `GET /api/leaderboard/global` → top 100 all-time XP, `{ username, rank_name, xp }` only.
- `POST /api/challenges` `{ opponent_id, quest_key }` → pending; `POST /api/challenges/:id/accept|decline`;
  `GET /api/challenges` → active + history; hourly cron settles finished weeks: winner xp 100, ties none.

### 4.13 Stats
- `GET /api/stats/overview` → `{ confidence: [{ week_start, score }], completion_pct: [12 weeks],
  xp_per_week: [12], workouts_per_week: [12], calories_per_day: [30], scans: [...] }`.

### 4.14 Push and notifications
- `GET /api/push/vapid-public-key`. `POST /api/push/subscribe` `{ endpoint, keys: { p256dh, auth } }`,
  `DELETE /api/push/subscribe` `{ endpoint }`. `POST /api/push/test` → sends one.
- Hourly cron: for every user whose local time matches notify_morning/evening within the hour,
  send `morning` ("Your plan is ready: 5 tasks") / `evening` ("Evening review: 2 left");
  at 20:00 local if no task done today → `streak_risk`; Monday after generation → `plan_ready`.
  Push via Web Push (VAPID, `web-push`-compatible implementation for Workers); if no
  subscription or 3 failures → email via Resend. Every send logged in `notifications`.

### 4.15 Admin (`Authorization: Bearer <ADMIN_TOKEN>` or is_admin session)
- `GET /api/admin/overview` → `{ users, signups_7d, active_today, scans_today, chat_today,
  model_calls_24h: { ok, failed, p50_ms }, text_model, vision_model, invite_only }`.
- `PATCH /api/admin/settings` `{ invite_only?: bool }` (stored in D1 `settings` table, overrides admin.json).
- `POST /api/admin/invites` `{ max_uses, expires_at? }` → code. `GET /api/admin/invites`.
- `GET /api/admin/limits`, `PUT /api/admin/limits` (writes to `settings`, overrides limits.json).
- `GET /api/admin/users?q=` (id, email, username, created, last_seen, xp). `POST /api/admin/users/:id/admin`.

---------------------------------------------------------------------------
## 5. Model gateway (`src/lib/llm.ts`) and prompts

### 5.1 Gateway
- `callText({ system, messages, json_schema?, max_tokens, stream? })` → POST
  `${LLM_BASE_URL}/text/v1/chat/completions` with `model: "gpt-oss-20b"`,
  `Authorization: Bearer ${LLM_API_KEY}`, `response_format: { type: "json_schema", json_schema }`
  when a schema is given (llama-server supports it), `temperature 0.4`, `reasoning_effort: "low"`.
- `callVision({ system, text, images: [base64], json_schema })` → same at `/vision/...`,
  images as `image_url` data URLs, max 1024 px, JPEG q80 (server re-encodes if larger).
- Tunnel: `cloudflared` on the Spark maps `text.<tunnel>` → 127.0.0.1:8082 and
  `vision.<tunnel>` → 127.0.0.1:8083. `LLM_BASE_URL` scheme: the Worker picks host by kind.
- Timeout 60 s, one retry on network error or invalid JSON (with "Return only valid JSON"
  appended), then 503 `coach_offline`. Every call logged in `model_calls`.
- JSON safety: parse → zod schema per prompt → on failure retry once → on second failure
  503 `coach_bad_output`. Never return unvalidated model text to the client except chat.
- Moderation pre-check for every image: `callVision` with the tiny classifier prompt returning
  `{ "category": "person"|"food"|"outfit"|"ingredients"|"other", "unsafe": bool }`.
  Refuse (400 `wrong_photo`) if category does not match the scan; refuse (400 `unsafe_photo`)
  if unsafe. Cached by image SHA-256 for 1 h.
- Concurrency guard: at most 4 in-flight vision calls and 8 text calls per Worker
  instance (a D1 `inflight` counter with 90 s expiry); over → 429 `busy`, retry_after 10.

### 5.2 Weekly plan prompt (text model)
Inputs: goals, quiz answers, minutes_per_day, program day tasks for the 7 days, last week's
completion % and skipped titles, the user's note, the task library (keys + titles only,
grouped by goal). Output schema: `{ focus_label, focus_pct, days: [{ date, slots: { morning:
[{ task_key | title+one_line+why+minutes+xp+icon+kind }], afternoon, evening } }×7] }`.
Rules in the prompt: 3–6 tasks a day within minutes_per_day; prefer library keys; at most 2
new titles a day; every day has one evening review; keep custom recurring tasks. Fallback
(model offline or invalid twice): program_days for this week merged with recurring customs.

### 5.3 Scan prompts (vision model)
One file each with system text, the exact JSON schema, and 3 few-shot example outputs.
Physique: never a single body-fat number, always a range; no medical claims. Food: grams per
item, confidence based on visibility. Posture: only what is visible from the side. Outfit:
the occasion changes the scoring. All: `disclaimer: "AI guess, not medical advice."`

### 5.4 Coach chat system prompt (text model)
"You are the user's confidence coach..." + profile (name, goals, program, day), this week's
focus and completion %, today's tasks, streak, rank, last 10 scan summaries (one line each),
last 5 workout summaries. Max 40 prior messages in context (older summarised into the
thread title/notes). Plain, short answers, no medical claims, no diet below 1,200 kcal.

### 5.5 Voice and recipes prompts (text model)
Voice: given prompt, transcript, duration → compute pace_wpm in code (words/duration), filler
count in code (um, uh, like, you know, so, basically...) and pass both to the model for the
rest of the schema. Recipes: 3 recipes with macros, within the goal.

---------------------------------------------------------------------------
## 6. Rules and formulas (in `src/lib/xp.ts` and `src/lib/score.ts`, unit-tested)

### 6.1 Confidence score (0–100)
`score = round(0.35*social + 0.35*fitness + 0.30*mindset)` where each bar 0–100 comes from
the quiz: social = f(confidence_now, scary_situations count, speaking_confidence);
fitness = f(gym_days, sleep_hours, posture); mindset = f(phone_hours, distraction,
chronotype, minutes_per_day). Exact weights in the file with a comment. Weekly recompute:
`score_week = 0.7*score_prev + 0.3*(completion_pct)` per bar using that goal's tasks.

### 6.2 XP and ranks
Ranks: Rookie 0, Bronze 500, Silver 1,500, Gold 3,000, Pro 5,000, Elite 8,000, Prime 12,000,
Titan 15,000, Legendary 25,000, Mythic 52,000. XP: task = its xp (10–50), workout 40,
focus session 30, focus break 10, scan 15 (first 3 a day only), quest 150, streak day 20
(awarded by the hourly cron at local midnight for yesterday), challenge win 100, badge 50.
XP is never removed; uncomplete leaves the event but marks the completion removed
(idempotent unique key stops double awards).

### 6.3 Streaks and quests
A day counts with ≥ 1 task done (local date). Missed day → current = 0 unless a freeze is
applied (1 per ISO week). Quest metrics map: conversations = tasks with kind 'social' done;
workouts = workouts finished; evening_reviews = tasks titled/keyed evening_review done;
focus_sessions = done or broken sessions; scans = scans; tasks = any task done;
breathing = breathing sessions.

### 6.4 Badges
Rules evaluated after every event: count-based (`{"kind":"count","event":"workout","n":1}`),
streak-based (`{"kind":"streak","n":7}`), score-based (`{"kind":"scan_score","scan":"outfit","min":8}`).
All 24 defined in seed/badges.json.

---------------------------------------------------------------------------
## 7. Tests (`test/api.test.ts`, run with `npm test -- --url https://<worker>.workers.dev`)
- Uses a `TEST_MAGIC_BYPASS` secret: when set, `POST /api/auth/magic-link` with
  `x-test-bypass` header returns the verify link in the body instead of emailing. Only the
  test Worker env has it; never on the live one.
- Creates two users, walks every route in §4 in order, asserts status codes and shapes,
  cleans up by deleting both accounts. Model routes run against the real Spark; if
  `/api/health` says a model is offline the test marks those checks "skipped (offline)"
  and fails the run.
- Prints `Phase N: <passed> checks passed, <failed> failed, <skipped> skipped` and writes
  that line to PROGRESS.md. `/status` shows it.
- Unit tests for §6 formulas run locally with `node --test`.

---------------------------------------------------------------------------
## 8. Phases (backend only; one builder session; stop after each for Ethan's "next")

Phase 0 — Infrastructure (2–3 h)
  git init; wrangler.toml; D1 database `confidence` + R2 bucket `confidence-photos` on the
  free plan; secrets set; empty Hono Worker with `/api/health` deployed. On the Spark:
  download the vision model + mmproj to ~/ethan/llm/models/<name>/, third llama-server
  unit in ~/ethan/units (port 8083, `--parallel 2`, same key file, `--mmproj`), enabled and
  running; `cloudflared` installed to ~/ethan/bin, tunnel created under the account, two
  hostnames, run as a user unit. Prove the vision model with one curl that sends a JPEG
  and gets a description. Never touch the 120b/20b units.
  Check (Ethan opens in a browser): `https://<worker>.workers.dev/api/health` shows
  text_model online and vision_model online.

Phase 1 — Auth, users, profile, export, delete (3 h)
  §4.2, §4.3, rate limits, request logging, test harness with the bypass.
  Check: `/status` says "Phase 1: N checks passed, 0 failed".

Phase 2 — Quiz, programs, plans, tasks, XP, ranks, streaks, badges, quests, crons (5–6 h)
  §4.4–4.8, §5.1 text gateway, §5.2 plan prompt + fallback, §6, seed files, weekly cron.
  Check: `/status` says "Phase 2: N checks passed, 0 failed" and Ethan sees in the test
  output a plan with 7 days generated by the Spark.

Phase 3 — Coach (5–6 h)
  §4.11, §5.1 vision, §5.3–5.5, moderation, limits, concurrency guard, SSE chat.
  Tune each scan prompt on 5 sample photos (builder finds royalty-free samples or draws
  synthetic ones; never Ethan's) until the JSON validates 5/5.
  Check: `/status` "Phase 3: ...", and the test output shows one result JSON per scan kind.

Phase 4 — Workout, focus, breathing, stats (4 h)
  §4.9, §4.10, §4.13. Check: `/status` "Phase 4: ...".

Phase 5 — Friends, invites, challenges, push, admin (3–4 h)
  §4.12, §4.14, §4.15, hourly cron. Check: `/status` "Phase 5: ..." and Ethan receives one
  test email from the notifications path.

Phase 6 — Hardening and handoff (2 h)
  Full suite green three runs in a row; `API.md` generated from the routes with example
  bodies; `PROGRESS.md` final; `README.md` with the five commands (deploy, migrate, test,
  logs, seed). Check: Ethan opens `/status` and it says "Phase 6: all checks passed".

Total: 24–29 session hours. About 4 building days. Then the front-end spec.

---------------------------------------------------------------------------
## 9. Rules for the builder session
- One session. No subagents. Backend only: no HTML beyond `/status` plain text.
- Read this file fully, then SPEC.md and RESEARCH.md for context, then PROGRESS.md.
- Keep PROGRESS.md current: every route done, how it was verified. Re-read after any reset.
- Never spend money. Free plan only. If anything asks for a card, stop and tell Ethan.
- Never print a key. Never store a photo unless `save: true`. Never write the Mac user's
  name anywhere. Never touch the 120b/20b units or anything outside ~/ethan.
- Every model call: timeout, retry, validation, logged. Every route: zod, auth, rate limit.
- Commit at the end of each phase. Stop. Report in plain words: what works (seen), what
  Ethan should open, what is broken. Wait for "next".
