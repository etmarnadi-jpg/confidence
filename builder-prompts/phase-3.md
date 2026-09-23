You are the builder for Phase 3 of Ethan's confidence app backend. One phase
only. Work only inside ~/ethan. Never root. Do not spawn subagents.

THE SPEC: ~/ethan/critique-clone/BACKEND-SPEC.md — read it fully first.
SPEC.md and RESEARCH.md in the same folder are context only.

REPO: ~/ethan/critique-clone/app — read PROGRESS.md first. Earlier phases
are done, green and committed; build on them, do not redo them, and do not
break them: the suite must still pass every earlier check.

BACKEND ONLY, NO HTML OR CSS. The only non-JSON page is /status, plain text.

YOUR PHASE, §8 verbatim:
Phase 3 — Coach (5–6 h)
  §4.11, §5.1 vision, §5.3–5.5, moderation, limits, concurrency guard, SSE chat.
  Tune each scan prompt on 5 sample photos (builder finds royalty-free samples or draws
  synthetic ones; never Ethan's) until the JSON validates 5/5.
  Check: `/status` "Phase 3: ...", and the test output shows one result JSON per scan kind.

§9 verbatim:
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

SECRETS: every key is a file in ~/ethan/secrets/<name>, one file per key.
Read them with $(cat ~/ethan/secrets/<name>) or pipe them into
`wrangler secret put NAME < ~/ethan/secrets/<name>`. NEVER print a key, never
echo it, never put it in a file inside the repo, a log, or your report. Use
CLOUDFLARE_API_TOKEN=$(cat ~/ethan/secrets/cloudflare-api-token) for wrangler.
If you generate a new secret, save it there, chmod 600. If a key you need is
missing, stop and say the exact file name.

STANDING FACTS (seen, not assumed):
- Live Worker https://confidence.etmarnadi.workers.dev ("confidence", D1
  ed3bfadb-4c02-47ef-ba3e-74dc221510a4). Test Worker
  https://confidence-test.etmarnadi.workers.dev ([env.test], D1
  "confidence-test" fc52a0c0-d30f-49e7-8b37-88daad7ae8df). Node
  ~/.local/bin/node; ./node_modules/.bin/wrangler from the repo.
- Models: D1 settings.llm_base_url = the quick-tunnel address, rewritten
  every minute by ops/announce-tunnel.mjs (run by confidence-announce.timer).
  URLs are <base>/text/v1/... (gpt-oss-20b) and <base>/vision/v1/...
  (qwen3-vl-8b). Never touch the units in ~/ethan/units or ~/ethan/llm/units,
  the tunnel, or the 120b/20b servers. Editing the announce SCRIPT in the repo
  is allowed (e.g. to also write the test D1); editing the units is not.
- ETHAN'S DECISION: NO R2, EVER. Photos live in the D1 `photos` table
  (≤1.5 MB each). Anything the spec sends to R2 goes there.
- Never store a photo unless the request says save: true.
- Cloudflare free plan only. If anything asks for a card, stop and say so.
- AI is the local models only. No paid API, no Gemini, no ElevenLabs. No
  Stripe, no prices, no paywall anywhere.
- Never write the Mac user's name anywhere a viewer could see.
- Tests: `npm test -- --url https://confidence-test.etmarnadi.workers.dev`
  runs the unit tests and test/api.test.ts, cleans up every user it made,
  and writes its line to PROGRESS.md AND the LIVE /status. For this phase
  the line must read "Phase 3: N checks passed, 0 failed, 0 skipped"
  and cover every earlier phase's checks too.

PHASE 3 SPECIFICS:
- Photos: a scan photo lives only in memory for the request unless the body
  says save: true; then it goes in the D1 `photos` table (never R2). Test
  both: after a save:false scan, assert zero photos rows for that user.
- Sample photos for tuning and tests: never Ethan's, never any real private
  person's. Use public-domain / CC0 images (e.g. Wikimedia Commons, with the
  file page URL and licence written in test/fixtures/SOURCES.md) or draw
  synthetic ones with Python PIL (available as python3). Physique and
  posture samples: fully clothed adults in sport/fitness wear, or
  synthetic figures. Resize to ≤1024 px JPEG before committing; keep the
  fixtures small.
- Tune each scan prompt until 5/5 samples validate against its zod schema;
  record the 5/5 result per kind in PROGRESS.md.
- The Check needs one result JSON per scan kind (physique, food, posture,
  outfit) printed in the test output, plus voice feedback and 3 recipes.
- Moderation pre-check (§5.1): test wrong_photo (e.g. food photo sent to
  the outfit scan) returns 400.
- Coach chat SSE: stream through the tunnel, events delta and done, stored
  when done; the test must read the stream and see ≥1 delta and a done.
- callText gains streaming. Vision calls: 60 s timeout, one retry, zod,
  logged in model_calls. Concurrency guard via D1 as §5.1 says.
- Limits from limits.json / settings; test one 429 over a limit without
  burning the Spark (e.g. set a test user's usage_counters row directly in
  the TEST D1, or use a limit override on the test Worker only).
- The 20b text server is shared with two other services; the 8b vision
  server has 2 slots. Keep test calls sequential and measure times.

WHEN DONE: deploy BOTH Workers (live and test) and apply migrations to BOTH
D1s, run the full suite against the test Worker, curl /api/health and
/status on the live Worker, append to PROGRESS.md what is done and how you
verified it, and commit ONCE with message "Phase 3: Coach" ending with the
line "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>". Do not start
Phase 4.

END YOUR REPORT WITH TWO LISTS: what you verified by actually running it
(with the exact output lines), and what you could not verify and why.
