#!/bin/bash
# The wheel, the trackpad and held keys in desktop Safari, on the site as it is live (old) and as it will be (new).
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
npm ci >/dev/null 2>&1; npx playwright install webkit 2>&1 | tail -1; npm run build 2>&1 | tail -1
git worktree add -q "$RUNNER_TEMP/old" 3c16fca
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0; killall cfprefsd 2>/dev/null
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 2400 &
echo "=== WebKit"; perl -e 'alarm shift; exec @ARGV' 400 node probe/regress/wheel_lab.mjs dist dist-old webkit
echo "=== Safari"
swiftc -O probe/wheel.swift -o wheel 2>&1 | grep -v warning | head -5
node probe/wheel-net.mjs dist dist-old "$OUT" > "$OUT/net.txt" 2>&1 &
sleep 2; cat "$OUT/net.txt"
enc() { python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"; }
go() { curl -s "http://127.0.0.1:8123/go?$(enc "$1")"; }
at() { curl -s "http://127.0.0.1:8123/at"; }
open -a Safari "http://127.0.0.1:4200/?scene=glacier"; sleep 30
osascript -e 'tell application "Safari" to activate' -e 'tell application "Safari" to set bounds of front window to {0, 30, 1280, 900}' 2>&1 | head -2
screencapture -x -t jpg "$OUT/first.jpg"
try() { # name, address, what to do
  local name="$1" address="$2"; shift 2
  for kind in old new; do
    local port=4200; [ "$kind" = old ] && port=4202
    go "http://127.0.0.1:$port$address"; sleep 7
    local from="$(at)"; "$@"; sleep 1.6; local one="$(at)"; "$@"; sleep 1.6
    echo "$(printf '%-46s' "$name") $kind  $from → $one → $(at)"
  done
}
A="/?scene=glacier"
try "wheel down at About" "$A#about" ./wheel turn 640 500 6
try "trackpad down at About" "$A#about" ./wheel fingers 640 500 500
try "wheel down at Publications" "$A#publications" ./wheel turn 640 500 6
try "trackpad down at Publications" "$A#publications" ./wheel fingers 640 500 500
try "wheel down on the cover" "$A" ./wheel turn 640 500 3
try "trackpad down on the cover" "$A" ./wheel fingers 640 500 400
try "wheel up at About" "$A#about" ./wheel turn 640 500 -3
try "trackpad up at About" "$A#about" ./wheel fingers 640 500 -300
try "Space held at About" "$A#about" ./wheel hold 49 30
try "Page Down held at About" "$A#about" ./wheel hold 121 30
try "Down held at About" "$A#about" ./wheel hold 125 30
screencapture -x -t jpg "$OUT/last.jpg"
exit 0
