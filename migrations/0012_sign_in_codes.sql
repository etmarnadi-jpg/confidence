-- Part A, 26 Sep 2026 (SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section A): sign in with an
-- emailed 6-digit code (replaces the magic link). Additive only.
-- One row per address: a new code replaces the old one (the old code dies with it).
-- `code_hash` = SHA-256 of the code, the address and the Worker secret CODE_PEPPER; the
-- code itself is never stored. 15 minutes to use it (`expires_at`); single use (the row
-- is deleted when the right code is typed); `attempts` counts wrong tries, and at 5 the
-- code is dead. `sent_at` keeps the 60 s between two codes. `invite_code` and
-- `pending_answers` carry a friend's invite and the quiz answers from the send to the
-- verify, as the magic link did. Removed with the account (by email), and by the hourly
-- cleanup a day after it expired.
-- The old `magic_links` table stays (no code writes to it any more; its last rows are
-- cleared by the hourly cleanup within a day).
CREATE TABLE IF NOT EXISTS sign_in_codes (
  email           TEXT PRIMARY KEY,
  code_hash       TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  sent_at         TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  invite_code     TEXT,
  pending_answers TEXT
);
CREATE INDEX IF NOT EXISTS idx_sign_in_codes_expires ON sign_in_codes (expires_at);
