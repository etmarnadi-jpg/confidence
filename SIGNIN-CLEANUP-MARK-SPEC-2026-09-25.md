# Spec: email-code sign-in, no invite gate, the landing page cleanup, the Aivorlabs mark. 25 September 2026

**Ethan's words, 25 September 2026:** "it genuinely needs an invite code ... we should remove that, and make
it so it can use email instead, you put in your email and it sends a verification code, and this way there
are personal profiles." And: "the confidence app ... should have the aivor labs water mark, with the symbol
as well." Plus an outside review of the landing page (part C, all eight points, copied in full).

Folder: `~/ethan/critique-clone/app` (git). Read first: `app/PROGRESS.md` (top), `app/API.md`, `app/README.md`,
`WEBSITE-PREFERENCES.md` (the looks-AI list and the watermark list stay law, with the one exception in part D).

## A. Sign in with an emailed 6-digit code (replaces the magic link)

Each person gets their own account (their own profile, XP, friends, scans) by typing their email and then
the code that arrives. No link to click: on an iPhone a link opens in whatever browser Mail picks and the
new session lands in the wrong one. A code keeps them in the tab they started in.

1. `POST /api/auth/code { email, quiz_answers? }` sends a 6-digit code. Store only a hash (SHA-256 of
   code + a Worker secret `CODE_PEPPER`) in a D1 table `sign_in_codes` (email, code_hash, attempts,
   sent_at, expires_at). 15 minutes to use it; single use; at most 5 wrong tries, then the code is dead;
   a new code no sooner than 60 s after the last; keep BH-12 (at most 3 emails per address in 15 min) and
   the `auth` rate bucket. Always answer the same way whether the address is known or not.
2. `POST /api/auth/code/verify { email, code }` checks in constant time, deletes the code, and either signs
   in the existing user or creates a new user (with the carried quiz answers, exactly as the magic-link
   verify does today), then sets the same `sid` session cookie.
3. Retire `POST /api/auth/magic-link` and `GET /api/auth/verify`: routes, front end and tests. Move the
   removed code to `attic/` with a note (never delete). Password login (`/api/auth/login`,
   `/api/auth/password`) stays as it is for anyone who set a password.
4. Front end: the account step of `/start` and `SignIn.tsx` become one field (email), then a code screen:
   one input, `inputmode="numeric"`, `autocomplete="one-time-code"` (iPhone offers the code from Mail),
   "Send a new code" after 60 s, "Use a different email". Plain error words for wrong / expired / too many tries.
5. Test Worker: the code comes back in the response body only with the existing `x-test-bypass` header,
   the way the magic link does today. Never on the live Worker.

## B. No invite gate

1. Remove sign-up by invite only: the `invite_only` setting (D1 `settings`, `admin.json`), the
   `/start/invite` step (`InviteStep` in `Quiz.tsx`), the `invite_required` error everywhere, the admin
   toggle, and `invite_only` in `/api/health`. Anyone with an email can join.
2. **Keep friend invites.** `/?invite=<CODE>` still makes the two people friends after sign-up
   (`POST /api/invite/redeem`, `landing.ts`). That is a social feature, not a gate.
3. Ethan tried it on his iPhone on 25 Sep and was asked for an invite code while `/api/health` said
   `invite_only: false`. Find out why (for example, the page assuming "invite only" when the health call
   fails) and write the cause in PROGRESS. Part B removes the step either way.

## C. Mail that reaches everyone, with no domain to buy

Today `FROM_EMAIL = onboarding@resend.dev`. Resend only delivers that to the account owner, so no stranger
ever gets a sign-in email. The Bible site already solved this: `~/ethan/vpp/bible-site/app/auth-core.mjs`
(`mailConfig`, `sendCode`, `sendViaGmailScript`) and `app/tools/gmail-sender.gs` send through a Google
Apps Script on Ethan's own Gmail: free, no domain, 100 recipients a day. Port that route:
Worker secrets `GMAIL_SCRIPT_URL` + `GMAIL_SCRIPT_SECRET` win when set; Resend stays the fallback.
Subject `123456 is your Confidence code`. Write the steps for Ethan to put up Confidence's own script
(Ethan clicks, a few minutes) into FOR-ETHAN.md. Until he does, say plainly: "only Ethan's inbox gets codes".

## D. The Aivorlabs mark (Ethan's own brand, allowed on purpose)

The watermark list bans tool badges ("Built with", "Powered by" and so on). This is not one of them: it
is Ethan's company. Same pattern as the Bible site (`AIVORLABS-MARK-SPEC-2026-09-24.md` there):
- Files: small (about 96 px) copies of `~/ethan/vpp/products/aivorlabs-site/public/assets/img/logo-white-tight.png`
  (dark app); originals untouched.
- The marketing page: in the top bar at the far right, the symbol plus the word "Aivorlabs", in the bar's
  own font, size and colour (not bold, no accent colour), one link to https://aivorlabs.etmarnadi.workers.dev,
  new tab, label "Aivorlabs, opens in a new tab". Also in the footer: symbol + "Aivorlabs".
- Inside the app: the sign-in / code screens and the bottom of Settings: small symbol + "Aivorlabs". Not on
  every screen; the app stays clean.
- Phones (360, 390): nothing wraps or overlaps; if the top bar is full, the symbol alone on phones.

## E. The landing page cleanup (the outside review, every point)

1. Label the sample dashboard as an example: a small tag "Example: what your day looks like" above the
   score card and the task table; remove the "YOU" badge from the ranks table.
2. A "How it works" section right under the top: three steps, take the quiz, get a daily plan, watch your
   score change.
3. Visitor menu: "How it works / A sample day / Ranks / FAQ" instead of "Score / Today / Ranks / Start".
4. Fewer boxes: remove the "120 / 66 / 7 / $0" row ($0 is said at the bottom); the four weekly stats in one
   row, not a 2x2 grid; more space between sections instead of boxes inside boxes.
5. Each section's small caption directly under its heading (not far right).
6. Ranks table: the motto next to the XP number (or drop the mottos); nothing 700 px away.
7. Grey text brighter: table headers, mottos, footer at least 4.5:1 contrast on the black, measured.
8. Numbers that add up: the weekly chart's "today" matches the date shown; "XP this week" possible for
   that day of the week at 155 XP a day max; the Titan rank's words match its XP (15,000 XP at 155 a day is
   about 97 days, so "about three months", not "half-year"). Recheck every other number on the page the same way.
The reviewer did not check phones or the quiz: check both (390 and 360 wide), fix anything broken.
Keep the look (black, WEBSITE-PREFERENCES.md); this is clearing clutter, not a redesign.

## Done when

- Unit, web and tsc clean; the full suite on the TEST Worker green three runs in a row; `npm run e2e`
  green, with the flows rewritten for codes (sign-up with a code, sign-in with a code, wrong code,
  expired code, 5 wrong tries, friend invite link still makes friends, no invite step anywhere).
- Screenshots at 390, 360 and 1440 of: the landing page (top, how it works, sample day, ranks, footer),
  the email step, the code step, Settings with the mark. Looked at before reporting.
- Deployed to the live Worker only after all of that is green; `/api/health` ok after; one real code
  sent to Ethan's own address through the live site (the only inbox that works before part C's step).
- PROGRESS.md, API.md, README.md and FOR-ETHAN.md brought level. Commits per part.
- Rules: the test Worker for tests (its own account; the live D1 allowance is not for testing); never
  print a key; never touch llama-a/b, bible-*, robot-*, ports 4000/4100/8081-8083; the gateway on 8084
  and its tunnel only if a part really needs it; never delete a file, move it to attic/.
