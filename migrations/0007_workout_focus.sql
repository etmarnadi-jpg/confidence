-- Phase 4: workout (exercises, routines, workouts, sets, bodyweight, progress
-- photos), focus and breathing. Columns follow BACKEND-SPEC.md §3; additions are
-- marked "added" and listed in PROGRESS.md. No R2, ever (Ethan, 22 Sep 2026):
-- a progress photo's bytes live in the D1 `photos` table (kind = physique /
-- posture / outfit) and progress_photos.photo_id points at that row.

-- Seeded, 200 (migrations/0008_exercises.sql, built by ops/build-seed.ts).
CREATE TABLE IF NOT EXISTS exercises (
  id                TEXT PRIMARY KEY,
  key               TEXT UNIQUE NOT NULL,
  name              TEXT NOT NULL,
  muscle_group      TEXT NOT NULL,
  secondary_muscles TEXT,              -- JSON array
  equipment         TEXT NOT NULL,     -- barbell|dumbbell|machine|cable|bodyweight|kettlebell|band
  kind              TEXT NOT NULL,     -- reps|time|distance
  bodyweight        INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS routines (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  notes        TEXT,
  last_used_at TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routines_user ON routines (user_id, created_at);

CREATE TABLE IF NOT EXISTS routine_exercises (
  id               TEXT PRIMARY KEY,
  routine_id       TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_key     TEXT NOT NULL,
  position         INTEGER NOT NULL,
  target_sets      INTEGER NOT NULL,
  target_reps      INTEGER NOT NULL,
  target_weight_kg REAL,
  rest_seconds     INTEGER DEFAULT 90,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_routine_exercises_user ON routine_exercises (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_routine_exercises_routine ON routine_exercises (routine_id, position);

CREATE TABLE IF NOT EXISTS workouts (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  routine_id      TEXT,
  date            TEXT NOT NULL,       -- added: local date the workout started
  started_at      TEXT NOT NULL,
  ended_at        TEXT,
  notes           TEXT,
  total_volume_kg REAL,
  total_sets      INTEGER,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workouts_user ON workouts (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts (user_id, date);

CREATE TABLE IF NOT EXISTS workout_sets (
  id           TEXT PRIMARY KEY,
  workout_id   TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_key TEXT NOT NULL,
  set_number   INTEGER NOT NULL,
  reps         INTEGER NOT NULL,
  weight_kg    REAL NOT NULL DEFAULT 0,
  seconds      INTEGER,
  is_pr        INTEGER DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (workout_id, exercise_key, set_number)   -- added: POST .../sets upserts on it
);
CREATE INDEX IF NOT EXISTS idx_workout_sets_user ON workout_sets (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_workout_sets_user_ex ON workout_sets (user_id, exercise_key);

CREATE TABLE IF NOT EXISTS bodyweight_log (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  weight_kg  REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date)
);
CREATE INDEX IF NOT EXISTS idx_bodyweight_user ON bodyweight_log (user_id, created_at);

-- §3 names the photo column r2_key; there is no R2, so it is photo_id (→ photos.id).
CREATE TABLE IF NOT EXISTS progress_photos (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo_id   TEXT NOT NULL,
  kind       TEXT NOT NULL,            -- physique|posture|outfit
  taken_on   TEXT NOT NULL,
  note       TEXT,
  scan_id    TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_progress_photos_user ON progress_photos (user_id, created_at);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  length_min        INTEGER NOT NULL,  -- 25|50|90
  date              TEXT NOT NULL,     -- added: local date it started
  started_at        TEXT NOT NULL,
  ended_at          TEXT,
  visible_pct       INTEGER,
  visible_seconds   INTEGER NOT NULL DEFAULT 0,  -- added: summed from heartbeats
  last_heartbeat_at TEXT,                        -- added
  last_visible      INTEGER NOT NULL DEFAULT 1,  -- added: what the last heartbeat said
  status            TEXT NOT NULL,     -- running|done|failed|broken
  xp_awarded        INTEGER DEFAULT 0,
  exercises_done    INTEGER DEFAULT 0,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_user ON focus_sessions (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_status ON focus_sessions (user_id, status);

CREATE TABLE IF NOT EXISTS focus_breaks (
  id               TEXT PRIMARY KEY,
  focus_session_id TEXT NOT NULL REFERENCES focus_sessions(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind             TEXT NOT NULL,      -- pushups|breathing
  reps             INTEGER,
  seconds          INTEGER,
  date             TEXT NOT NULL,      -- added: local date
  started_at       TEXT NOT NULL,
  ended_at         TEXT,
  xp_awarded       INTEGER DEFAULT 0,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_focus_breaks_user ON focus_breaks (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_focus_breaks_user_date ON focus_breaks (user_id, date);

CREATE TABLE IF NOT EXISTS focus_settings (
  id             TEXT PRIMARY KEY,
  user_id        TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_goal     INTEGER DEFAULT 6,
  default_length INTEGER DEFAULT 25,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_focus_settings_user ON focus_settings (user_id, created_at);

CREATE TABLE IF NOT EXISTS breathing_sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pattern      TEXT NOT NULL,          -- box|478|coherence
  minutes      INTEGER NOT NULL,
  date         TEXT NOT NULL,          -- added: local date
  started_at   TEXT NOT NULL,
  ended_at     TEXT,
  plan_task_id TEXT,
  xp_awarded   INTEGER DEFAULT 0,      -- added
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_breathing_user ON breathing_sessions (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_breathing_user_date ON breathing_sessions (user_id, date);
