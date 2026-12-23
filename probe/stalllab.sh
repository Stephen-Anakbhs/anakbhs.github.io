#!/bin/bash
# Is it this computer that lets the graphics process stand still, or only the site? A page that has nothing of the site goes
# from one use of it to the next (stalllab.html), again and again.
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -1
cp probe/stalllab.html dist/stalllab.html
rm -rf probe/films
node probe/net.mjs dist "$OUT" "" > "$OUT/net.txt" 2>&1 &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3300 &
sleep 2; cat "$OUT/net.txt"
open -a Safari "http://127.0.0.1:4200/stalllab.html?turn=1&phase=0&ms=30000"
BEGAN=$(date +%s); LATE=0
while [ $(( $(date +%s) - BEGAN )) -lt 2280 ]; do
  sleep 5
  # A page that says nothing for a minute and a half is gone: the next use, in a new browser
  NOW=$(curl -s "http://127.0.0.1:8123/log?listening" >/dev/null; tail -1 "$OUT/log.txt" | cut -d' ' -f1); SAID=$(grep -E '^[0-9.]+ \[' "$OUT/log.txt" | tail -1 | cut -d' ' -f1)
  if [ "$(echo "${NOW:-0} - ${SAID:-0} > 90" | bc)" = 1 ]; then
    LATE=$((LATE + 1)); echo "GONE after: $(grep ' LAB begin' "$OUT/log.txt" | tail -1)"
    for kind in WebContent GPU; do for pid in $(pgrep -f "com.apple.WebKit.$kind" | head -3); do sudo sample "$pid" 2 -mayDie -file "$OUT/gone-$LATE-$kind-$pid.txt" >/dev/null 2>&1; done; done
    sudo pkill -9 -f com.apple.WebKit; pkill -9 -x Safari; sleep 4
    LAST=$(grep ' LAB begin' "$OUT/log.txt" | tail -1 | sed -E 's/.*turn ([0-9]+).*/\1/'); PHASE=$(( ($(grep -c ' LAB begin' "$OUT/log.txt")) % 8 ))
    open -a Safari "http://127.0.0.1:4200/stalllab.html?turn=$((LAST + 1))&phase=$PHASE&ms=30000"; sleep 10
  fi
done
grep -E ' LAB (end|STILL|play)|SLOWCALL' "$OUT/log.txt" | cut -c1-260
echo "=== stood still, by use"; grep ' LAB STILL' "$OUT/log.txt" | sed -E 's/.*STILL ([0-9]+) ms in turn [0-9]+ (.*)/\2 \1/' | awk '{n[$1]++; s[$1]=s[$1]" "$2} END {for (k in n) print k, n[k], "times:", s[k]}'
echo "=== begun, by use"; grep ' LAB begin' "$OUT/log.txt" | awk '{n[$NF]++} END {for (k in n) print k, n[k]}'
exit 0
