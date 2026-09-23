-- Phase A (BACKEND-REST-SPEC.md v2.1): additive only. Nothing is dropped or renamed.

-- R1: the fourth pillar. NULL for rows written before Phase A (the API returns null,
-- the front end draws an empty bar); ops/backfill-looks.ts fills each user's latest row.
ALTER TABLE confidence_history ADD COLUMN looks INTEGER;

-- R3: one row per day a streak freeze covered, for the calendar on /app/ranks.
CREATE TABLE IF NOT EXISTS streak_freezes (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, date)
);

-- R8: quiz answers sent with POST /api/auth/magic-link travel on the link row
-- (JSON, at most 8 KB) and are copied into quiz_answers when the link is opened.
ALTER TABLE magic_links ADD COLUMN pending_answers TEXT;

-- R9: the two reminder switches in Settings (1 = on).
ALTER TABLE profiles ADD COLUMN notify_streak_risk INTEGER NOT NULL DEFAULT 1;
ALTER TABLE profiles ADD COLUMN notify_plan_ready INTEGER NOT NULL DEFAULT 1;

-- R10: per-user photo caps count photos by kind.
CREATE INDEX IF NOT EXISTS idx_photos_user_kind ON photos (user_id, kind);
