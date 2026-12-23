# The walk of stands.sh, and the watch over it.
import json, os, re, subprocess, time, urllib.parse, urllib.request

OUT, LOG = os.environ['OUT'], os.environ['OUT'] + '/log.txt'
BEGAN = time.time()
samples = 0
tally = {}


def ask(path, text):
    urllib.request.urlopen(f'http://127.0.0.1:8123/{path}?' + urllib.parse.quote(text, safe='')).read()


def lines():
    with open(LOG, 'rb') as f:
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - 60000))
        return f.read().decode('utf-8', 'replace').split('\n')


def silent():
    """Seconds since the page last said anything, by the log's own clock."""
    ask('log', 'STEP listening')
    rows = [row for row in lines() if row]
    now = float(rows[-1].split(' ', 1)[0])
    told = [float(row.split(' ', 1)[0]) for row in rows if re.match(r'[\d.]+ \[', row)]
    return now - told[-1] if told else 999


def sample(name):
    """What every process of the browser is doing now."""
    global samples
    if samples >= 8:
        return
    samples += 1
    for kind in ('WebContent', 'GPU'):
        for pid in subprocess.run(['pgrep', '-f', f'com.apple.WebKit.{kind}'], capture_output=True, text=True).stdout.split()[:4]:
            subprocess.run(['sudo', 'sample', pid, '2', '-mayDie', '-file', f'{OUT}/stop-{samples}-{name}-{kind}-{pid}.txt'], capture_output=True, timeout=60)
    if samples <= 3:
        subprocess.run(['screencapture', '-x', '-t', 'jpg', f'{OUT}/stop-{samples}-{name}.jpg'])


def watch(kind, turn, step, seconds):
    """Waits so long; if the page falls silent, looks into it. False when it does not come back."""
    end = time.time() + seconds
    while time.time() < end:
        time.sleep(min(2, max(0.1, end - time.time())))
    quiet = silent()
    if quiet < 6:
        return True
    ask('log', f'STEP STOP {kind} turn {turn} {step}: silent for {quiet:.1f} s')
    sample(f'{kind}-{turn}-{step}')
    for _ in range(35):
        time.sleep(2)
        if silent() < 3:
            ask('log', f'STEP BACK {kind} turn {turn} {step}: after {quiet + 2 * (_ + 1):.0f} s')
            tally.setdefault(kind, []).append((turn, step, round(quiet + 2 * (_ + 1)), 'came back'))
            return True
    sample(f'{kind}-{turn}-{step}-late')
    ask('log', f'STEP GONE {kind} turn {turn} {step}')
    tally.setdefault(kind, []).append((turn, step, 100, 'never came back'))
    return False


def start_anew(url):
    subprocess.run(['sudo', 'pkill', '-9', '-f', 'com.apple.WebKit'])
    subprocess.run(['pkill', '-9', '-x', 'Safari'])
    time.sleep(4)
    subprocess.run(['open', '-a', 'Safari', url])


cases = {case['name']: case['url'].split('/?')[0] for case in json.load(urllib.request.urlopen('http://127.0.0.1:8123/stalls'))}
broken, walks = False, {}
for turn in range(1, 60):
    if time.time() - BEGAN > 2280:
        break
    number = (turn - 1) % 9 + 1
    kinds = sorted({name.split('-')[1] for name in cases})
    for kind in kinds[turn % len(kinds):] + kinds[:turn % len(kinds)]:
        straight = turn % 4 in (1, 2)  # opened at the projects, as after a way back: the cover's film is made only on the way home
        url = cases[f'cold-{kind}-{number}'] + f'/?scene=stone&turn={turn}' + ('#projects' if straight else '')
        ask('log', f'STEP turn {turn} {kind} {"projects first" if straight else "cover first"}')
        if broken:
            start_anew(url)
        else:
            ask('go', url)
        broken = False
        walks[kind] = walks.get(kind, 0) + 1
        steps = [('open', None, 10)]
        if not straight:
            steps += [('down', "document.querySelector('.scroll-cue').click()", 4), ('projects', "location.hash = '#projects'", 9)]
        steps += [('home', "location.hash = '#home'", 7), ('papers', "location.hash = '#publications'", 4), ('projects-2', "location.hash = '#projects'", 6), ('home-2', "location.hash = '#home'", 6)]
        for step, js, seconds in steps:
            if js:
                ask('run', js)
            if not watch(kind, turn, step, seconds):
                broken = True
                break
    print('turn', turn, tally, flush=True)
print('WALKS', walks, flush=True)
for kind, stops in tally.items():
    print('STOPS', kind, len(stops), stops, flush=True)
