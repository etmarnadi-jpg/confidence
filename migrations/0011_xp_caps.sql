-- Fix round, 24 Sep 2026 (FULL-BUILD-SPEC 8.33, FIX-SPEC A1): additive only.
-- One row per XP payment that a daily cap counts: user-made tasks (5 a day), workouts
-- (2 a day) and breathing sessions (3 a day). `date` is the user's local day of the
-- thing paid for; `ref_id` is what was paid for (a task completion, a workout, a
-- breathing session). Rows outlive the thing they count, so deleting a task or a
-- workout does not give the day's slot back. Removed with the account.
CREATE TABLE IF NOT EXISTS xp_caps (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  date       TEXT NOT NULL,
  ref_id     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, kind, ref_id)
);
CREATE INDEX IF NOT EXISTS idx_xp_caps_user_day ON xp_caps (user_id, kind, date);
