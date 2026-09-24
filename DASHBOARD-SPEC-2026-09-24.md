# Owner dashboard, 24 September 2026 (Ethan's request)

Ethan wants one page, opened with a password, that shows how many users there are, every
username, and what each one is doing. It extends the existing `/admin` screen (10.23, §8.28).

## Access (amendment 8.37)
- `/admin` without an admin session and without a dashboard cookie shows ONE tile: mono label
  "OWNER", H2 "Dashboard", a password input labelled "Password", Primary "Open dashboard".
  Wrong password: the error line "Check: That password is wrong." under the input.
- `POST /api/admin/unlock { password }` (no session needed): checks the password with
  `verifyPassword(password, env.ADMIN_DASHBOARD_HASH)` from `src/lib/crypto.ts`. The secret
  ALREADY EXISTS on both Workers (set by the manager); never set, print or log it, and never
  write the password anywhere (it is not in any file; tests read it from nowhere: see Tests).
  - Right: 200 `{ ok: true }` and a cookie `adm` = `<expiry>.<hmac>` (HMAC-SHA256 with
    SESSION_SECRET over `"adm:"+expiry`), 12 hours, HttpOnly, Secure, SameSite=Strict,
    Path=/api/admin. NO D1 write (works while D1 writes are blocked).
  - Wrong: 401 `invalid_login` "That password is wrong." after a fixed 1 s delay.
  - Limit: in-memory per-IP bucket, 5 tries a minute, 429 `rate_limited` (no D1 write).
- Every `/api/admin/*` route accepts EITHER the existing admin session (`is_admin`) OR a valid,
  unexpired `adm` cookie. Bearer ADMIN_TOKEN keeps working.
- `POST /api/admin/lock` clears the cookie. The dashboard has a Quiet "Lock" top right.

## What the dashboard shows (built from existing components only)
1. Facts row (6.9, 4 across, 2 on phones): Users (total), New this week, Active today
   (any activity), Spark ONLINE/OFFLINE (existing 8.28 rule). Second row: Active this week,
   Scans today, Coach messages today, Photo storage (existing numbers where they exist).
2. Section "Users" / "Everyone who signed up. Newest first.": a table
   Username | Joined | Last active | XP | Tasks 7d | Workouts 7d | Scans 7d | Focus 7d
   (null username prints "—"; email shown in mono muted under the username, as today).
   Optional columns hide at 560 px (keep Username, Last active, XP). All users, paged
   100 at a time with Quiet "Show more". "Last active" = the latest of last seen, task
   completion, workout, scan, focus, chat.
3. The existing invite-only toggle and invite codes table stay below.
- Backend: extend `GET /api/admin/users` with the 7-day counts and `last_active` in ONE
  grouped query set (stay ≤ 20 D1 statements), and `GET /api/admin/overview` with
  `users_total`, `new_week`, `active_today`, `active_week`. Zod on query (`cursor`,
  `limit` ≤ 100). Regenerate API.md.

## Tests
- Suite: unlock right/wrong/limit, cookie accepted by /api/admin/overview and /users, expired
  or tampered cookie 401/403, lock clears it, a normal user's session still 403, the users
  rows carry the new fields. The suite gets the password ONLY from the environment variable
  `DASHBOARD_PASSWORD` if set, and otherwise SKIPS the right-password checks with a printed
  reason (the manager runs them with it set; never write it into a file or the repo).
- e2e: the lock tile at 390 and 1440, a wrong password shows the Check line.
- NOTE: until 00:00 UTC 25 Sep the Cloudflare account's D1 daily write limit is used up.
  Build, unit-test, deploy and check the read-only parts now; do NOT run the full API suite
  or e2e sign-ups until after 00:05 UTC 25 Sep (they would fail and eat tomorrow's quota).
