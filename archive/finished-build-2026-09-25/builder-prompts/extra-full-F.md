- Phases A, B, C, D, E are GREEN (manager-checked). Build on them; do not
  rework earlier screens except to wire links that now have somewhere real
  to go (You, Friends, Challenges, Settings, Admin; Focus's "Notifications
  on" Setup row → Settings).
- Mock first (?mock=1, every ?state= on You, Friends, Challenges, Settings,
  Admin), then live, in this phase.
- Two test accounts: make them through the real front end (quiz → link, as
  web/e2e/flow.ts and magic.ts do). Befriend by username (request → accept
  in the second browser) and by invite code (instant, second pair or after
  removing the friendship), both show on the friends leaderboard.
- Challenge: sent from user 1, accepted by user 2; the Ends cell must equal
  the challenge's week_start + 6 formatted like "Sun 27 Sep" (compute it in
  the test from the API answer, never hard-code a date).
- Admin in the test: make the test user admin with
  POST /api/admin/users/:id/admin and Bearer = the TEST Worker admin token
  from ~/ethan/secrets/test-admin-token (read in the Playwright runner
  only, never in page code or the bundle, never printed). /admin opens for
  that session; a normal user's /admin shows the 404 screen and the API
  answers 403. Never use the live admin token in a test.
- Push (FULL-BUILD §4 Phase F, CHECK-REVIEW 16): the app's own subscribe
  function must be exercised with a subscription whose endpoint is
  /api/test/push-sink/<id> on the test Worker and keys made as in
  app/test/push-client.ts (headless Chromium cannot reach a real push
  service; stub PushManager.subscribe in an init script so it returns
  that subscription, and let the rest of the app's code run unchanged).
  The row must land in push_subscriptions (check through the API or
  wrangler d1 on the TEST database only), the Settings "Turn on
  notifications" button path runs with PushManager present, and
  GET /api/test/push-sink/<id> shows the push after POST /api/push/test.
  Decrypt it with decryptPush and check path "/app". Also check the
  sentence "Add this site to your home screen first, then turn on
  notifications here." when PushManager is missing.
- Avatar: upload shows (256 × 256 centre crop, JPEG q80, §1.6); export
  downloads JSON (check the file parses and contains the user); delete
  with typed DELETE removes the user (the API then 401s that session).
- The two reminder toggles persist (reload, and GET /api/profile).
- Sounds (§1.10): one shared AudioContext resumed on the first tap, two
  Web Audio tones (task done, level up), silent when profile.muted. A unit
  test or an e2e check that muting stops the tone call is enough.
- Every e2e user deleted at the end; the test D1 has 0 of them afterwards.
- Put the Phase F check in web/e2e/phase-f.spec.ts (in npm run e2e) and
  screenshots in web/shots/phase-f/ (every Phase F screen at all 7 widths,
  the six ?state= of Friends at 390 and 1440, the challenge sheet and the
  delete-account confirm at 390 and 1440). Look at every screenshot.
- Watch for error 1102; stop and report if seen. check-style 0 hits, npm
  test green, tsc clean, no .map in dist or dist-test.
- The API suite must stay green: run it with --phase F after the last
  deploy. Wait 75 s after the suite before an e2e run (sign-in rate limit
  10/min per IP).
- Parked for Phase G (do not fix now unless you are in those files): phone
  bottom bar covers the bottom of the running breathing block; the empty
  Train tile adds a second Primary.
