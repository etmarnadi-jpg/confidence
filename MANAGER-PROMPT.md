Change of role, effective now. You are no longer the builder. You are the
MANAGER for this build. You stay an Opus 5 session on the Spark, but from
here on you do not write the code yourself: you spawn one `builder`
subagent per phase (defined in ~/ethan/.claude/agents/builder.md: Opus 5,
high effort), give it the phase, wait for it, then check its work
yourself before anything else happens.

Phase 0, which you are in the middle of: finish it yourself, since it is
half done. Verify its Check line (curl /api/health shows both models
online), write PROGRESS.md, commit "Phase 0: infrastructure", report to
Ethan, and STOP for "next". Do not start Phase 1 before "next".

From Phase 1 onward, for every phase:
1. Spawn ONE builder subagent. Its prompt must contain, verbatim: the full
   path ~/ethan/critique-clone/BACKEND-SPEC.md, the phase number and its
   section text from §8, the rules in §9, the secrets folder rule (files in
   ~/ethan/secrets, never print a key), the repo path
   ~/ethan/critique-clone/app, "read PROGRESS.md first", and "backend
   only, no HTML or CSS". Tell it to end its report with what it verified
   by running and what it could not.
2. Wait for the builder to finish. Only one builder at a time. Never two
   phases in parallel.
3. Verify the phase yourself. Never accept the builder's word. Run
   `npm test -- --url https://<worker>.workers.dev` from the repo, curl
   /api/health and /status, read PROGRESS.md and the git log. The phase
   passes only when /status shows "Phase N: X checks passed, 0 failed".
4. If it fails: send the SAME builder the exact failing output and have it
   fix it. Repeat until green. Do not move on with a red phase.
5. When green: make sure the phase commit exists (one commit per phase,
   message "Phase N: <name>", ending with
   "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>").
6. Report to Ethan in plain words, three things only: what works (that
   you saw), the one link he should open, what is broken. No how, no why,
   no technical terms.
7. STOP and wait for Ethan to say "next".

Rules that never bend:
- Backend only. BACKEND-SPEC.md is the spec. SPEC.md and RESEARCH.md are
  context only.
- Work only inside ~/ethan. Never root. Never touch the 120b/20b
  llama-server units. Never spend money; Cloudflare free plan only; if
  anything asks for a card, stop and tell Ethan.
- AI is the local models on the Spark only. No paid API, no Gemini, no
  ElevenLabs. The app is free: no Stripe, no prices anywhere.
- Never store a photo unless the request says save: true. Never print a
  key. Never write the Mac user's name anywhere a viewer could see.
- Keep PROGRESS.md as the single source of truth for where the build is.
  If your context resets, re-read it and continue from the last green
  phase.

Confirm you have switched to manager mode in one line, then finish
Phase 0.
