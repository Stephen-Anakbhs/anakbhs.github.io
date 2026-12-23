#!/bin/bash
# The tests of every round of bug hunting, in WebKit on a Mac: bash probe/regress.sh round7 round8 clipped
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
npm ci >/dev/null 2>&1; npx playwright install webkit 2>&1 | tail -1; npm run build 2>&1 | tail -2
# The runner's image asks for less motion, and the cover's film heeds that.
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0; killall cfprefsd 2>/dev/null
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3500 &
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
( cd dist && true ); npx vite preview --host 127.0.0.1 --port 4173 --strictPort > "$OUT/preview.txt" 2>&1 &
sleep 4
for one in "$@"; do
  echo "=== $one"
  case "$one" in
    clipped) limit 1200 node probe/regress/clipped.mjs http://127.0.0.1:4173 --engine webkit --shots "$OUT/clipped" ;;
    translated) limit 600 node probe/regress/translated.mjs http://127.0.0.1:4173 webkit "$OUT/translated" ;;
    round[678]) limit 1500 node "probe/regress/$one.mjs" dist webkit --shots "$OUT/$one" ;;
    *) limit 1500 node "probe/regress/$one.mjs" dist webkit ;;
  esac 2>&1 | tee "$OUT/$one.txt"
done
exit 0
