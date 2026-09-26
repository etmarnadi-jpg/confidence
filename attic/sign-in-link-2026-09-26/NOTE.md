# The magic link (retired 26 September 2026, Part A)

What it was: sign-in by a link in an email. `POST /api/auth/magic-link { email, invite_code?,
quiz_answers? }` stored a hashed token in the D1 table `magic_links` and mailed
`/api/auth/verify?token=...`; opening it (`GET /api/auth/verify`) signed the person in or made
the account, set the `sid` cookie and redirected to `/?signed_in=1` (or, for a bad or used link,
`/?signed_in=0&error=invalid_link`, which the page turned into "That link has expired. Send a
new one." on /signin). The test Worker returned the link in the body (`verify_url`) when the
request had the `x-test-bypass` header.

Why it went: Ethan, 25 September 2026: "you put in your email and it sends a verification
code". On an iPhone a link opens in whatever browser Mail picks, so the new session landed in
the wrong browser. Spec: `../../../SIGNIN-CLEANUP-MARK-SPEC-2026-09-25.md`, section A.

What replaced it: an emailed 6-digit code (`POST /api/auth/code`, `POST /api/auth/code/verify`,
D1 table `sign_in_codes`, migration 0012; front end `web/src/components/CodeStep.tsx`). The
quiz answers and a friend's invite code ride on the code the way they rode on the link.
Password login (`/api/auth/login`, `/api/auth/password`) is unchanged.

What stayed: the D1 table `magic_links` (nothing writes to it; its last rows are cleared by the
hourly cleanup a day after they expired, and until then they are still exported and deleted
with the account). The Worker secret `TEST_MAGIC_BYPASS` keeps its name (it now lets the test
Worker return the code).

The files here are copies of the removed code, taken from commit c3cd9fa (the last commit
with the link). They are history, not code: nothing imports them.

| File | Was in |
|---|---|
| `auth.magic-link-and-verify.ts.txt` | `src/routes/auth.ts` (the whole file as it was; the two routes are near the top) |
| `SignIn.link.tsx.txt` | `web/src/screens/SignIn.tsx` |
| `Account.link.tsx.txt` | `web/src/screens/Account.tsx` |
| `onboarding.sendLink.ts.txt` | `web/src/data/onboarding.ts` (`sendLink`) |
| `landing.linkErrorNote.ts.txt` | `web/src/shell/landing.ts` (`linkErrorNote`, `signed_in=0`) |
| `App.LinkFailed.tsx.txt` | `web/src/App.tsx` (`LinkFailed`) |
| `e2e-magic.ts.txt` | `web/e2e/magic.ts` (moved here with git mv) |
| `e2e-flow.quizToLink.ts.txt` | `web/e2e/flow.ts` (`quizToLink`) |
| `api.test.link-sections.ts.txt` | `test/api.test.ts` (the whole suite as it was: the link sections, the BH-12 section on links) |
| `sw-check.verify-navigation.mjs.txt` | `web/scripts/sw-check.mjs` (the verify-link navigation check) |
