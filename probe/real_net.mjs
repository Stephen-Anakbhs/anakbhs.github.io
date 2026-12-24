// The whole site with its real second server over the line this machine has been given (real_net.sh narrows it); this site itself is
// slower still, so everything comes from there. When does each project film move after the visitor has come to Projects, how
// often does it stop, and which server is it taken from?
//   node probe/real_net.mjs <dist> <straight|direct|down|back|quick|papers> <name for the line> [--main 25] [--engine chromium] [--port 4600] [--times 2] [--stay 24]
// CABLE=<seconds>: so long after Projects has been opened, the system drops whatever travels on the connections that are open to the
// second server by then, in both directions; new ones work.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(process.env.PLAYWRIGHT_FROM ?? resolve("package.json"))("playwright");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const main = Number(option("main", 25)), engine = option("engine", "chromium"), port = Number(option("port", 4600)), times = Number(option("times", 2)), stay = Number(option("stay", 24)) * 1000;
const [folder, way = "down", label = ""] = argv, dist = resolve(folder);
const net = await serve({ dist, main: port, backup: port + 1, latency: 40, realBackup: true });
net.limit(main, main);
const browser = await playwright[engine].launch(engine === "chromium" ? { args: ["--disable-gpu", ...(process.env.H3 ? [process.env.H3 === "no" ? "--disable-quic" : `--origin-to-force-quic-on=${process.env.H3}`] : []), "--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9"] } : { headless: !process.env.DISPLAY, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1" }, firefoxUserPrefs: { "network.dns.localDomains": "stats.renjun.one,renjun-stats.pages.dev", "webgl.force-enabled": true, "webgl.disabled": false, ...(process.env.FOX2 ? { "network.http.http3.enable": false, "network.http.http3.enabled": false } : {}) } });
// AGAIN=1: the same visitor comes a second time, with what the browser has kept. How much comes over the line then?
const came = () => { try { return Number(readFileSync("/sys/class/net/inside/statistics/rx_bytes", "utf8")); } catch { return NaN; } };
const cable = process.env.CABLE ? Number(process.env.CABLE) * 1000 : -1;
/** Whatever is open to anyone's port 443 or 8443 by now goes dead without a word: this machine still sends, and nothing arrives any more, either way
 *  (dropped outside the browser's room, real_net.sh; dropped inside, the browser is told at once that it may not send). Firefox leaves its HTTP/3
 *  sockets unconnected, so of those the system knows only the port on this side: every one that has nothing to do with looking up names. */
const outside = (rules) => execSync(rules.map((rule) => `sudo nsenter -t 1 -n iptables ${rule}`).join(" && "));
const cut = () => {
  const rows = (what) => execSync(`ss -Hn${what} || true`).toString().split("\n").filter(Boolean).map((row) => row.trim().split(/\s+/)), portOf = (address) => address.split(":").at(-1);
  const list = rows("ta").filter((row) => /:(443|8443|2053|2083|2087|2096)$/.test(row[4] ?? "")).map((row) => ["tcp", portOf(row[3])]);
  for (const row of rows("ua")) if (!/:(53|5353)$/.test(row[3]) && !/:(53|5353)$/.test(row[4] ?? "")) list.push(["udp", portOf(row[3])]);
  if (list.length) outside(list.flatMap(([kind, port]) => [`-A DEAD -s 10.77.0.2 -p ${kind} --sport ${port} -j DROP`, `-A DEAD -d 10.77.0.2 -p ${kind} --dport ${port} -j DROP`]));
  return list.map((one) => one.join(" ")).join(", ");
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
for (let i = 0; i < times; i++) {
  const visit = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  for (const turn of process.env.AGAIN ? [1, 2] : [1]) {
  net.log.length = 0;
  const page = await visit.newPage(), before = came();
  if (cable >= 0) outside(["-F DEAD"]);
  await page.addInitScript(() => {
    const films = window.__films = {}, told = window.__told = []; let last = performance.now(), before = "";
    const nameOf = (video) => /(\w+)-film-card/.exec(video.currentSrc || video.src)?.[1], serverOf = (video) => (/127\.0\.0\.1/.test(video.currentSrc || video.src) ? 0 : 1);
    const look = () => {
      const now = performance.now(), gap = now - last; last = now;
      const videos = [...document.querySelectorAll(".showcase-card video")];
      for (const video of videos) {
        const name = nameOf(video); if (!name) continue;
        const film = films[name] ??= { runs: [] }, run = film.runs.at(-1);
        if (video.currentTime !== film.at && film.at !== undefined && !video.seeking) { if (run && now - run[1] < 300 + gap) { run[1] = now; run[3] = video.currentTime; } else film.runs.push([now, now, video.currentTime, video.currentTime]); }
        film.at = video.currentTime;
      }
      const state = `better ${window.rgServer ?? "-"}/${window.rgBetter ?? "-"}${window.rgAside ? " ASIDE" : ""}${window.rgAsides?.some(Boolean) ? ` ASIDE:${window.rgAsides.map((on, road) => (on ? road : "")).join("")}` : ""}` + videos.map((video) => (nameOf(video) ? ` ${nameOf(video)}${/-light/.test(video.currentSrc || video.src) ? "~" : ""}@${serverOf(video)}${new URL(video.currentSrc || video.src).port && serverOf(video) ? `:${new URL(video.currentSrc || video.src).port}` : ""}` : " –")).join("");
      if (state !== before) { before = state; told.push([now, state]); }
      requestAnimationFrame(look);
    };
    look();
  });
  const goTo = (name) => page.evaluate((name) => { const link = [...document.querySelectorAll("nav a, .nav-links a, .mobile-menu a")].find((a) => a.textContent.trim() === name); link.click(); return performance.now(); }, name);
  const opened = Date.now();
  await page.goto(`http://127.0.0.1:${port}/?scene=stone${way === "direct" ? "#projects" : ""}`, { waitUntil: "commit", timeout: 60_000 });
  await page.waitForFunction(() => window.rgApp && document.getElementById("root")?.firstChild, null, { timeout: 120_000 });
  const app = Date.now() - opened;
  if (way !== "direct") await wait(way === "quick" ? 500 : 1500);
  if (way === "papers") { await goTo("Publications"); await wait(2500); }
  if (way === "down") { await goTo("About"); await wait(1500); await goTo("Publications"); await wait(3000); }
  if (way === "back") { await goTo("Projects"); await wait(2500); await goTo("Publications"); await wait(3000); }
  const from = way === "direct" ? 0 : await goTo("Projects");
  let dead = "";
  if (cable >= 0) setTimeout(() => { try { dead = cut(); } catch (error) { dead = `could not cut: ${error.message}`; } }, cable);
  await wait(stay);
  const { films, told, files, end } = await page.evaluate((from) => ({ end: performance.now(), films: window.__films, told: window.__told, files: performance.getEntriesByType("resource").filter((e) => /derived|film/.test(e.name) && e.responseEnd > from - 4000).map((e) => `${/127\.0\.0\.1/.test(e.name) ? "0:" : "1:"}${e.name.split("/").pop().split("?")[0].replace("pub-", "").slice(0, 20)} ${((e.startTime - from) / 1000).toFixed(1)}…${e.responseStart ? ((e.responseStart - from) / 1000).toFixed(1) : "never"}…${((e.responseEnd - from) / 1000).toFixed(1)}`) }), from);
  if (process.env.SHOTS) await page.screenshot({ path: `output/probe/${folder.replace(/^.*dist-/, "")}-${engine}-${way}-${label.split(" ")[0]}-${process.env.SHOTS}.jpg`, type: "jpeg", quality: 70 }).catch((error) => console.log(`     no picture: ${error.message.split("\n")[0]}`));
  const parts = ["bus", "wheel", "hand"].map((name) => {
    const runs = films[name]?.runs ?? [], after = runs.filter(([begin, end]) => end > from && end - begin > 100), stops = after.slice(1).map((r, k) => Math.round(r[0] - after[k][1]));
    return { name, gone: after.length && end - after.at(-1)[1] > 1000 ? end - after.at(-1)[1] : 0, first: after.length ? Math.max(after[0][0], from) - from : Infinity, stops: stops.length, still: stops.reduce((a, b) => a + b, 0) };
  });
  console.log(`     by ${await page.evaluate(() => [...new Set(performance.getEntriesByType("resource").filter((e) => /film-card/.test(e.name)).map((e) => `${/-light/.test(e.name) ? "~" : ""}${/(bus|wheel|hand)-film/.exec(e.name)[1]} ${new URL(e.name).hostname.split(".")[0]}${new URL(e.name).port ? `:${new URL(e.name).port}` : ""} ${e.nextHopProtocol || "?"}`))].join(", "))}`);
  if (process.env.AGAIN) console.log(`     visit ${turn}: ${Math.round((came() - before) / 1000)} KB came over the line; the films by ${await page.evaluate(() => [...new Set(performance.getEntriesByType("resource").filter((e) => /film-card/.test(e.name)).map((e) => e.nextHopProtocol))].join(", "))}`);
  console.log(`${folder} ${engine} ${turn > 1 ? `${way}-again` : way} ${label}: program ${(app / 1000).toFixed(1)} s | ${parts.map((p) => `${p.name} ${p.first === Infinity ? "NEVER" : (p.first / 1000).toFixed(1)}${p.stops ? ` stops ${p.stops} (${(p.still / 1000).toFixed(1)} s)` : ""}${p.gone ? ` STANDS STILL for the last ${(p.gone / 1000).toFixed(1)} s` : ""}`).join(" | ")}`);
  console.log(`     ${told.filter(([at]) => at > from - 6000).map(([at, what]) => `${((at - from) / 1000).toFixed(1)} ${what}`).join("; ")}`);
  if (cable >= 0) console.log(`     cut after ${cable / 1000} s: ${dead || "nothing"}; at the end: ${await page.evaluate(() => [...document.querySelectorAll(".showcase-card video")].map((video) => `${new URL(video.currentSrc || video.src).host} ${video.crossOrigin}`).join(", "))}`);
  if (engine === "firefox" && !i) console.log(`     WebGL here: ${await page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl")))}`);
  if (process.env.FILES) console.log(`     ${files.join("; ")}`);
  await page.goto("about:blank"); await page.close();
  }
  await visit.close();
}
await browser.close(); process.exit(0);
