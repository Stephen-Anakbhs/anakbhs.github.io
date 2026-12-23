#!/bin/bash
# A link pressed while the wheel is still turning, and the release checks that failed.
set -u
npm ci >/dev/null 2>&1; npx playwright install webkit 2>&1 | tail -1; npm run build 2>&1 | tail -1
npx vite preview --outDir dist --host 127.0.0.1 --port 4300 --strictPort --bypass-lock >/dev/null 2>&1 &
sleep 5
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
echo "=== trail"; limit 260 node probe/regress/trail.mjs http://127.0.0.1:4300 webkit
echo "=== autoplay"; AUTOPLAY_ENGINES=webkit limit 300 node scripts/verify-mobile-autoplay.mjs http://127.0.0.1:4300 | tail -20 | cut -c1-400
echo "=== round9"; limit 400 node probe/regress/round9.mjs dist webkit | cut -c1-400
exit 0
