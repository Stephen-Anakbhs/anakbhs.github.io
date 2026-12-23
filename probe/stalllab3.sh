#!/bin/bash
# The plainest canvas pages (stalllab3.html) in this machine's own Safari and then in a simulated iPhone's.
set -u
OUT="$PWD/output/probe"; mkdir -p "$OUT"; touch "$OUT/log.txt"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)"; sysctl -n hw.model
system_profiler SPDisplaysDataType 2>/dev/null | head -12
node probe/stalllab3.mjs "$OUT" &
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 3300 &
sleep 1
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
go() { # go <place> <command to open an address> <command to start afresh>
  local place="$1" open="$2" afresh="$3" from=$(date +%s) heard=0 lines=0
  $open "http://127.0.0.1:8199/?turn=1&at=0&place=$place"
  heard=$(date +%s)
  while [ $(( $(date +%s) - from )) -lt "${MOST:-420}" ]; do
    sleep 2
    local now=$(grep -c " $place " "$OUT/log.txt")
    if [ "$now" != "$lines" ]; then lines=$now; heard=$(date +%s); fi
    if grep -q " $place done" "$OUT/log.txt"; then break; fi
    if [ $(( $(date +%s) - heard )) -gt "${PATIENCE:-45}" ] && [ "$lines" -gt 0 ]; then
      local begun=$(grep " $place begin" "$OUT/log.txt" | tail -1); echo "$(( $(date +%s) - from )) $place GONE for good (nothing for ${PATIENCE:-45} s): ${begun##*begin }" | tee -a "$OUT/log.txt"
      local turn=$(echo "$begun" | sed -E 's/.*begin ([0-9]+) .*/\1/') n=$(grep -c " $place begin $(echo "$begun" | sed -E 's/.*begin ([0-9]+) .*/\1/') " "$OUT/log.txt")
      if [ "$n" -ge 8 ]; then turn=$((turn + 1)); n=0; [ "$turn" -gt 2 ] && break; fi
      $afresh; $open "http://127.0.0.1:8199/?turn=$turn&at=$n&place=$place"; heard=$(date +%s); lines=$(grep -c " $place " "$OUT/log.txt")
    fi
  done
}
safari() { open -a Safari "$1"; }
fresh_safari() { sudo pkill -9 -f com.apple.WebKit; pkill -9 -x Safari; sleep 4; }
go Safari safari fresh_safari
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; print(' '.join(r['identifier'] for r in sorted((r for r in json.load(sys.stdin)['runtimes'] if r['platform']=='iOS' and r['isAvailable']), key=lambda r: [int(p) for p in r['version'].split('.')], reverse=True)))")
for one in $RT; do for device in "iPhone 17 Pro" "iPhone 16 Pro" "iPhone 16"; do UDID=$(xcrun simctl create probe "$device" "$one" 2>/dev/null); case "$UDID" in ????????-????-????-????-????????????) echo "$device on $one"; break 2;; *) UDID="";; esac; done; done
if [ -n "${UDID:-}" ]; then
  xcrun simctl boot "$UDID"; limit 500 xcrun simctl bootstatus "$UDID" -b >/dev/null; echo "booted"
  phone() { limit 90 xcrun simctl openurl "$UDID" "$1"; }
  fresh_phone() { limit 30 xcrun simctl terminate "$UDID" com.apple.mobilesafari; sleep 3; }
  MOST=900 PATIENCE=90 go iPhone phone fresh_phone
fi
echo "=== all of it"; cat "$OUT/log.txt" | cut -c1-200
exit 0
