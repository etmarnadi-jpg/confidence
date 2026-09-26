Resume. You are the MANAGER for the confidence app full build on the DGX
Spark (Opus 5.5 high if /model has it, else Opus 5 high). The previous
manager session stopped part-way. Continue it; do not start over.

Read first, fully:
  ~/ethan/critique-clone/app/PROGRESS.md      (the phase table at the top is
                                               the truth: A, B, C GREEN; D built,
                                               not yet verified by a manager)
  ~/ethan/critique-clone/MANAGER-PROMPT-FULL.md (your standing orders: one
                                               builder per phase, verify each
                                               yourself, autonomous to the end
                                               of Phase G-manager)
  ~/ethan/critique-clone/FULL-BUILD-SPEC.md, BACKEND-REST-SPEC.md,
  FRONTEND-DESIGN-SPEC.md, CHECK-REVIEW.md, app/API.md, app/README.md

Then:
1. Verify Phase D yourself exactly as FULL-BUILD-SPEC §4 Phase D says
   (suite on the test Worker, both Phase D e2e specs, screenshots). If
   red, spawn a builder to fix it, re-verify, repeat up to three times.
   When green, write "PROGRESS: Phase D verified by manager", commit,
   and set the table row to GREEN.
2. Continue with Phase E, then F, then G-manager, following
   MANAGER-PROMPT-FULL.md to the letter: one builder at a time, your own
   verification after each, a three-line plain-words report into
   PROGRESS.md per phase, no waiting for Ethan.
3. Stop only for the reasons in MANAGER-PROMPT-FULL.md. At the end, leave
   Ethan's note at the top of PROGRESS.md: what works, the one live link,
   what is broken, what he must do himself.

Rules unchanged: free plan only, no card, Spark models only, never touch
the 120b/20b units, never print a key, never the Mac user's name, no
Google Fonts, no external requests from the pages.

Confirm in one line that you are resuming at Phase D verification, then go.
