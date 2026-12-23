#!/bin/bash
# The wheel, the trackpad and held keys in desktop Safari, on the site as it is live (old) and as it will be (new).
set -u
OUT="$PWD/output/probe"
mkdir -p "$OUT"
sw_vers | head -3; echo "Safari $(defaults read /Applications/Safari.app/Contents/Info CFBundleShortVersionString)" | tee "$OUT/device.txt"
npm ci >/dev/null 2>&1; npx playwright install webkit 2>&1 | tail -1; npm run build 2>&1 | tail -1
git worktree add -q "$RUNNER_TEMP/old" 3c16fca
( cd "$RUNNER_TEMP/old" && npm ci >/dev/null 2>&1 && npm run build 2>&1 | tail -1 ) && cp -R "$RUNNER_TEMP/old/dist" dist-old; ls -d dist-old
defaults write com.apple.universalaccess reduceMotion -bool false; defaults write com.apple.Accessibility ReduceMotionEnabled -int 0; killall cfprefsd 2>/dev/null
defaults write NSGlobalDomain NSAppSleepDisabled -bool YES
caffeinate -d -i -u -t 2400 &
APP="${1:-Safari}"
[ "$APP" = Safari ] && echo "=== WebKit" && perl -e 'alarm shift; exec @ARGV' 400 node probe/regress/wheel_lab.mjs dist dist-old webkit
echo "=== $APP"
swiftc -O probe/wheel.swift -o wheel 2>&1 | grep -v warning | head -5
node probe/wheel-net.mjs dist dist-old "$OUT" > "$OUT/net.txt" 2>&1 &
sleep 2; cat "$OUT/net.txt"
enc() { python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"; }
go() { curl -s "http://127.0.0.1:8123/go?$(enc "$1")"; }
at() { curl -s "http://127.0.0.1:8123/at"; }
case "$APP" in
  Chrome)
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --version
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --no-first-run --no-default-browser-check --disable-search-engine-choice-screen --user-data-dir="$RUNNER_TEMP/chrome" --window-position=0,30 --window-size=1280,870 "http://127.0.0.1:4200/?scene=glacier" > "$OUT/chrome.txt" 2>&1 & ;;
  Firefox)
    /Applications/Firefox.app/Contents/MacOS/firefox --version
    mkdir -p "$RUNNER_TEMP/ff"; printf 'user_pref("browser.aboutwelcome.enabled", false);\nuser_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);\nuser_pref("browser.shell.checkDefaultBrowser", false);\nuser_pref("browser.startup.homepage_override.mstone", "ignore");\nuser_pref("trailhead.firstrun.didSeeAboutWelcome", true);\nuser_pref("termsofuse.bypassNotification", true);\n' > "$RUNNER_TEMP/ff/user.js"
    /Applications/Firefox.app/Contents/MacOS/firefox -no-remote -profile "$RUNNER_TEMP/ff" -width 1280 -height 870 "http://127.0.0.1:4200/?scene=glacier" > "$OUT/firefox.txt" 2>&1 & ;;
  *) open -a Safari "http://127.0.0.1:4200/?scene=glacier" ;;
esac
sleep 30
[ "$APP" = Safari ] && osascript -e 'tell application "Safari" to activate' -e 'tell application "Safari" to set bounds of front window to {0, 30, 1280, 900}' 2>&1 | head -2
screencapture -x -t jpg "$OUT/first.jpg"
try() { # name, address, what to do
  local name="$1" address="$2"; shift 2
  for kind in old new; do
    local port=4200; [ "$kind" = old ] && port=4202
    go "http://127.0.0.1:$port$address"; sleep 7
    local from="$(at)"; "$@"; sleep 1.6; local one="$(at)"; "$@"; sleep 1.6
    echo "$(printf '%-46s' "$name") $kind  $from → $one → $(at)"
  done
}
A="/?scene=glacier"
try "wheel down at About" "$A#about" ./wheel turn 640 500 6
try "trackpad down at About" "$A#about" ./wheel fingers 640 500 500
try "wheel down at Publications" "$A#publications" ./wheel turn 640 500 6
try "trackpad down at Publications" "$A#publications" ./wheel fingers 640 500 500
try "wheel down on the cover" "$A" ./wheel turn 640 500 3
try "trackpad down on the cover" "$A" ./wheel fingers 640 500 400
try "wheel up at About" "$A#about" ./wheel turn 640 500 -3
try "trackpad up at About" "$A#about" ./wheel fingers 640 500 -300
try "Space held at About" "$A#about" ./wheel hold 49 30
try "Page Down held at About" "$A#about" ./wheel hold 121 30
try "Down held at About" "$A#about" ./wheel hold 125 30
# A visitor's hand on a Mac: clicks, a drag, the wheel in a dialog. Points come from the page, in the screen's own terms.
ask() { curl -s "http://127.0.0.1:8123/ask?$(enc "$1")"; }
point() { ask "(() => { const e = $1; if (!e) return '0 0'; const r = e.getBoundingClientRect(); return Math.round(screenX + (outerWidth - innerWidth) / 2 + r.left + r.width / 2) + ' ' + Math.round(screenY + outerHeight - innerHeight + r.top + Math.min(r.height / 2, 60)); })()"; }
STATE="(() => { const d = document.querySelector('dialog[open]'); const s = d && [d, ...d.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return [document.documentElement.dataset.view, 'y=' + Math.round(scrollY), location.hash || '-', d ? 'dialog' + (s ? ' scrolled ' + Math.round(s.scrollTop) + ' of ' + (s.scrollHeight - s.clientHeight) : '') : 'no dialog', 'on ' + (document.activeElement?.className || document.activeElement?.tagName || '').toString().split(' ')[0]].join(' '); })()"
say() { echo "$(printf '%-52s' "$1") $kind  $(ask "$STATE")"; }
for kind in old new; do
  port=4200; [ "$kind" = old ] && port=4202
  go "http://127.0.0.1:$port/?scene=glacier"; sleep 8; echo; say "the cover"
  ./wheel click $(point "document.querySelector('.scroll-cue')"); sleep 2.5; say "a click on the chevron"
  ./wheel click $(point "[...document.querySelectorAll('.nav-links a')].find((a) => /Projects/.test(a.textContent))"); sleep 2.5; say "a click on Projects"
  ./wheel click $(point "document.querySelector('.showcase-image')"); sleep 3; say "a click on the first project"
  screencapture -x -t jpg "$OUT/$kind-project.jpg"
  ./wheel turn 640 520 4; sleep 1.5; say "the wheel in the dialog"
  ./wheel fingers 640 520 200; sleep 1.5; say "the trackpad in the dialog"
  ./wheel hold 53 1; sleep 2; say "Escape"
  ./wheel turn 640 520 4; sleep 1.5; say "the wheel on the page"
  ./wheel click $(point "[...document.querySelectorAll('.nav-links a')].find((a) => /Publications/.test(a.textContent))"); sleep 2.5; say "a click on Publications"
  ./wheel click $(point "document.querySelector('.publication-thumbnail')"); sleep 2.5; say "a click on a paper's picture"
  screencapture -x -t jpg "$OUT/$kind-paper.jpg"
  ./wheel click 30 $(ask "Math.round(screenY + outerHeight - 40)"); sleep 2; say "a click beside it"
  ./wheel click $(point "[...document.querySelectorAll('.nav-links a')].find((a) => /Home/.test(a.textContent))"); sleep 2.8; say "a click on Home"
  foot="$(ask "Math.round(screenY + outerHeight - 60)")"
  ./wheel drag 640 "$foot" 200; sleep 2.5; say "the cover dragged up by its foot"
  ./wheel turn 640 520 5; sleep 1.5; say "the wheel at About"
  ./wheel turn 640 520 -8; sleep 2; ./wheel turn 640 520 -2; sleep 2.5; say "the wheel up, and up again"
  ask "scrollTo({ top: 0, behavior: 'instant' }); document.querySelector('.publication-thumbnail').click()" >/dev/null; sleep 1
done
screencapture -x -t jpg "$OUT/last.jpg"
# The page at its very top with a dialog open: does the wheel scroll the dialog?
for kind in old new; do
  port=4200; [ "$kind" = old ] && port=4202
  go "http://127.0.0.1:$port/?scene=glacier#about"; sleep 7
  ask "document.querySelector('.showcase-image').click()" >/dev/null; sleep 3; echo; say "a project's dialog over About"
  ./wheel turn 640 520 4; sleep 1.5; say "the wheel in it"
  ./wheel fingers 640 520 200; sleep 1.5; say "the trackpad in it"
done
exit 0
