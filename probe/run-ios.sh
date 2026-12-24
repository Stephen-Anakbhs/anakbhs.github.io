#!/bin/bash
# Builds the site, serves it with faults, boots a simulator and walks the site with real touches.
# bash probe/run-ios.sh <iOS version prefix | newest> <device name> <walk | faults | all> [case,case]
set -u
WANT="$1"; DEVICE="$2"; PART="$3"; ONLY="${4:-}"
OUT="$PWD/output/probe"
mkdir -p "$OUT"
limit() { local seconds="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$seconds" "$@"; }
say() { echo "[$(date +%H:%M:%S)] $*"; }
xcodebuild -version; sw_vers | head -3
if [ -d "probe/builds/${BUILD:-next}" ]; then mkdir -p dist; cp -R public/. dist/; cp -R "probe/builds/${BUILD:-next}/." dist/; else npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -2; fi
if [ "$PART" = cable ]; then # a certificate of our own, which the simulator is told to trust
  ( cd probe
    # Every extension once: with -addext an older openssl keeps those of its own settings as well, and Safari refuses such a certificate.
    printf '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=Probe CA\n[ext]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n' > tls-ca.cnf
    openssl req -x509 -newkey rsa:2048 -nodes -keyout tls-ca-key.pem -out tls-ca.pem -days 90 -sha256 -config tls-ca.cnf
    openssl req -newkey rsa:2048 -nodes -keyout tls-key.pem -out tls.csr -subj "/CN=127.0.0.1"
    printf 'subjectAltName=IP:127.0.0.1,DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n' > tls.ext
    openssl x509 -req -in tls.csr -CA tls-ca.pem -CAkey tls-ca-key.pem -set_serial 7 -days 90 -sha256 -extfile tls.ext -out tls-leaf.pem; cat tls-leaf.pem tls-ca.pem > tls-cert.pem
    openssl x509 -in tls-ca.pem -noout -text | grep -A1 "X509v3"; security verify-cert -c tls-leaf.pem -r tls-ca.pem -p ssl -n 127.0.0.1 ) 2>&1 | grep -v "^[.+*-]*$" | tail -12
fi
for one in live prev; do if [ -d "probe/builds/$one" ]; then mkdir -p "dist-$one"; cp -R public/. "dist-$one/"; cp -R "probe/builds/$one/." "dist-$one/"; fi; done
say "built"
if [ "$PART" = away ] || [ "$PART" = start ]; then # the site as it is live, beside the new one
  git fetch -q --depth 1 origin cc1394213b4d6dc07f237cace9dde9fd56870341 && git worktree add -q "$RUNNER_TEMP/old" cc1394213b4d6dc07f237cace9dde9fd56870341
  ( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old || exit 1
fi

pick() { python3 - "$WANT" <<'PY'
import json, subprocess, sys
want = sys.argv[1]
runtimes = json.loads(subprocess.check_output(['xcrun', 'simctl', 'list', 'runtimes', '-j']))['runtimes']
ios = [r for r in runtimes if r['platform'] == 'iOS' and r['isAvailable'] and (want == 'newest' or r['version'].startswith(want))]
# Two systems of one version can sit side by side, each for its own phones: all of them, the newest first.
print(' '.join(r['identifier'] for r in sorted(ios, key=lambda r: [int(p) for p in r['version'].split('.')], reverse=True)))
PY
}
RT=$(pick)
if [ -z "$RT" ]; then
  say "no iOS $WANT here; asking Apple for it"
  limit 1200 xcodebuild -downloadPlatform iOS -buildVersion "$WANT" 2>&1 | tail -3
  RT=$(pick)
fi
if [ -z "$RT" ]; then
  brew install xcodesorg/made/xcodes 2>&1 | tail -1
  limit 1500 sudo xcodes runtimes install "iOS $WANT" 2>&1 | tail -5
  RT=$(pick)
fi
xcrun simctl list runtimes | tee "$OUT/runtimes.txt"
if [ -z "$RT" ]; then say "no runtime for $WANT"; exit 0; fi

brew install xcodegen 2>&1 | tail -1
( cd probe/ui && xcodegen generate 2>&1 | tail -1 )
node probe/net.mjs dist "$OUT" "$ONLY" > "$OUT/net.txt" 2>&1 &
sleep 2; cat "$OUT/net.txt"

xcrun simctl list devicetypes | grep -q "^$DEVICE (" || { say "no $DEVICE"; xcrun simctl list devicetypes | grep -i -E "iphone|ipad" | tail -30; DEVICE=$(xcrun simctl list devicetypes | grep -E "^iPhone" | tail -1 | sed 's/ (com.*//'); }
say "$RT on $DEVICE, $PART"
echo "$RT on $DEVICE, $PART" > "$OUT/device.txt"
for one in $RT; do
  UDID=$(xcrun simctl create "probe" "$DEVICE" "$one" 2>/dev/null)
  case "$UDID" in ????????-????-????-????-????????????) say "made on $one"; break;; *) UDID="";; esac
done
if [ -z "$UDID" ]; then say "no $DEVICE could be made on $RT"; exit 1; fi
xcrun simctl boot "$UDID"; limit 400 xcrun simctl bootstatus "$UDID" -b >/dev/null
say "booted"
[ "$PART" = cable ] && { xcrun simctl keychain "$UDID" add-root-cert probe/tls-ca.pem && say "our certificate is trusted"; }
walk() {
  rm -rf "$OUT/result.xcresult"
  ( cd probe/ui && TEST_RUNNER_PART="$PART" limit 2900 xcodebuild test -project Drive.xcodeproj -scheme Drive \
      -destination "platform=iOS Simulator,id=$UDID" -resultBundlePath "$OUT/result.xcresult" CODE_SIGNING_ALLOWED=NO 2>&1 \
      | tee "$OUT/xcodebuild.txt" | grep -E "STEP|error:|Test Case|\*\* TEST|failed|Failed" | cut -c1-220 | tail -200 ) || say "ui test ended $?"
}
walk
if grep -q -E "failed to initialize for UI testing|Timed out while loading Accessibility|Early unexpected exit|never finished bootstrapping" "$OUT/xcodebuild.txt"; then say "the UI test runner did not start; once more"; walk; fi
curl -s "http://127.0.0.1:8123/requests"; echo
tail -40 "$OUT/xcodebuild.txt" > "$OUT/xcodebuild-end.txt"; rm -rf "$OUT/xcodebuild.txt" "$OUT/result.xcresult"
limit 60 xcrun simctl shutdown "$UDID"
say "done"; ls "$OUT" | head -80
exit 0
