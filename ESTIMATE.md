# Critique AI clone — cost, time, usage, and the promise

20 September 2026. Source for the PDF on the Desktop.

## The promise
YES — everything on the Coach, Home, Workout, Profile and Friends tabs can be
built as a website, working the same way, looking the same way.

NO — app blocking cannot. A website cannot lock other apps on a phone. You get
a focus timer with XP instead. That is the only feature that does not carry over.

And one honesty: photo scans are a guess, same as theirs. Their reviews say
"hallucinating a bit". Ours will too. Body fat is shown as a range, not a number.

## Time
| Stage | Days | What you can do at the end |
|---|---|---|
| Phase 1 accounts | 1–2 | Sign up on your phone, see the five tabs |
| Phase 2 plan + XP + rank | 3–4 | Do tasks, earn XP, climb ranks |
| Phase 3 coach scans | 5–6 | Scan meals, outfits, physique, posture, voice, chat |
| Phase 4 workout, focus, stats | 7–8 | Log gym, run focus sessions, see charts |
| Phase 5 payments + friends | 9–10 | Take money, compete with friends |
| Phase 6 look pass + testers | 11–14 | It looks like the app; strangers used it |

Working for you: end of day 8. Taking money from strangers: end of day 14.
These are building days. Spread over your usage limits (below) it is about
three calendar weeks.

## Usage off your Max 20x plan
Max 20x = $200/month, about 24–40 Opus hours a week, resets weekly.
This build ≈ 25–35 Opus hours total. Not verified against the meter.

| How you run it | Share of weekly limit | Extra cost |
|---|---|---|
| One week, Claude builds everything | 75–100% of the week, likely spills | $100–300 spill at pay-as-you-go |
| Two weeks, Claude builds everything | ~50% of each week | $0 |
| Claude does look + AI; Spark/Codex does accounts, workout, payments | ~40% of one week | $0 |

Cheapest: two weeks, half the limit each week, nothing beyond the $200.

## Money to run it
| Item | Per month |
|---|---|
| Cloudflare Workers paid plan | $5 |
| Photo storage (first thousands of users) | under $1 |
| Domain | about $1 |
| Email sending (Resend free tier, 3,000/month) | $0 |
| Claude API — per heavy user | $2–3 |
| Claude API — per typical user | under $1 |
| Stripe | 2.9% + 30¢ per payment |

At $7.99/month a heavy user costs you at most $3. You keep about $4.50.
At $39.99/year (about $3.33/month) a heavy user costs the same $3 — you keep
almost nothing. Price the year at $59.99 or cap scans at 15 a day.

Per-call cost (Claude Sonnet 5): photo scan about 1¢, coach message under
1¢, weekly plan about 3¢, voice feedback about 1¢ plus transcription.

## Still need from you
1. Price: $7.99/month and $59.99/year, 3-day trial? (their $39.99/year loses money on heavy users)
2. Age: 18+ (recommended) or 13+ like theirs.
3. Name and domain.
4. Go.

## Not verified
- Cartesia transcription price for the voice coach.
- Your current usage meter (/usage shows it).
