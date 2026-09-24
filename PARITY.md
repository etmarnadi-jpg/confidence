# Parity with the app we set out to match (FULL-BUILD-SPEC §4 Phase G.3)

The 47 rows of `../RESEARCH.md` ("Every feature found, numbered, with our decision"), each
checked against what is built in `web/` and the Worker on 24 September 2026. Only rows 2, 4,
28, 29, 33 and 44 may be "Not in v1".

Totals: **31 Built, 11 Built differently, 5 Not in v1 (rows 2, 4, 28, 33, 44, all on the
allowed list; row 29 is built differently as a focus timer).** 31 + 11 + 5 = 47. Row 13 was
not on any screen at first; the builder stopped, the manager added FULL-BUILD-SPEC §8.32 (the
Today focus line), and it was built in Phase G.

| # | Theirs (short) | Ours, as built | Where |
|---|---|---|---|
| 1 | 26-step quiz ending at a score vs the average | **Built.** 20 questions, one per screen, ending at "You start at N." with "Average 62" and the four pillars | `/start/1`…`/start/20`, `/start/result` |
| 2 | Hard paywall, weekly or yearly, 3-day trial | **Not in v1.** The app is free: no paid tier, no card, no trial | — |
| 3 | Invite friends with a code | **Built.** The invite code on You with "Copy link" (`/?invite=CODE`); a code typed on Friends makes you friends at once | `/app/you`, `/app/you/friends` |
| 4 | Rating prompt before the charge | **Not in v1.** No charge, no rating prompt | — |
| 5 | "Today's Plan" header, date, buttons for stats, rank ladder, settings | **Built differently.** Today's top tile has the date, "Today's plan" and Quiet "Stats", "Ranks", "New plan"; Settings sits under You (design spec 6.5: secondary places are reached from Today and You) | `/app` |
| 6 | Program chip ("Foundation Fitness 11/66 17%"), multi-week programs | **Built.** Three 66-day programs; "THU 24 SEP · DAY 1 OF 66" and "FOUNDATION FITNESS · 33% TODAY" | `/app` |
| 7 | Daily completion ring beside the rank card | **Built differently.** No ring (the design has no circles): today's % on the program line and in the summary strip ("1 of 3 done · 15 / 55 XP · 33%"), rank and XP on the XP line | `/app` |
| 8 | Seven day circles, green when done | **Built differently.** Seven week bars, today green, done days filled | `/app` |
| 9 | Tasks in Morning / Afternoon / Evening with time, minutes, icon, one line, "Why this matters" | **Built differently.** Slot groups with Min and XP columns; the one line and "Why it matters" in the task sheet; no icons (design spec §13 allows six UI icons only) and no clock time | `/app`, task sheet |
| 10 | Task examples (skincare, journal, conversation, breathing, reflection, voice, review) | **Built.** A library of 120 tasks across Social, Fitness, Mindset, Looks | seed `tasks.json`, the plan |
| 11 | Journal tasks | **Built.** A journal task's sheet has a text box; the text is saved with Mark done | task sheet |
| 12 | Weekly AI plan that regenerates and adapts | **Built differently.** Written by the Spark's text model (not Claude): the first plan after the quiz, a new one every Monday (weekly cron), and "New plan" with "What happened this week" once a day | `/app` New plan, weekly cron |
| 13 | "Today's Focus: Social Confidence 85%" | **Built.** The plan's focus under the program line on Today, "FOCUS · SOCIAL CONFIDENCE · 73%" from `GET /api/plan/today` `focus_label` / `focus_pct` (§8.32, manager decision 24 Sep) | `/app` |
| 14 | Custom tasks | **Built.** "Add a task" (title, slot, XP, minutes, Every day / Weekdays / Once) | `/app` |
| 15 | Complaint: cannot reorder tasks or change their XP | **Built differently.** "Move up" / "Move down" in the task sheet's edit mode instead of drag (§8.24); XP 10 to 50 in steps of 5 | task sheet |
| 16 | Weekly quests, add or delete them | **Built.** "Add a quest" (up to 6) and "Remove this quest" (§8.30) | `/app` |
| 17 | Habits with streaks, goals with progress | **Built differently.** Repeating tasks (every day, weekdays), one day streak with a weekly freeze and a calendar, quests with progress bars | `/app`, `/app/ranks` |
| 18 | Levels 1 to 10 with names | **Built.** Rookie, Bronze, Silver, Gold, Pro, Elite, Prime, Titan, Legendary, Mythic with public thresholds | `/app/ranks` |
| 19 | Shield art per rank, current XP, XP to next, yellow bar | **Built differently.** Numbered rank marks (design spec 6.29 replaces the shields), Current XP, "N to <next>", green XP line | `/app/ranks`, `/app/you` |
| 20 | XP for tasks, exercises, quests | **Built.** Tasks, workouts (+40), focus (+30), breaks (+10), breathing, quests (150), challenges (100), scans, voice | everywhere |
| 21 | Badges for fitness, social skills, appearance | **Built.** 24 badges with All / Fitness / Social / Appearance filters | `/app/ranks` |
| 22 | Confidence metrics over time | **Built.** Stats: score over 12 weeks, completion, XP, workouts and volume, calories, scans | `/app/stats` |
| 23 | In-app sounds | **Built.** A task-done tone and a level-up tone (Web Audio), off with "Mute sounds" | Today, Settings |
| 24 | Create and save routines | **Built.** Routines with exercises, sets, reps, weight, rest | `/app/train` |
| 25 | Log sets, reps, weight; volume; performance over time | **Built.** The live workout with a rest timer, previous best, volume per week, volume by muscle, a calendar | `/app/train/live`, `/app/train` |
| 26 | Physique progress photos | **Built.** Opt-in, private, two side by side with dates | `/app/train` |
| 27 | Complaint: no bodyweight exercises or muscle groups | **Built.** 200 exercises with bodyweight, time and distance kinds, muscle and equipment filters in the picker | picker |
| 28 | Apple Health, Hevy import | **Not in v1.** Not possible on the web | — |
| 29 | Blocks chosen apps with Screen Time | **Built differently.** The web cannot block apps: a focus timer that pays XP only when the tab stays open (90 % rule) | `/app/focus`, `/app/focus/live` |
| 30 | Earn 15 minutes back with exercises or a meditation | **Built.** "Take a break": 10 push-ups or 2 minutes of breathing ends the session as a break (+10 XP) with a 15:00 break countdown | `/app/focus/live` |
| 31 | Exercise journey card | **Built.** Today n of goal, Total done, Streak, Last exercise | `/app/focus` |
| 32 | Setup checklist | **Built.** Notifications on, Daily goal set, Session length chosen (§8.27) | `/app/focus` |
| 33 | Bugs: apps stay locked, workout does not show | **Not in v1** (not applicable: nothing is locked) | — |
| 34 | Physique scan | **Built.** Score / 10, body-fat range, strengths, priorities, 4-week focus | `/app/coach/physique` |
| 35 | Food scanner with calories, macros; manual tracking | **Built.** From a photo or typed words; kcal, macro split, items, tip, "Log this meal"; calories per day on Stats | `/app/coach/food`, `/app/stats` |
| 36 | Posture analysis | **Built.** Issues with severity and likely causes, three exercises, a daily habit | `/app/coach/posture` |
| 37 | Rate my outfit | **Built.** Score for the occasion, Fit / Colour / Proportion / Footwear, three changes, what to keep | `/app/coach/outfit` |
| 38 | Voice coach; long recordings lost | **Built differently.** The browser turns speech into text (no audio is uploaded, so nothing is lost), 60-second timer, pace, fillers, clarity, 3 fixes, a better version; typed fallback | `/app/coach/voice` |
| 39 | Chat with the coach that knows goals, plan, progress | **Built.** Streaming chat with the plan and recent results as context | `/app/coach/chat` |
| 40 | Recipes from ingredients | **Built.** Three recipes from typed ingredients or a photo, lose / keep / gain, "Save these" | `/app/coach/recipes` |
| 41 | Complaint: scans hallucinate | **Built.** "NOT MEDICAL ADVICE. AI GUESS." on every result; wrong photos are refused | every scan |
| 42 | Friends list, friend rankings | **Built.** Add by username or code, requests, the FRIENDS and TOP 100 boards | `/app/you/friends` |
| 43 | Challenges with friends, challenge rankings | **Built.** A friend and a quest until Sunday, the leader's number green, Won / Lost | `/app/you/challenges` |
| 44 | Community posts and comments | **Not in v1** | — |
| 45 | Breathing exercises | **Built.** Box, 4-7-8, coherence; 1, 3 or 5 minutes; from a task it ticks the task | `/app/breathe` |
| 46 | Push notifications | **Built.** Web push once the site is on the home screen (or where the browser supports it), a test push, email as the fallback | `/app/you/settings` |
| 47 | Account, subscription management, delete account | **Built differently.** No subscription (free); password, sign out everywhere, export my data, delete my account with typed DELETE | `/app/you/settings` |
