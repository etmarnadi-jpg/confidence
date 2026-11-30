# Confidence

**A self-improvement app that measures confidence from what you actually did, not what you said.**
Live at **[confidence.etmarnadi.workers.dev](https://confidence.etmarnadi.workers.dev)**

A 3-minute quiz builds your plan. You get daily tasks across fitness, mindset, social and looks, and every Monday your score out of 100 is rebuilt from the tasks you finished. There are ranks, a weekly calendar, and challenges with friends.

## How it's built

| Part | What |
|---|---|
| API | Cloudflare Worker with **Hono** and **zod**: 138 routes, all listed in [API.md](API.md) (generated from the code) |
| Database | **D1 (SQLite)**, schema in [`migrations/`](migrations) |
| Front end | **Vite + TypeScript + Preact**, served by the same Worker as static assets |
| AI | Two models on our own GPU server, reached through a link that repairs itself in about 17 s if it drops |
| Jobs | A weekly cron rebuilds every score; an hourly cron handles reminders |

## The parts I'm proudest of

- **A hardening audit with 0 gaps.** [`ops/route-table.ts`](ops/route-table.ts) checks every route: it has to be rate-limited, require sign-in where needed, enforce the age gate where needed, and validate every body and query string with zod. A new route that skips any of these fails the audit.
- **Sign-in without passwords.** A 6-digit code is emailed to you, and codes are stored hashed with a server-side pepper. Sign-in attempts are rate-limited.
- **Tests that can't touch real users.** Live and test run on **separate Cloudflare accounts** with separate databases, so a night of test runs can never use up the live site's quota. The test suite refuses to run against the live URL, because it would send real email.
- **Every release is checked first:** unit tests, API checks against the test Worker, and Playwright browser tests ([`web/e2e/`](web/e2e)). The last run is published at [`/status`](https://confidence.etmarnadi.workers.dev/status).

## Working on it

`npm ci`, then `npm run typecheck`. The unit, API and browser suites are described in [docs/OPS.md](docs/OPS.md), the operations sheet (deploys, migrations, the two accounts). The API and browser suites need a test Worker of your own.

Built by Ethan Marnadi ([@etmarnadi-jpg](https://github.com/etmarnadi-jpg)).
