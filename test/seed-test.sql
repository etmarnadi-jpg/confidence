-- Test Worker D1 (`confidence-test`) ONLY. Never apply to the live `confidence` DB.
-- Invite codes the API suite relies on. Applied by `npm run test:seed`.
INSERT OR IGNORE INTO invite_codes (id, code, owner_user_id, uses, max_uses, expires_at, disabled, created_at, updated_at) VALUES
  ('01TESTINVITEOPEN0000000000', 'TEST-OPEN', NULL, 0, NULL, NULL, 0, '2026-09-22T00:00:00Z', '2026-09-22T00:00:00Z'),
  ('01TESTINVITEOFF00000000000', 'TEST-OFF',  NULL, 0, NULL, NULL, 1, '2026-09-22T00:00:00Z', '2026-09-22T00:00:00Z'),
  ('01TESTINVITEFULL0000000000', 'TEST-FULL', NULL, 1, 1,    NULL, 0, '2026-09-22T00:00:00Z', '2026-09-22T00:00:00Z'),
  ('01TESTINVITEOLD00000000000', 'TEST-OLD',  NULL, 0, NULL, '2026-01-01T00:00:00Z', 0, '2026-09-22T00:00:00Z', '2026-09-22T00:00:00Z');
