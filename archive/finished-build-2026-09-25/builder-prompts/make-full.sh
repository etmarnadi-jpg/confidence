#!/bin/bash
# Usage: make-full.sh <PHASE_LETTER> <extra-file>  -> builder-prompts/full-<X>.md
X=$1; EXTRA=$2; S=FULL-BUILD-SPEC.md; OUT=builder-prompts/full-$X.md
{
echo "You are the builder for Phase $X of the confidence app full build."
echo "Repo: ~/ethan/critique-clone/app (front end in app/web). Read PROGRESS.md first"
echo "(~/ethan/critique-clone/app/PROGRESS.md), then read fully:"
echo "  ~/ethan/critique-clone/FULL-BUILD-SPEC.md, BACKEND-REST-SPEC.md, FRONTEND-DESIGN-SPEC.md,"
echo "  looks/official/CONFIDENCE-OFFICIAL-LOOK-1.html, app/API.md, app/README.md, WEBSITE-PREFERENCES.md,"
echo "  CHECK-REVIEW.md, ASTRA-REVIEW.md."
echo
echo "Secrets rule: keys live only in ~/ethan/secrets (one file per key). Read them at the"
echo "moment of use (e.g. CLOUDFLARE_API_TOKEN=\$(cat ~/ethan/secrets/cloudflare-api-token)); never"
echo "print, log, commit or echo a key."
echo
echo "=== The file table (FULL-BUILD-SPEC top) ==="
sed -n '15,25p' $S
echo
echo "=== Your phase (FULL-BUILD-SPEC §4) ==="
awk -v x="Phase $X " 'index($0,x)==1{p=1} p&&/^Phase [A-G] /&&index($0,x)!=1{exit} p' $S
echo
echo "=== FULL-BUILD-SPEC §1 ==="
awk '/^## 1\./{p=1} /^## 2\./{exit} p' $S
echo
echo "=== FULL-BUILD-SPEC §5 ==="
awk '/^## 5\./{p=1} /^## 6\./{exit} p' $S
echo
echo "=== FULL-BUILD-SPEC §8 ==="
awk '/^## 8\./{p=1} p' $S
echo
echo "=== Manager's notes for this phase ==="
cat "$EXTRA"
echo
echo "Deploy the test Worker with npm run deploy:test and the live Worker with npm run deploy"
echo "(both from app/). Run the API suite with --phase $X until green. Write your record into"
echo "PROGRESS.md under a '## Phase $X: ...' heading in the same style as Phase D (What was built,"
echo "Verified, Deviations and choices, Copy I added, Not verified). Commit once as"
echo "'Phase $X: <name>' with the line 'Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>'."
echo "Do not set the phase table row to GREEN; the manager does that."
echo
echo "End your report with what you verified by running and what you could not."
} > $OUT
wc -l $OUT
