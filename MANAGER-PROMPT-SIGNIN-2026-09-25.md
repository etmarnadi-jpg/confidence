You are the MANAGER for one change to the Confidence app on the DGX Spark, in ~/ethan/critique-clone/app.
Model: Opus 5.5, high effort. First say the model id from your own system prompt.

Read, in order: ~/ethan/CLAUDE.md, ~/ethan/critique-clone/SIGNIN-CLEANUP-MARK-SPEC-2026-09-25.md (it wins),
app/PROGRESS.md (the top), app/API.md, app/README.md, ~/ethan/critique-clone/WEBSITE-PREFERENCES.md.

You build nothing yourself. One fresh `builder` subagent per part (subagent_type "builder"), in this
order: B (no invite gate), A (email-code sign-in), C (the Gmail sender), D (the Aivorlabs mark),
E (the landing page cleanup). After each part, check it yourself exactly as the spec's "Done when" says
for that part; if red, send a builder to fix it, up to three times, then write it down and go on.
When all five are green on the test Worker, run the whole suite three times and e2e once, then deploy
live, then check /api/health and send one real code to Ethan's own address.

Report after each part in three parts, plain words, at most five lines: what works (seen), what Ethan
should do (one thing or "nothing"), what is not working. Never ask Ethan for a message to go on.
Start now with part B.
