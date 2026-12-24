#!/bin/bash
# The rounds of the bug hunt in one browser on Linux: bash probe/rounds.sh <build> <engine> <own|newest> <round> [<round> ...]
set -u
build=$1; engine=$2; which=$3; shift 3
OUT="$PWD/output/probe"; mkdir -p "$OUT"
npm ci >/dev/null 2>&1; npm i --no-save sharp >/dev/null 2>&1
if [ "$which" = newest ]; then
  mkdir -p "$HOME/newest"; ( cd "$HOME/newest"; echo '{"name":"newest","private":true}' > package.json; npm i playwright@1.66.1 >/dev/null 2>&1; npx playwright install --with-deps "$engine" 2>&1 | tail -1 )
  export NEWEST="$HOME/newest/node_modules/playwright"
else npx playwright install --with-deps "$engine" 2>&1 | tail -1; fi
if [ "$engine" = firefox ]; then # it has no decoder of its own for these films, and no WebGL without a screen
  sudo apt-get install -y ffmpeg xvfb libgl1-mesa-dri libglx-mesa0 2>&1 | tail -1
  export DISPLAY=:77; Xvfb :77 -screen 0 2000x1400x24 >/dev/null 2>&1 &
  export DISPLAY=:77; sleep 2
fi
dist="dist-$build"; mkdir -p "$dist"; cp -r public/. "$dist/"; cp -r "probe/builds/$build/." "$dist/"
node -e 'const p = require("./probe/regress/playwright.cjs"); (async () => { const b = await p[process.argv[1]].launch(); const page = await b.newPage(); console.log(process.argv[1], b.version(), "WebGL", await page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl"))), "| h264", await page.evaluate(() => document.createElement("video").canPlayType("video/mp4; codecs=\"avc1.640028\"") + "/" + document.createElement("video").canPlayType("video/webm; codecs=\"vp9\""))); await b.close(); })()' "$engine" 2>&1 | tee "$OUT/browser.txt"
port=8400
for one in "$@"; do
  echo "=== $one  $(date -u +%T)"
  case "$one" in
    round[2345]) timeout 1500 node "probe/regress/$one.mjs" "$dist" "$engine" ;;
    round17) timeout 1500 node "probe/regress/$one.mjs" "$dist" "$engine" --port $port --long ;;
    round*) timeout 1500 node "probe/regress/$one.mjs" "$dist" "$engine" --port $port ;;
    faults) timeout 2400 node probe/regress/faults_run.mjs "$dist" --at-once 2 --engine "$engine" --port $port ;;
    faults-phone) timeout 2400 node probe/regress/faults_run.mjs "$dist" --at-once 2 --engine "$engine" --mobile --port $port ;;
    films_order) timeout 900 node probe/regress/films_order.mjs "$dist" 500,1000,2000 cover --engine "$engine" --port $port ;;
    reload-*) timeout 900 node probe/regress/reload_real.mjs "$engine" 4 "$dist" --rate="${one#reload-}" --port=$port ;;
  esac > "$OUT/$one.txt" 2>&1; echo "exit $?" >> "$OUT/$one.txt"
  grep -v '^exit 0$' "$OUT/$one.txt" | tail -1 | cut -c1-200
  port=$((port + 60))
done
exit 0
