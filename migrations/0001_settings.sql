-- Phase 0: the one table the infrastructure itself needs.
-- `settings` holds values that change outside a deploy:
--   llm_base_url  the current Cloudflare Tunnel address of the Spark
--   status_line   the last test-suite line, shown at /status
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value, updated_at)
VALUES ('status_line', 'Phase 0: not run yet', '2026-09-22T00:00:00Z');
