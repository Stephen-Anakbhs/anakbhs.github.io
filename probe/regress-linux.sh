#!/bin/bash
# The tests of every round of bug hunting on Linux: bash probe/regress-linux.sh chromium round7 round8
set -u
OUT="$PWD/output/probe"; engine="$1"; shift
mkdir -p "$OUT"
npm ci >/dev/null 2>&1; npm i --no-save sharp >/dev/null 2>&1; npx playwright install --with-deps "$engine" 2>&1 | tail -1; npm run build 2>&1 | tail -1
npx vite preview --host 127.0.0.1 --port 4173 --strictPort > "$OUT/preview.txt" 2>&1 &
sleep 4
for one in "$@"; do
  echo "=== $one"
  case "$one" in
    panel_margins) timeout 900 node probe/regress/panel_margins.mjs http://127.0.0.1:4173 "$engine" 8 ;;
    clipped) timeout 1200 node probe/regress/clipped.mjs http://127.0.0.1:4173 --engine "$engine" --shots "$OUT/clipped" ;;
    translated) timeout 600 node probe/regress/translated.mjs http://127.0.0.1:4173 "$engine" "$OUT/translated" ;;
    monkey-*) timeout 1500 node probe/regress/monkey3.mjs http://127.0.0.1:4173 "$engine" --seed "${one#monkey-}" --rounds 8 --shots "$OUT/monkey" ;;
    phone-*) timeout 1500 node probe/regress/monkey3.mjs http://127.0.0.1:4173 "$engine" --seed "${one#phone-}" --size phone --rounds 8 --shots "$OUT/monkey" ;;
    touch-*) timeout 1500 node probe/regress/monkey3.mjs http://127.0.0.1:4173 "$engine" --seed "${one#touch-}" --touch yes --rounds 8 --shots "$OUT/monkey" ;;
    round[678]) timeout 1500 node "probe/regress/$one.mjs" dist "$engine" --shots "$OUT/$one" ;;
    *) timeout 1500 node "probe/regress/$one.mjs" dist "$engine" ;;
  esac 2>&1 | tee "$OUT/$one.txt"
done
exit 0
