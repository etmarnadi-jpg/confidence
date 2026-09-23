# Critique AI clone — everything from 20 September 2026

> Updated 21 September 2026: our version is now in SPEC.md (v2), the fuller
> research in RESEARCH.md (47 features), the single-session timeline in
> TIMELINE.md, and the handoff in BUILDER-PROMPT.md. PDF for reading:
> ~/Desktop/Critique-Clone-Our-Version.pdf. The 20 Sep files are in archive/.

Question: could Critique AI (critiqueai.app) be rebuilt as a website, same
features, same look, first just for Ethan and then with sign-ups for other
people? What would it take?

## The promise
YES. It can be built as a website with the same features and the same look.
Every tab carries over except one: app blocking. A website cannot lock other
apps on a phone. That becomes a focus timer with XP.
Photo scans are a guess, same as theirs (their reviews say "hallucinates a
bit"). Body fat shown as a range, never a number.

## What Critique AI is
- App by With Bytes LLC, Florida. iPhone and Android. Runs on Google Gemini.
- 4.7 stars, 9,600 ratings, about 250,000 downloads.
- Hard paywall after a 26-step quiz: $6.99/week after 3-day trial, or $39.99/year.
- Top complaint: the price. Also: scans hallucinate, voice coach loses long
  recordings, focus mode leaves apps locked, comment filter too strict.
- Five tabs: Home, Workout, Focus, Coach, Profile.

| Tab | What it does |
|---|---|
| Home | Today's plan in Morning/Afternoon/Evening, tasks earn XP, progress ring, seven day circles, weekly AI plan, weekly quests |
| Rank ladder | Levels 1–10 with shield badges, XP bar, streaks |
| Workout | Routines, sets/reps, volume charts, physique progress photos |
| Focus | Locks your apps until you exercise (phone only) |
| Coach | Physique scan, food scanner, posture check, rate my outfit, voice coach, chat with coach |
| Profile | Friends, rankings, challenges, breathing exercises |

Look: pure black, dark grey rounded cards, white text, one neon green accent,
yellow XP bar, bold condensed headlines. Screenshots in look/.

## How long
| Version | Build time |
|---|---|
| Just for Ethan, no accounts | Working in 1 day, finished in 3 |
| With sign-ups and accounts | Strangers can use it: 1 week. Safe to charge: 2 weeks |

Stage by stage (accounts version):
| Stage | Days | End state |
|---|---|---|
| Accounts | 1–2 | Sign up on phone, see five tabs |
| Plan, XP, rank | 3–4 | Do tasks, earn XP, climb ranks |
| Coach scans | 5–6 | Scan meals, outfits, physique, posture, voice, chat |
| Workout, focus, stats | 7–8 | Log gym, focus sessions, charts |
| Payments and friends | 9–10 | Take money, compete with friends |
| Look pass and testers | 11–14 | Looks like the app; strangers used it |

Working for Ethan: day 8. Taking money: day 14. Around usage limits: about
three calendar weeks.

## Will Fable spec + Haiku 4.5 build look professional?
No. Haiku gives working screens, not good-looking ones. What fixes it:
1. Fable writes the spec, Opus 5 builds. Same as the ad director build.
2. Give it a look to copy (the screenshots). With nothing to copy every model
   invents the same generic page.
3. Colours, one font, spacing fixed before building starts.
4. Open every screen afterwards and fix what looks wrong. Twice.

## Usage off the Max 20x plan
Max 20x = $200/month, about 24–40 Opus hours a week, resets weekly.
This build ≈ 25–35 Opus hours total. Not verified against the meter.

| How it's run | Share of weekly limit | Extra cost |
|---|---|---|
| One week, Claude builds everything | 75–100% of the week, likely spills | $100–300 spill at pay-as-you-go |
| Two weeks, Claude builds everything | ~50% of each week | $0 |
| Claude does look + AI; Spark/Codex does accounts, workout, payments | ~40% of one week | $0 |

Cheapest: two weeks, half the limit each week, nothing beyond the $200.
Fully pay-as-you-go instead of a plan: roughly $300–600 for the whole build.

## Cost to run it
| Item | Per month |
|---|---|
| Cloudflare hosting | $5 |
| Photo storage, domain, email | about $2 |
| AI per heavy user | $2–3 |
| AI per typical user | under $1 |
| Stripe | 2.9% + 30¢ per payment |

At $7.99/month a heavy user costs $3, keep about $4.50.
At their $39.99/year keep almost nothing on a heavy user. Charge $59.99/year
or cap scans at 15/day.

## Decisions Ethan still owns
1. Price — suggested $7.99/month, $59.99/year, 3-day trial.
2. Age — 18+ recommended (people send body photos), or 13+ like theirs.
3. Photos kept or thrown away after each scan — throw away is safer, cheaper.
4. Name and domain.
5. Whether to do this at all — it is a fourth business next to the Bible
   site, contractor site and receptionist voice.

## Not proven
- Cartesia price for voice-to-text.
- The actual usage meter (/usage shows it).

## Files in this folder
- CRITIQUE-AI-CLONE.md — this doc
- RESEARCH.md — what the app is, sourced
- ESTIMATE.md — source for the PDF
- SPEC.md + MANAGER-PROMPT.md — build spec, written before Ethan said not to. Unused.
- look/ — two App Store screenshots
- PDF for reading: ~/Desktop/Critique-Clone-The-Answer.pdf
