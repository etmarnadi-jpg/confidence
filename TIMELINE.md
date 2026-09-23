# Timeline — one Opus 5 builder session on the Spark

> 21 September 2026, later: Ethan said backend first, backend only. That
> build is BACKEND-SPEC.md §8: 6 phases, 24–29 session hours, about 4
> building days. The full-product timeline below stays for after that.


21 September 2026, version 3: free app, local models on the Spark, free
hosting. Basis: SPEC.md v3, 47 researched features, one Opus 5 session at
high effort, Ethan checks each phase on his phone.

## The answer
- Building time: about 30 hours of the session working, 35 with fixes.
- Working for Ethan on his phone: end of building day 4.
- Open to other people (invite code): end of building day 6, then 3 days
  of testers.
- Calendar: 2 weeks. About half of two weeks' Opus allowance on Max 20x.
- Running cost: $0. Cloudflare free plan, models on the Spark, browser
  speech, Resend free email. Only optional cost: a domain, about $10 a year.

## Phase by phase
| Phase | What gets built | Session hours | Ethan's check | End of day |
|---|---|---|---|---|
| 0 | Keys, free Cloudflare setup, vision model on the Spark, tunnel | 2–3 | Link opens, health page says both models online | 1 |
| 1 | Sign-up, five tabs, profile, delete, home-screen install | 3–4 | Sign up on phone | 1 |
| 2 | Quiz, weekly plan, tasks, XP, ranks, badges, quests, sounds | 5–6 | Do 3 tasks, see XP | 2 |
| 3 | All 7 coach features on the local models | 6–7 | One photo through each, under 20 s | 3 |
| 4 | Workout, focus timer, breathing, stats | 5–6 | Log a workout, run focus | 4 |
| 5 | Friends, challenges, invite codes, admin page, push, legal | 3–4 | Two accounts, limit at scan 11 | 5 |
| 6 | Look pass against the screenshots, twice | 3–4 | Looks like the app | 6 |
| 7 | Five testers for 3 days, fixes | 3–4 | Says go live | 9–10 |

Session hours total: 30–38. A "building day" = about 6 hours of the session
working with Ethan checking in between.

## What changed from version 2
- No payments at all: Stripe phase gone (saves 2 hours).
- Local models instead of Claude: adds 2 hours in Phase 0 (download the
  vision model, tunnel) and 1–2 hours in Phase 3 (local models need more
  prompt tuning to give clean answers). Net: about the same total.

## The trade-offs Ethan is accepting
1. Scans are less accurate than with Claude. Local 8B vision model.
2. The app's AI only works while the Spark is on and online. Plan, tasks,
   XP, workout, focus all keep working; only Coach shows "offline".
3. One Spark serves maybe 20–50 people a day comfortably. Invite-only
   switch is on by default so it does not get overrun.

## What must exist before Phase 0 can start (Ethan's step)
| File in ~/ethan/secrets | Exists today? |
|---|---|
| cloudflare-api-token | no — needed in Phase 0 |
| resend-api-key | no — needed in Phase 1 |
| llm-api-key | builder copies it from ~/ethan/llm/secrets |
| cartesia-api-key | yes, not needed now |
| stripe-secret-key | yes, not needed now |

Decisions (the spec assumes these if he says nothing):
1. Free for everyone, invite-only switch on.
2. Age: 18+.
3. Name and domain: "Confidence" on workers.dev until he picks one.

## Not proven
- That the Spark's llama.cpp build runs Qwen3-VL-8B (vision). Phase 0 proves
  it in its first 30 minutes; if not, the builder tries Gemma 4 vision.
- The 24–40 Opus hours per week figure for Max 20x. `/usage` shows the meter.
