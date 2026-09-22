# PROGRESS — confidence app backend

The single source of truth for where this build is. Re-read this after any
reset and continue from the last green phase. Spec: `../BACKEND-SPEC.md`.

Live Worker: https://confidence.etmarnadi.workers.dev
Health: https://confidence.etmarnadi.workers.dev/api/health
Status: https://confidence.etmarnadi.workers.dev/status

---

## Phase 0: infrastructure — DONE 22 September 2026

Phase 0: infrastructure ready. Both models online. Test suite starts in Phase 1.

### What was built

**Repo.** `~/ethan/critique-clone/app`, git, TypeScript strict, Hono on
Workers, zod installed. `npm run typecheck` clean.

**Cloudflare (free plan, account 369bac6cfd5d0c04f2f36548687986d8).**
- Worker `confidence` deployed → https://confidence.etmarnadi.workers.dev
- D1 database `confidence`, id `ed3bfadb-4c02-47ef-ba3e-74dc221510a4`,
  migration `0001_settings.sql` applied to the remote database.
- Secrets set with `wrangler secret put`, read from `~/ethan/secrets/`:
  `LLM_API_KEY`, `SESSION_SECRET`, `ADMIN_TOKEN`, `RESEND_API_KEY`.
  Generated this phase and saved to `~/ethan/secrets/`: `session-secret`,
  `admin-token`, `llm-api-key`.
- **R2 is NOT created.** `wrangler r2 bucket create confidence-photos` is
  refused with `[code: 10042] Please enable R2 through the Cloudflare
  Dashboard`. R2 has never been switched on for this account. The
  `[[r2_buckets]]` block in `wrangler.toml` is commented out and
  `/api/health` reports `"r2":"not_enabled"` honestly. Nothing before
  Phase 3 needs it. Ethan has to switch R2 on in the dashboard; if that
  screen asks for a card, stop and tell Ethan (no money is to be spent).

**The Spark side.**
- Vision model: `Qwen/Qwen3-VL-8B-Instruct-GGUF`, `Q4_K_M` (5.0 GB) plus
  `mmproj-...-F16.gguf` (1.16 GB), in
  `~/ethan/llm/models/qwen3-vl-8b/`.
- `confidence-vision.service` — a THIRD llama-server on 127.0.0.1:8083,
  `--parallel 2`, `--ctx-size 16384`, same `--api-key-file`. The 120b
  (8081) and 20b (8082) units were never stopped, restarted or edited.
- `confidence-gateway.service` — `~/ethan/llm/bin/llm-gateway.mjs` on
  127.0.0.1:8084. One door, two routes: `/text/*` → 8082, `/vision/*` →
  8083, everything else 404. It holds no key; the Authorization header is
  passed through and llama-server checks it.
- `confidence-tunnel.service` — `cloudflared tunnel --url
  http://127.0.0.1:8084`, a free quick tunnel. **A named tunnel is not
  possible: the Cloudflare account has no domain (zero zones), so no DNS
  hostname can be made.** A quick tunnel needs no domain and no card, and
  its address changes on every restart, so:
- `confidence-announce.service` + `.timer` — every minute,
  `ops/announce-tunnel.mjs` reads the newest address out of the tunnel log
  and, when it has changed, writes it into D1 `settings.llm_base_url`.
  The Worker reads that row (30 s cache) for every model call, so a
  restarted tunnel heals itself with no deploy.
- Units live in `~/ethan/units/`, symlinked into
  `~/.config/systemd/user/`, all enabled so they come back after a reboot.
- `cloudflared` is already on this machine at `~/ethan/tools/cloudflared`
  (2026.9.1); `~/ethan/bin/cloudflared` is a symlink to it. Nothing was
  downloaded twice.

**Worker code.** `src/index.ts` (Hono, one JSON log line per request,
typed errors), `src/routes/health.ts` (`GET /api/health`, `GET /status`
plain text), `src/lib/llm.ts` (model URL + 3 s liveness ping, 30 s cache),
`src/lib/settings.ts` (D1 settings with 30 s cache),
`src/lib/errors.ts` (the §2 error shape). No HTML, no CSS anywhere.

### How it was verified (all seen, not assumed)

1. `wrangler whoami` → Account API Token, account 369bac…86d8.
2. `wrangler d1 migrations apply confidence --remote` → `0001_settings.sql ✅`.
3. `wrangler deploy` → https://confidence.etmarnadi.workers.dev.
4. `wrangler secret list` → ADMIN_TOKEN, LLM_API_KEY, RESEND_API_KEY,
   SESSION_SECRET.
5. Text model on 8082 with the tunnel key → `"OK"`, model `gpt-oss-20b`.
6. Vision model on 8083, a 512×512 JPEG of three apples on a plate and a
   blue mug → *"The picture shows a plate with three red apples and a blue
   mug beside it."* Right objects, right count.
7. The same JPEG through the public tunnel
   (`<tunnel>/vision/v1/chat/completions`) → the same sentence.
8. `<tunnel>/vision/v1/models` with **no** key → HTTP 401. The door is shut
   to anyone without the llama-server key.
9. `curl https://confidence.etmarnadi.workers.dev/api/health` →
   `{"ok":true,"db":"ok","r2":"not_enabled","text_model":"online",
   "vision_model":"online","invite_only":true}` ← **the Phase 0 Check**.
10. Self-healing proved: `systemctl --user restart confidence-tunnel`, the
    address changed from `merger-tub-recognize-pen` to
    `direct-detail-inches-angle`, the announce timer wrote the new one to
    D1, and `/api/health` was back to both models online about two minutes
    later with no deploy.
11. `curl .../status` → the Phase 0 line, plain text.

### Open / not done
- **R2 not enabled** (above). Needed by Phase 3 (scan photos) and the
  avatar route in Phase 1 (`PUT /api/profile/avatar`) — that route will
  have to return a clear error until R2 exists.
- No test suite yet; `test/api.test.ts` with the `TEST_MAGIC_BYPASS`
  arrives in Phase 1, and from then on `/status` carries its last line.
- Cron triggers not added yet (Phase 2 and Phase 5).

### Deviations from the spec, and why
- Units are in `~/ethan/units/` as §8 says; the three older llama units
  stay where they were, in `~/ethan/llm/units/`.
- §5.1 describes two tunnel hostnames (`text.<tunnel>`, `vision.<tunnel>`).
  That needs a domain in the Cloudflare account and there is none, so the
  split is done by path on one address — `/text/...` and `/vision/...` —
  which is the URL shape §5.1's own call examples already use.
- `LLM_BASE_URL` in `wrangler.toml` is empty on purpose; the live value is
  the D1 `settings.llm_base_url` row, because a quick tunnel's address
  changes.

### 22 September 2026 — R2 needs a card
Opened the R2 page in Ethan's Chrome (signed in). "Add R2 subscription" leads
to "Activate R2", which asks for a card / Apple Pay / Google Pay / PayPal, a
billing address and permission to charge for use over the free limits.
Stopped there, nothing entered. Waiting on Ethan: give a card, or keep saved
photos in the D1 database instead (free, no card).

### DECISION 22 September 2026 (Ethan): no card, no R2
Ethan said "no card". R2 is never switched on. Every photo the spec sends to
R2 (avatars, progress photos, saved scan photos) is stored in D1 instead: a
`photos` table (id, user_id, kind, mime, bytes BLOB, created_at), each photo
re-encoded client-side to ≤1024 px JPEG and refused over 1.5 MB (D1 rows cap
at 2 MB). Read back through an authenticated route; "signed URLs" become a
short-lived signed token on that route. Deleting the user or the scan deletes
the rows. `/api/health` reports `r2` as `"not_used"` → photos live in D1.
The rule "never store a photo unless save: true" is unchanged.
