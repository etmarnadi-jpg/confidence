# Confidence app — backend

A Cloudflare Worker (Hono + zod + D1, free plan) and two local AI models on the
Spark. No R2, no paid APIs, no payments.

| | Live | Test |
|---|---|---|
| Worker | `confidence` | `confidence-test` (`[env.test]` in `wrangler.toml`) |
| URL | https://confidence.etmarnadi.workers.dev | https://confidence-test.etmarnadi.workers.dev |
| D1 | `confidence` (ed3bfadb-4c02-47ef-ba3e-74dc221510a4) | `confidence-test` (fc52a0c0-d30f-49e7-8b37-88daad7ae8df) |
| Crons | `0 12 * * 1` weekly, `0 * * * *` hourly | `0 12 * * 1` only (the suite runs the hourly one on demand) |
| Sends mail | yes (Resend) | never (no Resend key) |
| Test bypass | never | `TEST_MAGIC_BYPASS` |

- Status: https://confidence.etmarnadi.workers.dev/status (plain text, the last test run)
- Health: https://confidence.etmarnadi.workers.dev/api/health
- Every route: [API.md](API.md) (generated). Build history: [PROGRESS.md](PROGRESS.md).
- Spec: `../BACKEND-SPEC.md`.

## Before any command

Run everything from `~/ethan/critique-clone/app`. Node is `~/.local/bin/node`
(Node 22, runs `.ts` files directly). wrangler needs the Cloudflare token from
the secrets folder, read at the moment of the call, never printed:

```sh
cd ~/ethan/critique-clone/app
export PATH="$HOME/.local/bin:$PATH"
export CLOUDFLARE_API_TOKEN=$(cat ~/ethan/secrets/cloudflare-api-token)
```

Keys live only in `~/ethan/secrets/<name>`, one file per key (chmod 600). They
are put on the Workers with `wrangler secret put NAME < ~/ethan/secrets/<file>`
and never go into the repo, a log or a message.

## The five commands

| | Live Worker | Test Worker |
|---|---|---|
| **deploy** | `npm run deploy` | `npm run deploy:test` |
| **migrate** | `npm run migrate` | `npm run migrate:test` |
| **test** | — (the suite refuses the live URL: it would send real mail) | `npm test -- --url https://confidence-test.etmarnadi.workers.dev` |
| **logs** | `npm run logs` | `npm run logs:test` |
| **seed** | `npm run seed` | `npm run seed:test` (+ `npm run test:seed` for the test invite codes) |

What each one does:

- **deploy** — `wrangler deploy` (`--env test` for the test Worker). Prints the URL and the cron schedules.
- **migrate** — `wrangler d1 migrations apply <db> --remote`. Applies any new file in
  `migrations/` in order; already-applied ones are skipped. Run it before deploying code
  that needs a new table.
- **test** — unit tests (`node --test test/unit/*.test.ts`: the §6 formulas, Web Push
  crypto, and the route-table hardening audit), then `test/api.test.ts` against the test
  Worker: 647 checks over every route, with the real models on the Spark, about 12
  minutes. It makes its own users and deletes them, checks nothing is left behind, and
  writes its line to `PROGRESS.md` and to the **live** `/status`. After three green runs
  in a row with unchanged code, `/status` says `Phase 6: all checks passed (N checks, 3 runs in a row)`.
  `npm test` alone runs only the unit tests. `--no-write` runs the suite without touching
  `PROGRESS.md` or `/status`.
- **logs** — `wrangler tail`: one JSON line per request (`route, method, status, ms, user_id`,
  never bodies, photos or keys) plus one line per model call. Add `--format json` to see
  each request's CPU time (`cpuTime`).
- **seed** — re-applies the seed data (120 tasks, 3 programs × 66 days, 30 quests,
  24 badges, 60 voice prompts, 200 exercises) with `INSERT OR REPLACE`. The seed SQL is
  built from `src/seed/*.json` by `npm run seed:build`; a fresh database gets it through
  the migrations anyway.

Other: `npm run typecheck`, `npm run api:docs` (rewrites `API.md` from the route table
and the last suite run's examples; exits 1 if the hardening audit finds a gap).

## How the Worker reaches the models

```
Worker ──https──> <random>.trycloudflare.com ──quick tunnel──> 127.0.0.1:8084 gateway
                                                                 /text/*   → 127.0.0.1:8082  gpt-oss-20b (shared, not ours)
                                                                 /vision/* → 127.0.0.1:8083  qwen3-vl-8b
```

- The Cloudflare account has no domain, so the tunnel is a free **quick tunnel**. Its
  address changes every time `confidence-tunnel.service` restarts.
- **The announce timer** (`confidence-announce.timer`, every minute) runs
  `ops/announce-tunnel.mjs`: it reads the newest `trycloudflare.com` address from
  `log/tunnel.log` and, when it changed, writes it into D1 `settings.llm_base_url` in
  **both** databases. The Worker reads that row (30 s cache) on every model call, so a
  restarted tunnel heals itself in about two minutes, with no deploy.
- The gateway holds no key; llama-server checks the `Authorization` header (the Worker's
  `LLM_API_KEY` secret).
- The units live in `~/ethan/units/` (symlinked into `~/.config/systemd/user/`):
  `confidence-vision`, `confidence-gateway`, `confidence-tunnel`, `confidence-announce`
  (.service + .timer). The 20b and 120b servers are someone else's: never stop, restart
  or edit them or their units in `~/ethan/llm/units/`.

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
