- Phases A, B, C, D are GREEN (manager-checked). Build on them; do not rework
  earlier screens except where Phase E needs a link to go somewhere real
  (Today's "Stats" link, the Coach nav/bottom-bar item, the Coach header
  primary "Scan").
- Mock first (?mock=1 and every ?state=, including limit and coach on the
  Coach, scan, voice, chat and recipe views), then live, in this phase.
- Use the CC0 / drawn photos already in app/test (fixtures) for the scan
  checks; never a photo of a real person the user did not send. Each e2e
  user you create is deleted at the end (DELETE /api/account), and the test
  D1 has 0 of your e2e users afterwards.
- Model calls are slow (the Spark): give Playwright timeouts that fit (scans
  and recipes can take 20-60 s). A 503 coach_offline must show the
  Coach-offline tile after one retry (§1.4); you can prove the tile with
  ?state=coach, do NOT stop or touch any model unit to test it.
- Chat: prove the "Stopped." path in a real browser by navigating away while
  the stream is running (the partial answer stays with "Stopped." when you
  come back to the thread or on the same view before leaving, whichever the
  design allows; say which in PROGRESS).
- Voice: headless has no microphone. Prove the typed-transcript fallback
  ("Type what you said") end to end. If this machine has no mic, write
  "real mic: not proven, no microphone on the Spark" under Not verified.
- Put the Phase E check in web/e2e/phase-e.spec.ts (included in npm run e2e)
  and screenshots in web/shots/phase-e/ (all 7 widths for every Phase E
  screen, the six ?state= of Coach and Stats at 390 and 1440, each scan
  result layout at 390 and 1440). Look at every screenshot yourself.
- Watch for error 1102 in any response; if you see one, stop and report it.
- node web/scripts/check-style.mjs must stay at 0 hits; npm test in web/
  green; tsc clean; no .map in dist or dist-test.
- The API suite must stay green: run it with --phase E after your last
  deploy (three green runs are not needed; one green run relabels /status).
- The sign-in route is rate limited to 10 a minute per IP. Right after the
  API suite, e2e sign-ups answer 429 for about a minute: wait 75 s between
  the suite and an e2e run rather than treating that as a failure.
- Known small layout items the manager parked for Phase G (do not fix now
  unless you touch those files): the phone bottom bar covers the bottom of
  the running breathing block; the empty Train tile adds a second Primary.
