#!/bin/bash
# The same cases in desktop Safari, moved from page to page by probe/beacon.js. Pictures of the screen are blank on some runners.
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -2
# The site as it is now, for the comparison of cold starts.
git worktree add -q "$RUNNER_TEMP/old" 82d4e1bf6b426df457a50d09b7400dbe3f1439dd
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old
# The runner's image asks for less motion (actions/runner-images), and the cover's film heeds that.
echo "reduce motion was $(defaults read com.apple.universalaccess reduceMotion 2>/dev/null)"
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0
sudo defaults write com.apple.universalaccess reduceMotion -bool false 2>/dev/null; killall cfprefsd 2>/dev/null; sleep 1
echo "reduce motion is $(defaults read com.apple.universalaccess reduceMotion 2>/dev/null)"
node probe/net.mjs dist "$OUT" "${1:-}" > "$OUT/net.txt" 2>&1 &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 2400 &
sleep 2; cat "$OUT/net.txt"
enc() { python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"; }
go() { curl -s "http://127.0.0.1:8123/go?$(enc "$1")"; }
run() { curl -s "http://127.0.0.1:8123/run?$(enc "$1")"; sleep "${2:-3}"; }
shot() { screencapture -x -t jpg "$OUT/$1.jpg" 2>/dev/null; curl -s "http://127.0.0.1:8123/log?$(enc "STEP shot $1")"; }
# A throwaway walk first: the first page on a fresh cloud Mac stands still for many seconds whatever it is.
open -a Safari "http://127.0.0.1:4200/?scene=stone"; sleep 40; shot m00-first
go "http://127.0.0.1:4200/?scene=stone&again"; sleep 9; shot m01-cover
run "document.querySelector('.scroll-cue').click()" 6; shot m02-about
for y in 900 1800 2700 3600 4500 5400 6300; do run "scrollTo({ top: $y, behavior: 'smooth' })" 2; done; shot m03-further
run "location.hash = '#projects'" 5; shot m04-projects
run "document.querySelector('[aria-label^=\"Open project\"]').click()" 7; shot m05-project
run "document.querySelector('dialog[open] button[aria-label^=Close]').click()" 3
run "location.hash = '#publications'" 4
run "document.querySelector('[aria-label^=\"Enlarge image\"]').click()" 4; shot m06-lightbox
run "document.querySelector('dialog[open] button[aria-label^=Close]').click()" 3
run "location.href = 'http://127.0.0.1:8123/other'" 5
run "history.back()" 7; shot m07-back
run "location.hash = '#home'" 7; shot m08-cover-again
python3 - "$OUT" <<'PY'
import json, subprocess, sys, time, urllib.parse, urllib.request
cases = json.load(urllib.request.urlopen('http://127.0.0.1:8123/cases'))
for case in cases[1:]:
    urllib.request.urlopen('http://127.0.0.1:8123/go?' + urllib.parse.quote(case['url'], safe='')).read()
    time.sleep(case['ms'] / 1000)
    subprocess.run(['screencapture', '-x', '-t', 'jpg', f"{sys.argv[1]}/f-{case['name']}.jpg"])
    print(case['name'], flush=True)
PY
curl -s "http://127.0.0.1:8123/requests"; echo
# Cold starts, old and new by turns.
python3 - <<'PY'
import json, time, urllib.parse, urllib.request
for case in json.load(urllib.request.urlopen('http://127.0.0.1:8123/stalls')):
    urllib.request.urlopen('http://127.0.0.1:8123/go?' + urllib.parse.quote(case['url'], safe='')).read()
    time.sleep(13)
    print(case['name'], flush=True)
PY
# The film lab goes from case to case by itself.
go "$(curl -s "http://127.0.0.1:8123/lab?after=")"; sleep 245
ls "$OUT" | tail -30
exit 0
