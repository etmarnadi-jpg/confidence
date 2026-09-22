-- Phase 5: friends, challenges, push subscriptions, notifications (§3, §4.12, §4.14).

-- One row per side: A→B and B→A. `requested_by` says who asked. A block keeps
-- only the blocker's row (status 'blocked') and removes the other side's.
CREATE TABLE IF NOT EXISTS friendships (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL,          -- 'pending' | 'accepted' | 'blocked'
  requested_by TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (user_id, friend_id)
);
CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships (friend_id);

-- A week-long race on one seeded quest's metric. `metric`/`target` copied from
-- the quest so progress can move from the same events as quests (§6.3).
CREATE TABLE IF NOT EXISTS challenges (
  id                TEXT PRIMARY KEY,
  creator_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quest_key         TEXT NOT NULL,
  metric            TEXT NOT NULL,
  target            INTEGER NOT NULL,
  week_start        TEXT NOT NULL,
  status            TEXT NOT NULL,     -- 'pending' | 'active' | 'done' | 'declined'
  creator_progress  INTEGER NOT NULL DEFAULT 0,
  opponent_progress INTEGER NOT NULL DEFAULT 0,
  winner_id         TEXT,
  xp_awarded        INTEGER NOT NULL DEFAULT 0,
  settled_at        TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_challenges_creator ON challenges (creator_id, created_at);
CREATE INDEX IF NOT EXISTS idx_challenges_opponent ON challenges (opponent_id, created_at);
CREATE INDEX IF NOT EXISTS idx_challenges_open ON challenges (status, week_start);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint     TEXT UNIQUE NOT NULL,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  user_agent   TEXT,
  failed_count INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions (user_id, created_at);

-- Every send is logged here (§4.14). UNIQUE (user, kind, scheduled_for) makes a
-- scheduled send happen once even if the hourly run is repeated.
-- user_id is NULL only for the admin's test email, which goes to `to_address`.
CREATE TABLE IF NOT EXISTS notifications (
  id            TEXT PRIMARY KEY,
  user_id       TEXT REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,         -- morning|evening|streak_risk|plan_ready|challenge|friend|test
  scheduled_for TEXT NOT NULL,
  sent_at       TEXT,
  channel       TEXT,                  -- 'push' | 'email' | NULL (nothing could be sent)
  error         TEXT,
  body          TEXT,
  provider_id   TEXT,                  -- Resend message id for email
  to_address    TEXT,                  -- admin test email only
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (user_id, kind, scheduled_for)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at);
