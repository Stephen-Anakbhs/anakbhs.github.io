#!/bin/bash
# Does Safari in this simulator open a page at all, and then the site as it was, as it is live and as it will be?
# bash probe/control.sh <iOS version> <device>
set -u
WANT="$1"; DEVICE="$2"; OUT="$PWD/output/probe"; mkdir -p "$OUT"
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
say() { echo "[$(date +%H:%M:%S)] $*  (load $(sysctl -n vm.loadavg | cut -d' ' -f2))"; }
xcodebuild -version; sw_vers | head -3; sysctl -n hw.ncpu hw.memsize | tr '\n' ' '; echo
build() { git fetch -q --depth 1 origin "$1" && git worktree add -q "$RUNNER_TEMP/$2" "$1" && ( cd "$RUNNER_TEMP/$2" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/$2/dist" "$2"; ls -d "$2"; }
npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -1
build 3c16fca951c1d6e0def2348aa9fe7c2a116f32b8 dist-before; build 82d4e1bf6b426df457a50d09b7400dbe3f1439dd dist-live
say "built"
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; print(' '.join(r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['platform']=='iOS' and r['isAvailable'] and r['version'].startswith('$WANT')))")
for one in $RT; do UDID=$(xcrun simctl create probe "$DEVICE" "$one" 2>/dev/null); case "$UDID" in ????????-????-????-????-????????????) say "made on $one"; break;; *) UDID="";; esac; done
[ -n "$UDID" ] || { say "no $DEVICE on $RT"; exit 1; }
xcrun simctl boot "$UDID"; limit 600 xcrun simctl bootstatus "$UDID" -b >/dev/null; say "booted"
EXTRA=dist-before,dist-live,dist node probe/net.mjs dist "$OUT" walk > "$OUT/net.txt" 2>&1 &
sleep 3; cat "$OUT/net.txt"
look() { # look <name> <url> <seconds at most>
  local name="$1" url="$2" most="$3" from=$(date +%s) before=$(grep -c "OPEN" "$OUT/log.txt" 2>/dev/null || echo 0) spoke=""
  limit 60 xcrun simctl openurl "$UDID" "$url" || say "openurl $?"
  while [ $(( $(date +%s) - from )) -lt "$most" ]; do
    if [ "$(grep -c "OPEN" "$OUT/log.txt" 2>/dev/null || echo 0)" -gt "$before" ]; then spoke=$(( $(date +%s) - from )); break; fi
    sleep 1
  done
  if [ -n "$spoke" ]; then say "$name: spoke after $spoke s"; sleep 12; else
    say "$name: silent for $most s"
    ps -Ao pid,pcpu,etime,comm | grep -E "WebContent|MobileSafari|WebKit" | grep -v grep | head
    for pid in $(ps -Ao pid,comm | grep "WebKit.WebContent" | grep -i simruntime | awk '{print $1}' | tail -2); do limit 40 sample "$pid" 3 -file "$OUT/sample-$name-$pid.txt" >/dev/null 2>&1; done
  fi
  limit 60 xcrun simctl io "$UDID" screenshot --type=jpeg "$OUT/$name.jpg" >/dev/null 2>&1
}
look 01-plain "http://127.0.0.1:8123/plain" 420
look 02-plain-again "http://127.0.0.1:8123/plain?2" 120
look 03-before "http://127.0.0.1:4700/?scene=stone" 120
look 04-live "http://127.0.0.1:4702/?scene=stone" 120
look 05-new "http://127.0.0.1:4704/?scene=stone" 120
look 06-plain "http://127.0.0.1:8123/plain?3" 90
look 07-new "http://127.0.0.1:4704/?scene=glacier#about" 90
look 08-live "http://127.0.0.1:4702/?scene=glacier#about" 90
look 09-before "http://127.0.0.1:4700/?scene=glacier#about" 90
look 10-new-cover "http://127.0.0.1:4704/?scene=dune" 90
look 11-live-cover "http://127.0.0.1:4702/?scene=dune" 90
grep -E "OPEN|ERROR|REJECTED|LOST" "$OUT/log.txt" | cut -c1-260
grep -E "FILM playing" "$OUT/log.txt" | cut -c1-200
say "end"; limit 60 xcrun simctl shutdown "$UDID"; ls "$OUT"
exit 0
