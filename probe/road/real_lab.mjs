// The project films from the real second server, over a line of a given pace behind a proxy that has long fetched whatever has been asked for: HTTP/2, one queue for
// each connection, all of them sharing the line. The site itself is a stand-in on this machine at 25 KB a second. The versions take turns, each round with a new, empty browser.
//   node real_lab.mjs <dist>[,<dist>…] [--rate=650] [--way=straight|papers] [--rounds=3] [--engine=chromium|firefox] [--seconds=30] [--cover=1500] [--stay=2500] [--port=9800] [--out=logs/real] [--again] [--main-first] [--gpu] [--hiccup=2000,5000 (the line gives nothing for so many ms, every so many)] [--gone (--again: on the second visit the second server never answers)] [--cleared (--again: the browser's cache has been emptied before the second visit, what the page has written down is still there)] [--next-day=60 (--again: main's files are good for so many seconds, and the second visit comes when they no longer are; the first one has to be shorter than that)]
import http from "node:http"; import net from "node:net"; import { createRequire } from "node:module"; import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs"; import { tmpdir } from "node:os"; import { basename, join } from "node:path";
import { serve, TRUST } from "./lines.mjs";
const pw = createRequire(import.meta.url)("playwright");
const flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or, on = (n) => flags.includes(`--${n}`);
const dists = flags.find((f) => !f.startsWith("--")).split(","), rate = Number(option("rate", 650)), way = option("way", "straight"), rounds = Number(option("rounds", 3)), engine = option("engine", "chromium"), seconds = Number(option("seconds", 30)), port = Number(option("port", 9800)), out = option("out", "logs/real");
mkdirSync(out, { recursive: true });
const needs = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL("./needs.json", import.meta.url)))).map(([path, { b, s, kb }]) => [path.split("/").pop(), { b, s, kb }]));
const html = readFileSync(join(dists[0], "index.html"), "utf8"), second = /https:\/\/([a-z-]*\.?renjun-media\.pages\.dev)/.exec(html)[1];

// The line. DEEP: the proxy takes what the second server sends as fast as it comes, and it all goes through, wanted or not. FAR: ms there and back.
let budget = 0, last = performance.now(), came = 0, turn = 0; const flows = new Set(), ways = new Map(); let number = 0, turned = [], gone = false;
const [PAUSE, EVERY] = option("hiccup", "0,5000").split(",").map(Number); let visitBegan = 0;
const DEEP = on("deep"), FAR = Number(option("far", 0)), STANDIN = on("stand-in"); // stand-in: the second server is one on this machine too, one file after the other on each connection, as the real one
setInterval(() => {
  const now = performance.now(); budget = Math.min(rate * 60, budget + rate * (now - last)); last = now;
  if (PAUSE && (now - visitBegan) % EVERY > EVERY - PAUSE) { budget = 0; return; }
  let ready = [...flows].filter(({ parts }) => parts[0]?.at <= now);
  while (budget > 0 && ready.length) {
    const flow = ready[turn = (turn + 1) % ready.length], part = flow.parts[0], piece = part.data.subarray(0, 1440);
    if (piece.length === part.data.length) { flow.parts.shift(); if (!DEEP) flow.far.resume(); } else part.data = part.data.subarray(1440);
    budget -= piece.length; came += piece.length; flow.entry.bytes += piece.length; flow.entry.last = Date.now(); if (!flow.socket.destroyed) flow.socket.write(piece);
    if (!(flow.parts[0]?.at <= now)) ready = ready.filter((one) => one !== flow);
  }
}, 5);
const gate = http.createServer((q, a) => { a.statusCode = 403; a.end(); });
gate.on("connect", (request, socket, head) => {
  const [name, to] = request.url.split(":"); socket.on("error", () => {});
  if (name === "127.0.0.1" && Number(to) === port) { const near = net.connect(port, "127.0.0.1", () => { socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); near.write(head); socket.pipe(near); near.pipe(socket); }); near.on("error", () => socket.destroy()); socket.on("close", () => near.destroy()); return; }
  if (gone && name === second) return; // nobody there
  if (name !== second) { turned.push(name); return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); }
  const entry = { number: number += 1, port: to, opened: Date.now(), bytes: 0 }; ways.set(entry.number, entry);
  const far = net.connect({ port: STANDIN ? port + 1 : Number(to) || 443, host: STANDIN ? "127.0.0.1" : name, ...(DEEP ? {} : { readableHighWaterMark: 16384 }) }, () => setTimeout(() => {
    entry.there = Date.now(); socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); far.write(head); socket.pipe(far);
    const flow = { socket, far, entry, parts: [] }; flows.add(flow); far.on("data", (data) => { if (!DEEP) far.pause(); flow.parts.push({ at: performance.now() + FAR, data }); }); socket.on("close", () => flows.delete(flow));
  }, FAR));
  far.on("error", (e) => { entry.error = e.code; socket.destroy(); }); far.on("end", () => { entry.ended = Date.now(); setTimeout(() => socket.end(), 500); }); socket.on("close", () => { entry.closed ??= Date.now(); far.destroy(); });
});
await new Promise((r) => gate.listen(port + 2, "127.0.0.1", r));

const short = (u) => { const { host, pathname } = new URL(u); return `${host.startsWith("127") ? "site  " : "second"}${/:(\d+)$/.exec(host) && !host.startsWith("127") ? /:(\d+)$/.exec(host)[0] : ""} ${/(bus|wheel|hand)-film/.exec(pathname)?.[1] ?? pathname.split("/").pop().slice(0, 34)}${/light/.test(pathname) ? "·" : ""}${/film-detail/.test(pathname) ? " (large)" : ""}`; };
const sums = new Map();
for (let round = 1; round <= rounds; round += 1) for (const dist of round % 2 ? dists : [...dists].reverse()) {
  const name = `${basename(dist)}-${engine}-${rate}-${way}-${round}`, said = [], say = (...x) => said.push(x.join(" "));
  const site = await serve({ dist, main: port, backup: port + 1, latency: Number(option("latency", 60)), h2: true, inTurn: !on("even"), slowStart: true, realBackup: true, fresh: Number(option("next-day", 600)), cut: (path) => (/\.(mp4|webm)$/.test(path) ? (/light/.test(path) ? 1000 : 3000) * Number(/cut(\d+)$/.exec(basename(dist))?.[1] ?? option("cut", 0)) : 0) }); site.limit(Number(option("main", 25)), STANDIN ? 20000 : 0);
  const profile = mkdtempSync(join(tmpdir(), "real-lab-"));
  const before = Number(option("cover-only", 0)); // so many visits that go no further than the cover come first
  for (let visit = 1 - before; visit <= (on("again") ? 2 : 1); visit += 1) {
    if (visit > 1 - before && option("next-day", "")) await new Promise((r) => setTimeout(r, Number(option("next-day")) * 1000 + 1500));
    ways.clear(); turned = []; came = 0; gone = visit > 1 && on("gone");
    const options = { headless: true, ignoreHTTPSErrors: true, viewport: { width: 1536, height: 791 }, proxy: { server: `http://127.0.0.1:${port + 2}` } };
    const context = await pw[engine].launchPersistentContext(profile, engine === "chromium" ? { ...options, channel: "chromium", args: [TRUST, "--disable-quic", ...(process.env.ARGS ?? "").split(" ").filter(Boolean), ...(on("gpu") ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : ["--disable-gpu"])] } : { ...options, headless: !process.env.DISPLAY, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1" }, firefoxUserPrefs: { "network.http.http3.enable": false, "network.http.http3.enabled": false, "webgl.force-enabled": true } });
    const page = context.pages()[0] ?? await context.newPage(), wrong = [], asked = new Map(), clock = new Date().toTimeString().slice(0, 8), began = Date.now();
    page.on("pageerror", (e) => wrong.push(e.message.slice(0, 160)));
    if (engine === "chromium") {
      const cdp = await context.newCDPSession(page); await cdp.send("Network.enable"); if (visit > 1 && on("cleared")) await cdp.send("Network.clearBrowserCache");
      cdp.on("Network.requestWillBeSent", ({ requestId, request, type }) => { if (request.url.startsWith("http")) asked.set(requestId, { url: request.url, type, at: Date.now(), range: request.headers.Range ?? request.headers.range ?? "", kb: 0 }); });
      cdp.on("Network.responseReceived", ({ requestId, response }) => { const e = asked.get(requestId); if (e) { e.first = Date.now(); e.status = response.status; e.over = response.protocol; e.kept = response.fromDiskCache; } });
      cdp.on("Network.dataReceived", ({ requestId, dataLength }) => { const e = asked.get(requestId); if (e) { e.kb += dataLength / 1000; e.last = Date.now(); } });
      cdp.on("Network.loadingFinished", ({ requestId }) => { const e = asked.get(requestId); if (e) e.end = Date.now(); });
      cdp.on("Network.loadingFailed", ({ requestId, errorText, canceled }) => { const e = asked.get(requestId); if (e) { e.end = Date.now(); e.off = canceled ? "called off" : errorText; } });
    } else {
      page.on("request", (r) => { if (r.url().startsWith("http")) asked.set(r, { url: r.url(), type: r.resourceType(), at: Date.now(), range: r.headers().range ?? "", kb: 0 }); });
      page.on("response", (r) => { const e = asked.get(r.request()); if (e) { e.first = Date.now(); e.status = r.status(); } });
      page.on("requestfinished", (r) => { const e = asked.get(r); if (e) e.end = Date.now(); });
      page.on("requestfailed", (r) => { const e = asked.get(r); if (e) { e.end = Date.now(); e.off = r.failure()?.errorText; } });
    }
    await page.addInitScript(() => { // what the browser itself says of how long an answer takes and of long pieces of work
      window.labEvents = []; window.labTasks = [];
      try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (/^(pointerup|mouseup|click)$/.test(e.name)) window.labEvents.push([e.startTime, e.duration]); }).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch { /* not in this one */ }
      try { new PerformanceObserver((list) => { for (const e of list.getEntries()) window.labTasks.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch { /* not in this one */ }
    });
    if (Number(option("downlink", 0)) && engine === "chromium") await page.addInitScript((downlink) => { Object.defineProperty(Navigator.prototype, "connection", { configurable: true, get: () => ({ downlink, saveData: false, effectiveType: "4g", rtt: 100, addEventListener() {}, removeEventListener() {} }) }); }, Number(option("downlink", 0))); // megabits: what a browser that knows the line says of it
    if (!on("main-first")) await page.addInitScript(() => { try { localStorage.setItem("rg-second-first", Date.now()); } catch { /* */ } });
    visitBegan = performance.now(); const pace = []; let told = 0; const meter = setInterval(() => { pace.push([Date.now(), came - told]); told = came; }, 500);
    await page.goto(site.base, { waitUntil: "commit" }).catch((e) => wrong.push(e.message.slice(0, 90)));
    await page.waitForFunction(() => window.rgApp, null, { timeout: 90000 }).catch(() => wrong.push("no program in 90 s")); const up = (Date.now() - began) / 1000;
    if (visit < 1) { await page.waitForTimeout(Number(option("cover-stay", 8000))); await page.goto("about:blank").catch(() => {}); clearInterval(meter); await context.close().catch(() => {}); continue; }
    await page.waitForTimeout(Number(option("cover", 1500)));
    await page.evaluate(() => { window.labThere = {}; window.labWatch = (name) => { const from = performance.now(), timer = setInterval(() => {
      const seen = [...document.querySelectorAll("img[data-file]:not(.hero-photo)")].filter((image) => { const box = image.getBoundingClientRect(); return box.width > 8 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth; });
      if (performance.now() - from > 700 && seen.length > 1 && seen.every((image) => !image.src.startsWith("data:"))) { window.labThere[name] = [Math.round(performance.now() - from) / 1000, seen.length]; clearInterval(timer); } }, 100); }; });
    const press = (name) => page.locator("nav a", { hasText: name }).first().click({ timeout: 8000 }).catch((e) => wrong.push(`no click on ${name}: ${e.message.slice(0, 80)}`));
    if (way === "papers") { if (on("click")) await press("Publications"); await page.evaluate((click) => { window.labWatch("papers"); if (!click) location.hash = "#publications"; const from = performance.now(), figures = window.labFigures = {}; setInterval(() => { for (const image of document.querySelectorAll("img[data-arrived]")) { const file = image.dataset.file?.split("/").pop().replace(/\.\w+$/, ""); if (/anim|rotation|sequence|high-order/.test(file) && !(file in figures) && !/still/.test(file)) figures[file] = [Math.round(performance.now() - from) / 1000, Math.round(image.getBoundingClientRect().top / innerHeight * 10) / 10]; } }, 100); }, on("click")); await page.waitForTimeout(Number(option("stay", 2500))); }
    const spy = engine === "chromium" && on("why") ? await context.newCDPSession(page) : undefined;
    if (spy) { await spy.send("Profiler.enable"); await spy.send("Profiler.setSamplingInterval", { interval: 1000 }); await spy.send("Profiler.start"); }
    let zero = Date.now(), zeroThere;
    if (on("click")) {
      await page.evaluate(() => { addEventListener("click", () => { window.labZero ??= performance.now(); window.labWatch("projects"); const frames = window.labFrames = [], until = window.labZero + 2000, next = () => { const now = performance.now(); frames.push(now); if (now < until) requestAnimationFrame(next); }; requestAnimationFrame(next); }, { capture: true, once: true }); });
      await press("Projects");
      [zeroThere, zero] = await page.evaluate(() => [window.labZero, Math.round(performance.timeOrigin + window.labZero)]);
    } else zeroThere = await page.evaluate(() => { window.labWatch("projects"); location.hash = "#projects"; return performance.now(); });
    const seen = await page.evaluate(async ([ms, needs]) => {
      const from = window.labZero ?? performance.now(), rows = [], films = [0, 1, 2].map(() => ({ moved: null, last: -1, stops: 0, now: 0, still: 0, dry: 0, src: "", asked: [] })); let before = from;
      const at = () => ((performance.now() - from) / 1000).toFixed(1), whose = (v) => { const src = v.getAttribute("src"); return !src ? "-" : `${/127\.0\.0\.1/.test(v.src) ? "site" : `second${/dev(:\d+)/.exec(v.src)?.[1] ?? ""}`}${v.crossOrigin === "use-credentials" ? "+" : ""}${/light/.test(src) ? " light" : ""}`; };
      const isDry = (v) => { const f = needs[v.src.split("?")[0].split("/").pop()]; if (!f || !v.buffered.length) return true; const t = Math.min(v.currentTime + 0.15, f.s - 0.05), low = Math.min(Math.floor(t), f.kb.length - 1), need = (f.kb[low] + ((f.kb[low + 1] ?? f.kb[low]) - f.kb[low]) * (t - low)) * 1000; return v.buffered.end(v.buffered.length - 1) / v.duration * f.b < need; };
      while (performance.now() - from < ms) {
        await new Promise((r) => setTimeout(r, 100)); const now = performance.now(), step = now - before; before = now;
        rows.push([Math.round(now - from), ...[...document.querySelectorAll(".showcase-card video")].map((v, i) => {
          const f = films[i], t = v.currentTime; if (!f) return "";
          const src = whose(v); if (src !== f.src) { f.src = src; f.asked.push(`${at()} ${src}`); }
          if (t > 0.05 && t !== f.last && f.moved === null) f.moved = (now - from) / 1000;
          if (f.moved !== null && t === f.last) { f.now += step; if (isDry(v)) f.dry += step; if (f.now > 350 && f.now - step <= 350) f.stops += 1; } else { if (f.now > 350) f.still += f.now; f.now = 0; } f.last = t;
          return `${src} ${t.toFixed(1)}${v.paused ? "‖" : ""} r${v.readyState} n${v.networkState} ${v.buffered.length ? Math.round(v.buffered.end(v.buffered.length - 1) / v.duration * 100) : 0}%`;
        }), `aside ${window.rgAside ?? "-"} better ${window.rgBetter ?? "-"}`]);
      }
      return { rows, films: films.map((f) => ({ ...f, still: f.still + (f.now > 350 ? f.now : 0) })), slow: window.rgSlowLine, bytes: window.rgBytes, diary: window.rgDiary };
    }, [seconds * 1000, needs]).catch((e) => { wrong.push(e.message.slice(0, 200)); return { rows: [], films: [] }; });
    // Then on through the page, a screen at a time: how long until the pictures in view are there.
    const tour = on("tour") ? await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), waits = [], began = performance.now();
      const there = (image) => !image.src.startsWith("data:") && image.complete && image.naturalWidth > 0;
      const seen = () => [...document.querySelectorAll("img[data-file]:not(.hero-photo)")].filter((image) => { const box = image.getBoundingClientRect(); return box.width > 8 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth; });
      const settle = async (name) => { const from = performance.now(); let list = []; do { await wait(50); list = seen(); } while (performance.now() - from < 15000 && !list.every(there)); waits.push([name, Math.round(performance.now() - from), list.length, list.filter((image) => !there(image)).map((image) => image.dataset.file.split("/").pop())]); };
      for (const id of ["experience", "honors"]) { document.getElementById(id)?.scrollIntoView({ behavior: "instant" }); await settle(id); await wait(500); }
      for (let i = 1; i <= 8 && scrollY + innerHeight < document.documentElement.scrollHeight - 20; i += 1) { scrollBy({ top: innerHeight * 0.8, behavior: "instant" }); await settle(`+${i}`); await wait(500); }
      for (const id of ["about", "publications", "projects"]) { document.getElementById(id)?.scrollIntoView({ behavior: "instant" }); await settle(id); await wait(500); }
      const all = [...document.querySelectorAll("img[data-file]")];
      return { waits, all: all.length, missing: all.filter((image) => image.getClientRects().length && !there(image)).map((image) => image.dataset.file.split("/").pop()), standIns: document.querySelectorAll("[data-missing]").length, took: Math.round(performance.now() - began), narrow: window.rgNarrow };
    }).catch((e) => { wrong.push(`tour: ${e.message.slice(0, 160)}`); return undefined; }) : undefined;
    clearInterval(meter);
    const gaps = seen.rows.map(([at], i) => [at, at - (seen.rows[i - 1]?.[0] ?? 0)]).filter(([, gap]) => gap > 700), still = gaps.map(([at, gap]) => `${((at - gap) / 1000).toFixed(1)}-${(at / 1000).toFixed(1)}`).join(" ");
    if (spy) { const { profile: p } = await spy.send("Profiler.stop"); if (gaps.length) writeFileSync(join(out, `${name}.cpuprofile`), JSON.stringify(p)); }
    const got = seen.films.map((f) => `${f.moved?.toFixed(1) ?? "never"}${f.still ? `(${(f.still / 1000).toFixed(1)}${f.dry > 150 ? `, short of data ${(f.dry / 1000).toFixed(1)}` : ""})` : ""}`), list = [...asked.values()], films = list.filter((e) => /-film-card/.test(e.url) && !/poster/.test(e.url));
    const figures = await page.evaluate(() => window.labFigures).catch(() => undefined), there = await page.evaluate(() => window.labThere).catch(() => ({}));
    const answer = on("click") ? await page.evaluate(() => {
      const zero = window.labZero, frames = [zero, ...(window.labFrames ?? [])], gaps = frames.slice(1).map((at, i) => at - frames[i]), tasks = window.labTasks.filter(([at, ms]) => at + ms > zero && at < zero + 2000);
      return { picture: Math.max(0, ...window.labEvents.filter(([at, ms]) => at < zero + 5 && at + ms > zero).map(([, ms]) => ms)), first: Math.round(gaps[0] ?? -1), second: frames.filter((at) => at < zero + 1000).length - 1, quarters: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => frames.slice(1).filter((at) => at >= zero + 250 * i && at < zero + 250 * (i + 1)).length).join(" "), longest: Math.round(Math.max(0, ...gaps)), busy: Math.round(tasks.reduce((n, [, ms]) => n + ms, 0)), worst: Math.round(Math.max(0, ...tasks.map(([, ms]) => ms))) };
    }).catch(() => undefined) : undefined;
    const line = `${clock} ${name}${visit > 1 ? " again" : ""}: program ${up.toFixed(1)} s; bus/wheel/hand ${got.join(" / ")}; ${seen.films.map((f) => f.asked.join(" → ")).join(" | ")}${answer ? `; answer: picture ${answer.picture} ms, first frame ${answer.first}, frames in 1 s ${answer.second}, by quarters ${answer.quarters}, longest gap ${answer.longest}, long tasks in 2 s ${answer.busy} (worst ${answer.worst})` : ""}; films ${Math.round(films.reduce((n, e) => n + (e.kept ? 0 : e.kb), 0))} KB, ways ${ways.size}${still ? `; the page stood still ${still}` : ""}; pictures there ${(way === "papers" ? ["papers", "projects"] : ["projects"]).map((name) => `${name} ${there[name] ? `${there[name][0].toFixed(1)} s (${there[name][1]})` : "never"}`).join(", ")}${figures ? `; figures ${Object.entries(figures).map(([file, [at, away]]) => `${file.replace(/^pub-|\.thumb$/g, "")} ${at.toFixed(1)}@${away}`).join(", ")}` : ""}${tour ? `; tour ${tour.waits.map(([name, ms, n, no]) => `${name} ${(ms / 1000).toFixed(1)}(${n}${no.length ? ` MISSING ${no.join(",")}` : ""})`).join(" ")}, ${tour.all} pictures, missing ${tour.missing.length ? tour.missing.join(",") : 0}, stand-ins ${tour.standIns}${tour.narrow ? ", narrow" : ""}` : ""}${wrong.length ? ` ERRORS ${wrong.join(" / ")}` : ""}`;
    console.log(line); say(line); sums.set(`${basename(dist)}`, [...(sums.get(basename(dist)) ?? []), seen.films.map((f) => f.moved)]);
    say("\nms    bus / wheel / hand"); for (const row of seen.rows.filter((_, i) => i % 5 === 0)) say(String(row[0]).padStart(6), row.slice(1).map((x) => x.padEnd(38)).join(" "));
    say("\nrequests (ms from the way to Projects: asked, first byte, last byte; KB)"); for (const e of list) say(`  ${String(e.at - zero).padStart(6)} ${String(e.first ? e.first - zero : "-").padStart(6)} ${String(e.last ? e.last - zero : e.end ? e.end - zero : "-").padStart(6)}  ${short(e.url).padEnd(46)} ${(e.range || "all").padEnd(24)} ${String(Math.round(e.kb)).padStart(6)} KB ${e.status ?? "no answer"} ${e.over ?? ""}${e.kept ? " (kept)" : ""} ${e.off ?? ""}`);
    if (seen.diary) { let before = ""; say(`\nwhat it decided (slow: ${seen.slow ?? "-"})`); for (const [at, ...what] of seen.diary) { const text = what.join(" | "); if (text !== before) say(`  ${String(Math.round(at - zeroThere)).padStart(6)}  ${text}`); before = text; } }
    say("\nconnections to the second server"); for (const w of ways.values()) say(`  ${w.number}: :${w.port} opened ${w.opened - zero}, there ${w.there ? w.there - zero : "-"}, last ${w.last ? w.last - zero : "-"}, closed ${w.closed ? w.closed - zero : "open"}, ${Math.round(w.bytes / 1000)} KB ${w.error ?? ""}`);
    say("\nKB that came in each half second"); say(pace.map(([t, n]) => `${((t - zero) / 1000).toFixed(1)}:${Math.round(n / 1000)}`).join(" ")); say(`\nother names asked for: ${[...new Set(turned)].join(" ")}`);
    await page.screenshot({ path: join(out, `${name}${visit > 1 ? "-again" : ""}.png`), timeout: 20000 }).catch(() => {});
    writeFileSync(join(out, `${name}${visit > 1 ? "-again" : ""}.txt`), said.join("\n")); said.length = 0;
    await page.goto("about:blank").catch(() => {}); await context.close().catch(() => {});
  }
  await site.close(); try { rmSync(profile, { recursive: true, force: true }); } catch { /* later */ }
}
for (const [which, list] of sums) console.log(`${which} ${engine} ${rate} ${way}: ${list.map((l) => l.map((x) => x?.toFixed(1) ?? "never").join("/")).join(", ")}; last film, middle ${list.map((l) => Math.max(...l.map((x) => x ?? 999))).sort((a, b) => a - b)[Math.floor(list.length / 2)]?.toFixed(1)} s`);
process.exit(0);
