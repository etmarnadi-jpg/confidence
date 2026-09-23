Not saved: workspace is read-only.

1. [severity: blocker] [FULL-BUILD-SPEC.md §0, §5; PROGRESS-top.md “Not proven”; BACKEND-SPEC.md §0, §2] Password login, chat streaming, and export already measure 30–91 ms of CPU against the free plan’s 10 ms limit, so the app is not proven deployable under the fixed hosting constraint. Fix: reduce each path below 10 ms or remove it, then prove CPU time from Worker logs before Phase A. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

2. [severity: blocker] [FULL-BUILD-SPEC.md §3 “10.2 Quiz”; API.md §4.4] The pre-account quiz reads `GET /api/quiz`, but that route requires a session and confirmed age, so onboarding receives 401 or 403. Fix: bundle the immutable questions into the front end or expose a deliberately public quiz-definition route while keeping answer routes protected.

3. [severity: blocker] [FULL-BUILD-SPEC.md §1.5; API.md §4.2, §4.4] Pending answers exist only in `localStorage`, so opening the magic link in another browser, device, or iOS web-app context creates an empty account and incorrectly sends it to `/app`. Fix: persist onboarding state behind a signed server-side handoff and detect incomplete profiles instead of treating “no local answers” as a returning user.

4. [severity: must-fix] [FULL-BUILD-SPEC.md §1.4; API.md “Conventions”] The spec maps every 429 to one daily-limit tile even though `rate_limited`, `limit_reached`, and `busy` have different reset rules. Fix: define separate UI mappings for the 60-second IP limit, daily product limit, and 10-second model-concurrency retry.

5. [severity: must-fix] [FULL-BUILD-SPEC.md §1.4–1.5] A 401 “remembers the intended route,” but the post-link flow always sends returning users to `/app`. Fix: carry a validated same-origin `return_to` through authentication and use it after verification.

6. [severity: must-fix] [FULL-BUILD-SPEC.md §1.4, §1.12; FRONTEND-DESIGN-SPEC.md §10] The join spec redirects `age_required` to “the 18+ screen,” but no such screen or component exists. Fix: add its exact route, layout, and copy to the design spec before assigning a builder.

7. [severity: must-fix] [FULL-BUILD-SPEC.md §3 “10.5 Task sheet”; FRONTEND-DESIGN-SPEC.md §10.5; API.md §4.6] The task sheet requires numbered “How” steps and editable recurrence, but task responses have no steps and `PATCH /api/tasks/:id` cannot change recurrence. Fix: add structured steps plus one-versus-series recurrence editing, or remove those controls.

8. [severity: must-fix] [BACKEND-REST-SPEC.md R3; BACKEND-SPEC.md §3; API.md §4.7] The streak calendar promises historical `frozen` days from “freeze rows,” but the schema has no freeze-history table or date column. Fix: add an additive `streak_freezes(user_id,date)` migration and query it.

9. [severity: must-fix] [BACKEND-REST-SPEC.md R2, R4; FULL-BUILD-SPEC.md A4; FRONTEND-DESIGN-SPEC.md §10.10; API.md §4.10] `focus_minutes` counts full `length_min` for `broken` sessions, while a break can end a 90-minute session immediately, and the specs disagree on whether `running` belongs in `result`. Fix: sum actual completed time, settle one result enum, and define every displayed label.

10. [severity: must-fix] [FULL-BUILD-SPEC.md §3 “10.11 Focus live”; FRONTEND-DESIGN-SPEC.md §10.11; API.md §4.10] Starting a break permanently changes the session to `broken`, yet the UI presents a 15-minute break inside an ongoing session, while iOS may suspend 30-second timers. Fix: define whether a break ends or pauses focus, add any resume endpoint, and heartbeat on visibility changes using a server-tested suspension rule.

11. [severity: must-fix] [FULL-BUILD-SPEC.md §1.6, §3 “10.14 Scans”; FRONTEND-DESIGN-SPEC.md §6.26; API.md §4.11] The UI asks whether to save only after scanning, but photos are retained only when the initial request sends `save:true`, so later `POST .../save` cannot save the photo. Fix: add temporary-photo promotion or move the choice before upload without retaining an unchosen photo.

12. [severity: must-fix] [FRONTEND-DESIGN-SPEC.md §6.26, §10.14; API.md §4.11] The generic result block requires a score and sub-scores for every scan, but physique lacks sub-scores, posture lacks a score, and `four_week_focus` is one string rather than numbered steps. Fix: specify per-tool layouts using only returned fields, including null footwear and tool-specific refusal copy.

13. [severity: must-fix] [FULL-BUILD-SPEC.md §3 “10.17 Recipes”; FRONTEND-DESIGN-SPEC.md §10.17; API.md §4.11] Each recipe tile has a Save button, but one `recipe_id` owns all three recipes, and LOSE/KEEP/GAIN do not match strict API values `cut/maintain/bulk`. Fix: support per-recipe saves or use one save-all action, and specify the goal mapping.

14. [severity: must-fix] [FULL-BUILD-SPEC.md §3 “10.18 Stats”; FRONTEND-DESIGN-SPEC.md §10.18; API.md §4.13] The mapped routes do not provide XP total, weekly workout volume, or the calorie target required by Stats. Fix: add those fields to `stats/overview` or map `xp`, `workouts/stats`, and a real calorie-target source.

15. [severity: must-fix] [FULL-BUILD-SPEC.md §3 “10.7–10.8”; FRONTEND-DESIGN-SPEC.md §10.7–10.8; API.md §4.9] Train cannot obtain “workouts 3 of 4” from its mapped routes, and live workout responses do not contain each exercise’s previous best. Fix: map `plan/today` or add a Train summary, and return previous-best data when a workout starts.

16. [severity: must-fix] [FRONTEND-DESIGN-SPEC.md §10.6; API.md §4.7; BACKEND-SPEC.md §3] Badge filters say Looks and Mindset, while backend categories use `appearance` and have no `mindset`. Fix: align the enum and seed data with visible filters or remove unsupported filters.

17. [severity: must-fix] [FRONTEND-DESIGN-SPEC.md §10.21; API.md §4.12] The challenge sheet promises “7 days,” but the API creates a current-week challenge that can expire the same day. Fix: change the UI to “until Sunday” or add true seven-day start and end dates.

18. [severity: must-fix] [FRONTEND-DESIGN-SPEC.md §10.22; FULL-BUILD-SPEC.md §3 “10.22 Settings”; API.md §4.3, §4.14] Settings exposes streak-risk and weekly-plan toggles that no route stores, and onboarding never sets the timezone driving reminders. Fix: add the booleans and set timezone through an explicit choice or browser suggestion.

19. [severity: must-fix] [BACKEND-REST-SPEC.md R1; FULL-BUILD-SPEC.md A2] “Same scaling style” does not define normalization, posture option scores, missing answers, rounding, or clamping for `looksFromQuiz`. Fix: write the exact formula and boundary cases before implementation.

20. [severity: must-fix] [BACKEND-SPEC.md §0; FULL-BUILD-SPEC.md §1.6; PROGRESS-top.md “Open decisions”] The backend assumes 5 GB for D1, but each free D1 database is limited to 500 MB, so 1.5 MB photos could exhaust it after roughly 333 images. Fix: enforce per-user counts, smaller byte limits, retention rules, and a tested storage budget. [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

21. [severity: must-fix] [BACKEND-SPEC.md §2; FULL-BUILD-SPEC.md §0–2] Every API request writes the D1 rate-limit table, while the free plan allows 100,000 rows written daily and indexed writes can count more than once. Fix: measure writes per user flow and redesign rate limiting so traffic cannot exhaust D1 first. [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

22. [severity: must-fix] [BACKEND-REST-SPEC.md R2; FULL-BUILD-SPEC.md A1] Calling four reads “one batch” hides that each statement still counts toward the free plan’s 50 D1 queries per Worker invocation. Fix: count middleware and route statements together and prove `plan/today` stays below 50. [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

23. [severity: must-fix] [BACKEND-REST-SPEC.md R1, R8; FULL-BUILD-SPEC.md Phase A] Computing missing historical Looks scores from the current quiz on first read rewrites history and makes a GET mutate production without a rollout order. Fix: define a deterministic migration backfill and the exact test-migrate, test-deploy, live-migrate, live-deploy, smoke-check sequence.

24. [severity: must-fix] [FULL-BUILD-SPEC.md §1.1, A6; BACKEND-REST-SPEC.md R5] `run_worker_first=["/api/*"]` does not explicitly cover exact `/api`, so it can fall into the SPA shell instead of an API 404. Fix: include `/api` and `/api/*`, then test exact, trailing-slash, unknown, and asset-like API paths.

25. [severity: must-fix] [FULL-BUILD-SPEC.md §1.9; FRONTEND-DESIGN-SPEC.md §10.25, §11] Caching only the shell and fonts does not cache Vite’s hashed JavaScript/CSS or any last-loaded API data, so an offline reload cannot run or show promised data. Fix: precache the build manifest and define IndexedDB snapshots, or state that offline data is unavailable.

26. [severity: must-fix] [FULL-BUILD-SPEC.md §1.9, Phase F–G; FRONTEND-DESIGN-SPEC.md §10.22, §11] iOS push works only for a Home Screen web app after a direct tap, yet the spec offers the same button in ordinary Safari and omits service-worker notification and click behavior. Fix: feature-detect, explain installation, subscribe inside the tap, and test visible notification plus navigation on iPhone. [WebKit iOS Web Push requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

27. [severity: must-fix] [FULL-BUILD-SPEC.md §1.7, §5; FRONTEND-DESIGN-SPEC.md §10.15] “No audio leaves the browser” is false for speech-recognition implementations using remote vendor services, and fallback occurs only when the API is absent. Fix: say “no audio reaches our server,” disclose browser processing, and provide the textarea for unsupported, denied, errored, and offline cases. [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)

28. [severity: must-fix] [FRONTEND-DESIGN-SPEC.md §6.20, §6.28, §10.2, §10.11] View-filling layouts use `vh` without a dynamic-viewport rule, so iOS Safari chrome and the keyboard can hide pinned actions. Fix: standardize `100dvh`/`100svh` fallbacks, safe-area padding, and keyboard-open checks at 390 pixels.

29. [severity: must-fix] [FULL-BUILD-SPEC.md §1.8; API.md §4.11] “Parse delta and done events” ignores split UTF-8 characters, split fields, multiple events per chunk, and JSON errors before streaming starts. Fix: specify status and content-type checks, streaming `TextDecoder`, buffered SSE framing, abort behavior, and exact event data shapes.

30. [severity: must-fix] [BACKEND-REST-SPEC.md R7.6; FULL-BUILD-SPEC.md §7; README.md “How the Worker reaches the models”] Tunnel recovery is stated as one minute in one file and about two minutes in another, with no in-flight retry behavior. Fix: use the measured worst case, expose it in the UI state, and test recovery across a forced tunnel restart without touching shared models.

31. [severity: must-fix] [FULL-BUILD-SPEC.md Phase B] `/dev/components` is removed from the production build but must also be checked on the deployed test Worker, which uses a production Vite build. Fix: retain it only in a test build or verify it locally before removal and change the check.

32. [severity: must-fix] [FULL-BUILD-SPEC.md Phase B; FRONTEND-DESIGN-SPEC.md §14.3] Phase B demands zero `border` text even though compliant CSS contains `border-radius`, `border-collapse`, and `border:0` resets. Fix: use the design spec’s exact allowlist rather than a raw search.

33. [severity: must-fix] [FULL-BUILD-SPEC.md Phase C; BACKEND-SPEC.md §7; README.md “test bypass”] A browser walkthrough cannot receive a test magic link because test sends no mail and returns the link only to a request with the bypass header. Fix: define an out-of-band Playwright helper that retrieves the link without placing the bypass in front-end code.

34. [severity: must-fix] [FULL-BUILD-SPEC.md Phase G; BACKEND-REST-SPEC.md R7] Phase G cannot pass autonomously because promotion requires Ethan to sign in and final checks require his phone, inbox, push permission, and subjective approval. Fix: separate manager-verifiable release checks from pending owner acceptance and forbid reporting Phase G green before both pass.

35. [severity: must-fix] [FULL-BUILD-SPEC.md Phase G.2; FRONTEND-DESIGN-SPEC.md §8, §14; WEBSITE-PREFERENCES.md “looks-AI list”] Static searches cannot stop model output from displaying banned em-dashes, exclamation marks, or AI-looking phrases already present in API examples. Fix: constrain and normalize displayed model text, then audit runtime fixtures.

36. [severity: must-fix] [FULL-BUILD-SPEC.md §1.3; FRONTEND-DESIGN-SPEC.md §6.24, §10.25, §12] `?state=offline` is required, but the five state tiles contain “Coach offline” rather than general offline, while §10.25 expects cached real data. Fix: define general offline rendering separately from coach-model failure.

37. [severity: must-fix] [FULL-BUILD-SPEC.md Phase A; BACKEND-REST-SPEC.md R8] One spec targets about 40 new checks while the backend detail requires only 20, allowing half the intended coverage. Fix: list required assertions and use one exact minimum.

38. [severity: should-fix] [FULL-BUILD-SPEC.md §3 “Result”; BACKEND-REST-SPEC.md R1] The front end must match five full score fixtures, but R1 exports fixtures only for Looks and its weekly rule. Fix: export complete answers with overall score and all four bars, including edge cases.

39. [severity: should-fix] [FRONTEND-DESIGN-SPEC.md §6.10; BACKEND-REST-SPEC.md R1] Pillars are simultaneously “always in this order” and “sorted highest first,” leaving no deterministic display order. Fix: choose fixed order or descending order with a stated tie-breaker.

40. [severity: should-fix] [BACKEND-REST-SPEC.md R5; FULL-BUILD-SPEC.md §0] R5 incorrectly says page loads consume the 100,000 Worker requests, while direct Static Asset requests are free and unlimited unless the Worker runs first. Fix: budget only Worker-invoking paths and document separate asset limits. [Cloudflare Static Assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

41. [severity: should-fix] [BACKEND-REST-SPEC.md R5; wrangler.toml] Array-form `run_worker_first` requires Wrangler 4.20+, but the spec does not pin that minimum or check resolved configuration for both environments. Fix: pin Wrangler and run dry-run deployments for live and test. [Cloudflare SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)

42. [severity: should-fix] [FULL-BUILD-SPEC.md A7, Phase C; API.md §4.2; BACKEND-SPEC.md §2] Existing evidence records the JSON verify response, not a cross-site navigation proving the Secure, SameSite=Lax, Path=/ cookie reaches the SPA. Fix: open a link as browser navigation and verify the redirected `auth/me` request carries the cookie.

43. [severity: should-fix] [FRONTEND-DESIGN-SPEC.md §10.13; FULL-BUILD-SPEC.md §3 “10.13 Coach”; API.md §4.11] “Recent results” sits under seven tools, but the route map supplies only scan results, excluding voice and recipes. Fix: rename it “Recent scans” or provide a combined recent-results source.

44. [severity: should-fix] [FRONTEND-DESIGN-SPEC.md §10.20; FULL-BUILD-SPEC.md §3 “10.20 Friends”; API.md §4.12] The Add field accepts “username or code,” but the map includes both pending requests and immediate invite redemption without choosing code behavior. Fix: specify username-to-request and code-to-redeem semantics and their note copy.

45. [severity: should-fix] [FULL-BUILD-SPEC.md Phase G.1; FRONTEND-DESIGN-SPEC.md §14] “All ten checks on every screen at seven widths” does not say whether five data states, dialogs, sheets, and live substates multiply the screenshot matrix. Fix: publish a finite manifest of exact state-width pairs and interactions.

46. [severity: should-fix] [FULL-BUILD-SPEC.md introduction, §5, Phase G; WEBSITE-PREFERENCES.md “What the site must be”] The execution spec neither pins Opus 5.5 high/highest nor verifies requested Critique AI feature parity. Fix: state manager and builder models explicitly and add a named parity checklist.

47. [severity: should-fix] [FULL-BUILD-SPEC.md §1.10; FRONTEND-DESIGN-SPEC.md §7] Web Audio can remain suspended on iOS unless unlocked during a user gesture, so delayed completion sounds may silently fail. Fix: resume one shared AudioContext on the first eligible tap and test muted and unmuted iPhone paths.

48. [severity: nit] [FRONTEND-DESIGN-SPEC.md §10.24; API.md §4.1] Legal screens hard-code “UPDATED 23 SEP 2026,” while both routes return `updated: 2026-09-22`. Fix: render the API date and remove the hard-coded date.

49. [severity: nit] [FULL-BUILD-SPEC.md §0; PROGRESS-top.md “Where the build is”] The full spec says 647 checks were green four runs in a row, while the deployment record says three. Fix: use the deployment record’s proven count.

Final count: 3 blockers, 34 must-fixes, 10 should-fixes, 2 nits.