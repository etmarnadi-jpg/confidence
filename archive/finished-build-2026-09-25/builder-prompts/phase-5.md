You are the builder for Phase 5 of Ethan's confidence app backend. One phase
only. Work only inside ~/ethan. Never root. Do not spawn subagents.

THE SPEC: ~/ethan/critique-clone/BACKEND-SPEC.md — read it fully first.
SPEC.md and RESEARCH.md in the same folder are context only.

REPO: ~/ethan/critique-clone/app — read PROGRESS.md first. Earlier phases
are done, green and committed; build on them, do not redo them, and do not
break them: the suite must still pass every earlier check.

BACKEND ONLY, NO HTML OR CSS. The only non-JSON page is /status, plain text.

YOUR PHASE, §8 verbatim:
Phase 5 — Friends, invites, challenges, push, admin (3–4 h)
  §4.12, §4.14, §4.15, hourly cron. Check: `/status` "Phase 5: ..." and Ethan receives one
  test email from the notifications path.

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
  the line must read "Phase 5: N checks passed, 0 failed, 0 skipped"
  and cover every earlier phase's checks too.

PHASE 5 SPECIFICS:
- VAPID: generate the key pair, save to ~/ethan/secrets/vapid-private-key
  and ~/ethan/secrets/vapid-public-key (chmod 600), set as secrets on both
  Workers. Implement Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID JWT)
  with Web Crypto, no paid service. Prove it end to end without a phone:
  e.g. a TEST-WORKER-ONLY fake push endpoint that checks the VAPID JWT
  and decrypts the payload with keys the test generated; assert the text
  arrives intact. No such endpoint on the live Worker.
- Hourly cron (§4.14): notifications, counter rollover, expired session
  cleanup, challenge settling (winner 100 XP, ties none), the §6.2 streak
  day rule as it now stands, and it must also call the weekly work
  (runWeekly) so users the Monday run could not reach (3 per run limit
  from Phase 2) get their plan. Test it on demand via the admin-only ops
  route, with time shifted in the TEST D1 only. Free plan cron limits: if
  Cloudflare refuses another trigger, say so.
- THE CHECK "Ethan receives one test email from the notifications path":
  FROM_EMAIL is onboarding@resend.dev, which Resend only delivers to the
  Resend account owner's own address. Find that address safely: send ONE
  notification email from the live Worker's notifications path to
  etmarnadi@gmail.com (Ethan's Cloudflare login). If Resend refuses and its
  error names the allowed owner address, send ONE to that address instead.
  Never send to any other address, never more than two attempts in total.
  Record the Resend message id and the recipient in PROGRESS.md and log it
  in `notifications`. Do this through an admin-only route or the push/test
  email fallback, not by calling Resend from a shell script.
- Friends/leaderboard: the global board shows only { username, rank_name,
  xp } — assert no email or id leaks. Blocked users cannot request again.
- Admin (§4.15): ADMIN_TOKEN bearer or is_admin session; test 401/403 for
  normal users. invite_only toggle and limits overrides live in D1
  settings; restore the original values at the end of the test run on the
  test Worker, and never change the live Worker's settings in tests.

WHEN DONE: deploy BOTH Workers (live and test) and apply migrations to BOTH
D1s, run the full suite against the test Worker, curl /api/health and
/status on the live Worker, append to PROGRESS.md what is done and how you
verified it, and commit ONCE with message "Phase 5: Friends, invites, challenges, push, admin" ending with the
line "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>". Do not start
Phase 6.

END YOUR REPORT WITH TWO LISTS: what you verified by actually running it
(with the exact output lines), and what you could not verify and why.
