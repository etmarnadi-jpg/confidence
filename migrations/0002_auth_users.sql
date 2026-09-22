-- Phase 1: auth, users, profile, photos, rate limits, invites, deletions.
-- Columns follow BACKEND-SPEC.md §3. Photos live in D1 (Ethan, 22 Sep 2026:
-- no R2, ever), in the `photos` table below.

CREATE TABLE IF NOT EXISTS users (
  id               TEXT PRIMARY KEY,
  email            TEXT UNIQUE NOT NULL,
  username         TEXT UNIQUE,
  password_hash    TEXT,
  age_confirmed_at TEXT,
  invite_code_used TEXT,
  timezone         TEXT DEFAULT 'America/Los_Angeles',
  is_admin         INTEGER DEFAULT 0,
  last_seen_at     TEXT,
  deleted_at       TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE,
  expires_at TEXT,
  ip         TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS magic_links (
  id          TEXT PRIMARY KEY,
  email       TEXT,
  token_hash  TEXT UNIQUE,
  expires_at  TEXT,
  used_at     TEXT,
  invite_code TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_magic_links_email ON magic_links (email, created_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER,
  window_start TEXT
);

CREATE TABLE IF NOT EXISTS profiles (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                TEXT,
  avatar_key          TEXT,
  goals               TEXT,
  units               TEXT,
  height_cm           REAL,
  weight_kg           REAL,
  notify_morning      TEXT,
  notify_evening      TEXT,
  muted               INTEGER DEFAULT 0,
  confidence_score    INTEGER,
  current_program_id  TEXT,
  program_started_on  TEXT,
  minutes_per_day     INTEGER,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles (user_id, created_at);

-- Replaces R2. One row per stored photo; refused over 1.5 MB (D1 rows cap at 2 MB).
CREATE TABLE IF NOT EXISTS photos (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  bytes      BLOB NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_user ON photos (user_id, created_at);

CREATE TABLE IF NOT EXISTS invite_codes (
  id            TEXT PRIMARY KEY,
  code          TEXT UNIQUE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  uses          INTEGER DEFAULT 0,
  max_uses      INTEGER,
  expires_at    TEXT,
  disabled      INTEGER DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invite_codes_owner ON invite_codes (owner_user_id, created_at);

-- No user_id here on purpose: the user is gone. Only salted hashes remain.
CREATE TABLE IF NOT EXISTS deletions (
  id             TEXT PRIMARY KEY,
  user_id_hash   TEXT,
  email_hash     TEXT,
  requested_at   TEXT,
  completed_at   TEXT,
  rows_deleted   INTEGER,
  photos_deleted INTEGER,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
