#!/bin/bash
# Which part of the page complains when it is reloaded, and since which build.
set -u
npm ci >/dev/null 2>&1; npx playwright install webkit 2>&1 | tail -1; npm run build 2>&1 | tail -1
serve() { npx vite preview --outDir "$1" --host 127.0.0.1 --port "$2" --strictPort --bypass-lock >/dev/null 2>&1 & }
serve dist 4300
i=0
for one in probe/builds/*/; do
  i=$((i + 1)); name=$(basename "$one")
  cp -R dist "site-$name"; rm -rf "site-$name/assets"; cp -R "$one/assets" "$one/index.html" "site-$name/"
  serve "site-$name" $((4300 + i)); echo "$name on $((4300 + i))"
done
sleep 6
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
echo "=== now"; limit 200 node probe/regress/stopped.mjs http://127.0.0.1:4300 webkit 7
echo "=== now, watched"; limit 200 node probe/regress/stopped.mjs http://127.0.0.1:4300 webkit 7 --wrap
for n in $(seq 1 $i); do echo "=== build $n"; limit 200 node probe/regress/stopped.mjs http://127.0.0.1:$((4300 + n)) webkit 7; done
exit 0
