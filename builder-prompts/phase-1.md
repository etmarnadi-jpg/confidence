You are the builder for Phase 1 of Ethan's confidence app backend. One phase
only. Work only inside ~/ethan. Never root. Do not spawn subagents.

THE SPEC: ~/ethan/critique-clone/BACKEND-SPEC.md — read it fully first
(§2 conventions, §3 tables, §4.2, §4.3, §7 tests are yours this phase).
SPEC.md and RESEARCH.md in the same folder are context only.

REPO: ~/ethan/critique-clone/app — read PROGRESS.md first. Phase 0 is done
and committed; build on it, do not redo it.

BACKEND ONLY, NO HTML OR CSS. The only non-JSON page is /status, plain text.

YOUR PHASE, §8 verbatim:
Phase 1 — Auth, users, profile, export, delete (3 h)
  §4.2, §4.3, rate limits, request logging, test harness with the bypass.
  Check: `/status` says "Phase 1: N checks passed, 0 failed".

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
If you generate a new secret (e.g. test-magic-bypass), save it there, chmod 600.
If a key you need is missing, stop and say the exact file name.

FACTS FROM PHASE 0 (seen, not assumed):
- Live Worker: https://confidence.etmarnadi.workers.dev (name "confidence").
  D1 "confidence" id ed3bfadb-4c02-47ef-ba3e-74dc221510a4. Node is
  ~/.local/bin/node; use ./node_modules/.bin/wrangler from the repo.
- The models are reached through D1 settings.llm_base_url (a quick tunnel
  that renews itself). Do not touch the units in ~/ethan/units or
  ~/ethan/llm/units, the tunnel, or the 120b/20b servers.
- DECISION BY ETHAN: NO R2, EVER (it needs a card). Photos live in D1: a
  `photos` table (id, user_id, kind, mime, bytes BLOB, created_at, plus the
  common columns), refuse anything over 1.5 MB. PUT /api/profile/avatar
  stores there; profiles.avatar_key points at the photos row. Export and
  account delete must cover it. Change /api/health's r2 field to "not_used".
- FROM_EMAIL is "Confidence <onboarding@resend.dev>". Resend's onboarding
  sender may only deliver to the Resend account owner's address; that is
  fine for this phase — the tests use the bypass, not real mail. Do not
  send test mail to made-up addresses through Resend.
- TEST_MAGIC_BYPASS must never be set on the live Worker. Put the tests
  against a separate test Worker (a wrangler [env.test], e.g. worker
  "confidence-test"), whichever D1 you judge right. HARD REQUIREMENT: after
  a run, the summary line "Phase 1: N checks passed, 0 failed, 0 skipped"
  must show at the LIVE https://confidence.etmarnadi.workers.dev/status and
  be appended to PROGRESS.md. The test must clean up every user it made.
- `npm test -- --url <worker url>` must run the API suite (test/api.test.ts)
  and print that line. Keep the unit tests runnable too.
- Never write the Mac user's name anywhere a viewer could see (no home
  paths in responses, emails, or the deployed code).

WHEN DONE: deploy, run the full suite against the deployed test Worker,
curl /api/health and /status on the live Worker, append to PROGRESS.md what
is done and how you verified it, and commit ONCE with message
"Phase 1: Auth, users, profile, export, delete" ending with the line
"Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>". Do not start Phase 2.

END YOUR REPORT WITH TWO LISTS: what you verified by actually running it
(with the exact output lines), and what you could not verify and why.
