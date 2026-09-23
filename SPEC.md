# Our confidence app — build spec (our version of Critique AI)

Version 3, written 21 September 2026 (free, local models, free hosting) by Fable 5.1, alone. Replaces the
20 September spec (archive/). Built by ONE Opus 5 builder session on the DGX
Spark, one phase at a time, Ethan checks each phase on his phone before the
next. No subagents.

Read RESEARCH.md and look/ (two screenshots) before anything else. The two
screenshots are the look. Copy them; do not invent a look.

Working name: "the app". Ethan picks the real name and domain. Until then the
title everywhere is "Confidence" and the site is on workers.dev.

## 0. Decisions already made
- Website, not an app store app. Installable to the iPhone home screen (PWA):
  full-screen icon, push notifications.
- Hosting: Cloudflare FREE plan. Workers (site + API), D1 (database), R2
  (photos), Cron Triggers. Free limits: 100,000 requests/day, D1 5 GB, R2
  10 GB. On workers.dev until Ethan buys a domain. Ethan's existing
  Cloudflare account (the one the Aivorlabs site is on). $0.
- AI: LOCAL models on the DGX Spark, served by llama.cpp, reached from the
  Worker through a free Cloudflare Tunnel (`cloudflared`). No paid API.
  * Text (weekly plan, coach chat, voice feedback, recipes, moderation):
    `gpt-oss-20b`, already running on the Spark at 127.0.0.1:8082 with an
    API key file at ~/ethan/llm/secrets/llama-api-keys.txt. Use 20b, not
    120b, so the app never slows the other Spark work.
  * Vision (physique, food, posture, outfit scans): the Spark has no vision
    model today. Phase 0 downloads one small open vision model with its
    mmproj file (Qwen3-VL-8B-Instruct GGUF Q4, about 6 GB, or Gemma 4 if
    llama.cpp on the Spark supports it) into ~/ethan/llm/models and runs a
    third llama-server on 127.0.0.1:8083, same key file, `--parallel 2`.
    RAM check first: the Spark has ~29 GB free with 120b loaded.
  * Never Google Gemini. Never ElevenLabs. Never a paid API key.
  * Honest note for every scan: local models guess more than Claude would.
- Voice: microphone in the browser. Transcription: the browser's built-in
  speech recognition first (free). Cartesia STT only if Ethan later says so.
- Payments: NONE. The app is free. No Stripe, no paywall, no trial.
- Email (magic links): Resend free tier (3,000/month). $0.
- Photos are NOT kept after a scan unless the user ticks "save to my
  progress". Saved photos live in R2, private, one folder per user, deletable.
- Age gate: 18+ checkbox at sign-up.
- Everything is free for everyone. Per-person daily limits so one Spark can
  serve many people: 10 scans, 60 coach messages, 5 voice sessions, 1 plan
  regeneration. Over the limit = "come back tomorrow" card. Ethan can change
  the numbers in one config file.
- Invite-only switch: a single setting that requires an invite code to sign
  up, on by default, so Ethan controls how many people the Spark serves.
- No community posts or comments in v1 (their moderation was the complaint).

## 1. Stack, exactly
- Repo: `~/ethan/critique-clone/app` on the Spark. git init in Phase 1, one
  commit per phase, message "Phase N: <name>" plus the attribution line.
- One `wrangler` project. One Worker serves the API (`/api/*`) and the static
  front end (Workers Static Assets). Cron trigger Monday 12:00 UTC for plans.
- Front end: Vite + TypeScript + Preact, one `tokens.css` (§2), no UI
  library, no Tailwind. Icons: Lucide inline SVG. Charts: hand-drawn SVG.
- API: Hono on Workers. Auth: HttpOnly Secure session cookie, email magic
  link, optional password. Sessions in D1.
- D1 tables: users, sessions, profiles, quiz_answers, programs, plans,
  plan_tasks, task_completions, journal_entries, xp_events, badges,
  user_badges, quests, quest_progress, routines, routine_exercises,
  exercises, workouts, workout_sets, bodyweight_log, meals, scans,
  recipes, coach_messages, voice_sessions, focus_sessions,
  breathing_sessions, friendships, invites, challenges, usage_counters, invite_codes, push_subscriptions, deletions.
- Secrets via `wrangler secret put`, read from `~/ethan/secrets/<name>`:
  cloudflare-api-token (for wrangler and the tunnel), resend-api-key,
  llm-api-key (copy of the key in ~/ethan/llm/secrets/llama-api-keys.txt),
  session-secret (generate in Phase 1 and save to the same folder).
  If a file is missing when a phase needs it: stop, tell Ethan the exact
  file name, do nothing else.
- Tunnel: `cloudflared tunnel` as a systemd user service in ~/ethan/units,
  exposing 8082 and 8083 on one private hostname under Ethan's Cloudflare
  account, protected by the API key header. The Worker calls the models
  through the tunnel with the OpenAI-style `/v1/chat/completions` that
  llama-server serves. Streaming for chat. JSON mode (`response_format`)
  for every scan so the UI gets typed data. Photos as base64 image parts,
  resized client-side to max 1024px. Every call: 60 s timeout, one retry,
  friendly failure card, and a "the coach is offline" card if the tunnel is
  down (the rest of the app keeps working). Every scan first runs a cheap
  moderation prompt on the vision model: "is this a person / food / outfit /
  ingredients?" and refuses otherwise.
- Node on the Spark: `~/.local/bin/node` (v22). Use `npx wrangler`.

## 2. Design tokens (fixed, in tokens.css, never changed)
- Background `#000000`. Card `#161616`. Card border `#242424`. Raised `#1F1F1F`.
- Text `#FFFFFF`. Muted `#9A9A9A`. Faint `#5C5C5C`.
- Green `#4ADE80` (done, progress, one word per headline).
- XP yellow `#F5C542`. Blue `#3B82F6`. Orange `#F97316`. Red `#EF4444`.
- Blue tile background `#1E3A5F`, orange tile background `#4A2A12`.
- Fonts from Google Fonts: "Inter" 400/600/800 for everything in the app;
  "Barlow Condensed" 800 for marketing and onboarding headlines only.
  App headlines: Inter 800, -0.02em. Body 400 at 15px. Labels 600 at 12px
  uppercase, 0.08em, muted.
- Radius: cards 16px, buttons 12px, chips 999px. Card padding 16px. Page
  gutter 16px. Gap between cards 12px. Section gap 28px.
- Ring: 88px, 8px stroke, green on `#242424`. Day circles 36px, green when
  done, `#242424` when not, white ring on today.
- Tab bar: fixed bottom, five items, 22px icon + 10px label, active white,
  inactive muted, iPhone safe-area padding.
- Motion: 160 ms ease-out; ring and XP bar animate on load.
- Dark only. The only gradient: green-to-blue star field on onboarding
  and marketing pages (copy the screenshots).
- Mobile first at 390px; desktop centres a 430px column on black.
- Sounds: two short tones generated with the Web Audio API (task done,
  level up). No audio files. Mute switch in settings.

## 3. Screens and features

### 3.1 Marketing page (`/`)
- Headline "Your Custom / Confidence / Roadmap" style, phone mock, the eight
  toolkit cards from their site (Nutrition Scanner, Outfit Rating, Physique
  Scan, Posture Analysis, Workout System, Breathing, Rankings, Progress),
  "Start free" button. Star field background.

### 3.2 Onboarding quiz (before account)
- 20 steps, one question per screen, big tap targets, progress bar on top.
  Age 18+ confirm; goals (Social / Fitness / Mindset / Looks, multi-pick);
  confidence today 1–10; situations that scare you; gym days per week; sleep
  hours; phone hours per day; biggest distraction; height/weight (optional);
  style confidence 1–10; posture complaints; speaking confidence 1–10;
  morning person or night; minutes per day you can give; what "confident
  you" looks like (text); pick a starter program.
- Ends on "Your confidence score": score vs "average 62", three bars
  (Social, Fitness, Mindset). Then sign-up (email magic link), then the
  straight into the app. No paywall screen. If invite-only is on, the
  invite code is asked before the quiz.

### 3.3 Account
- Magic link sign-in, optional password, log out everywhere.
- Profile: name, username, avatar, goals, units, notification times, mute.
- Delete my account: rows and R2 folder in one request, then a
  confirmation email. Export my data: JSON download.

### 3.4 Home — Today's Plan
- Header "Today's Plan", date, three icon buttons: Stats, Rank ladder, Settings.
- Program chip: name, day X/Y, %. Three starter programs of 66 days:
  Foundation Fitness, Social Starter, Mindset Reset.
- Ring card: today's % ring beside rank card (rank, XP total, Week N).
  Seven day circles for the current week.
- "Today's Focus" line: e.g. Social Confidence 85%.
- Tasks grouped Morning / Afternoon / Evening. Row: checkbox, title,
  one-line, time and minutes, icon, chevron. Task sheet: why it matters,
  how long, XP, mark done, skip, journal text field for journal tasks.
- Task library: 120 tasks across Social, Fitness, Mindset, Looks, seeded
  in a JSON file (title, one-line, why, minutes, slot, XP, icon, goal).
- Custom tasks: title, slot, recurrence, XP 10–50. Drag to reorder. Edit
  XP on any task.
- Weekly plan: generated every Monday by the cron from goals, quiz, last
  week's completion, and the user's "what happened this week" note. User
  can regenerate once a day. First plan generated at the end of onboarding.
- Weekly quests: three per week (e.g. "Start 3 conversations",
  "4 workouts", "7 evening reviews"), progress bar, XP bonus. Add or delete.

### 3.5 Rank ladder, XP, badges
- Levels 1–10: Rookie, Bronze, Silver, Gold, Pro, Elite, Prime, Titan,
  Legendary, Mythic. Thresholds: 0, 500, 1,500, 3,000, 5,000, 8,000,
  12,000, 15,000, 25,000, 52,000. One-line motto each (copy the style
  "One-year consistency", "Habits daily").
- Ten SVG shields, same silhouette, cracked stone with a glowing gem, colour
  per rank. Rank screen exactly like the screenshot: shield, "LEVEL N ·
  NAME" pill, CURRENT XP, bar, "X XP to Next", list of all ranks below.
- XP: task done = its value (10–50), workout 40, focus session 30, exercise
  set in focus 10, scan 15, quest 150, streak day 20, challenge win 100,
  badge 50. XP never removed.
- Streaks: a day counts with 1+ task done. One streak freeze per week.
- 24 badges (8 fitness, 8 social, 8 appearance/mindset), e.g. "First
  workout", "7-day streak", "10 conversations", "First outfit 8+".

### 3.6 Workout
- Exercise list: 200 exercises in a JSON file with muscle group, equipment
  (barbell, dumbbell, machine, cable, bodyweight), and type.
- Routines: name, exercises, target sets/reps/weight. Start routine → live
  logging screen with per-set checkboxes and a rest timer. Free-form
  session too. Bodyweight exercises log reps only.
- History: calendar, per-session volume, per-exercise best, weekly volume
  chart, volume by muscle group, bodyweight log.
- Physique progress photos: opt-in, side-by-side compare, timeline, delete.

### 3.7 Focus (honest web version)
- Tab copy: "Focus. Stay off your phone, earn XP. On the web this is a
  focus timer; it cannot lock your other apps."
- Session: pick 25 / 50 / 90 min, full screen, countdown, "Today's
  exercises 3/6". XP only if the tab stayed visible 90%+ (Page Visibility
  API). Leaving early = failed, no XP.
- Earn-back loop (their 15-minute unlock, on the web): during a session,
  "Take a break" offers a 10 push-up set (self-reported, timed) or a
  2-minute breathing exercise; completing it ends the block with XP and
  starts a 15-minute break countdown.
- Exercise journey card as in the screenshot: today's exercises vs goal,
  total completed (blue tile), streak days (orange tile), encouragement
  line, last exercise time. Setup checklist: notifications on, daily goal
  set, session length chosen.

### 3.8 Coach
Feature list screen exactly like the screenshot (icon, name, one-line):
- Physique Scan: front + optional side photo → {overall 1–10, body-fat
  range, strengths[3], priorities[3], 4-week focus, disclaimer}.
- Food Scanner: photo or text → {items[], calories, protein, carbs, fat,
  confidence, tip}. "Log this meal" → meals → daily totals ring in Stats.
- Posture Analysis: side profile → {issues[] with severity, likely causes,
  3 corrective exercises with reps, daily habit}.
- Rate My Outfit: photo + occasion → {score/10, fit, colour, proportion,
  footwear each /10 with a sentence, 3 changes, 1 keep}.
- Voice Coach: random prompt from a list of 60, record up to 60 s, upload
  in 5-second chunks as you speak (nothing lost), transcript, then
  {clarity, pace wpm, filler count, confidence 1–10, 3 fixes, better
  version}. Transcript shows even if feedback fails.
- Chat with Coach: streaming, system prompt holds goals, plan, this week's
  completion, last 10 scan summaries. Suggested prompt chips.
- Recipes: ingredients (text or photo) + goal → 3 recipes with macros.
  Save a recipe.
- Every result: "Save to progress" toggle (default off), share as image
  (rendered card PNG), delete. "Not medical advice. AI guess." line on
  every scan.

### 3.9 Profile, friends, challenges
- Profile card, rank, badges grid, streak, invite code + link.
- Friends by username, code or link. Weekly leaderboard by XP among friends.
  Global top 100 (username + rank only).
- Challenges: pick a friend, pick a quest, 7 days, winner gets 100 XP.

### 3.10 Breathing
- Box, 4-7-8, coherence. Animated circle, vibration on phone, 1/3/5 min.
  Counts as a task when in today's plan; counts as an exercise in Focus.

### 3.11 Stats
- Confidence score over time (recomputed weekly), completion % per week,
  XP per week, workouts and volume per week, calories per day, scans
  timeline. SVG line and bar charts, green on black.

### 3.12 Notifications
- Web push (iPhone: after Add to Home Screen, the app asks). Morning plan,
  evening review, streak at risk 20:00, weekly plan ready. Email fallback.

### 3.13 Limits and admin
- usage_counters per person per day, the numbers in `limits.json`.
  Invite-only switch and invite codes in `admin.json`. A tiny `/admin`
  page (Ethan's email only) showing sign-ups, scans today, Spark online
  or not.

### 3.14 Legal and safety
- Terms and privacy pages (no refund page: nothing is sold). 18+ checkbox. Moderation pre-check on every
  photo. Rate limits per IP on auth routes. Every scan needs a signed-in user.

## 4. Phases (the one builder session does them in order; Ethan checks each)

Phase 0 — Keys, models, tunnel (2–3 h)
  Confirm the secret files exist; wrangler logs in; create the D1 database
  and R2 bucket on the free plan; empty Worker deployed to workers.dev.
  Download the vision model + mmproj, start it as a third llama-server on
  8083 as a systemd user unit in ~/ethan/units (do not touch the 120b or
  20b units). Install cloudflared, create the tunnel, run it as a unit.
  Check (Ethan): the workers.dev link opens and says "Confidence", and a
  /api/health page shows "text model: online, vision model: online".

Phase 1 — Skeleton and accounts (3–4 h)
  Repo, tokens.css, tab bar shell with five tabs, D1 schema + migrations,
  magic-link auth, profile, delete account, export, PWA manifest + service
  worker. Deployed. Check: sign up on the phone, see five tabs, add to home
  screen, delete account works.

Phase 2 — Home, plan, XP, rank (5–6 h)
  Marketing page, onboarding quiz, confidence score, first plan from the
  Spark text model,
  task list, task sheet, journal, custom tasks, reorder, edit XP, XP events,
  streaks, rank ladder with ten shields, badges, quests, programs, Monday
  cron, sounds. Check: finish the quiz, do three tasks, hear the chime, see
  XP move, open the rank ladder.

Phase 3 — Coach (6–7 h)
  Seven coach features with typed JSON from the local models, moderation
  pre-check, save-to-progress, share image, usage counters, daily limits,
  offline card. Local models need more prompt work than Claude: test each
  scan prompt on five photos and tune until the JSON is right every time.
  Check: one real photo through each scan returns a result card in under
  20 seconds; a 45-second voice recording comes back with a transcript.

Phase 4 — Workout, Focus, Breathing, Stats (5–6 h)
  Check: log a routine with a bodyweight exercise, run a 25-minute focus
  session and take a push-up break, do a 1-minute breathing, charts show data.

Phase 5 — Friends, push, admin, legal (3–4 h)
  Friends, leaderboard, challenges, invite codes and the invite-only
  switch, /admin page, web push, legal pages. Check: two accounts see each
  other on the leaderboard; an account hits the daily limit at scan 11; a
  push arrives on the phone; /admin shows the Spark online.

Phase 6 — Look pass (3–4 h, done twice)
  Open every screen at 390px next to the screenshots; list every difference;
  fix; repeat. Check: Ethan opens each tab on his phone and says it looks
  like the app.

Phase 7 — Real people (3 days, Ethan's time, plus 3–4 h fixes)
  Five testers for three days; fix what they hit. Then Ethan's name and
  domain go on. Check: Ethan says go live.

## 5. Rules for the builder session
- One session, no subagents. Read SPEC.md, RESEARCH.md, look/ fully first.
- Keep `PROGRESS.md` in the repo: one line per finished item, what was
  verified and how. Re-read it after any context reset.
- Match the screenshots. When unsure, copy, don't invent.
- No new colours, fonts or radii outside tokens.css.
- Never store a photo unless the user opted in. Never print a key.
- Never write the Mac user's name anywhere a viewer could see.
- Never spend money. Everything runs on free plans and the Spark. If any
  step asks for a card, stop and tell Ethan.
- Never stop, restart or change the 120b and 20b llama-server units. Add a
  third unit only.
- Stop at the end of every phase. Report to Ethan in plain words: what
  works (seen), what he should check, what is broken. Wait for "next".
