#!/bin/bash
# The three project films when a connection dies under way (road/films_die.mjs): bash probe/dies.sh <engine> <build> [<build> ...], the rest in MORE
set -u
engine=$1; shift
npm ci >/dev/null 2>&1; npx playwright install --with-deps "$engine" 2>&1 | tail -1
if [ "$engine" = firefox ]; then
  sudo apt-get install -y ffmpeg xvfb libgl1-mesa-dri libglx-mesa0 2>&1 | tail -1
  Xvfb :77 -screen 0 1600x1000x24 >/dev/null 2>&1 &
  export DISPLAY=:77; sleep 2
fi
list=""
for b in "$@"; do mkdir -p "dist-$b"; cp -r public/. "dist-$b/"; cp -r "probe/builds/$b/." "dist-$b/"; list="$list,dist-$b"; done
(cd probe/road && openssl req -x509 -newkey rsa:2048 -nodes -keyout tls-key.pem -out tls-cert.pem -days 30 -subj /CN=127.0.0.1 -addext "subjectAltName=IP:127.0.0.1" 2>/dev/null)
nproc; uptime
timeout 1900 node probe/road/films_die.mjs --dist="${list:1}" --engine="$engine" --lines ${MORE:-} 2>&1
uptime
exit 0
