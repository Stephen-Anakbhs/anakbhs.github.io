#!/bin/bash
# Does desktop Safari stop for good on these computers, and in what? The build with one project film (old) and the one with
# three (new) by turns, doing the same. A page that says nothing for ten seconds has its processes sampled: stands.sh <sha of old>
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
csrutil status
npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -1
git worktree add -q "$RUNNER_TEMP/old" "$1"
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old || exit 1
# A third build that came with the kit, on the same pictures and films
if [ -d probe/builds/next62r ]; then cp -R dist dist-rest && rm -rf dist-rest/assets && cp -R probe/builds/next62r/* dist-rest/; fi
ls dist/assets/index-*.js dist-*/assets/index-*.js
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0
sudo defaults write com.apple.universalaccess reduceMotion -bool false 2>/dev/null; killall cfprefsd 2>/dev/null; sleep 1
rm -rf probe/films
node probe/net.mjs dist "$OUT" "" > "$OUT/net.txt" 2>&1 &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3300 &
sleep 2; cat "$OUT/net.txt"
open -a Safari "http://127.0.0.1:4200/?scene=stone"; sleep 40
OUT="$OUT" python3 probe/stands.py
exit 0
