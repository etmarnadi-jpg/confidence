# HANDOFF: Confidence part 5 of 5 (Release 4), 28 September 2026

Done and checked: the four fixes (R2-8, R2-9, R2-12, R2-13), typecheck, unit (159/0/1), web (139/0), e2e (10 passed). Committed as "Release 4 check: stopped before live (...)". Details: the top of PROGRESS.md.

Left (all of part 5's steps 2-5 except the e2e):
1. After 07:00 UTC (the API suite fails 5 challenge checks from Sunday 23:00 to Monday 07:00 UTC, a time-zone edge, see PROGRESS.md):
   `cd ~/ethan/critique-clone/app && export PATH="$HOME/.local/bin:$PATH" && node ops/local.mjs start`
   `node test/api.test.ts --local --url http://localhost:8799 --no-write 2>&1 | tail -3` (expect 0 failed), then `node ops/local.mjs stop`.
2. `npm run deploy:test`, `/api/health` ok.
3. `npm run deploy`; version id; `/api/health` ok with both models online; rollback target `18ac9a1d-9fed-4bd0-a559-d3cb0958f7a9`.
4. Live read-only: landing at 390 and 1440, screenshots in `web/shots/live-final-5/`, looked at (check "Each shows its XP; open one to see how long it takes.").
5. PROGRESS.md top: "Release 4: every bug-hunt-2 problem fixed. Frozen."; commit "Release 4: the small fixes (live)".
