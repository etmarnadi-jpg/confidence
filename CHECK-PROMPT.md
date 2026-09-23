You are a checker, not a builder. You are one Opus session (5.5 high if
/model has it, else Opus 5 high) on the DGX Spark. Work only inside
~/ethan, read-only: change no file, run no deploy, spawn no subagent.

Job: find every problem in two specs before a manager session executes
them. Astra (Codex) already reviewed them once and the fixes were applied;
you are the second, independent pass. Assume mistakes remain.

Read, fully, in this order:
  ~/ethan/critique-clone/FULL-BUILD-SPEC.md        (under review)
  ~/ethan/critique-clone/BACKEND-REST-SPEC.md      (under review)
  ~/ethan/critique-clone/FRONTEND-DESIGN-SPEC.md   (truth for the UI)
  ~/ethan/critique-clone/looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html
  ~/ethan/critique-clone/app/API.md                (truth for the routes)
  ~/ethan/critique-clone/app/PROGRESS.md           (what is deployed)
  ~/ethan/critique-clone/app/wrangler.toml, README.md
  ~/ethan/critique-clone/WEBSITE-PREFERENCES.md    (Ethan's rules)
  ~/ethan/critique-clone/ASTRA-REVIEW.md           (the first review, and
                                                    what was done with it)
You may also read any file under ~/ethan/critique-clone/app/src to check a
claim against the real code, and curl the live and test Workers' /api/health
and /status.

Constraints that are law and not up for debate: Cloudflare free plan, no
card, no paid API, no R2, two local models behind the tunnel, the app is
free, Vite + Preact, no UI library, dark only, the looks-AI list and the
watermark list, one builder at a time, no Google Fonts, no external
requests from the pages.

Find, with file and section for each:
1. Any route, field, name, flow or shape in the two specs that does not
   match API.md or the real code.
2. Any screen or flow in FRONTEND-DESIGN-SPEC §10 that the route map in
   FULL-BUILD-SPEC §3 cannot serve.
3. Anything that breaks in practice: the cookie and redirect flow, SPA
   fallback vs /api 404s, SSE reading, iOS Safari (speech recognition,
   standalone PWA, viewport), Workers Static Assets config, the free-plan
   request limit, D1 batch limits, migration safety, the quick-tunnel
   address change.
4. Any ambiguity a builder would resolve the wrong way, and which way.
5. Any phase Check line the manager could not actually verify as written.
6. Anything that contradicts WEBSITE-PREFERENCES.md.
7. Anything Astra flagged that the fix did not actually resolve.

Write your findings to ~/ethan/critique-clone/CHECK-REVIEW.md (this is the
one file you may create): a numbered list, each item
[blocker | must-fix | should-fix | nit] [file §section] the problem in one
sentence, the fix in one sentence. End with the counts.

Then report to Ethan in plain words, three things only: how many blockers
and must-fixes you found, the one file he should hand back to Fable
(CHECK-REVIEW.md), and whether the specs are safe to execute as they are
(yes / no, one line). No how, no why, no technical terms. Then stop.
