-- Phase 3: coach (scans, meals, recipes, chat, voice), the model concurrency
-- guard and the moderation cache. Columns follow BACKEND-SPEC.md §3.
-- Photos of a saved scan live in the D1 `photos` table (kind 'scan'); scans.photo_keys
-- holds their ids. No R2, ever (Ethan, 22 Sep 2026).

CREATE TABLE IF NOT EXISTS scans (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,            -- 'physique' | 'food' | 'posture' | 'outfit'
  input_text TEXT,                     -- food description or outfit occasion
  result     TEXT NOT NULL,            -- validated JSON
  model      TEXT,
  ms         INTEGER,
  saved      INTEGER DEFAULT 0,
  photo_keys TEXT,                     -- JSON array of photos.id, only if saved
  summary    TEXT,                     -- one line for the coach's memory
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scans_user ON scans (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_scans_user_kind ON scans (user_id, kind, created_at);

CREATE TABLE IF NOT EXISTS meals (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  scan_id    TEXT,
  name       TEXT NOT NULL,
  calories   INTEGER NOT NULL,
  protein_g  REAL NOT NULL,
  carbs_g    REAL NOT NULL,
  fat_g      REAL NOT NULL,
  items      TEXT,
  logged_at  TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meals_user ON meals (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_meals_user_date ON meals (user_id, date);

CREATE TABLE IF NOT EXISTS recipes (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ingredients TEXT NOT NULL,
  goal        TEXT NOT NULL,
  result      TEXT NOT NULL,
  saved       INTEGER DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recipes_user ON recipes (user_id, created_at);

CREATE TABLE IF NOT EXISTS coach_threads (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT,
  last_message_at TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coach_threads_user ON coach_threads (user_id, created_at);

CREATE TABLE IF NOT EXISTS coach_messages (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES coach_threads(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL,            -- 'user' | 'assistant'
  content    TEXT NOT NULL,
  tokens     INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coach_messages_user ON coach_messages (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_coach_messages_thread ON coach_messages (thread_id, created_at);

CREATE TABLE IF NOT EXISTS voice_sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prompt_key  TEXT,
  prompt_text TEXT,
  transcript  TEXT NOT NULL,
  duration_s  INTEGER NOT NULL,
  result      TEXT NOT NULL,
  model       TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_sessions_user ON voice_sessions (user_id, created_at);

-- Seeded, 60 (migrations/0006_voice_prompts.sql).
CREATE TABLE IF NOT EXISTS voice_prompts (
  id         TEXT PRIMARY KEY,
  key        TEXT UNIQUE NOT NULL,
  text       TEXT NOT NULL,
  seconds    INTEGER NOT NULL,
  category   TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- §5.1 concurrency guard: one row per model call in flight; a row older than
-- 90 s (a Worker that died mid-call) stops counting on its own.
CREATE TABLE IF NOT EXISTS inflight (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,            -- 'text' | 'vision'
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inflight_kind ON inflight (kind, expires_at);

-- §5.1 moderation answers, cached by image SHA-256 for 1 h. No image, no user.
CREATE TABLE IF NOT EXISTS moderation_cache (
  sha        TEXT PRIMARY KEY,
  category   TEXT NOT NULL,
  unsafe     INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
