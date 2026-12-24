#!/bin/bash
# The site on a line behind a proxy that has long fetched whatever has been asked for: the second server is the real one, and everything
# it has sent comes through, wanted or not, at so many KB a second (road/real_lab.mjs).
#   bash probe/road.sh <engine> <rate in KB/s> <way: straight|papers> <rounds> <build> [<build> ...]
set -u
engine=$1; rate=$2; way=$3; rounds=$4; shift 4
OUT="$PWD/output/probe"; mkdir -p "$OUT"
npm ci >/dev/null 2>&1; npx playwright install --with-deps "$engine" 2>&1 | tail -1
if [ "$engine" = firefox ]; then # it has no decoder of its own for these films, and no WebGL without a screen
  sudo apt-get install -y ffmpeg xvfb libgl1-mesa-dri libglx-mesa0 2>&1 | tail -1
  Xvfb :77 -screen 0 1600x1000x24 >/dev/null 2>&1 &
  export DISPLAY=:77; sleep 2
fi
list=""
for b in "$@"; do mkdir -p "dist-$b"; cp -r public/. "dist-$b/"; cp -r "probe/builds/${b%%cut*}/." "dist-$b/"; list="$list,dist-$b"; done
(cd probe/road && openssl req -x509 -newkey rsa:2048 -nodes -keyout tls-key.pem -out tls-cert.pem -days 30 -subj /CN=127.0.0.1 -addext "subjectAltName=IP:127.0.0.1" 2>/dev/null)
nproc; uptime
timeout 1500 node probe/road/real_lab.mjs "${list:1}" --rate="$rate" --way="$way" --rounds="$rounds" --engine="$engine" --deep --far="${FAR:-150}" --why --out="$OUT" ${MORE:-} 2>&1 | tee "$OUT/road.txt"
uptime
for f in "$OUT"/dist-*.txt; do echo "===== $(basename "$f")"; cat "$f"; done # the records themselves, in the log: an artifact takes minutes to fetch
exit 0
