- This is Phase G-manager (items 1-5 of §4 Phase G). Phases A-F are GREEN.
  You do NOT do G-Ethan (item 6) and you never write "COMPLETE" or "green"
  for Phase G: the end state is "Phase G ready for Ethan".
- First fix the two parked layout items, and anything the screenshot pass
  finds that breaks design spec §14 items 1-9:
  * the phone bottom bar covers the bottom of the running breathing block
    on /app/breathe (the block and "ROUND n OF N" must be visible above
    the bar at 320/360/390 with main's bottom padding);
  * the empty Train tile shows a second Primary next to the header
    Primary (one Primary per view: make the tile's button Secondary, or
    follow the rule used on other empty states).
- G.1 screenshot manifest, exactly as §4 says: 25 screens × 7 widths in the
  loaded state (175), the 6 data-view states on Today, Train, Focus, Coach,
  Stats, Friends at 390 and 1440 (72), task sheet, finish sheet, break
  sheet, exercise picker at 390 and 1440 (8) = 255 files under
  app/web/shots/g/ with a manifest file (app/web/shots/g/MANIFEST.md:
  one row per file, screen, width, state, "looked at", notes). Name which
  25 screens you counted (the design spec §10 list: 10.1-10.25, with
  scans and sheets as the spec's own entries). Look at every one; record
  §14 items 1-9 per screen in the manifest (keyboard and reduced-motion
  checks via Playwright: tab order + visible focus ring, Escape closes
  sheets, focus returns; emulateMedia reducedMotion).
- G.2 audit: app/web/AUDIT.md with a table screen × looks-AI item and
  watermark item, zero hits. Record model-output fixtures (scan, voice,
  chat, recipe, plan text from real test-Worker answers) into
  app/web/test/fixtures/model-output/, run them through clean(), and check
  the looks-AI copy words and "!" / em dash after clean() = zero. Search
  "Critique" (any case) in web/src, web/dist, every API response body the
  walk records, email text (the magic-link and delete emails' templates in
  app/src), legal text: zero. web/dist has no .map, no Mac user's name,
  no /home/.
- G.3 parity: app/PARITY.md, RESEARCH.md's 47 rows, each Built / Built
  differently (one line why) / Not in v1. Only rows 2, 4, 28, 29, 33, 44
  may be Not in v1. If another row is not built, STOP and report it to the
  manager with what it needs (do not build new features without a stop).
- G.4 web/e2e/walk.spec.ts (in npm run e2e): new user → quiz → plan → task
  → workout → focus (a short path is fine: start and abandon, or the
  mock-clock approach used in phase-d.spec) → scan → chat → friend →
  settings → delete. Three green runs in a row of walk.spec.ts; record
  each run line in PROGRESS.
- G.5 deploy live (npm run deploy) and test (npm run deploy:test); smoke
  live /, /app (goes to /signin), /api/health, /status. README gains the
  commands dev, build, e2e, shots (web section). Rewrite the TOP of
  PROGRESS.md (above the phase table) as a short plain status for Ethan
  in his words style: what works, the one live link, what is broken, what
  he must do himself (G-Ethan list, §4 G.6). The manager will review and
  may rewrite it.
- API suite --phase G green after the last deploy (wait 75 s after the
  suite before e2e: sign-in rate limit). Watch for 1102.
- check-style 0 hits, npm test green, tsc clean.
- Every e2e user deleted; the test D1 has 0 of them afterwards.
- Commit as "Phase G: full check" (one commit; fixes may be included).
