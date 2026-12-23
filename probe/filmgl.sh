#!/bin/bash
# The project film in desktop Safari: the card stays empty on these computers while its player runs. Which way of getting a
# film's pictures onto a canvas works here, and how does the site look as it is and as it will be?
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
system_profiler SPDisplaysDataType 2>/dev/null | head -20
npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -1
git worktree add -q "$RUNNER_TEMP/old" 3c16fca951c1d6e0def2348aa9fe7c2a116f32b8
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old
cp probe/filmgl.html dist/filmgl.html
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0
sudo defaults write com.apple.universalaccess reduceMotion -bool false 2>/dev/null; killall cfprefsd 2>/dev/null; sleep 1
rm -rf probe/films
node probe/net.mjs dist "$OUT" "content" > "$OUT/net.txt" 2>&1 &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3000 &
sleep 2; cat "$OUT/net.txt"
enc() { python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"; }
go() { curl -s "http://127.0.0.1:8123/go?$(enc "$1")"; }
run() { curl -s "http://127.0.0.1:8123/run?$(enc "$1")"; sleep "${2:-3}"; }
shot() { screencapture -x -t jpg "$OUT/$1.jpg" 2>/dev/null; curl -s "http://127.0.0.1:8123/log?$(enc "STEP shot $1")"; }
open -a Safari "http://127.0.0.1:4200/?scene=stone"; sleep 45; shot a-first
FILM="JSON.stringify([...document.querySelectorAll('.transparent-video')].map((box) => { const v = box.querySelector('video'), c = box.querySelector('canvas'); let told = 'no canvas'; if (c) { const again = c.repaint?.(); const pen = document.createElement('canvas').getContext('2d'); pen.canvas.width = 200; pen.canvas.height = 112; pen.drawImage(c, 0, 0, 200, 112); const d = pen.getImageData(0, 0, 200, 112).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n += 1; told = 'repaint ' + again + ' seen ' + n + ' of 22400'; } return [box.dataset.playing, v.currentTime.toFixed(1), v.paused, v.readyState, told]; }))"
for kind in new old new old; do
  port=4500; [ $kind = new ] && port=4502
  go "http://127.0.0.1:$port/?scene=stone#projects"; sleep 9; shot "b-$kind-$RANDOM-1"; run "$FILM" 3; shot "b-$kind-$RANDOM-2"; run "$FILM" 1
done
open -a Safari "http://127.0.0.1:4200/filmgl.html"; sleep 16; shot c-ways
open -a Safari "http://127.0.0.1:4200/filmgl.html?hidden"; sleep 14; shot d-ways-film-not-on-the-page
grep -E "GL |RAN|STEP" "$OUT/log.txt" | cut -c1-420
exit 0
