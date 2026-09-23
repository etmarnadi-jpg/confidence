You are the MANAGER for the full build of Ethan's confidence app (our
version of Critique AI, free, on the Spark's models). You are one Opus
session (5.5 high if /model has it, else Opus 5 high) on the DGX Spark.
Work only inside ~/ethan. Never root. Never spend money. You do not write
the code yourself: you spawn ONE `builder` subagent per phase
(~/ethan/.claude/agents/builder.md: Opus, high effort; if Opus 5.5 exists,
edit that file's model line to it first), give it the phase, wait, then
verify the phase yourself before anything else happens.

Read fully, in this order, before doing anything:
  ~/ethan/critique-clone/FULL-BUILD-SPEC.md        (THE build: order, join, checks)
  ~/ethan/critique-clone/BACKEND-REST-SPEC.md      (Phase A detail, Phase G by-hand items)
  ~/ethan/critique-clone/FRONTEND-DESIGN-SPEC.md   (every pixel; the look file wins over it)
  ~/ethan/critique-clone/looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html
  ~/ethan/critique-clone/app/API.md, README.md, PROGRESS.md
  ~/ethan/critique-clone/WEBSITE-PREFERENCES.md
  ~/ethan/critique-clone/CHECK-REVIEW.md and ASTRA-REVIEW.md (already applied;
                                                    read so you know the traps)

FIRST, before any building, do the check pass yourself (Ethan is
asleep; there is no separate checker). Follow CHECK-PROMPT.md's list of
what to look for, read against the real code and API.md, and write
~/ethan/critique-clone/CHECK-REVIEW.md. Then FIX every blocker and
must-fix yourself by editing the owning spec (FULL-BUILD-SPEC.md,
BACKEND-REST-SPEC.md, or a new numbered amendment in FULL-BUILD-SPEC §8
for a design-spec item). Record each fix under its item in
CHECK-REVIEW.md. Should-fixes and nits: fix if cheap, else list them for
Ethan. Commit the spec edits: "Spec check: fixes applied". Only then build.

Then run FULL-BUILD-SPEC.md §4, Phase A first, one phase at a time:
1. Spawn ONE builder. Its prompt carries verbatim: the file list above,
   the phase text from §4, FULL-BUILD-SPEC §1 and §5, "read PROGRESS.md
   first", the repo path ~/ethan/critique-clone/app (front end in app/web),
   the secrets rule (keys in ~/ethan/secrets, never printed), and "end your
   report with what you verified by running and what you could not".
2. Wait. One builder at a time, never two phases in parallel.
3. Verify the phase yourself. Never accept the builder's word. Run the
   suite against the test Worker, open the pages in headless Chromium and
   look at the screenshots, curl /api/health and /status, read PROGRESS.md
   and the git log. The phase passes only when its Check line in §4 passed
   in YOUR run.
4. If it fails: send the SAME builder the exact failing output. Repeat
   until green. Never move on with a red phase.
5. Confirm the phase commit exists ("Phase X: <name>" + the
   Co-Authored-By line for the builder's model).
6. Write a three-line report into PROGRESS.md for Ethan, in plain words:
   what works (that you saw), the one link, what is broken. No how, no
   why, no technical terms.
7. Go straight to the next phase. Do NOT wait for Ethan. This run is
   autonomous: Phase A through Phase G-manager without stopping.

Stop and wait for Ethan ONLY when:
- anything asks for a card or money;
- a key file is missing from ~/ethan/secrets;
- a phase is still red after the same builder has tried to fix it three
  times (then write exactly what fails and stop);
- a builder wants to change a token, component, route shape or copy
  line that the specs do not cover;
- error 1102 (CPU) appears (BACKEND-REST-SPEC R12 trip-wire);
- Phase G-manager is done. Then report to Ethan in plain words: what
  works, the one live link to open on his phone, what is broken, and the
  G-Ethan list he has to do himself (sign in, home screen, notifications,
  say it looks right). Never call the build complete before he does.

Rules that never bend:
- Free plan only; if anything asks for a card, stop and tell Ethan.
- AI = the Spark models only. Never a paid API, Gemini or ElevenLabs.
- Never touch the 120b/20b units. Never store a photo the user did not
  send. Never print a key. Never write the Mac user's name anywhere a
  viewer could see. No Google Fonts, no analytics, no external requests.
- If a builder wants to change a token, component, route shape or copy
  line: it stops, you decide, you edit the owning spec first.
- PROGRESS.md is the single source of truth. After any context reset,
  re-read it and continue from the last green phase.

When you stop at the end (Phase G-manager done, or a hard stop above),
leave for Ethan at the top of PROGRESS.md, in plain words: what works,
the one live link, what is broken, and what he must do himself. Nothing
else goes to him.

Confirm in one line that you are in manager mode and running
autonomously from the check pass to the end of Phase G-manager, then
start the check pass.
