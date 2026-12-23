#!/bin/bash
# How often desktop Safari stands still for seconds on these computers: the site as it is and as it will be, by turns, doing the same.
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -1
git worktree add -q "$RUNNER_TEMP/old" 3c16fca951c1d6e0def2348aa9fe7c2a116f32b8
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old || exit 1
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0
sudo defaults write com.apple.universalaccess reduceMotion -bool false 2>/dev/null; killall cfprefsd 2>/dev/null; sleep 1
rm -rf probe/films
node probe/net.mjs dist "$OUT" "" > "$OUT/net.txt" 2>&1 &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3000 &
sleep 2; cat "$OUT/net.txt"
open -a Safari "http://127.0.0.1:4200/?scene=stone"; sleep 45
python3 - <<'PY'
import json, time, urllib.parse, urllib.request
def ask(path, text): urllib.request.urlopen(f'http://127.0.0.1:8123/{path}?' + urllib.parse.quote(text, safe='')).read()
def run(js, seconds): ask('run', js); time.sleep(seconds)
cases = {case['name']: case['url'] for case in json.load(urllib.request.urlopen('http://127.0.0.1:8123/stalls'))}
began = time.time()
for turn in range(1, 19):
    if time.time() - began > 1500: break
    number = (turn - 1) % 9 + 1
    for kind in (('old', 'new') if turn % 2 else ('new', 'old')):
        url = cases[f'cold-{kind}-{number}'].replace('#about', '') + f'&turn={turn}'
        ask('log', f'STEP turn {turn} {kind}')
        ask('go', url); time.sleep(13)
        run("document.querySelector('.scroll-cue').click()", 5)
        for y in (900, 1800, 2700, 3600, 4500, 5400): run(f"scrollTo({{ top: {y}, behavior: 'smooth' }})", 1.5)
        run("document.querySelector('.scene-control button')?.click()", 3)
        run("location.hash = '#home'", 8)
    print('turn', turn, flush=True)
PY
exit 0
