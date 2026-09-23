PHASE 4 SPECIFICS:
- Seed: exercises.json complete to 200 (§1), loaded by a migration.
- Progress photos (§4.9) go in the D1 `photos` table (kind physique /
  posture / outfit), never R2; refuse over 1.5 MB (not 4 MB). "Signed URLs,
  1 h" becomes a short-lived signed token on a read route (HMAC with
  SESSION_SECRET, expires 1 h); test an expired or tampered token → 403.
  Use drawn/CC0 fixtures from test/fixtures, never a real person.
- Workouts: totals, PR flags, xp 40, quest `workouts`, the workout badges
  from seed/badges.json now fire; test each. Focus: the finish rule (visible
  ≥ 90 % and elapsed ≥ length − 60 s) must be tested without waiting 25 real
  minutes — e.g. a test-Worker-only time override or writing started_at
  directly in the TEST D1; nothing like that may exist on the live Worker.
- Breathing completing a plan task, focus/breathing quest progress, and
  stats/overview (12 weeks, 30 days) all asserted with real rows.
- No model calls are needed in this phase; do not add any.
