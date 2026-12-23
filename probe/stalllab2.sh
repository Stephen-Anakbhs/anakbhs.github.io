#!/bin/bash
# Which step of the first lab's page stands still, and what keeps it from doing so (stalllab2.html). No site in it at all.
#   PAGE=stalllab2.html ORDER=0 MINUTES=20 bash probe/stalllab2.sh
set -u
OUT="$PWD/output/probe"; PAGE="${PAGE:-stalllab2.html}"
mkdir -p "$OUT" lab/media
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
cp "probe/$PAGE" lab/lab.html; cp public/media/hero-background-light.mp4 public/media/bus-film-card.mp4 public/media/wheel-film-card.mp4 lab/media/
echo '<!doctype html><title>lab</title>' > lab/index.html
rm -rf probe/films
node probe/net.mjs lab "$OUT" "" > "$OUT/net.txt" 2>&1 &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3300 &
sleep 2; cat "$OUT/net.txt"
open -a Safari "http://127.0.0.1:4200/lab.html?turn=1&at=0&order=${ORDER:-0}"
BEGAN=$(date +%s); LATE=0
while [ $(( $(date +%s) - BEGAN )) -lt $(( ${MINUTES:-20} * 60 )) ]; do
  sleep 5
  NOW=$(curl -s "http://127.0.0.1:8123/log?listening" >/dev/null; tail -1 "$OUT/log.txt" | cut -d' ' -f1); SAID=$(grep -E ' LAB' "$OUT/log.txt" | tail -1 | cut -d' ' -f1)
  if [ "$(echo "${NOW:-0} - ${SAID:-0} > 80" | bc)" = 1 ]; then
    LATE=$((LATE + 1)); BEGUN=$(grep ' LAB2 begin' "$OUT/log.txt" | tail -1); echo "GONE after: $BEGUN"
    TURN=$(echo "$BEGUN" | sed -E 's/.*begin ([0-9]+) .*/\1/'); N=$(grep -c " LAB2 begin $TURN " "$OUT/log.txt")
    sudo pkill -9 -f com.apple.WebKit; pkill -9 -x Safari; sleep 4
    open -a Safari "http://127.0.0.1:4200/lab.html?turn=$TURN&at=$N&order=${ORDER:-0}"; sleep 8
  fi
done
grep -E ' LAB2 (end|STILL|play)' "$OUT/log.txt" | cut -c1-240
echo "=== by variant: times it stood / times it was tried, and at which step"
grep ' LAB2 end' "$OUT/log.txt" | sed -E 's/.*LAB2 end [0-9]+ ([^:]+): (STOOD ([a-z]+)|went).*/\1 \2 \3/' | awk '{n[$1]++; if ($2 == "STOOD") {s[$1]++; w[$1]=w[$1]" "$3}} END {for (k in n) printf "%-14s %d/%d %s\n", k, s[k], n[k], w[k]}' | sort
exit 0
