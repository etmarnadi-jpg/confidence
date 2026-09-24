# Move the TEST Worker to its own Cloudflare account (24 Sep 2026)

Why: all tests shared the live account's free D1 quota (100,000 row writes a day) and used
it up; the live site could not save anything until the reset. Ethan made a second free
account for testing. Token: ~/ethan/secrets/cloudflare-api-token-test (Workers Scripts edit,
D1 edit, account read; its only account is NOT 369bac…; workers.dev subdomain
`ethannikhil661`). The live token stays ~/ethan/secrets/cloudflare-api-token.

Target: test Worker `confidence-test` on the new account at
https://confidence-test.ethannikhil661.workers.dev, with its own D1 `confidence-test`.

1. wrangler.toml: `[env.test]` gets the new `account_id` and the new D1 `database_id`;
   live settings unchanged. Every `*:test` npm script and every test/ops script that calls
   wrangler for the TEST env uses the test token (e.g. a small wrapper or env switch that
   reads cloudflare-api-token-test for --env test and cloudflare-api-token otherwise). Never
   print either token.
2. Create D1 `confidence-test` on the new account; apply every migration; seed
   (`npm run seed:test` + `npm run test:seed`); `node ops/backfill-looks.ts --env test`.
3. Secrets on the new test Worker, from ~/ethan/secrets as the old one had them: LLM_API_KEY,
   SESSION_SECRET (test-session-secret), ADMIN_TOKEN (test-admin-token), TEST_MAGIC_BYPASS,
   VAPID keys. ADMIN_DASHBOARD_HASH: do NOT create it yourself; say in the report that the
   manager must put it (the manager has the hash procedure). No RESEND key (test never mails).
4. `ops/announce-tunnel.mjs` writes `settings.llm_base_url` to the live D1 and the NEW test
   D1 (with the right token each); run it once with --force; the new test /api/health shows
   both models online.
5. Replace the old test URL (confidence-test.etmarnadi.workers.dev) everywhere it is used as
   the default target: test/api.test.ts, web e2e config and specs, web scripts, README,
   vite dev proxy, APP_ORIGIN of env.test. The suite must still refuse the live URL.
6. Crons on the new test Worker as before (weekly only).
7. The OLD test Worker and old test D1 on the live account: leave them in place, untouched
   (the manager decides later); nothing may deploy to them any more.
8. Verify on the new test Worker: full API suite three green runs (`--phase G`; the owner
   dashboard's three password checks will skip unless DASHBOARD_PASSWORD is set, that is
   fine), then `npm run e2e` all specs green (wait 75 s after the suite). Test users deleted.
   Live Worker: untouched except nothing; confirm live /api/health still ok.
9. README: the test account, the two tokens, why. PROGRESS: a "Test account move (24 Sep)"
   record. One commit "Move the test Worker to its own account" with the Co-Authored-By line.
