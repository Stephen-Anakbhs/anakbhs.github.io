#!/bin/bash
# The site over a line made narrow by the system itself, between this machine and the real second server: a room of its own
# for the browser (a network namespace), joined to the world by one cable, and that cable lets so much through and holds so much back.
#   bash probe/real_net.sh <way> <rates in KB/s> <ms the cable may hold back> <engine> <times> <build> [<build> ...]
# DELAY: how far the world is, in ms there and back, on top of what it is anyway (60). CLOSED=drop|reject: the second server's further ports are
# not let through, without a word or with one.
set -u
way=$1; rates=$2; held=$3; engine=$4; times=$5; shift 5
OUT="$PWD/output/probe"; mkdir -p "$OUT"
npm ci >/dev/null 2>&1; npx playwright install --with-deps "$engine" 2>&1 | tail -1
if [ "$engine" = firefox ]; then # it has no decoder of its own for these films, and no WebGL without a screen
  sudo apt-get install -y ffmpeg xvfb libgl1-mesa-dri libglx-mesa0 2>&1 | tail -1
  export DISPLAY=:77; Xvfb :77 -screen 0 1400x1000x24 >/dev/null 2>&1 &
  export DISPLAY=:77; sleep 2
fi
[ "$way" = order ] || for b in "$@"; do mkdir -p "dist-$b"; cp -r public/. "dist-$b/"; cp -r "probe/builds/$b/." "dist-$b/"; done

sudo sysctl -qw net.ipv4.ip_forward=1
out=$(ip route show default | awk '{print $5; exit}')
sudo ip netns add room
sudo ip link add cable type veth peer name inside
sudo ip link set inside netns room
sudo ip addr add 10.77.0.1/24 dev cable; sudo ip link set cable up
sudo ip netns exec room ip addr add 10.77.0.2/24 dev inside
sudo ip netns exec room ip link set inside up; sudo ip netns exec room ip link set lo up
sudo ip netns exec room ip route add default via 10.77.0.1
sudo iptables -t nat -A POSTROUTING -s 10.77.0.0/24 -o "$out" -j MASQUERADE
sudo iptables -I FORWARD -i cable -j ACCEPT; sudo iptables -I FORWARD -o cable -j ACCEPT
sudo iptables -N DEAD; sudo iptables -I FORWARD 1 -j DEAD # connections that have died (real_net.mjs, CABLE)
sudo mkdir -p /etc/netns/room; echo "nameserver 1.1.1.1" | sudo tee /etc/netns/room/resolv.conf >/dev/null
[ -z "${CLOSED:-}" ] || for kind in tcp udp; do sudo iptables -I FORWARD 1 -i cable -p "$kind" -m multiport --dports 8443,2053,2083,2087,2096 -j "$(echo "$CLOSED" | tr a-z A-Z)" $([ "$CLOSED$kind" = rejecttcp ] && echo --reject-with tcp-reset); done
# segments as they are on a line, not glued together by the system
sudo ethtool -K cable tso off gso off gro off >/dev/null 2>&1; sudo ip netns exec room ethtool -K inside tso off gso off gro off >/dev/null 2>&1
sudo modprobe sch_netem 2>/dev/null; sudo ip netns exec room tc qdisc add dev inside root netem delay "${DELAY:-60}ms" 2>&1 | head -1
inside() { sudo ip netns exec room sudo -u "$USER" env "PATH=$PATH" "HOME=$HOME" "FILES=${FILES:-}" "CABLE=${CABLE:-}" "AGAIN=${AGAIN:-}" "H3=${H3:-}" "FOX2=${FOX2:-}" "SHOTS=${SHOTS:+$round}" "DISPLAY=${DISPLAY:-}" "$@"; }

for rate in ${rates//,/ }; do
  sudo tc qdisc del dev cable root 2>/dev/null
  sudo tc qdisc add dev cable root tbf rate $((rate * 8))kbit burst 16kb latency "${held}ms" || exit 1
  echo "line of $rate KB/s holding back $held ms: $(inside curl -s -o /dev/null -w '%{speed_download} bytes/s, first byte after %{time_starttransfer} s' --max-time 30 "${MEDIA_BACKUP}/a/media/wheel-film-card.mp4")" | tee -a "$OUT/real.txt"
  # Only the films, asked for at one moment: in which order do they come, by which plan of the server? (line_order.mjs; here the builds are hosts)
  if [ "$way" = order ]; then for round in $(seq 1 "$times"); do for b in "$@"; do
    host=${b%%,*}; plan=whole; [ "$host" = "$b" ] || plan=${b#*,}
    inside timeout 100 node probe/line_order.mjs "$host.renjun-media.pages.dev" "$rate KB/s" "$engine" "${ASKED:-bus,wheel,hand}" "$plan" --until "${STAY:-20}" ${H3:+--h3} 2>&1 | tee -a "$OUT/order.txt"
  done; done; continue; fi
  for round in $(seq 1 "$times"); do for b in "$@"; do
    inside timeout 260 node probe/real_net.mjs "dist-$b" "$way" "$rate KB/s, $held ms" --engine "$engine" --times 1 --stay "${STAY:-24}" 2>&1 | tee -a "$OUT/real.txt"
  done; done
done
exit 0
