-- Phase 2: quiz, programs, plans, tasks, XP, streaks, badges, quests,
-- confidence history, usage counters, model call log. Columns follow
-- BACKEND-SPEC.md §3. Additions (marked "added") are noted in PROGRESS.md.

CREATE TABLE IF NOT EXISTS quiz_answers (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  step         INTEGER,
  question_key TEXT NOT NULL,
  answer       TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (user_id, question_key)
);
CREATE INDEX IF NOT EXISTS idx_quiz_answers_user ON quiz_answers (user_id, created_at);

-- Seeded (id = slug).
CREATE TABLE IF NOT EXISTS programs (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  slug        TEXT UNIQUE NOT NULL,
  days        INTEGER NOT NULL,
  goal        TEXT,
  description TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS program_days (
  id         TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  day        INTEGER NOT NULL,
  task_keys  TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (program_id, day)
);

-- Seeded, 120.
CREATE TABLE IF NOT EXISTS task_library (
  id         TEXT PRIMARY KEY,
  key        TEXT UNIQUE NOT NULL,
  title      TEXT NOT NULL,
  one_line   TEXT,
  why        TEXT,
  minutes    INTEGER,
  slot       TEXT,
  xp         INTEGER,
  icon       TEXT,
  goal       TEXT,
  kind       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start  TEXT NOT NULL,
  source      TEXT NOT NULL,
  focus_label TEXT,
  focus_pct   INTEGER,
  note        TEXT,
  model_raw   TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  UNIQUE (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS idx_plans_user ON plans (user_id, created_at);

CREATE TABLE IF NOT EXISTS plan_tasks (
  id         TEXT PRIMARY KEY,
  plan_id    TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  slot       TEXT NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0,
  title      TEXT NOT NULL,
  one_line   TEXT,
  why        TEXT,
  minutes    INTEGER,
  xp         INTEGER NOT NULL,
  icon       TEXT,
  kind       TEXT,
  goal       TEXT,              -- added: which bar the task counts toward
  task_key   TEXT,
  custom     INTEGER DEFAULT 0,
  recurrence TEXT DEFAULT 'none',
  series_id  TEXT,              -- added: every copy of one recurring custom task
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_tasks_user_date ON plan_tasks (user_id, date);
CREATE INDEX IF NOT EXISTS idx_plan_tasks_user ON plan_tasks (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_plan_tasks_plan ON plan_tasks (plan_id);
CREATE INDEX IF NOT EXISTS idx_plan_tasks_series ON plan_tasks (series_id);

-- status: 'done' | 'skipped' | 'removed' (removed = un-completed; the XP event stays).
CREATE TABLE IF NOT EXISTS task_completions (
  id           TEXT PRIMARY KEY,
  plan_task_id TEXT NOT NULL REFERENCES plan_tasks(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  status       TEXT NOT NULL,
  completed_at TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (plan_task_id, date)
);
CREATE INDEX IF NOT EXISTS idx_task_completions_user ON task_completions (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_completions_user_date ON task_completions (user_id, date);

CREATE TABLE IF NOT EXISTS journal_entries (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_task_id TEXT,
  date         TEXT NOT NULL,
  body         TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (plan_task_id, date)
);
CREATE INDEX IF NOT EXISTS idx_journal_user ON journal_entries (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_journal_user_date ON journal_entries (user_id, date);

CREATE TABLE IF NOT EXISTS xp_events (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL,
  kind       TEXT NOT NULL,
  ref_id     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, kind, ref_id)
);
CREATE INDEX IF NOT EXISTS idx_xp_events_user ON xp_events (user_id, created_at);

CREATE TABLE IF NOT EXISTS streaks (
  id                    TEXT PRIMARY KEY,
  user_id               TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  current               INTEGER NOT NULL DEFAULT 0,
  longest               INTEGER NOT NULL DEFAULT 0,
  last_active_date      TEXT,
  freeze_available_week TEXT,
  freezes_used          INTEGER NOT NULL DEFAULT 0,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_streaks_user ON streaks (user_id, created_at);

-- Seeded, 24.
CREATE TABLE IF NOT EXISTS badges (
  id          TEXT PRIMARY KEY,
  key         TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  category    TEXT,
  rule        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_badges (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_key  TEXT NOT NULL,
  earned_at  TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, badge_key)
);
CREATE INDEX IF NOT EXISTS idx_user_badges_user ON user_badges (user_id, created_at);

-- Seeded, 30.
CREATE TABLE IF NOT EXISTS quests (
  id          TEXT PRIMARY KEY,
  key         TEXT UNIQUE NOT NULL,
  title       TEXT NOT NULL,
  description TEXT,
  target      INTEGER NOT NULL,
  metric      TEXT NOT NULL,
  xp          INTEGER NOT NULL DEFAULT 150,
  goal        TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- metric/target/xp are copied onto the row (added) so custom quests need no seed row.
CREATE TABLE IF NOT EXISTS quest_progress (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quest_key    TEXT NOT NULL,
  week_start   TEXT NOT NULL,
  progress     INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  removed      INTEGER DEFAULT 0,
  custom_title TEXT,
  metric       TEXT NOT NULL,
  target       INTEGER NOT NULL,
  xp           INTEGER NOT NULL DEFAULT 150,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  UNIQUE (user_id, quest_key, week_start)
);
CREATE INDEX IF NOT EXISTS idx_quest_progress_user ON quest_progress (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_quest_progress_week ON quest_progress (user_id, week_start);

CREATE TABLE IF NOT EXISTS confidence_history (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start     TEXT NOT NULL,
  score          INTEGER,
  social         INTEGER,
  fitness        INTEGER,
  mindset        INTEGER,
  completion_pct INTEGER,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  UNIQUE (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS idx_confidence_history_user ON confidence_history (user_id, created_at);

CREATE TABLE IF NOT EXISTS usage_counters (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  metric     TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date, metric)
);
CREATE INDEX IF NOT EXISTS idx_usage_counters_user ON usage_counters (user_id, created_at);

-- user_id is nullable (cron calls) and has no FK, so the log survives; delete removes the user's rows.
CREATE TABLE IF NOT EXISTS model_calls (
  id                TEXT PRIMARY KEY,
  user_id           TEXT,
  kind              TEXT NOT NULL,
  model             TEXT NOT NULL,
  ms                INTEGER,
  ok                INTEGER NOT NULL,
  error             TEXT,
  prompt_tokens     INTEGER,
  completion_tokens INTEGER,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_model_calls_user ON model_calls (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_model_calls_created ON model_calls (created_at);
