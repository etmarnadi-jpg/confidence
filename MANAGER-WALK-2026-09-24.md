# Manager's fresh-user walk, 24 Sep 2026 (test Worker, headless Chromium 390x844, driven step by step)

Result: a brand-new visitor got from the home page through invite code, 20 questions, result,
sign-in link, own plan (9.6 s), ticked a task (1 of 3 done), opened every tab (Train, Focus,
Coach, You, Stats, Ranks, Friends, Challenges, Settings, Breathe, Chat, Voice, Recipes,
Physique), chatted (answer streamed), scanned food (690 kcal), logged and saved a workout
(135 lb x 8 = 1,080 lb, +90 XP), and deleted the account (then 401). No sideways scroll,
no console errors except the expected 401s.

## Findings
- MW-1 [should-fix] Food result macro split is by grams, not calories: protein 20 g / carbs
  70 g / fat 20 g shows 18% / 64% / 18%, but fat is 180 of 540 macro kcal (33%). The bar
  and the percentages should use calories (P x4, C x4, F x9). Screen /app/coach/food result.
- MW-2 [should-fix] Quiz step 11 (height and weight) shows HEIGHT · CM next to WEIGHT · LB
  for an imperial user. Imperial users should enter height in feet and inches (converted to
  cm on the wire, §1.15).
- MW-3 [nit] Every page logs a Chromium warning: `apple-mobile-web-app-capable` is
  deprecated; add `<meta name="mobile-web-app-capable" content="yes">` (keep the apple one
  for iOS).
- MW-4 [nit] Marketing hero sample label reads "WED 23 SEP · DAY 23 OF 66", copied from the
  look file, so it goes stale. Show today's date (browser clock) with the same "DAY 23 OF 66".
- Not a bug: the tick box is the whole row (by design 6.17); the empty name came from the
  walk skipping the optional name question.
