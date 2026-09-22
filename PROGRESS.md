# PROGRESS — confidence app backend

The single source of truth for where this build is. Re-read this after any
reset and continue from the last green phase. Spec: `../BACKEND-SPEC.md`.

Live Worker: https://confidence.etmarnadi.workers.dev
Health: https://confidence.etmarnadi.workers.dev/api/health
Status: https://confidence.etmarnadi.workers.dev/status

---

## Phase 0: infrastructure — DONE 22 September 2026

Phase 0: infrastructure ready. Both models online. Test suite starts in Phase 1.

### What was built

**Repo.** `~/ethan/critique-clone/app`, git, TypeScript strict, Hono on
Workers, zod installed. `npm run typecheck` clean.

**Cloudflare (free plan, account 369bac6cfd5d0c04f2f36548687986d8).**
- Worker `confidence` deployed → https://confidence.etmarnadi.workers.dev
- D1 database `confidence`, id `ed3bfadb-4c02-47ef-ba3e-74dc221510a4`,
  migration `0001_settings.sql` applied to the remote database.
- Secrets set with `wrangler secret put`, read from `~/ethan/secrets/`:
  `LLM_API_KEY`, `SESSION_SECRET`, `ADMIN_TOKEN`, `RESEND_API_KEY`.
  Generated this phase and saved to `~/ethan/secrets/`: `session-secret`,
  `admin-token`, `llm-api-key`.
- **R2 is NOT created.** `wrangler r2 bucket create confidence-photos` is
  refused with `[code: 10042] Please enable R2 through the Cloudflare
  Dashboard`. R2 has never been switched on for this account. The
  `[[r2_buckets]]` block in `wrangler.toml` is commented out and
  `/api/health` reports `"r2":"not_enabled"` honestly. Nothing before
  Phase 3 needs it. Ethan has to switch R2 on in the dashboard; if that
  screen asks for a card, stop and tell Ethan (no money is to be spent).

**The Spark side.**
- Vision model: `Qwen/Qwen3-VL-8B-Instruct-GGUF`, `Q4_K_M` (5.0 GB) plus
  `mmproj-...-F16.gguf` (1.16 GB), in
  `~/ethan/llm/models/qwen3-vl-8b/`.
- `confidence-vision.service` — a THIRD llama-server on 127.0.0.1:8083,
  `--parallel 2`, `--ctx-size 16384`, same `--api-key-file`. The 120b
  (8081) and 20b (8082) units were never stopped, restarted or edited.
- `confidence-gateway.service` — `~/ethan/llm/bin/llm-gateway.mjs` on
  127.0.0.1:8084. One door, two routes: `/text/*` → 8082, `/vision/*` →
  8083, everything else 404. It holds no key; the Authorization header is
  passed through and llama-server checks it.
- `confidence-tunnel.service` — `cloudflared tunnel --url
  http://127.0.0.1:8084`, a free quick tunnel. **A named tunnel is not
  possible: the Cloudflare account has no domain (zero zones), so no DNS
  hostname can be made.** A quick tunnel needs no domain and no card, and
  its address changes on every restart, so:
- `confidence-announce.service` + `.timer` — every minute,
  `ops/announce-tunnel.mjs` reads the newest address out of the tunnel log
  and, when it has changed, writes it into D1 `settings.llm_base_url`.
  The Worker reads that row (30 s cache) for every model call, so a
  restarted tunnel heals itself with no deploy.
- Units live in `~/ethan/units/`, symlinked into
  `~/.config/systemd/user/`, all enabled so they come back after a reboot.
- `cloudflared` is already on this machine at `~/ethan/tools/cloudflared`
  (2026.9.1); `~/ethan/bin/cloudflared` is a symlink to it. Nothing was
  downloaded twice.

**Worker code.** `src/index.ts` (Hono, one JSON log line per request,
typed errors), `src/routes/health.ts` (`GET /api/health`, `GET /status`
plain text), `src/lib/llm.ts` (model URL + 3 s liveness ping, 30 s cache),
`src/lib/settings.ts` (D1 settings with 30 s cache),
`src/lib/errors.ts` (the §2 error shape). No HTML, no CSS anywhere.

### How it was verified (all seen, not assumed)

1. `wrangler whoami` → Account API Token, account 369bac…86d8.
2. `wrangler d1 migrations apply confidence --remote` → `0001_settings.sql ✅`.
3. `wrangler deploy` → https://confidence.etmarnadi.workers.dev.
4. `wrangler secret list` → ADMIN_TOKEN, LLM_API_KEY, RESEND_API_KEY,
   SESSION_SECRET.
5. Text model on 8082 with the tunnel key → `"OK"`, model `gpt-oss-20b`.
6. Vision model on 8083, a 512×512 JPEG of three apples on a plate and a
   blue mug → *"The picture shows a plate with three red apples and a blue
   mug beside it."* Right objects, right count.
7. The same JPEG through the public tunnel
   (`<tunnel>/vision/v1/chat/completions`) → the same sentence.
8. `<tunnel>/vision/v1/models` with **no** key → HTTP 401. The door is shut
   to anyone without the llama-server key.
9. `curl https://confidence.etmarnadi.workers.dev/api/health` →
   `{"ok":true,"db":"ok","r2":"not_enabled","text_model":"online",
   "vision_model":"online","invite_only":true}` ← **the Phase 0 Check**.
10. Self-healing proved: `systemctl --user restart confidence-tunnel`, the
    address changed from `merger-tub-recognize-pen` to
    `direct-detail-inches-angle`, the announce timer wrote the new one to
    D1, and `/api/health` was back to both models online about two minutes
    later with no deploy.
11. `curl .../status` → the Phase 0 line, plain text.

### Open / not done
- **R2 not enabled** (above). Needed by Phase 3 (scan photos) and the
  avatar route in Phase 1 (`PUT /api/profile/avatar`) — that route will
  have to return a clear error until R2 exists.
- No test suite yet; `test/api.test.ts` with the `TEST_MAGIC_BYPASS`
  arrives in Phase 1, and from then on `/status` carries its last line.
- Cron triggers not added yet (Phase 2 and Phase 5).

### Deviations from the spec, and why
- Units are in `~/ethan/units/` as §8 says; the three older llama units
  stay where they were, in `~/ethan/llm/units/`.
- §5.1 describes two tunnel hostnames (`text.<tunnel>`, `vision.<tunnel>`).
  That needs a domain in the Cloudflare account and there is none, so the
  split is done by path on one address — `/text/...` and `/vision/...` —
  which is the URL shape §5.1's own call examples already use.
- `LLM_BASE_URL` in `wrangler.toml` is empty on purpose; the live value is
  the D1 `settings.llm_base_url` row, because a quick tunnel's address
  changes.

### 22 September 2026 — R2 needs a card
Opened the R2 page in Ethan's Chrome (signed in). "Add R2 subscription" leads
to "Activate R2", which asks for a card / Apple Pay / Google Pay / PayPal, a
billing address and permission to charge for use over the free limits.
Stopped there, nothing entered. Waiting on Ethan: give a card, or keep saved
photos in the D1 database instead (free, no card).

### DECISION 22 September 2026 (Ethan): no card, no R2
Ethan said "no card". R2 is never switched on. Every photo the spec sends to
R2 (avatars, progress photos, saved scan photos) is stored in D1 instead: a
`photos` table (id, user_id, kind, mime, bytes BLOB, created_at), each photo
re-encoded client-side to ≤1024 px JPEG and refused over 1.5 MB (D1 rows cap
at 2 MB). Read back through an authenticated route; "signed URLs" become a
short-lived signed token on that route. Deleting the user or the scan deletes
the rows. `/api/health` reports `r2` as `"not_used"` → photos live in D1.
The rule "never store a photo unless save: true" is unchanged.

---

## Phase 1: auth, users, profile, export, delete — DONE 22 September 2026

### Routes done (all zod-validated, all rate-limited, one JSON log line each)
| Route | Auth | Verified by |
|---|---|---|
| `POST /api/auth/magic-link` `{ email, invite_code? }` | none | API suite: bad email/unknown field 400, no/disabled/used-up/expired/unknown code 403 `invite_required`, bypass returns `verify_url`, wrong bypass value returns plain `{ sent: true }`, existing user needs no code |
| `GET /api/auth/verify?token=` | none | JSON mode → `{ session_token, user }`; browser mode → 302 `APP_ORIGIN/?signed_in=1` + `sid` cookie (HttpOnly, Secure, SameSite=Lax, 30 days); unknown token 400 / 302 `signed_in=0`; second use 400 (single use) |
| `POST /api/auth/password` `{ password }` | session | <8 chars 400, no session 401, set → `{ ok: true }` |
| `POST /api/auth/login` `{ email, password }` | none | no password yet / wrong / unknown email all 401 `invalid_login`; right → session + cookie |
| `POST /api/auth/logout`, `POST /api/auth/logout-all` | session | logged-out token 401, other sessions survive logout; logout-all ends ≥2 sessions, both dead |
| `GET /api/auth/me` | session | exact user keys `id,email,username,age_confirmed,is_admin,created_at` + profile; Bearer and cookie both work |
| `POST /api/auth/confirm-age` `{ confirmed: true }` | session | false → 400, sets `age_confirmed_at`, second call keeps the first timestamp |
| `GET /api/profile`, `PATCH /api/profile` | session | defaults; every §4.3 field saved and read back; 8 bad inputs → 400; username clash (any case) → 409 `username_taken` |
| `PUT /api/profile/avatar` (base64, data: URL, or multipart `image`) | session | JPEG and PNG stored in D1 `photos`, old one removed on replace, not-an-image / broken base64 → 400 `bad_photo`, 1.6 MB → 413 `photo_too_large`, 1.45 MB stored and read back byte-for-byte |
| `GET /api/profile/avatar`, `DELETE /api/profile/avatar` (added) | session | bytes + content type back; B cannot reach A's photo; delete → 404 afterwards |
| `GET /api/export` | session | streamed JSON attachment: users (no password_hash), sessions (no token_hash), profiles, photos (base64), magic_links (no token_hash), invite_codes; no other user's rows |
| `DELETE /api/account` `{ confirm: "DELETE" }` | session | wrong/missing confirm 400; deletes every row in one D1 batch; `deletions` row with HMAC hashes only; confirmation email (skipped on the test Worker, which has no Resend key); session, password and email all dead afterwards |

`requireAge` middleware (403 `age_required`) is written in `src/lib/auth.ts`; no
Phase 1 route uses it (§4.2 exempts profile/delete). Phase 2 routes mount it.

### Rate limits and logging
- D1 `rate_limits`, fixed 60 s windows per IP. **auth** bucket = the three
  routes usable without a session (`magic-link`, `verify`, `login`): 10/min.
  Everything else (including `/api/auth/me`, logout, etc.): 120/min. Every
  response carries `X-RateLimit-Limit/Remaining/Reset`; 429 carries
  `retry_after_seconds` and `Retry-After`. Verified: 10 logins answered, the
  11th 429; `/api/health` in the same second still 200.
- One `console.log` JSON line per request: `route, method, status, ms, user_id`.
  Seen in `wrangler tail`: `{"route":"/api/profile","method":"GET","status":401,"ms":68,"user_id":null}`.
  No bodies, no query strings (so no tokens), no IPs, no photos.

### Test Worker and harness
- Test Worker `confidence-test` (`wrangler.toml [env.test]`) →
  https://confidence-test.etmarnadi.workers.dev, its own D1 `confidence-test`
  (id `fc52a0c0-d30f-49e7-8b37-88daad7ae8df`). Secrets there: `TEST_MAGIC_BYPASS`,
  `SESSION_SECRET` (its own, `secrets/test-session-secret`), `LLM_API_KEY`.
  **No `RESEND_API_KEY` on the test Worker**, so it cannot send any mail.
- The live Worker has **no** `TEST_MAGIC_BYPASS` (the suite checks this with
  `wrangler secret list` every run).
- Test invite codes (`TEST-OPEN` unlimited, `TEST-OFF` disabled, `TEST-FULL`
  used up, `TEST-OLD` expired) exist only in the test D1: `npm run test:seed`.
- `npm test` → unit tests (8, `test/unit/`). `npm test -- --url <test worker>`
  → unit tests, then `test/api.test.ts`. The suite refuses the live URL, paces
  itself to the auth limit (waits for the window), deletes both users, then
  checks the test D1 has 0 users/links/photos/sessions/profiles left from the
  run, and writes its line to this file and to `/status` on the **live** Worker
  (D1 `settings.status_line` via `wrangler d1 execute`). About 2.5 minutes.

### Deviations from the spec, and why
- **Passwords: PBKDF2-SHA256, 100 000 iterations** (Web Crypto, native), not
  argon2id/scrypt. Pure-JS argon2/scrypt would be far over the free plan's CPU
  budget; 100 000 is the most Workers allows. Measured in `wrangler tail`: a
  login costs ~30 ms CPU (free plan nominal limit 10 ms), outcome `ok` every
  time. **Risk:** if Cloudflare starts enforcing 10 ms strictly, password login
  fails with a 1102 error; magic links are unaffected. Fix then: lower
  `PBKDF2_ITERATIONS` (hashes carry their iteration count, so old ones still verify).
- CPU per request, measured with `wrangler tail` over a full suite run (106
  requests, every outcome `ok`): avatar upload of 1.45 MB up to 80 ms, export
  with that photo up to 71 ms, login up to 49 ms, everything else under 30 ms,
  most under 10 ms. Base64 uses the native `Buffer` (nodejs_compat); the first
  plain-JS version cost 222 ms on export. Same free-plan risk as above.
- Photos in D1 `photos` (Ethan's decision), refused over 1.5 MB, not 2 MB.
  `deletions.r2_deleted` is named `photos_deleted`.
- Avatar read-back is `GET /api/profile/avatar` (session) instead of a signed
  R2 URL; added `DELETE /api/profile/avatar`.
- Magic-link returns 503 `email_failed` (not `sent: true`) if Resend refuses —
  saying "sent" when it was not would strand the user.
- New users get `units: "imperial"` (default timezone is Los Angeles); the
  spec gives no default.
- `/status` reads D1 uncached so a finished run shows at once.

### Not done / not verified
- Real email delivery through Resend (magic link, deletion confirmation) is
  not tested: the onboarding sender only delivers to the Resend account
  owner, and the suite must not mail made-up addresses.
- The test Worker's D1 has no `llm_base_url`, so its `/api/health` says both
  models offline. Phase 2 needs the Spark's address copied there (the
  announce timer only writes the live D1; it was not touched).

### Test runs

- 2026-09-22T02:07:10.769Z test run against confidence-test.etmarnadi.workers.dev: Phase 1: 115 checks passed, 0 failed, 0 skipped

- 2026-09-22T02:12:09.831Z test run against confidence-test.etmarnadi.workers.dev: Phase 1: 115 checks passed, 0 failed, 0 skipped

- 2026-09-22T02:18:09.750Z test run against confidence-test.etmarnadi.workers.dev: Phase 1: 115 checks passed, 0 failed, 0 skipped
- Manager check 22 September 2026: suite re-run by the manager (115/0/0),
  live /api/health both models online, live /status shows the Phase 1 line,
  repo clean of keys, home paths, HTML/CSS. Phase 1 GREEN. Waiting for "next".

### DECISION 22 September 2026 (Ethan): run the rest without stopping
Ethan: "next, you should be autonomous, and not need me". Phases 2–6 run back
to back: one builder per phase, the manager verifies each phase with the full
suite, fixes until green, then starts the next. Stop only for a card, a
missing key, or a product choice.
