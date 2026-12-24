// When does the cover's film show its first frame and move, how does it go on, and which version is it? Several builds in turns, each time a new, empty browser.
//   node cover_start.mjs --dist=dist-a,dist-b --engine=chromium|firefox --main=12000 --second=12000 --latency=40 [--rounds=10] [--seconds=8] [--port=7520] [--fresh (a first visit: the site itself is asked first)]
//        [--slow-start | --proxy (a new connection only takes its two trips to open)] [--downlink=8 (megabits: what the browser says of the line)] [--even] [--again=6 (a second visit: so many seconds after the first began)] [--pipe] [--states (what its player goes through)] [--list (every large request)] [--until=4000 (ms: up to where a build that keeps a diary tells it)]
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import http from "node:http"; import net from "node:net"; import { createRequire } from "node:module"; import { basename } from "node:path";
import { serve, TRUST } from "./lines.mjs";
const pw = createRequire(import.meta.url)("playwright");
const flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or, on = (n) => flags.includes(`--${n}`);
const engine = option("engine", "chromium"), port = Number(option("port", 7520)), PORTS = [8443, 2053, 2083, 2087, 2096], seconds = Number(option("seconds", 8)), dists = option("dist").split(",");
const nets = [];
for (const [i, dist] of dists.entries()) {
  const p = port + 20 * i, line = await serve({ dist, main: p, backup: p + 1, latency: Number(option("latency", 40)), h2: true, inTurn: !on("even"), slowStart: on("slow-start") || (on("proxy") && "open"), pipe: on("pipe"), realBackup: true, also: PORTS.map((_, n) => p + 10 + n) });
  line.limit(Number(option("main", 12000)), Number(option("second", 12000)));
  // Names and ports as they are in the world: this is where they lead.
  const names = new Map([["renjun.one:443", p], ["renjun-media.pages.dev:443", p + 1], ...PORTS.map((far, n) => [`renjun-media.pages.dev:${far}`, p + 10 + n])]);
  const gate = http.createServer((q, a) => { a.statusCode = 403; a.end(); });
  gate.on("connect", (request, socket, head) => {
    socket.on("error", () => {}); const to = names.get(request.url);
    if (!to) return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    const near = net.connect(to, "127.0.0.1", () => { near.setNoDelay(true); socket.setNoDelay(true); socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); near.write(head); socket.pipe(near); near.pipe(socket); });
    near.on("error", () => socket.destroy()); socket.on("close", () => near.destroy());
  });
  await new Promise((r) => gate.listen(p + 2, "127.0.0.1", r));
  nets.push([dist, p, line]);
}
const s = (ms) => (ms === null || ms === undefined ? "never" : (ms / 1000).toFixed(2)), sums = new Map(dists.map((dist) => [dist, []]));
for (let round = 1; round <= Number(option("rounds", 10)); round += 1) for (const [dist, p, line] of round % 2 ? nets : [...nets].reverse()) {
  line.clear();
  const options = { proxy: { server: `http://127.0.0.1:${p + 2}` } };
  const again = Number(option("again", 0)), view = { viewport: { width: 1536, height: 791 }, ignoreHTTPSErrors: true }; // so many seconds of a visit before this one, with what the browser keeps of it
  const open = (how) => (again ? pw[engine].launchPersistentContext(mkdtempSync(`${tmpdir()}/cover-again-`), { ...how, ...view }) : pw[engine].launch(how));
  const browser = await open(engine === "chromium" ? { ...options, channel: "chromium", args: [TRUST, "--disable-quic", "--disable-gpu", ...(process.env.ARGS ?? "").split(" ").filter(Boolean)] }
    : { ...options, headless: !process.env.DISPLAY, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1" }, firefoxUserPrefs: { "network.http.http3.enable": false, "network.http.http3.enabled": false, "webgl.force-enabled": true } });
  const context = again ? browser : await browser.newContext(view), wrong = [];
  if (again) {
    const before = await context.newPage(); await before.addInitScript(() => { try { localStorage.setItem("rg-second-first", Date.now()); } catch { /* the empty page has none */ } });
    await before.goto("https://renjun.one/", { waitUntil: "commit" }).catch((e) => wrong.push(e.message.slice(0, 90))); await before.waitForTimeout(again * 1000);
    await before.goto("about:blank"); await before.close(); await new Promise((r) => setTimeout(r, 1500)); line.clear();
  }
  const page = await context.newPage();
  page.on("pageerror", (e) => wrong.push(e.message.slice(0, 120)));
  if (Number(option("downlink", 0)) && engine === "chromium") await page.addInitScript((downlink) => { Object.defineProperty(Navigator.prototype, "connection", { configurable: true, get: () => ({ downlink, saveData: false, effectiveType: "4g", rtt: 100, addEventListener() {}, removeEventListener() {} }) }); }, Number(option("downlink", 0))); // megabits: what a browser that knows the line says of it
  if (!on("fresh")) await page.addInitScript(() => { try { localStorage.setItem("rg-second-first", Date.now()); } catch { /* the empty page has none */ } });
  if (on("states")) await page.addInitScript(() => { window.rgStates = []; const note = (what) => window.rgStates.push([Math.round(performance.now()), what]); // what its player goes through
    for (const kind of ["loadstart", "loadedmetadata", "loadeddata", "canplay", "canplaythrough", "play", "playing", "waiting", "pause", "emptied", "suspend", "stalled"]) document.addEventListener(kind, (e) => { if (e.target.matches?.(".hero-video")) note(`${kind} r${e.target.readyState} n${e.target.networkState} b${e.target.buffered.length ? e.target.buffered.end(0).toFixed(1) : "-"}`); }, true);
    new PerformanceObserver((list) => list.getEntries().forEach((e) => { if (e.duration > 60) note(`busy ${Math.round(e.startTime)}+${Math.round(e.duration)}`); })).observe({ type: "longtask", buffered: true }); });
  await page.goto("https://renjun.one/", { waitUntil: "commit" }).catch((e) => wrong.push(e.message.slice(0, 90)));
  const seen = await page.evaluate(async (seconds) => {
    const out = { program: null, frame: null, moves: null, stops: 0, stood: 0, srcs: [] };
    let at = -1, since = performance.now(), held = false;
    while (performance.now() < seconds * 1000) {
      await new Promise((r) => setTimeout(r, 30));
      const now = performance.now(), v = document.querySelector(".hero-video");
      out.program ??= window.rgApp ? performance.getEntriesByName("rg-program")[0]?.startTime ?? now : null;
      if (!v) continue;
      if (v.readyState >= 2) out.frame ??= now;
      if (v.currentTime > 0.05) out.moves ??= now;
      if (v.currentTime !== at) { if (held) out.stood += now - since; held = false; since = now; } else if (out.moves && !held && now - since > 350) { held = true; out.stops += 1; }
      at = v.currentTime;
      const src = v.currentSrc ? `${v.videoHeight || "?"}${/light/.test(v.currentSrc) ? " light" : ""}` : "";
      if (src && !src.startsWith("?") && src !== out.srcs.at(-1)) out.srcs.push(src);
    }
    if (held) out.stood += performance.now() - since;
    out.at = document.querySelector(".hero-video")?.currentTime;
    out.diary = window.rgDiary; out.states = window.rgStates;
    return out;
  }, seconds).catch((e) => { wrong.push(e.message.slice(0, 160)); return { srcs: [] }; });
  const film = line.log.filter((e) => /hero-background/.test(e.path) && /mp4|webm/.test(e.path)), first = film.find((e) => e.sent > 1000), zero = line.log.find((e) => e.path === "/")?.at ?? 0;
  sums.get(dist).push(seen);
  console.log(`${round}. ${basename(dist).padEnd(12)} program ${s(seen.program)}  first frame ${s(seen.frame)}  moves ${s(seen.moves)}  stops ${seen.stops} (${s(seen.stood)} s)  at ${seen.at?.toFixed(1)} s after ${seconds} s  ${seen.srcs.join(" → ")}  first asked ${first ? s(first.at - zero) : "-"}, ${film.length} requests, ${Math.round(film.reduce((n, e) => n + e.sent, 0) / 1000)} KB from the ${first?.server === "main" ? "site" : "second"}${wrong.length ? ` ERRORS ${wrong.join(" / ")}` : ""}`);
  if (on("list")) line.log.filter((e) => e.sent > 20000 || /hero/.test(e.path)).forEach((e) => console.log(`     ${s(e.at - zero)} ${e.server} ${e.path.split("/").at(-1).slice(0, 44)} ${e.range} ${Math.round(e.sent / 1000)} KB ${e.status ?? ""}`));
  if (seen.states) console.log("     states " + seen.states.filter(([at]) => at < 4000).map(([at, what]) => `${at} ${what}`).join(" | "));
  if (seen.diary) for (const [at, ...what] of seen.diary.filter(([at]) => at < Number(option("until", 4000)))) console.log(`       ${Math.round(at)} ${what.join(" | ")}`);
  await page.goto("about:blank").catch(() => {}); await browser.close();
}
const middle = (list) => { const all = list.map((x) => x ?? Infinity).sort((a, b) => a - b); return `${s(all[all.length >> 1] === Infinity ? null : all[all.length >> 1])} (${s(all[0])}–${s(all.at(-1) === Infinity ? null : all.at(-1))})`; };
for (const [dist, list] of sums) console.log(`SUM ${basename(dist)} ${engine}: program ${middle(list.map((x) => x.program))}  first frame ${middle(list.map((x) => x.frame))}  moves ${middle(list.map((x) => x.moves))}  stood still ${list.filter((x) => x.stops).length} of ${list.length}, ${s(list.reduce((n, x) => n + (x.stood ?? 0), 0))} s in all  light at the end ${list.filter((x) => /light/.test(x.srcs.at(-1) ?? "")).length}, light at first ${list.filter((x) => /light/.test(x.srcs[0] ?? "")).length}`);
process.exit(0);
