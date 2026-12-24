// The three project films when a connection dies under way: open, but no byte passes in either direction any more; new connections work.
// Real host names: a small proxy leads renjun.one, the second server and the visit log to this PC (HTTP/2, each server with a line of its own).
//   node films_die.mjs --dist=folder,folder (in turns) [--rounds=2] [--engine=chromium] [--site=25 --second=2000 (KB/s)] [--die=second|site|both|none] [--after=0,1000,3000 (ms after the visitor has gone to Projects)]
//        [--via=cover|publications|direct] [--first (the second server first)] [--gone (the server refuses new connections as well)] [--seconds=40] [--gpu] [--phone] [--port=7600]
//        [--in-turn (a connection sends one file after the other, as Cloudflare does over HTTP/2)] [--latency=40] [--ports=443,2053 (only connections to these die)] [--shut=8443,2053 (these ports are not let through)] [--quietly (without a word; otherwise refused)]
import http from "node:http"; import net from "node:net"; import { createRequire } from "node:module"; import { serve, TRUST } from "./lines.mjs";
const pw = process.env.PLAYWRIGHT ? await import(process.env.PLAYWRIGHT) : createRequire(import.meta.url)("playwright"), flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or, on = (n) => flags.includes(`--${n}`), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dists = option("dist", "../site/dist").split(","), engine = option("engine", "chromium"), port = Number(option("port", 7600)), seconds = Number(option("seconds", 40)), who = option("die", "second"), via = option("via", "cover"), nets = [], by = new Map(), SITE = "renjun.one", SECOND = "renjun-media.pages.dev";
for (const [i, dist] of dists.entries()) { const one = await serve({ dist, main: port + 2 * i, backup: port + 2 * i + 1, latency: Number(option("latency", 40)), h2: true, realBackup: true, inTurn: on("in-turn") }); one.limit(Number(option("site", 25)), Number(option("second", 2000))); one.ports = { [SITE]: port + 2 * i, [SECOND]: port + 2 * i + 1 }; nets.push(one); }
let places = nets[0].ports, lines = [], refused = new Set(); const gate = http.createServer((q, a) => { a.statusCode = 403; a.end(); });
gate.on("connect", (request, socket) => {
  const [host, door] = request.url.split(":"), to = places[host]; socket.on("error", () => {}); if (option("shut", "").split(",").includes(door)) { if (!on("quietly")) socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); return; } if (!to || refused.has(host)) return socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
  const far = net.connect(to, "127.0.0.1", () => { socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); }), one = { host, asked: request.url, at: performance.now(), dead: false, down: 0, socket, far, open: true }; lines.push(one);
  far.on("data", (d) => { if (!one.dead) { one.down += d.length; socket.write(d); } }); socket.on("data", (d) => { if (!one.dead) far.write(d); }); far.on("error", () => { if (!one.dead) socket.destroy(); }); socket.on("close", () => { one.open = false; far.destroy(); }); far.on("close", () => { if (!one.dead) socket.end(); });
});
await new Promise((r) => gate.listen(0, "127.0.0.1", r));
const kill = (hosts) => { let n = 0; for (const one of lines) if (one.open && !one.dead && hosts.includes(one.host) && (!option("ports") || option("ports").split(",").includes(one.asked.split(":")[1]))) { one.dead = true; one.far.pause(); n += 1; } if (on("gone")) hosts.forEach((h) => refused.add(h)); return n; };
for (const after of option("after", "1000").split(",").map(Number)) for (let round = 0; round < Number(option("rounds", 2)) * dists.length; round += 1) {
  const which = dists[round % dists.length], site = nets[round % dists.length]; places = site.ports; lines = []; refused = new Set(); site.clear(); const clock = new Date().toTimeString().slice(0, 8), wrong = [];
  const browser = await pw[engine].launch({ proxy: { server: `http://127.0.0.1:${gate.address().port}` }, ...(engine === "chromium" ? { channel: "chromium", args: [TRUST].concat(on("gpu") ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : ["--disable-gpu"]) } : { headless: !process.env.DISPLAY, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1" }, firefoxUserPrefs: { "network.http.http3.enable": false, "network.http.http3.enabled": false, "webgl.force-enabled": true } }) });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, ...(on("phone") ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, ...(engine === "firefox" ? {} : { isMobile: true }) } : { viewport: { width: 1536, height: 791 } }) }), page = await context.newPage(); page.on("pageerror", (e) => wrong.push(e.message.slice(0, 140)));
  if (on("first")) await page.addInitScript(() => { try { localStorage.setItem("rg-second-first", Date.now()); } catch { /* the empty page has none */ } });
  await page.goto(`https://${SITE}/${via === "direct" ? "#projects" : ""}`, { waitUntil: "commit" }).catch((e) => wrong.push(e.message.slice(0, 90))); await page.waitForFunction(() => window.rgApp, null, { timeout: 90000 }).catch(() => wrong.push("no program in 90 s"));
  if (via !== "direct") { await wait(1500); if (via === "publications") { await page.evaluate(() => { location.hash = "#publications"; }); await wait(2500); } await page.evaluate(() => { location.hash = "#projects"; }); }
  const gone = performance.now(); let killed = 0; const hosts = who === "both" ? [SITE, SECOND] : who === "site" ? [SITE] : who === "second" ? [SECOND] : []; if (hosts.length) setTimeout(() => { killed = kill(hosts); }, after);
  const films = await page.evaluate(async (seconds) => {
    const from = performance.now(), at = () => (performance.now() - from) / 1000, films = [0, 1, 2].map(() => ({ last: -1, moved: null, now: 0, still: 0, stops: 0, long: 0, asked: [], src: "", way: "" })); let before = performance.now();
    while (at() < seconds) {
      await new Promise((r) => setTimeout(r, 100)); const now = performance.now(), step = now - before; before = now;
      document.querySelectorAll(".showcase-card").forEach((card, i) => {
        const v = card.querySelector("video"), f = films[i]; if (!v || !f) return; const src = v.getAttribute("src") ?? "", way = v.crossOrigin ?? "none", t = v.currentTime;
        if (src !== f.src || way !== f.way) { f.src = src; f.way = way; f.asked.push(`${at().toFixed(1)}s ${!src ? "nobody" : /pages\.dev/.test(src) ? `second${/dev(:\d+)/.exec(src)?.[1] ?? ""}` : "site"}${/light/.test(src) ? " light" : ""}${way === "anonymous" ? "" : ` (${way})`}`); }
        if (t > 0.05 && t !== f.last && f.moved === null) f.moved = +at().toFixed(1);
        if (f.moved !== null && t === f.last) { f.now += step; if (f.now > 350 && f.now - step <= 350) f.stops += 1; } else { if (f.now > 350) { f.still += f.now; f.long = Math.max(f.long, f.now); } f.now = 0; } f.last = t;
      });
    }
    return films.map((f) => { if (f.now > 350) { f.still += f.now; f.long = Math.max(f.long, f.now); } return { moved: f.moved, stops: f.stops, still: +(f.still / 1000).toFixed(1), long: +(f.long / 1000).toFixed(1), ends: f.now > 350 ? "STANDS" : "", asked: f.asked }; });
  }, seconds).catch((e) => { wrong.push(e.message.slice(0, 120)); return []; });
  const name = `${which}`; by.set(name, [...(by.get(name) ?? []), ...films]); console.log(`${clock} ${which} ${engine}, ${who} dies at ${after} ms (${killed} connections)${wrong.length ? `; ERRORS ${[...new Set(wrong)].join(" / ")}` : ""}`);
  films.forEach((f, i) => console.log(`     film ${i + 1}: moves ${f.moved ?? "NEVER"} s${f.stops ? `, stood still ${f.stops}× for ${f.still} s (longest ${f.long})` : ""} ${f.ends}; asked ${f.asked.slice(0, 9).join(" → ")}`)); if (on("lines")) console.log(`     connections: ${lines.map((l) => `${((l.at - gone) / 1000).toFixed(1)}s ${l.asked}${l.dead ? " DEAD" : ""} ${Math.round(l.down / 1000)} KB`).join(" | ")}`); if (option("shot", "")) await page.screenshot({ path: `${option("shot", "")}-${engine}-${after}-${round}.png` }).catch(() => {}); await browser.close();
}
for (const [which, films] of by) { const moves = films.map((f) => f.moved ?? 999).sort((a, b) => a - b); console.log(`${which}: ${films.length} films, ${films.filter((f) => f.moved === null).length} never moved; first move middle ${moves[Math.floor(moves.length / 2)]} s, worst ${moves.at(-1)} s; longest stop ${Math.max(0, ...films.map((f) => f.long))} s; ${films.filter((f) => f.ends).length} standing at the end`); }
process.exit(0);
