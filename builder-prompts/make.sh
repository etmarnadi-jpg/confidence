#!/usr/bin/env bash
# make.sh N "Phase name" extra-facts.md  ->  builder-prompts/phase-N.md
set -euo pipefail
N=$1; NAME=$2; EXTRA=$3
cd ~/ethan/critique-clone
NEXT=$((N+1))
P8=$(awk -v a="^Phase $N — " -v b="^Phase $NEXT — " '$0~a{f=1} $0~b{f=0} /^Total:/{f=0} f' BACKEND-SPEC.md)
P9=$(awk '/^## 9\. Rules for the builder session/{f=1} f' BACKEND-SPEC.md)
cat > builder-prompts/phase-$N.md <<EOF
You are the builder for Phase $N of Ethan's confidence app backend. One phase
only. Work only inside ~/ethan. Never root. Do not spawn subagents.

THE SPEC: ~/ethan/critique-clone/BACKEND-SPEC.md — read it fully first.
SPEC.md and RESEARCH.md in the same folder are context only.

REPO: ~/ethan/critique-clone/app — read PROGRESS.md first. Earlier phases
are done, green and committed; build on them, do not redo them, and do not
break them: the suite must still pass every earlier check.

BACKEND ONLY, NO HTML OR CSS. The only non-JSON page is /status, plain text.

YOUR PHASE, §8 verbatim:
$P8

§9 verbatim:
$P9

SECRETS: every key is a file in ~/ethan/secrets/<name>, one file per key.
Read them with \$(cat ~/ethan/secrets/<name>) or pipe them into
\`wrangler secret put NAME < ~/ethan/secrets/<name>\`. NEVER print a key, never
echo it, never put it in a file inside the repo, a log, or your report. Use
CLOUDFLARE_API_TOKEN=\$(cat ~/ethan/secrets/cloudflare-api-token) for wrangler.
If you generate a new secret, save it there, chmod 600. If a key you need is
missing, stop and say the exact file name.

STANDING FACTS (seen, not assumed):
- Live Worker https://confidence.etmarnadi.workers.dev ("confidence", D1
  ed3bfadb-4c02-47ef-ba3e-74dc221510a4). Test Worker
  https://confidence-test.etmarnadi.workers.dev ([env.test], D1
  "confidence-test" fc52a0c0-d30f-49e7-8b37-88daad7ae8df). Node
  ~/.local/bin/node; ./node_modules/.bin/wrangler from the repo.
- Models: D1 settings.llm_base_url = the quick-tunnel address, rewritten
  every minute by ops/announce-tunnel.mjs (run by confidence-announce.timer).
  URLs are <base>/text/v1/... (gpt-oss-20b) and <base>/vision/v1/...
  (qwen3-vl-8b). Never touch the units in ~/ethan/units or ~/ethan/llm/units,
  the tunnel, or the 120b/20b servers. Editing the announce SCRIPT in the repo
  is allowed (e.g. to also write the test D1); editing the units is not.
- ETHAN'S DECISION: NO R2, EVER. Photos live in the D1 \`photos\` table
  (≤1.5 MB each). Anything the spec sends to R2 goes there.
- Never store a photo unless the request says save: true.
- Cloudflare free plan only. If anything asks for a card, stop and say so.
- AI is the local models only. No paid API, no Gemini, no ElevenLabs. No
  Stripe, no prices, no paywall anywhere.
- Never write the Mac user's name anywhere a viewer could see.
- Tests: \`npm test -- --url https://confidence-test.etmarnadi.workers.dev\`
  runs the unit tests and test/api.test.ts, cleans up every user it made,
  and writes its line to PROGRESS.md AND the LIVE /status. For this phase
  the line must read "Phase $N: N checks passed, 0 failed, 0 skipped"
  and cover every earlier phase's checks too.

$(cat "$EXTRA")

WHEN DONE: deploy BOTH Workers (live and test) and apply migrations to BOTH
D1s, run the full suite against the test Worker, curl /api/health and
/status on the live Worker, append to PROGRESS.md what is done and how you
verified it, and commit ONCE with message "Phase $N: $NAME" ending with the
line "Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>". Do not start
Phase $NEXT.

END YOUR REPORT WITH TWO LISTS: what you verified by actually running it
(with the exact output lines), and what you could not verify and why.
EOF
echo "builder-prompts/phase-$N.md"
