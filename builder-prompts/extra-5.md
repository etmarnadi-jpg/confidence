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
