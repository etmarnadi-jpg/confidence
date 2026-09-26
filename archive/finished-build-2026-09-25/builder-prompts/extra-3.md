PHASE 3 SPECIFICS:
- Photos: a scan photo lives only in memory for the request unless the body
  says save: true; then it goes in the D1 `photos` table (never R2). Test
  both: after a save:false scan, assert zero photos rows for that user.
- Sample photos for tuning and tests: never Ethan's, never any real private
  person's. Use public-domain / CC0 images (e.g. Wikimedia Commons, with the
  file page URL and licence written in test/fixtures/SOURCES.md) or draw
  synthetic ones with Python PIL (available as python3). Physique and
  posture samples: fully clothed adults in sport/fitness wear, or
  synthetic figures. Resize to ≤1024 px JPEG before committing; keep the
  fixtures small.
- Tune each scan prompt until 5/5 samples validate against its zod schema;
  record the 5/5 result per kind in PROGRESS.md.
- The Check needs one result JSON per scan kind (physique, food, posture,
  outfit) printed in the test output, plus voice feedback and 3 recipes.
- Moderation pre-check (§5.1): test wrong_photo (e.g. food photo sent to
  the outfit scan) returns 400.
- Coach chat SSE: stream through the tunnel, events delta and done, stored
  when done; the test must read the stream and see ≥1 delta and a done.
- callText gains streaming. Vision calls: 60 s timeout, one retry, zod,
  logged in model_calls. Concurrency guard via D1 as §5.1 says.
- Limits from limits.json / settings; test one 429 over a limit without
  burning the Spark (e.g. set a test user's usage_counters row directly in
  the TEST D1, or use a limit override on the test Worker only).
- The 20b text server is shared with two other services; the 8b vision
  server has 2 slots. Keep test calls sequential and measure times.
