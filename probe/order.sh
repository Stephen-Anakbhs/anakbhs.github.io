#!/bin/bash
# Which project film moves first on a slow line, in WebKit on a Mac: the live version (old) and this one (dist) by turns.
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
npm ci >/dev/null 2>&1; npx playwright install webkit 2>&1 | tail -1; npm run build 2>&1 | tail -1
git fetch -q --depth 1 origin cc1394213b4d6dc07f237cace9dde9fd56870341 && git worktree add -q "$RUNNER_TEMP/old" cc1394213b4d6dc07f237cace9dde9fd56870341
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" old; ls -d old || exit 1
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0; killall cfprefsd 2>/dev/null
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3500 &
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
for how in cover direct; do for size in "" --phone; do
  limit 700 node probe/regress/films_order.mjs old,dist 1000,3000 $how $size --engine webkit --times 2 | tee -a "$OUT/order.txt" | grep -E "^==|moves"
done; done
exit 0
