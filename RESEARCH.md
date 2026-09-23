# Critique AI — full feature inventory (re-researched 21 September 2026)

Replaces the 20 September research (kept in archive/). Sources read this time:
critiqueai.app (home, /help, /privacy), App Store listing id6743095634 and its
full reviews page, mwm.ai listing (description, release notes, 433 written
reviews summarised), screensdesign.com/showcase/critique-ai (26-step onboarding
teardown), apkpure (Android description + version history), softonic (Android
feature list), the two App Store screenshots in look/.

## Facts about the company and the app
- With Bytes LLC, Florida. support@critiqueai.app. Store name now
  "Critique AI: Habit Tracker", subtitle "Routine Builder & AI Coach".
- iPhone (iOS 15.1+, 214 MB) and Android (7.0+, 237–248 MB). iOS 10.0.0 on
  4 Sep 2026; Android 9.0.1 on 28 Aug 2026. Release notes only ever say
  "bug fixes".
- 4.7 stars. Ratings count varies by source: 9.6K (App Store US), 13.8K (mwm).
  Written reviews average only 2.6/5 (198 one-star of 433): price and bugs.
- Downloads: 45K (screensdesign estimate) to 100K+ (Google Play badge).
  Revenue estimate ~$10K/month (screensdesign).
- AI provider: Google Gemini API (named in the privacy policy). They send it
  chat, prompts, ingredients, posts, comments, profile, goals, plans, tasks,
  progress, nutrition, previous analysis summaries, photos, voice recordings.
- Target audience per teardown: young men wanting a structured self-improvement
  routine (confidence, looks, fitness, social skills).
- Age rating 9+, terms say 13+. Reviews from 13-year-olds exist.

## Pricing (theirs)
- Hard paywall after a 26-step quiz. Quiz ends at a "your confidence score vs
  the average" screen at 1:18, paywall at 1:43.
- $6.99/week after a 3-day trial (main offer). $39.99/year also sold. Price
  points seen in the store: $6.99, $9.99, $12.99, $19.99, $24.99, $39.99,
  $49.99. Reviews mention "$15–20 a month", "€45", "€60".
- A rating prompt appears before the first charge (reviews call this misleading).
- #1 complaint by far: no free tier, "$40 just to use it".

## Every feature found, numbered, with our decision

### Onboarding and growth
| # | Theirs | Ours |
|---|---|---|
| 1 | 26-step quiz, one question per screen, ends at confidence score vs average | 20-step quiz, same ending screen |
| 2 | Hard paywall, weekly or yearly, 3-day trial | Real free tier, no card. Paid $7.99/mo or $59.99/yr with 3-day trial (Ethan to confirm) |
| 3 | Invite friends with a shareable code | Same, plus a link |
| 4 | Rating prompt before charge | No |

### Home / Plan tab
| # | Theirs | Ours |
|---|---|---|
| 5 | "Today's Plan" header, date, three buttons: stats, rank ladder (trophy), settings | Same |
| 6 | Program chip, e.g. "Foundation Fitness 11/66 17%" (multi-week programs) | Same: 3 starter programs, 66 days each |
| 7 | Daily completion ring beside rank card (rank, XP total, week N) | Same |
| 8 | Seven day circles, green when done | Same |
| 9 | Tasks in Morning / Afternoon / Evening with time and minutes (8:00 AM, 15 min), icon, one-line, "Why this matters" | Same |
| 10 | Task examples: Morning Skincare, Journal: Weekend Goals, Social: Casual Conversation, Deep Breathing, Morning Reflection, Voice Practice, Evening Review | Library of 120 tasks across Social, Fitness, Mindset, Looks |
| 11 | Journal-type tasks (write something) | Same: text saved with the task |
| 12 | Weekly AI plan, regenerates weekly, adapts to progress, goals Social / Fitness / Mindset | Same, Claude writes it every Monday |
| 13 | "Today's Focus: Social Confidence 85%" | Same |
| 14 | Custom tasks, guided + self-directed | Same |
| 15 | Complaint: cannot reorder tasks, cannot change task XP | Fixed: drag to reorder, edit XP |
| 16 | Weekly quests, add or delete them | Same |
| 17 | Habits with streaks, goals with progress | Same |

### Rank, XP, rewards
| # | Theirs | Ours |
|---|---|---|
| 18 | Levels 1–10, names seen: Gold, Pro, Elite, Prime, Titan (L8), Legendary, Mythic | Rookie, Bronze, Silver, Gold, Pro, Elite, Prime, Titan, Legendary, Mythic |
| 19 | Shield badge art per rank, current XP, XP to next, yellow bar | Same, ten SVG shields |
| 20 | XP for tasks, exercises, quests | Same, values in the spec |
| 21 | Achievement badges in fitness, social skills, appearance | 24 badges |
| 22 | Confidence metrics tracked over time, "simple visuals" | Stats tab |
| 23 | In-app sounds (praised in a review) | Task-done chime, level-up sound |

### Workout tab
| # | Theirs | Ours |
|---|---|---|
| 24 | Create and save routines | Same |
| 25 | Log sets, reps, weight; volume; performance over time | Same, plus rest timer |
| 26 | Physique progress photos | Same, opt-in, private |
| 27 | Complaint: no bodyweight exercises, no muscle groups | Fixed: 200-exercise list with bodyweight and muscle tags |
| 28 | Request: Apple Health, Hevy import | Not on the web. Later |

### Focus tab
| # | Theirs | Ours |
|---|---|---|
| 29 | Blocks chosen apps with the Screen Time API, time limits, daily limits | Cannot on the web. Focus timer instead, full screen, XP only if you stay |
| 30 | Earn 15 minutes of the blocked apps back by doing exercises or a meditation | Same loop: a 10 push-up set or 2-minute breathing ends a focus block early and pays XP |
| 31 | Exercise journey card: today's exercises vs goal (6/day), total done, streak, encouragement, last exercise time | Same |
| 32 | Setup checklist: Screen Time access, notifications, apps selected, mode type | Checklist becomes: notifications, daily goal, session length |
| 33 | Bugs: apps stay locked, workout does not show | Not applicable |

### Coach tab
| # | Theirs | Ours |
|---|---|---|
| 34 | Physique Scan: photo → feedback + improvement suggestions | Same, body fat as a range |
| 35 | Food Scanner: photo → calories, macros, health insights; manual calorie tracking | Same, plus daily totals |
| 36 | Posture Analysis: side profile → issues, correction guidance | Same |
| 37 | Rate My Outfit: categories, strengths, concrete action steps | Same |
| 38 | Voice Coach: random prompt, speak, feedback on speed and delivery. Bug: long recordings lost | Same, upload in chunks so nothing is lost |
| 39 | Chat with Coach: anytime, knows goals, plan, progress, previous analyses | Same, streaming |
| 40 | Recipe creation from ingredients (privacy policy) | Same, seventh Coach feature |
| 41 | Complaint: scans hallucinate | Same risk. Disclaimer on every result |

### Profile and social
| # | Theirs | Ours |
|---|---|---|
| 42 | Friends list, friend rankings | Same |
| 43 | Challenges with friends, challenge rankings | Same |
| 44 | Community posts and comments ("other guys pursuing the same goals I can talk to"); comment filter blocks 90% of posts | Not in v1. Add in v2 with Claude moderation |
| 45 | Breathing exercises | Same, three patterns |
| 46 | Push notifications | Web push after "Add to Home Screen", email fallback |
| 47 | Account, subscription management, delete account | Same, plus export my data |

## The look (from the two screenshots)
- Pure black background, #161616-ish cards with 16px radius, white text,
  neon green (#4ADE80) for done circles, ring, and one word per headline.
- Yellow XP bar. Blue stat tile (total) and orange stat tile (streak) on Focus.
- Headlines in a heavy condensed sans; body in a normal sans.
- Five-icon tab bar: Home, Workout, Focus, Coach, Profile.
- Rank ladder: big cracked shield with a glowing gem, "LEVEL 8 · TITAN" pill,
  CURRENT XP 18,500, bar, "6,500 XP to Mythic", list of ranks below.
- Marketing pages: green-to-blue star field behind a phone.

## What people complain about (fix list for our version)
1. Price and no free tier.
2. Scans hallucinate.
3. Voice coach loses long recordings.
4. Focus mode leaves apps locked, workout does not appear.
5. Comment filter blocks normal comments.
6. Cannot reorder tasks or change task XP.
7. Workout log has no bodyweight exercises or muscle groups.
8. App freezes after entering the plan.
9. Paywall close button hard to see.
