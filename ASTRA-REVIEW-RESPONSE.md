# What was done with Astra's review (22 September 2026)

> **RECORD, not instructions** (finished or superseded; kept as history). The current truth is in ~/ethan/TRUTH.md. <!-- TRUTH-CHECK: history file -->


Astra (Codex, gpt-5.6-sol, high) reviewed FULL-BUILD-SPEC v1 and
BACKEND-REST-SPEC v1: 3 blockers, 34 must-fixes, 10 should-fixes, 2 nits.
Every item, and where the fix now lives. F = FULL-BUILD-SPEC v2,
R = BACKEND-REST-SPEC v2.

| # | Fix |
|---|---|
| 1 | R12: measure again, cut export and chat CPU, trip-wire on error 1102 with a fallback order. Not a build blocker: 2,518 requests passed; enforcement is a risk, tracked in F §7. |
| 2 | R7: `GET /api/quiz` becomes public. |
| 3 | R8: quiz answers travel in the magic-link body and are applied on verify; `auth/me.onboarding` drives the shell (F §1.5). No empty accounts. |
| 4 | F §1.4: three separate 429 mappings. |
| 5 | F §1.4, §1.5: `return_to` kept and used when same-origin. |
| 6 | F §8.1: `/age` screen defined. |
| 7 | F §8.2: no "How" table; recurrence only at creation; delete asks one/series. |
| 8 | R3: `streak_freezes` table, written by the freeze route. |
| 9 | R2: focus_minutes = actual elapsed capped; R4: one enum with `running`; labels fixed. |
| 10 | F §8.5: a break ends the session; 15:00 break countdown client-side; heartbeat on visibilitychange; server rule decides. |
| 11 | F §1.6, §8.3: the save toggle sits before the Scan button. |
| 12 | F §8.4: per-tool layouts from returned fields only, with refusal copy. |
| 13 | F §8.7: goal mapping and one "Save these". |
| 14 | F §8.8, §3: XP total from /api/xp, volume from workouts/stats, no calorie target band. |
| 15 | F §3: Train reads plan/today.week_totals; live workout reads stats.bests once. |
| 16 | F §8.12: filters match the backend categories. |
| 17 | F §8.10: "Until Sunday". |
| 18 | R9: two notify booleans; time zone sent after first sign-in. |
| 19 | R1: exact formula, missing-answer and clamp rules. |
| 20 | R10: 400 KB per photo, 24 + 24 per user, storage in admin overview, budget in README and F §6.5. |
| 21 | R11: D1 limiter only for auth and model routes; in-memory elsewhere. |
| 22 | R2: 20-statement budget, counted and logged per request, asserted by the suite. |
| 23 | R1: no GET writes; one-off backfill script; R15 rollout order. |
| 24 | R5: `["/api", "/api/*", "/status"]`, six path checks. |
| 25 | F §1.9: precache from Vite's manifest; no cached data promised; F §8.16. |
| 26 | F §1.9: feature-detect, home-screen sentence, subscribe in the tap, SW handlers; proven in G-Ethan. |
| 27 | F §1.7: honest wording; fallback on unsupported, denied, error, offline. |
| 28 | F §1.11, §8.11: dvh with fallback, safe areas, keyboard check. |
| 29 | F §1.8: full SSE parsing rule with the exact event shapes from llm.ts. |
| 30 | R13: measured on a tunnel-only restart; F §1.4 retry once after 5 s. |
| 31 | F Phase B: `/dev/components` in the test build only, via VITE_DEV_ROUTES. |
| 32 | F Phase B: uses the design spec §14.3 allowlist. |
| 33 | F Phase C: Node-side helper with the bypass, never in page code. |
| 34 | F Phase G split into G-manager and G-Ethan; "ready for Ethan", never "green". |
| 35 | F §1.13: `clean()` on displayed model text; fixtures audited in G.2. |
| 36 | F §8.6: six state tiles; general Offline separate from Coach offline. |
| 37 | R15: one exact minimum, 685, itemised. |
| 38 | R1: five complete fixtures with overall score and four bars. |
| 39 | F §8.15: fixed order, highest green, tie rule. |
| 40 | R5: assets are free; only Worker paths count. |
| 41 | R5: wrangler pinned ^4.136.0, dry-run both envs. |
| 42 | F Phase C: browser navigation to the link, then the cookie on auth/me. |
| 43 | F §8.13: "Recent scans". |
| 44 | F §8.9: username → request, code → redeem, with copy. |
| 45 | F Phase G.1: finite manifest, 255 screenshots. |
| 46 | F header: models pinned; G.3 parity against RESEARCH.md's 47 rows. |
| 47 | F §1.10: one AudioContext resumed on first tap. |
| 48 | F §8.14: date from the route. |
| 49 | F §0: three runs. |

Not changed on purpose: FRONTEND-DESIGN-SPEC.md itself is untouched; F §8
overrides it for the listed items so the 808-line file keeps its history.
