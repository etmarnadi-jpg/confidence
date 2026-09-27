-- Final fixes part 1 (27 Sep 2026, R2-7): additive only.
-- What one task tick paid, so unticking the task takes exactly that back. One row per
-- paid tick (`ref` = the task completion id), and one row per day whose streak step a tick
-- made (`ref` = "streak:<date>", the streak as it was before). `body` is JSON:
--   tick:   { "xp": [[kind, ref], ...], "claim": [kind, ref] | null,
--             "quests": [quest ids moved], "week": "<monday>", "metrics": [...], "badges": [keys] }
--   streak: { "before": { current, longest, last_active_date, freeze_available_week, freezes_used } }
-- The row goes when the tick is taken back. Removed with the account.
CREATE TABLE IF NOT EXISTS tick_awards (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref        TEXT NOT NULL,
  date       TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, ref)
);
