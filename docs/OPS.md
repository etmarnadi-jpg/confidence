# Confidence app

A Cloudflare Worker (Hono + zod + D1, free plan) and two local AI models on the
Spark. No R2, no paid APIs, no payments. The same Worker serves the front end
(Workers Static Assets, `web/dist` live and `web/dist-test` test); the front end
itself is in `web/` (Vite + TypeScript + Preact), see "Front end" below.

| | Live | Test |
|---|---|---|
| Worker | `confidence` | `confidence-test` (`[env.test]` in `wrangler.toml`) |
| URL | https://confidence.etmarnadi.workers.dev | https://confidence-test.ethannikhil661.workers.dev |
| Cloudflare account | the live account (369bac…) | its own free test account (2b7c42…, subdomain `ethannikhil661`) |
| Token | `~/ethan/secrets/cloudflare-api-token` | `~/ethan/secrets/cloudflare-api-token-test` |
| D1 | `confidence` (ed3bfadb-4c02-47ef-ba3e-74dc221510a4) | `confidence-test` (e3e81f6c-242c-4767-8888-d64338b3cb1e) |
| Crons | `0 12 * * 1` weekly, `0 * * * *` hourly | `0 12 * * 1` only (the suite runs the hourly one on demand) |
| Sends mail | yes: sign-in codes through Ethan's Gmail script (`GMAIL_SCRIPT_URL` + `GMAIL_SCRIPT_SECRET` on since 27 Sep 2026 02:46 UTC), Resend as the fallback and for everything else | never (no Resend key, no `GMAIL_SCRIPT_*`) |
| Test bypass | never | `TEST_MAGIC_BYPASS` |
| Sign-in code pepper | `CODE_PEPPER` (on since 27 Sep 2026 02:43 UTC, the release) | `CODE_PEPPER` (on since 26 Sep 2026) |
| Live code | **Release 2** (the calendar + fix round 1 + the local-mode commit), commit 1fd274a, deployed 27 Sep 2026 18:35 UTC, version 9c698883-98b2-41b3-87ee-7f44b88cc28d (checked first on the local copy, then on the test Worker; PROGRESS "Release 2"). No new migration (the live D1 has 0001-0012). Rollback to Release 1: `node ops/wrangler.mjs rollback 7931aa83-dc8b-45b5-b951-584d7e473eaa` (Parts A-E + Fix 3, a6e11e2, with the Gmail secrets) | Release 2 (1fd274a, version adfd697a-9910-49b6-b79f-2ca83b18988b, 27 Sep 2026 18:33 UTC) |

- Status: https://confidence.etmarnadi.workers.dev/status (plain text, the last test run)
- Health: https://confidence.etmarnadi.workers.dev/api/health
- Every route: [API.md](../API.md) (generated). Build history: [PROGRESS.md](../PROGRESS.md).
- Spec: `../BACKEND-SPEC.md`.
- How people sign in (Part A, 26 Sep 2026): their email, then the 6-digit code that
  arrives (subject `123456 is your Confidence code`), typed in the same tab. Password
  login stays for anyone who set one. The magic link is retired (old code in
  `attic/sign-in-link-2026-09-26/`). See "Sign-in codes" below.
- Who can join: anyone with an email (Part B, 26 Sep 2026: the invite-only switch, the
  `/start` invite step and the 403 for a stranger are gone; the old code is in
  `attic/invite-gate-2026-09-26/`). Friend invites stay: `/?invite=<CODE>` rides on the
  sign-in code and makes the new person friends with the code's owner; `/admin` still
  makes codes and counts their uses, but a code no longer lets anyone in or keeps anyone out.
  Fix round 1 (R1-14): the landing page names the code's owner ("Sam invited you. Take the
  quiz and you will be friends.") from `GET /api/auth/invite?code=` (no session; the owner's
  first name or username, never an email).
- No framing (fix round 1, R1-28): every Worker answer carries `X-Frame-Options: DENY` and
  `Content-Security-Policy: frame-ancestors 'none'` (`src/app.ts`); the pages get the same two
  from `web/public/_headers`, which Workers Static Assets reads (it is never served, and the
  service worker never precaches it). Seen on Cloudflare since Release 2 (27 Sep 2026): the page
  answers `X-Frame-Options: DENY` on the test and the live Worker.

## Before any command

Run everything from `~/ethan/critique-clone/app`. Node is `~/.local/bin/node`
(Node 22, runs `.ts` files directly).

```sh
cd ~/ethan/critique-clone/app
export PATH="$HOME/.local/bin:$PATH"
```

### Two Cloudflare accounts, two tokens (since 24 Sep 2026)

The live Worker and the test Worker are on **different free Cloudflare accounts**. Why:
the tests used to share the live account, and a night of test runs used up that
account's free D1 allowance (100,000 row writes a day), so the live site could not save
anything until the midnight UTC reset. Now the tests spend only the test account's allowance.

| | Live | Test |
|---|---|---|
| Account | 369bac… (the first one) | 2b7c42… (made for testing; workers.dev subdomain `ethannikhil661`) |
| Token file | `~/ethan/secrets/cloudflare-api-token` | `~/ethan/secrets/cloudflare-api-token-test` (Workers Scripts edit, D1 edit, account read) |

Never call `wrangler` directly and never export `CLOUDFLARE_API_TOKEN`: every npm script
goes through `node ops/wrangler.mjs <wrangler args>`, which reads the right token file at
the moment of the call (any call with `--env test` gets the test token, every other call
the live one) and puts it only in wrangler's environment, never on screen. The API suite,
the e2e specs (`web/e2e/d1.ts`) and `ops/backfill-looks.ts` use the same helper;
`ops/announce-tunnel.mjs` has each database's account and token file in its list.
`wrangler.toml` pins `[env.test]` to the test account, so a test command run with the live
token fails instead of reaching anything. By hand: `node ops/wrangler.mjs d1 execute
confidence-test --remote --env test --command "SELECT 1"`.

The first test Worker and its D1 (`confidence-test` on the live account,
https://confidence-test.etmarnadi.workers.dev, D1 fc52a0c0-…) are still there, untouched:
nothing deploys to them any more, and the suite and `npm run e2e` refuse that address.

Keys live only in `~/ethan/secrets/<name>`, one file per key (chmod 600). They
are put on the Workers with `node ops/wrangler.mjs secret put NAME [--env test] < ~/ethan/secrets/<file>`
and never go into the repo, a log or a message.

## The five commands

| | Live Worker | Test Worker |
|---|---|---|
| **deploy** | `npm run deploy` | `npm run deploy:test` |
| **migrate** | `npm run migrate` | `npm run migrate:test` |
| **test** | — (the suite refuses the live URL: it would send real mail) | `npm test -- --url https://confidence-test.ethannikhil661.workers.dev` (or the local copy, see "The local copy on the Spark") |
| **logs** | `npm run logs` | `npm run logs:test` |
| **seed** | `npm run seed` | `npm run seed:test` (+ `npm run test:seed` for the test invite codes: dead codes the suite checks never block sign-up) |

What each one does:

- **deploy** — builds that Worker's front end first (`npm run build:web` → `web/dist`, or
  `build:web:test` → `web/dist-test`), then `wrangler deploy` (`--env test` for the test Worker).
  Prints the URL, the assets binding and the cron schedules. `ops/build-web.mjs` runs the
  Vite build in `web/` (installing `web/node_modules` first if it is missing).
- **migrate** — `wrangler d1 migrations apply <db> --remote`. Applies any new file in
  `migrations/` in order; already-applied ones are skipped. Run it before deploying code
  that needs a new table.
- **test** — unit tests (`node --test test/unit/*.test.ts`: the §6 formulas, the four-bar
  score fixtures, Web Push crypto, and the route-table hardening audit), then
  `test/api.test.ts` against the test Worker: 686+ checks over every route, with the real
  models on the Spark, about 12–15 minutes. It makes its own users and deletes them, checks
  nothing is left behind. **Since fix round 1 (R1-12, 27 Sep 2026) it writes nothing by
  default:** only with `--write-live` does it add its line to `PROGRESS.md` and to the **live**
  `/status` (a write to the live D1); `npm run test:api` passes `--no-write`, which always wins.
  With `--write-live`, after three green runs in a row with unchanged code, `/status` says
  `Phase A: all checks passed (N checks, 3 runs in a row)`. The label comes from
  `--phase <X>` (default: the last one used, kept in `log/phase.json`), e.g.
  `npm test -- --url https://confidence-test.ethannikhil661.workers.dev --phase B`; it is not part
  of the green-run fingerprint. `npm test` alone runs only the unit tests.
- **logs** — `wrangler tail`: one JSON line per request (`route, method, status, ms, user_id, d1`,
  never bodies, photos or keys) plus one line per model call. Add `--format json` to see
  each request's CPU time (`cpuTime`).
- **seed** — re-applies the seed data (120 tasks, 3 programs × 66 days, 30 quests,
  24 badges, 60 voice prompts, 200 exercises) with `INSERT OR REPLACE`. The seed SQL is
  built from `src/seed/*.json` by `npm run seed:build`; a fresh database gets it through
  the migrations anyway.

Other: `npm run typecheck`, `npm run api:docs` (rewrites `API.md` from the route table
and the last suite run's examples; exits 1 if the hardening audit finds a gap).
`node ops/backfill-looks.ts [--env test]` fills the looks bar on each user's latest
confidence row (run once per database after migration 0010; safe to repeat).

## Front end (`web/`)

Vite + TypeScript + Preact, no UI library. Its own `package.json`; run these in `web/`
(`export PATH="$HOME/.local/bin:$PATH"` first).

The four commands:

```sh
cd ~/ethan/critique-clone/app/web
export PATH="$HOME/.local/bin:$PATH"
npm run dev     # dev server on http://localhost:5173, /api passed to the TEST Worker (?mock=1 for sample data)
npm run build   # live build → web/dist (npm run build:test → web/dist-test)
npm run e2e     # every Playwright spec against the TEST Worker, walk.spec.ts included (~31 min, measured 26 Sep 2026)
npm run shots   # the Phase G screenshot manifest: 255 files in web/shots/g + MANIFEST.md + AUDIT.md (~45 min)
```

`npm run e2e:walk` runs only the Phase G walk (new user → quiz → plan → task → workout → focus →
scan → chat → friend → settings → delete, about 1 minute). The TEST Worker must be deployed
with the same code first (`npm run deploy:test` in the app folder).

| | |
|---|---|
| `npm run dev` | dev server on http://localhost:5173 with `/dev/components`; `/api` and `/status` are passed to the TEST Worker. Add `?mock=1` for sample data. |
| `npm run build` | live build → `web/dist` (no dev routes) |
| `npm run build:test` | test build → `web/dist-test` (`VITE_DEV_ROUTES=1`: `/dev/components`) |
| `npm test` | unit tests: `clean()`, units, the markdown renderer, the API client's error mapping and SSE parser, the score preview against `test/fixtures/score-fixtures.json` |
| `node scripts/check-style.mjs` | the §8.20 searches (border, shadows, gradients, outline, `<hr`, hex colours) plus watermarks, logs, the word Critique, the Mac user's name, home paths and source maps, over `src`, `public`, `dist`, `dist-test` |
| `node scripts/shots.mjs <url> <out> <paths> [widths]` | full-page screenshots (default widths 320, 360, 390, 768, 1024, 1440, 1920), and fails on sideways scroll, console output or any request to another origin |
| `node scripts/sw-check.mjs <url>` | service worker: installs; a navigation to `/api/health`, `/status` and `/api/*` still reach the Worker; offline pages load with the Offline tile |
| `node scripts/phase-b-check.mjs <url> [--live]` | clicks through the Phase B pages (menu sheet, nav, links, `/age`, sheet focus trap, `?mock=1`) |
| `npm run e2e` | Playwright specs in `e2e/` against the TEST Worker (`E2E_BASE_URL` to override; the live Worker is refused): `phase-c.spec.ts` is the Phase C check (quiz → sign-in code → `/app`, frozen day, tick, second browser signing in on `/signin`), `phase-c-screens.spec.ts` the task sheet on the live API plus screenshots into `shots/phase-c/live`. `e2e/code.ts` adds the test bypass header to the page's own `POST /api/auth/code` and reads the code from the answer (and `apiSignIn` signs a second user in through the API), reading `~/ethan/secrets/test-magic-bypass` in the runner only. Every test user is deleted at the end. **Sign-ins (Fix 1, 26 Sep 2026):** the `auth` bucket allows 10 requests a minute per IP in fixed minutes and every spec runs from the Spark's one IP, so every sign-in starts in a fresh minute: `pageCode` and `apiSignIn` (and so `quizToCode`, `signUp` and both `newUser`s) first call `freshAuthMinute()` in `e2e/code.ts`, the one place this is done (`sameMinute: true` only for a second send inside a sign-in already started, such as a new code after five wrong tries). Every wait of the sign-in steps (`signInWait` in `e2e/flow.ts`: the page load, each quiz screen, the code send, the code field, `/age` and `/app`) has its own limit and fails with what it waited for, the last API answer the page got and the page's address, instead of hanging to the test's timeout. |
| `npm run e2e` (Phase D) | also runs `phase-d.spec.ts`: a routine with Push-Up (bodyweight) and Plank (time) built with the picker, logged and finished (`xp_breakdown.workout` 40, the Today XP line rises by `xp_awarded`), a focus session ended by a break ("Break", +10), a breathing task opened from Today (the task is done), bodyweight and progress photos, screenshots into `shots/phase-d`. About 3 minutes. |
| `npm run e2e` (Phase E) | also runs `phase-e.spec.ts`: one photo through each scan (physique and outfit with "Save to my progress" on: "Photo kept" and the photo loads back; food and posture off: "Photo not kept"), a food photo refused by the physique scan, a scan deleted, the voice coach with a typed transcript (speech recognition taken away), a streamed chat reply and one cut off by leaving the page ("Stopped."), three recipes saved, Stats checked against the API, screenshots into `shots/phase-e`. About 8 minutes (the models are slow). |
| `npm run e2e` (Phase F) | also runs `phase-f.spec.ts`: two users befriend by username (request → accept) and by invite code (instant), a challenge sent and accepted (Ends = the week's Sunday), `/admin` for an admin (made with the TEST admin token, read in the runner) and the 404 screen for a normal user, avatar upload, reminder toggles, data export, push through the test Worker's fake push service (PushManager.subscribe replaced in an init script; row checked in the TEST D1 with wrangler), account delete with the typed DELETE, screenshots into `shots/phase-f`. About 3 minutes. |
| `node scripts/phase-f-mock.mjs <url> <out>` | sample-mode (`?mock=1`) walk of You, Friends, Challenges, Settings and Admin and every `?state=` of the five, screenshots at 390 and 1440 |
| `node scripts/x1-shots.mjs [out]` | fix round 1: the changed screens (landing top, menu and sample day; question 1 with earlier answers; the email and code steps; Today; Train; /signin's wrong code; the 404; Terms; Privacy) at 390, 360 and 1440 from `web/dist-test` served by the script itself (run `npm run build:web:test` first); every API answer is faked or stopped, no Worker is reached. Shots in `shots/x1` |
| `npm run e2e` (fix round 1) | also runs `fix-round-1.spec.ts`: signed out, "Sign in" in the phone menu and under the hero and on the desktop bar, the 404's Home, question 1's "From your earlier answers" and Start over, the wide email step's "What happens next", and no `GET /api/auth/me` from a browser that was never signed in; signed in, `/signin` and `/age` go on to `/app`, the 404 says Go to today, and a friend's `/?invite=` link says who sent it. The user is deleted. |
| `node scripts/phase-e-mock.mjs <url> <out>` | sample-mode (`?mock=1`) walk of the Phase E screens and every `?state=` of Coach, scan, voice, chat, recipes and Stats, screenshots at 390 and 1440 |
| `npm run e2e` (Calendar K) | also runs `calendar.spec.ts` (a new user ticks a task today, looks at tomorrow (no tick boxes; a tick there is refused, 400), goes back to today, to yesterday ("Before you joined"), a week ahead and back, arrow keys; screenshots at 390, 360, 1440 in `shots/k-live`; the user is deleted) and `calendar-landing.spec.ts` (the landing sample's day row on the real date and with the clock on a Wednesday). Shared steps in `e2e/calendar-days.ts`. |
| `npm run e2e` (Part B) | also runs `part-b.spec.ts`: `/start` at 390 and 360 goes straight to question 1 (no invite field, no invite words), question 1 → 2, screenshots into `shots/b`; an old bookmark of the removed invite step lands on question 1; A signs up through the quiz with no code (the code request has no `invite_code`); B opens A's `/?invite=<code>`, signs up, and A and B are friends on both sides (A's code 1 use). Both users deleted. About 30 seconds (26 s measured). |
| `npm run e2e` (Part D) | also runs `part-d.spec.ts`, two tests: (1) the marketing page: the Aivorlabs mark last in the top bar and in the footer, one link to https://aivorlabs.etmarnadi.workers.dev with `target="_blank"`, `rel="noopener"` and the label "Aivorlabs, opens in a new tab"; the word in the nav links' font, size and colour at 500; symbol and word at 1440, the symbol alone at 390, and at 360 the mark at the end of the Menu sheet; the bar one 60 px row with nothing overlapping; the symbol file loads, is under 8 KB, is in `sw.js` and in the worker's cache; a click opens the site in a new tab; the page audit (`e2e/audit.ts`) has no hit about the mark. (2) The email and code steps of `/start/account` and `/signin` and the bottom of Settings carry the small mark; Today, You, Coach, Train, Stats and Ranks have none; a wrong code and a failed send show their words in the text colour, not the green. Screenshots into `shots/d`. The user is deleted. About 1.5 minutes. |
| `npm run e2e` (Part A) | also runs `part-a.spec.ts`, three tests, each started at the top of a fresh minute (the `auth` bucket allows 10 a minute per IP): (1) sign-up with a code (quiz → email → code screen with one numeric one-time-code input and the 60 s countdown → `/app`, `sid` set), then sign-in with a code in a fresh browser on `/signin` (same account); (2) a wrong code ("4 tries left"), then five wrong tries ("Too many wrong tries. Send a new code.", field off, the right code refused) and a new code; (3) an expired code (a 2-second test code). Screenshots of the email and code steps on `/start/account` and `/signin` at 390, 360 and 1440 into `shots/a`, each checked for sideways scroll, overlapping or cut-off controls and the word "invite". The user is deleted; the codes of (2) and (3) are removed from the TEST D1. |
| `npm run e2e` (Phase G) | also runs `walk.spec.ts` (the walk above). Every API response body the page receives is written to `web/log/walk-<time>.jsonl` and searched for the word Critique; both users are deleted and the TEST D1 is checked for leftovers. |
| `npm run shots` | `e2e/shots.spec.ts` then `scripts/g-report.mjs`: a test user with a plan from the Spark and data made through the API, the 25 screens of design spec §10 at 320, 360, 390, 768, 1024, 1440, 1920, the six `?state=` of Today, Train, Focus, Coach, Stats, Friends at 390 and 1440, the task, finish and break sheets and the picker at 390 and 1440 (255 files in `web/shots/g`). Each shot runs the looks-AI and watermark audit on the page (`e2e/audit.ts`); each screen gets the keyboard, reduced-motion, listener, link and `?state=` checks. Writes `web/log/g-audit.json`, `web/shots/g/MANIFEST.md` and `web/AUDIT.md`. |
| `node scripts/record-model-output.mjs [rounds]` | records real model answers (plan, four scans, voice, chat, recipes) from the TEST Worker into `test/fixtures/model-output/`; `npm test` runs them through `clean()` (`test/model-output.test.ts`) |
| `node scripts/g-report.mjs` | rewrites `MANIFEST.md` and `AUDIT.md` from the last `npm run shots` (notes from looking at the screenshots: `web/log/g-notes.json`) |
| `npm run e2e:focus` | `phase-d-focus.spec.ts` only (same as `npx playwright test e2e/phase-d-focus.spec.ts`): two test users run 25-minute focus sessions at the same time, one with the tab "hidden" (an init script overrides `document.visibilityState`) from minute 5 to 10 → "Left early", 0 XP; the other visible → "Done", +30. About 30 minutes. `npm run e2e` leaves it out. |

Deploy from the app folder: `npm run deploy:test` (builds `web/dist-test`) and `npm run deploy`
(builds `web/dist`). The edge serves the new files within about a minute.

- Review switches, TEST build only (`VITE_DEV_ROUTES=1`: `npm run dev`, `web/dist-test`, the
  test Worker; FULL-BUILD-SPEC 8.34): `?mock=1` (kept for the visit; `?mock=0` turns it off)
  reads `src/mock.ts` instead of the API; `?state=loading|empty|error|limit|offline|coach`
  shows that state in every data view. The live build ignores both, and `vite.config.ts`
  swaps `src/mock.ts` for an empty module there, so no sample row is in `web/dist`. The home
  page's look-file tiles live in `src/content.ts`.
- Service worker `sw.js` is written after each build from the files the build produced; it
  never answers `/api`, `/api/*` or `/status`. Manifest: `start_url` `/app`, `scope` `/`.
- Fonts: the 7 files of Barlow Condensed, IBM Plex Mono and Barlow in `web/public/fonts`.
- Home-screen icons: `node scripts/icons.mjs` redraws `public/icons/icon-192.png` and `icon-512.png`.

## Sign-in codes (Part A, 26 Sep 2026)

- `POST /api/auth/code { email, invite_code?, quiz_answers? }` emails a 6-digit code
  (`src/lib/email.ts` `sendSignInCode`: Ethan's Gmail script when set, else Resend; see
  "Sign-in mail (Part C)" below). Always the same answer, known address or not:
  `{ sent: true, expires_in_seconds: 900, resend_after_seconds: 60 }`.
  `POST /api/auth/code/verify { email, code }` signs in or makes the account (with the
  invite and quiz answers the code carried) and sets `sid`.
- Stored: only SHA-256 of code, email and the Worker secret `CODE_PEPPER`, in D1
  `sign_in_codes` (one row per address, migration 0012). 15 minutes; single use; 5 wrong
  tries kill it; 60 s between two codes; at most 3 emails per address in **any** 15 minutes
  (BH-12; a sliding window since fix round 1, R1-10: one `rate_limits` row per email, key
  `ml2:<hash>:<ms>:<random>`); the `auth` bucket. Rules in `src/lib/signin-code.ts`.
- **Sign-in emails a day (fix round 1, R1-2, 27 Sep 2026):** Ethan's Gmail script may send 100
  a day, so the Worker sends at most **80 a day for the whole app** (20 spare for his own check
  emails and because Google counts a rolling 24 hours), **10 a day per connection** and (R2-4)
  **4 an hour per connection**. A connection is an IPv4 address or an IPv6 /64 block. Counted
  in D1 (`rate_limits` keys `day:mail:`, `day:mailip:<connection>` per UTC day and
  `day:mailhr:<connection>` per clock hour, kept 2 days by the hourly clean-up). When the
  script answers that it has 20 or fewer left today, the day is treated as full. Refused: 429
  `email_day_limit` (`reason` all / connection / connection_hour) with "We have sent all the
  sign-in emails we can for today. Try again tomorrow.", "Too many sign-in emails from this
  connection today. Try again tomorrow." or "Too many sign-in emails from this connection this
  hour. Try again in N minutes."; the page shows those words (no "slow down" wait). `MAIL_DAY`
  in `src/lib/ratelimit.ts`.
- **Wrong codes (R1-11, changed by R2-5):** after 20 wrong codes for an address (across all
  its codes, counted over at most 24 hours) the address is paused for 1 hour: 429 `code_locked`
  ("Too many wrong codes for this address. Try again in N minutes.", `reason` wrong_codes on
  `POST /api/auth/code`) from both the verify and the send route, so no code is checked and
  no email is sent. After the hour the count starts again from 0. `WRONG_CODES` in
  `src/lib/ratelimit.ts`.
- Test Worker only: with `x-test-bypass` equal to `TEST_MAGIC_BYPASS`, the code comes back
  in the body, and `x-test-code-ttl` (0-900 s), `x-test-resend-after` (0-60 s) and
  `x-test-count-email: 1` change the rules for that request; `x-test-mail-caps: "<name>
  <perDay> <perIp> [<perIpHour>]"` counts the send toward the day's caps in counters of its own (the test
  Worker otherwise counts no send toward them: it sends no mail). The live Worker has no
  `TEST_MAGIC_BYPASS`, so it never returns a code and ignores those headers
  (`isTestRequest`, proved by `test/unit/part-a.test.ts`).
- Without `CODE_PEPPER` the Worker answers 503 to `POST /api/auth/code` (no code is made).
- The pepper lives in `~/ethan/secrets/confidence-code-pepper` (chmod 600, never printed).
  It is on the TEST Worker and (since the release, 27 Sep 2026) the live Worker. **The live deploy
  order, done on 27 Sep 2026 (PROGRESS "Release"):**
  1. `node ops/wrangler.mjs secret put CODE_PEPPER < ~/ethan/secrets/confidence-code-pepper`
  2. `npm run migrate` (applies 0012, the `sign_in_codes` table)
  3. `npm run deploy`
  4. `curl -s https://confidence.etmarnadi.workers.dev/api/health`, then one real code to
     Ethan's own address on the live site (the only inbox Resend delivers to before part C).

## Sign-in mail (Part C, 26 Sep 2026)

- Every sign-in code goes through `sendSignInCode` (`src/lib/email.ts`). When the two Worker
  secrets `GMAIL_SCRIPT_URL` (the script's web app address, ending in `/exec`) and
  `GMAIL_SCRIPT_SECRET` are **both** set, it posts the code email to Ethan's own Google Apps
  Script (`tools/gmail-sender.gs`), which sends it from his Gmail: free, no domain, any inbox,
  100 recipients a day. Subject `123456 is your Confidence code`, plain text, no links.
- **A slow script counts as sent (Fix 3, 27 Sep 2026):** the Worker waits up to **20 s**
  (`GMAIL_SCRIPT_TIMEOUT_MS`; Google's reply time was measured from 4.9 s to over 20 s, the script
  itself under 2 s). No answer in time, or a reply cut off after Google's 200, is answered as sent
  and logged `gmail_timeout` (or `gmail_cut_off`), with **no** Resend: the script has most likely
  sent it, and Resend would only tell a stranger "could not send".
- Fallback: if either secret is missing, Resend as before. Only when the script **clearly did not
  send** (no answer at all: a network error before any reply; a non-2xx; a page that is not the
  script's JSON; the script saying `ok: false`) is the same email tried once through
  Resend. If that fails too (or there is no Resend key), `POST /api/auth/code` answers 503
  `email_failed` and lifts the 60 s wait. Resend on `onboarding@resend.dev` reaches only
  Ethan's own inbox, so without the script only Ethan's inbox gets codes. **On live since 27 Sep
  2026 02:46 UTC:** both secrets are on the live Worker; the first live code through the script
  logged `{"email":"sent","via":"gmail_script","subject":"sign-in code","left":97}`.
- Log lines say only `via: gmail_script`, the reason word, `fallback`, and the script's
  `left` (emails left today); never the secret, the code, the address or the script's own
  error text. Only sign-in codes use the script (notifications and the admin test email stay
  on Resend), so its 100 a day are kept for sign-ins.
- The script only sends a Confidence code: one address, a subject of that exact shape, a
  short body; its secret is read from Script Properties (`CONFIDENCE_SECRET`), never written
  in the file.
- Secrets on the Spark: `~/ethan/secrets/confidence-gmail-script-secret` (made in Part C, 64
  hex characters, no newline) and `~/ethan/secrets/confidence-gmail-script-url` (written by
  Ethan's step 8 in `FOR-ETHAN.md`). Both chmod 600, never printed.
- Putting it up: Ethan follows `FOR-ETHAN.md` (script.google.com, paste, Script Property,
  deploy as a web app, "Execute as: Me", "Who has access: Anyone"). Then, on the Spark:
  1. `node ops/gmail-script-check.mjs <Ethan's own address>` sends one check email through
     the script and prints `works (N emails left today)` or `does not work: <reason>`.
  2. With an approved live deploy only:
     `node ops/wrangler.mjs secret put GMAIL_SCRIPT_URL < ~/ethan/secrets/confidence-gmail-script-url`
     and `node ops/wrangler.mjs secret put GMAIL_SCRIPT_SECRET < ~/ethan/secrets/confidence-gmail-script-secret`
     (each takes effect on the running live Worker at once).
  3. One real code to an address that is not Ethan's on the live site proves it.
- **Never on the TEST Worker**: it has no `RESEND_API_KEY` and no `GMAIL_SCRIPT_*`, so it sends
  no mail at all (codes come back only with `x-test-bypass`). `test/unit/part-c.test.ts`
  proves the choice (set / not set / fails / times out) with the network faked, the test path
  unchanged, and runs `gmail-sender.gs` with Google's services faked.

## The Aivorlabs mark (Part D, 26 Sep 2026)

Ethan's own company mark, the one allowed exception to the watermark list (never "Built with" or
"Powered by" words). One component, `web/src/components/AivorMark.tsx` (+ `.css`): the symbol and the
word "Aivorlabs", one link to https://aivorlabs.etmarnadi.workers.dev in a new tab. It is only on the
marketing page (top bar, far right, and the footer), the email and code steps of `/start/account` and
`/signin`, and the last line of Settings. The symbol is `web/src/assets/aivorlabs-white-96.png`, a
96 px copy of the Aivorlabs site's `logo-white-tight.png` (4,310 bytes), drawn as a mask in the text
colour around it; Vite gives it a hashed name, so the service worker precaches each new copy. On the
top bar: symbol and word from 561 px, the symbol alone from 390 to 560 px, and under 390 px the mark
moves to the end of the Menu sheet (the bar has no room; widths in `AivorMark.css`).

## The calendar: the day row (K, 26-27 Sep 2026, live since Release 2, 27 Sep 2026 18:35 UTC)

Spec: `../CALENDAR-SPEC-2026-09-26.md`. Built in the worktree `~/ethan/critique-clone/app-calendar`
(branch `calendar`, merged into `master` as 87486c1); checked by the full suite and e2e on the local
copy and by its e2e specs on the TEST Worker (PROGRESS "Release 2").

- **Today** (`/app`): seven days, Monday to Sunday, at the top of the task tile
  (`web/src/components/DayRow.tsx`, a tab list: "Tuesday 22 September, 3 of 6 done"; arrow keys,
  Home and End). Today is picked on open and is the live list as before (tick, untick, skip, the
  sheet, Add a task). Another day is look only (`DayTable.tsx`): a past day is the record (Done,
  Skipped or Missed, the XP each task actually paid, the strip from those numbers); a future day
  shows the plan with "You can tick these off on the day." and no status; a week with no plan
  says "Next week's plan is made on Monday."; a day before the account was made says "Before you
  joined." (even when the week's plan, made for the whole week on the first day, put tasks on it).
  Prev and Next move a whole week (the same weekday is picked; 52 weeks back, 4 ahead); Today goes
  back. Other days load once per visit from `GET /api/plan/day`; offline, a day not loaded yet
  says "Needs a connection" (today still works offline). Logic in `web/src/data/calendar.ts`.
- **Server:** `GET /api/plan/day?date=` (read only, session + 18+, the user's own rows, the user's
  time zone for today, zod, in the route table and the hardening audit; see API.md), and
  `GET /api/plan/today` gained `week[].tasks`, `week[].done` and `joined_on`. **Ticking is on the
  task's own day only now:** `POST /api/tasks/:id/complete|uncomplete|skip` (and a breathing
  session's `plan_task_id`) answer 400 `validation_failed` for any other day ("That day is over.",
  "That day has not come yet."). Before, a task could be ticked up to 7 days back.
- **Landing page** ("A sample day, line by line"): the same row over seven made-up days
  (`web/src/content.ts` `WEEK_PLAN`, `sampleDays`): today (the visitor's date) on open, earlier days
  done or missed, later days planned only; the chart, "XP this week" and the strip agree
  (`web/test/calendar-landing.test.ts`). No week buttons there (one sample week).
- Checks: `test/unit/calendar.test.ts`, `web/test/calendar.test.ts`, `web/test/calendar-landing.test.ts`,
  the API suite's "calendar K" sections, `web/e2e/calendar.spec.ts` and `calendar-landing.spec.ts`
  (in `npm run e2e`), and `node web/scripts/k-shots.mjs <preview url> web/shots/k` (sample-mode
  screenshots and the phone measurements from a local `vite preview` of `web/dist-test`).

## The local copy on the Spark (Release 2, 27 Sep 2026)

The whole test run without spending the TEST account's D1 allowance (one API suite writes about
20,000 of its 100,000 rows a day, one e2e about 5,400): the test Worker (`[env.test]`, the test
build `web/dist-test`) under `wrangler dev --local`, with a **local D1** (a SQLite file in
`.wrangler/local-test`) and the models straight from the gateway on 127.0.0.1:8084 (no tunnel).
No mail can leave (no Resend key, no `GMAIL_SCRIPT_*`). `ops/local.mjs` does it all and runs
wrangler **with no Cloudflare token**, so nothing it does can reach the test or the live D1.

```sh
cd ~/ethan/critique-clone/app && export PATH="$HOME/.local/bin:$PATH"
node ops/local.mjs setup        # .dev.vars from ~/ethan/secrets (chmod 600, git-ignored), every migration
                                #   + test/seed-test.sql into the local D1, llm_base_url = the gateway
node ops/local.mjs start        # builds web/dist-test, starts the Worker on http://localhost:8799
                                #   (listens on 127.0.0.1 only; 8 GB cap; log/local-worker.log; PID file)
node test/api.test.ts --local --url http://localhost:8799 --no-write     # the API suite (~9-12 min)
(cd web && E2E_LOCAL=1 E2E_BASE_URL=http://localhost:8799 npm run e2e)  # every spec (~31 min)
node ops/local.mjs sql "SELECT COUNT(*) AS n FROM users"                  # look into the local D1
node ops/local.mjs stop         # stops that Worker by its exact PID (and the workerd it started)
```

- **Why `localhost`, not `127.0.0.1`:** the `sid` cookie is Secure; the browser sends it over plain
  http to both, but Playwright's API requests (`ctx.request`) only to `localhost` (measured).
- **Guards:** `--local` refuses a remote URL and `--write-live`; a local URL without `--local` is
  refused (its D1 is the local one). `E2E_LOCAL=1` goes only with a local `E2E_BASE_URL`, and a
  local address only with `E2E_LOCAL=1`. Without the switches everything is as before.
  `test/unit/local-mode.test.ts` checks these.
- **What differs from the TEST Worker:** the request-log check (`d1` per request) reads
  `log/local-worker.log` instead of `wrangler tail`; the owner dashboard's hash is of a random
  password (the TEST Worker's hash has no file here; the right-password checks stay skipped as
  there); the fake push service lives on `http://localhost:8799` (the test Worker's own origin is
  allowed with its scheme and port, `src/lib/push.ts`; the live Worker has no such path). The
  suite's read-only looks at the live Worker (health, secret names, the exercise count, no fake
  push service there) still run.
- Put `.dev.vars` away after a run (Release 2 moved it to `attic/release2-local-2026-09-27/`).

## Free-plan budgets (Phase A)

- **Requests.** Only `/api`, `/api/*`, `/status` and (fix round, BH-34) `/assets/*` run the
  Worker and count toward the 100,000 Worker requests a day. `/assets/*` runs it so a
  missing hashed file answers 404 instead of the page; the service worker caches those files
  after the first visit. Every other path is a static asset from the build (an unknown path
  gets `index.html`; `/robots.txt` is a real file); asset requests that never reach the
  Worker are free and unlimited.
- **D1 statements.** 50 per Worker invocation. Every request log line carries `d1` = the
  statements that request ran (`GET /api/plan/today` must stay ≤ 20; the suite checks it
  through `wrangler tail`).
- **D1 writes.** 100,000 rows a day. Rate limiting writes to D1 only for the `auth` bucket
  (`POST /api/auth/code`, `POST /api/auth/code/verify`, login: 10/min per IP) and the `model` bucket (scans, voice, chat
  messages, recipes, plan generate: 120/min per IP), sign-in emails per address (3 in any
  15 minutes, keys `ml2:<email hash>:…`, BH-12 / R1-10), sign-in emails a day (keys `day:mail…`,
  R1-2, R2-4) and wrong codes (keys `day:wrong:…`, R1-11, R2-5). Every other route uses an in-memory token
  bucket per Worker isolate: 240/min per user with a session, 120/min per IP without one
  (BH-40): **best effort** (each isolate counts on its own and forgets when it is recycled),
  no D1 write.
- **Photos.** D1 is 500 MB per database; photos get a 400 MB budget. A photo is at most
  400 KB (the client resizes to 1024 px JPEG q75, 100–300 KB), an avatar at most 200 KB
  (256 × 256 JPEG q80). Each user keeps at most 24 progress photos and 24 saved scan
  photos; the next one is refused (409 `photo_limit`), nothing is deleted for them.
  400 MB ≈ 1,500 photos ≈ 60 users at the caps. Beyond that Ethan needs R2 (a card) or a
  second database. `GET /api/admin/overview` shows `storage` (MB used, count, users).
- **CPU.** 10 ms per invocation nominal. Measured per route in PROGRESS.md (Phase A). If a
  response ever shows error 1102, the fallback order is: chat becomes non-streaming, then
  password login leaves the UI (email code only).

## How the Worker reaches the models

```
Worker ──https──> <random>.trycloudflare.com ──quick tunnel──> 127.0.0.1:8084 gateway
                                                                 /text/*   → 127.0.0.1:8082  gpt-oss-20b (shared, not ours)
                                                                 /vision/* → 127.0.0.1:8083  qwen3-vl-8b
```

- Neither Cloudflare account has a domain, so the tunnel is a free **quick tunnel**. Its
  address changes every time `confidence-tunnel.service` restarts.
- **The announce timer** (`confidence-announce.timer`, every minute) runs
  `ops/announce-tunnel.mjs`: it reads the newest `trycloudflare.com` address from
  `log/tunnel.log` and, when it changed, writes it into D1 `settings.llm_base_url` in
  **both** databases (each with its own account and token). The Worker reads that row (30 s cache) on every model call, so a
  restarted tunnel heals itself with no deploy. **Measured (Phase A, 23 Sep 2026): one
  restart of `confidence-tunnel.service` → new address in both D1s after 41 s, live
  `/api/health` both models online after 64 s** (worst case about 2 minutes: the timer runs
  every minute and the Worker caches the address 30 s). Meanwhile coach routes answer 503
  `coach_offline`; the front end retries once after 5 s, then shows the Coach-offline tile.
- The gateway holds no key; llama-server checks the `Authorization` header (the Worker's
  `LLM_API_KEY` secret).
- The units live in `~/ethan/units/` (symlinked into `~/.config/systemd/user/`):
  `confidence-vision`, `confidence-gateway`, `confidence-tunnel`, `confidence-announce`
  (.service + .timer); `confidence-tunnel-heal` (.service + .timer) lives in `ops/units/`. The 20b and 120b servers are someone else's: never stop, restart
  or edit them or their units in `~/ethan/llm/units/`.

## The tunnel heals itself (Fix 2, 27 Sep 2026)

- **What:** `confidence-tunnel-heal.timer` runs `ops/heal-tunnel.mjs` every minute. It asks the tunnel's
  current public address for `/text/v1/models` and `/vision/v1/models` with the model key, the way the Worker's
  `/api/health` does. After **3 failed checks in a row**, while the gateway itself answers on 127.0.0.1:8084,
  it restarts **only** `confidence-tunnel` (at most once every 5 minutes), waits for the new address and runs the
  announce once, so both D1s hear it at once. It does not trust a live cloudflared: on 26 Sep 2026 18:10-19:40 UTC
  cloudflared stayed alive printing "Tunnel not found" and both models were offline until a restart by hand.
- **Proof (27 Sep 2026 01:17-01:21 UTC, `ops/tunnel-fault-test.mjs`):** cloudflared paused 4 minutes; the heal
  restarted the tunnel after 3 misses; the test and live Workers said both models online **17 s after the fault
  ended**.
- **Where:** the log is `log/heal.log` (one `RESTARTED` line per restart, a short line per failed check, an `ok`
  line at most once an hour); its count is in `log/.heal.json`. The units are in `ops/units/`, symlinked into
  `~/.config/systemd/user/`.
- **The announce reads only the tunnel's own address**, the one in cloudflared's banner box: never
  `https://api.trycloudflare.com` and never an address out of an error line; the latest good one wins.
- **Turn it off:** `systemctl --user disable --now confidence-tunnel-heal.timer` (on again: `enable --now`).

## If `/api/health` says a model is offline

Look first, change nothing you do not own:

```sh
systemctl --user status confidence-vision confidence-gateway confidence-tunnel confidence-announce.timer
tail -5 ~/ethan/critique-clone/app/log/announce.log      # last address written, errors
grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' ~/ethan/critique-clone/app/log/tunnel.log | tail -1
```

1. **Tunnel or gateway down** → `systemctl --user restart confidence-tunnel` (or
   `confidence-gateway`). Wait two minutes for the announce timer; health heals itself.
2. **Address not written** (announce log shows an error) → run it by hand:
   `~/.local/bin/node ops/announce-tunnel.mjs --force`.
3. **vision_model offline** → `systemctl --user restart confidence-vision` (our own
   llama-server on 8083; takes about a minute to load).
4. **text_model offline** → that is the shared gpt-oss-20b on 8082. Do **not** restart
   it; tell Ethan. Meanwhile plans fall back to the program plan, and the coach routes
   answer 503 `coach_offline`.
5. Health caches the ping for 30 s, so check again after half a minute.

While a model is offline the app keeps working without it: plans come from the
program, and every coach route says 503 `coach_offline` (nothing is charged to the
user's daily limits).

## Layout

`src/app.ts` (the Hono app, every route mounted) · `src/index.ts` (Worker entry + crons) ·
`src/routes/*` (one file per §4 section) · `src/lib/*` (auth, sessions, rate limits,
model gateway `llm.ts`, XP, plans, push, notifications…) · `src/prompts/*` (one file per
model prompt with its JSON schema) · `src/seed/*.json` · `migrations/*.sql` ·
`test/` (unit tests, the API suite, drawn/CC0 fixtures) · `ops/` (tunnel announcer,
seed builder, prompt tuning, model timing, `gen-api.ts` + `route-table.ts`).
