---
name: confidence-backend-phases
description: Confidence app backend (critique-clone/app) phase build facts that are easy to get wrong - test Worker, status line, free-plan CPU, moderation cache, git author
metadata:
  type: project
---
Phase 1 finished 2026-09-22 (commit ed5b5c4); Phase 3 (coach) finished 2026-09-22 (commit 911835c, 320/0/0). Phase 4 (workout/focus/stats) finished 2026-09-22 (commit 1f67221, 474/0/0). Phase 5 (friends/push/admin) finished 2026-09-22 (commit a75098c, 640/0/0). Phase 6 (hardening/handoff) 2026-09-22: 647 checks, green-streak status line. Tests run only against the test Worker `confidence-test` (own D1, has TEST_MAGIC_BYPASS, no RESEND_API_KEY); the suite refuses the live URL and writes its summary line to the LIVE D1 settings.status_line via wrangler.

**Why:** Ethan's manager required the line on the live /status while the bypass must never be on the live Worker, and no test mail may go to made-up addresses.

**How to apply:**
- Later phases: bump PHASE in test/api.test.ts, add per-user tables to USER_TABLES in src/lib/db.ts and to the "0 rows left" list in the test.
- Free-plan CPU: measure with `wrangler tail --format json` (cpuTime). Run tail with `& TP=$!` and `kill $TP`; never `pkill -f` a string that is also in your own bash command line (it kills the shell, exit 144).
- Moderation answers are cached 1 h in D1 by image SHA; the suite empties `moderation_cache` first, otherwise a re-run within the hour logs no moderation call and a check fails.
- Commit with `git -c user.name="Confidence builder" -c user.email="noreply@anthropic.com"`: the machine's default git author is the Mac user's name (the Phase 2 commit carries it).
- Pure modules (src/prompts/*, src/lib/model-body.ts, voice-metrics.ts) import with .ts extensions so plain Node (tests, ops/tune-scans.ts) can load them.
- Back-to-back suite runs: the previous run's 11-login rate-limit check fills the auth window for up to a minute; call() now retries a stray 429 once (added Phase 4).
- Time-based rules (focus finish) are tested by shifting started_at in the TEST D1 via wrangler with strftime('now','-N seconds'), never a Worker override.
- The weekly cron in the suite overwrites profile.confidence_score with next week's value; compare this week's score against confidence_history, not the profile.
- Phase 5: a Worker fetching its own workers.dev URL gets 404 unless the compat flag `global_fetch_strictly_public` is on (set only in [env.test] for the fake push sink).
- The hourly cron trigger is on the live Worker only; the suite runs it via POST /api/ops/cron/hourly {weekly:false} (weekly:true makes a model call).
- Resend onboarding sender accepted mail to etmarnadi@gmail.com (message id in PROGRESS.md); do not send more test mail.
- Phase 5 admin tests save and restore TEST D1 settings rows invite_only and limits; never touch the live settings.
- gpt-oss-20b on the shared server runs ~18 tok/s and `reasoning_effort: "low"` barely cuts thinking; a last assistant turn `{role:"assistant", content:"", reasoning_content:"Simple. Write it now."}` (TextCall.prefill_reasoning) cuts a recipe from 26-86 s to 7-19 s. Model-call rows vanish with the test users, so measure with ops/time-recipes.ts.
- Phase 6: D1 moves a BLOB as a JSON number array (~90 ms CPU per 1.5 MB). Photos now go in as CAST(unhex(?)||unhex(?) AS BLOB) in 700 KB hex chunks and come out as hex(substr(...)) UNION ALL rows (src/lib/photos.ts); D1 caps one value at 2 MB so never one big hex string.
- Phase 6: the suite's /status line counts green runs in a row in log/green-streak.json keyed by a hash of src/ test/ migrations/ ops/ + configs; editing any of those resets the count. PROGRESS.md, README.md, API.md are outside the hash.
- API.md comes from `node ops/gen-api.ts` (route table via esbuild bundle of src/app.ts + examples the suite writes to log/api-examples.json). test/unit/routes.test.ts is the hardening audit (auth, age gate, zod on body+query, rate limit, every §4 route exists).
- Plans: the week is two parallel 20b calls (days 1-4, 5-7) with the PREFILL line; single 7-day call took 31-50 s.
- Phase A (full build) finished 2026-09-23, commit 00f408a, 686/0/0 ×3. Suite label now `--phase <X>` (log/phase.json). Worker serves static assets (web/dist live, web/dist-test test); after a deploy the edge takes ~1 min before `/` and new routes answer from the new version, so smoke-test with an until-loop.
- `wrangler tail` is lossy and a second tail on the same Worker being stopped can silence the first; the suite's R2 check starts/stops its own tail, so a CPU capture beside the suite must restart its tail (loop of `timeout 75 wrangler tail`).
- R13 tunnel restart measured: announce 41 s, live health online 64 s.
- Phase B (front end foundation) 2026-09-23, commit b8bc9b0, suite 686/0/0 run 1 (ops/build-web.mjs changed the fingerprint). web/ is its own npm package (Vite 8, Preact); @playwright/test must stay pinned 1.63.0 (matches ~/.cache/ms-playwright/chromium-1243). Vite 8's default CSS minifier (lightningcss) rewrites rgba() to 8-digit hex and breaks the §8.20 hex search, so `cssMinify: "esbuild"`. Global primitives (.tile/.mono/.btn CSS) are imported in main.tsx; a component's CSS only loads if its .tsx is imported somewhere, so raw class names in markup need that.
- Marketing `/` was checked pixel-for-pixel against the look file (served by `python3 -m http.server` in looks/site) with web/scripts/shots.mjs + a PIL diff; only the footer links row differs. Button `min-width` broke the look file's CTA wrapping at 390 (flex min-width:auto matters).
- I killed my own shell again with `pkill -f "vite --port ..."` (exit 144): kill servers by PID from `ss -ltnp`.
- Phase C (onboarding/sign-in/Today/sheet/Ranks) 2026-09-23, commit 49b0fd6; `npm run e2e` in web/ (2 specs, ~3 min) green; suite `--phase C` 686/0/0 (green run 2, fingerprint unchanged).
- Streak freeze only works when last_active_date == today−2: tick nothing today before the freeze in any test.
- Preact effects run children first: a child navigating on mount beat the router's subscription (fixed in useLoc with a catch-up). Choice/Scale/Strip are --t1 and vanish inside a tile/sheet unless stepped to --t2.
- Chromium logs "Failed to load resource ... 401" for the signed-out /api/auth/me probe; shot/console checks must allow exactly that on /start/account.
- The API suite and browser checks share the IP's auth bucket (10/min): run sw-check / e2e after the suite, not beside it.
