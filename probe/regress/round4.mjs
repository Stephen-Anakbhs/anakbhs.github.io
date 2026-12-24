// What the third report named (films, cover): node round4.mjs <dist> [engine] [--only a,b]
import { createRequire } from "node:module";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const args = process.argv.slice(2), only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const [dist, engine = "chromium"] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--only");
const COVER = /hero-background/, chromium = engine === "chromium";
const browser = await playwright[engine].launch({ headless: true, args: chromium ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [] });
let port = 14800 + (process.argv.includes("firefox") ? 100 : process.argv.includes("webkit") ? 150 : 0);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const refusePlay = () => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("no", "NotAllowedError")); }; };
const film = (page) => page.evaluate(() => { const v = document.querySelector("video.hero-video"); return { t: v?.currentTime ?? -1, paused: v?.paused, src: (v?.currentSrc ?? "").replace(/.*:(\d+)\/.*hero-background-(\w+).*/, "$1 $2"), fallback: window.rgCover?.fallback, ranges: v ? Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i).toFixed(1), v.buffered.end(i).toFixed(1)].join("-")).join(" ") : "" }; });

const cases = {
  "round again after a change of server in mid-film": { path: "/", rate: 3000, faults: [{ match: COVER, on: "main", kind: "cut", after: 5_000_000 }],
    async look({ page, net }) {
      let s; for (let i = 0; i < 100; i += 1) { await wait(200); s = await film(page); if (/^\d*[13579] /.test(s.src) && s.t > 1) break; }
      const changed = `${s.src} at ${s.t.toFixed(1)} s`;
      for (let i = 0; i < 60; i += 1) { await wait(250); s = await film(page); if (/-44\.\d$/.test(s.ranges)) break; }
      const ranges = s.ranges;
      net.faults.length = 0;
      net.faults.push({ match: COVER, on: "both", kind: "late", ms: 2600, when: (e) => /^bytes=\d{1,5}-/.test(e.range) });
      const asked = net.log.length;
      await page.evaluate(() => { document.querySelector("video.hero-video").currentTime = 42; });
      const rows = []; const from = Date.now();
      while (Date.now() - from < 14000) { rows.push({ at: Date.now() - from, ...(await film(page)) }); await wait(100); }
      const round = rows.findIndex((r, i) => i && r.t < 5 && rows[i - 1].t > 30);
      const goes = rows.findIndex((r, i) => i > round && r.t > 0.4 && r.t < 20);
      const again = net.log.slice(asked).filter((e) => COVER.test(e.path)).map((e) => `${e.server} ${e.range}`);
      return [round > 0 && goes > 0 && new Set(rows.slice(round).map((r) => r.src)).size === 1, `changed to ${changed}, held ${ranges}; round again at ${rows[round]?.at} ms, goes on ${goes > 0 ? rows[goes].at - rows[round].at : "never"} ms later, sources ${[...new Set(rows.map((r) => r.src))].join(" | ")}, asked ${again.join(" | ")}`];
    } },
  "stands still with seconds of film ahead, the rest still arriving": { path: "/", rate: 420,
    init: () => { const at = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "currentTime"); let stop = null; window.freeze = () => { stop = at.get.call(document.querySelector("video.hero-video")); window.frozenAt = performance.now(); };
      Object.defineProperty(HTMLMediaElement.prototype, "currentTime", { get() { return stop !== null && this.classList.contains("hero-video") ? stop : at.get.call(this); }, set(v) { at.set.call(this, v); } }); },
    async look({ page, net }) {
      for (let i = 0; i < 80; i += 1) { await wait(250); if ((await film(page)).t > 1.5) break; }
      const before = await film(page); await page.evaluate(() => window.freeze());
      let took = 0; for (let i = 0; i < 240; i += 1) { await wait(250); const s = await film(page); if (s.fallback) { took = (i + 1) * 250; break; } }
      const all = net.log.filter((e) => COVER.test(e.path)).map((e) => `${/light/.test(e.path) ? "light" : "1080p"} ${Math.round(e.sent / 1024)}KB of ${Math.round(e.size / 1024)}`);
      return [took > 0 && took < 12000, `at ${before.t.toFixed(1)} s, held ${before.ranges}; drawn by hand after ${took || "never in 60 000"} ms | ${all.join(" | ")}`];
    } },
  "drawn by hand, the page stands still for ten seconds": { path: "/", init: refusePlay,
    async look({ page }) {
      await page.evaluate(() => { window.drawn = []; document.addEventListener("hero-media-frame", () => { window.drawn.push([performance.now(), Number(document.querySelector("canvas.hero-fallback").dataset.time)]); }); });
      await wait(6000);
      await page.evaluate(() => { const until = performance.now() + 10000; while (performance.now() < until); window.woke = performance.now(); });
      await wait(3000);
      const s = await page.evaluate(() => { const after = window.drawn.filter(([at]) => at > window.woke), first = after[0], last = after.at(-1); return { frames: after.length, wall: last[0] - first[0], film: last[1] - first[1] }; });
      return [s.film * 1000 < s.wall * 1.4, `${s.frames} frames afterwards: ${s.film.toFixed(1)} s of film in ${(s.wall / 1000).toFixed(1)} s`];
    } },
  "reduced motion switched on and off while a project film plays": { path: "/#projects",
    async look({ page }) {
      const state = () => page.evaluate(() => { const box = document.querySelector(".transparent-video"), v = box.querySelector("video"), p = box.querySelector(".transparent-video-poster"); return { playing: box.dataset.playing, t: v.currentTime, paused: v.paused, canvas: Boolean(box.querySelector("canvas")), poster: getComputedStyle(p).opacity }; });
      for (let i = 0; i < 60; i += 1) { await wait(250); if ((await state()).playing === "true") break; }
      const a = await state(); await page.emulateMedia({ reducedMotion: "reduce" }); await wait(1200);
      const b = await state(); await page.emulateMedia({ reducedMotion: "no-preference" }); await wait(5000);
      const c = await state();
      return [a.playing === "true" && b.playing === "false" && !b.canvas && b.poster === "1" && c.playing === "true" && c.canvas, `${JSON.stringify(a)} → ${JSON.stringify(b)} → ${JSON.stringify(c)}`];
    } },
  "project film refused: fetched once": { path: "/#projects", rate: 1500, init: refusePlay,
    async look({ page, net }) {
      await wait(16000);
      const s = await page.evaluate(() => { const v = document.querySelector(".transparent-video-source"); return { src: v.getAttribute("src"), playing: document.querySelector(".transparent-video").dataset.playing }; });
      const films = net.log.filter((e) => /wheel-film|\.mp4/.test(e.path) && !COVER.test(e.path)).map((e) => `${e.at} ms ${e.range} ${Math.round(e.sent / 1024)} of ${Math.round(e.size / 1024)} KB`);
      return [s.playing === "true" && !s.src, `${JSON.stringify(s)} | ${films.join(" | ")}`];
    } },
  "the cover lifts and comes back with a phone's menu open": { path: "/", touch: true, chromium: true,
    async look({ page, context }) {
      await wait(4500); await page.getByRole("button", { name: "Expand menu" }).tap(); await wait(700);
      const cdp = await context.newCDPSession(page);
      const swipe = async (from, to) => { const step = (to - from) / 14; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: from }] }); for (let i = 1; i <= 14; i += 1) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200, y: from + step * i }] }); await wait(16); } await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
      const see = () => page.evaluate(() => `${document.documentElement.dataset.view}, menu ${document.querySelector(".site-header").dataset.menuOpen}, at ${Math.round(scrollY)}`);
      const before = await see(); await swipe(700, 200); await wait(2200); const lifted = await see();
      if (/menu false/.test(lifted)) { await page.getByRole("button", { name: "Expand menu" }).tap(); await wait(600); }
      const opened = await see(); await swipe(250, 700); await wait(2200); const back = await see();
      return [/^cover/.test(before) && /^content/.test(lifted) && /^cover/.test(back), `${before} → ${lifted} → ${opened} → ${back}`];
    } },
  "leaving the cover while the server is being changed": { path: "/", rate: 2500,
    async look({ page, net }) {
      for (let i = 0; i < 60; i += 1) { await wait(200); if ((await film(page)).t > 1) break; }
      net.faults.push({ match: COVER, on: "both", kind: "reset" }); net.limit(20);
      await page.evaluate(() => { const v = document.querySelector("video.hero-video"); window.loads = 0; const set = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src"); Object.defineProperty(v, "src", { get() { return set.get.call(this); }, set(x) { window.loads += 1; set.set.call(this, x); } }); });
      await wait(9000); await page.evaluate(() => { location.hash = "#about"; }); await wait(3000);
      net.faults.length = 0; net.limit(4000); await wait(6000);
      const s = await page.evaluate(() => { const v = document.querySelector("video.hero-video"); return { view: document.documentElement.dataset.view, paused: v?.paused, loads: window.loads, fallback: window.rgCover.fallback }; });
      return [s.view === "content" && s.paused !== false, JSON.stringify(s)];
    } },
};
let bad = 0;
for (const [name, plan] of Object.entries(cases)) {
  if (only && !only.some((o) => name.includes(o))) continue;
  if (plan.chromium && !chromium) continue;
  const net = await serve({ dist, main: port, backup: port + 1 });
  if (plan.rate) net.limit(plan.rate);
  if (plan.faults) net.faults.push(...plan.faults.map((f) => ({ ...f })));
  const context = await browser.newContext(plan.touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } });
  await context.route(/stats\.renjun\.one|renjun-stats/, (r) => r.abort());
  if (plan.init) await context.addInitScript(plan.init);
  const page = await context.newPage();
  page.on("pageerror", (e) => { if (!/due to access control checks\.$|^Context is stopped$/.test(e.message)) console.log(`   page error: ${String(e).slice(0, 160)}`); });
  await page.goto(`http://127.0.0.1:${port}${plan.path}`, { waitUntil: "commit" });
  const [fine, text] = await plan.look({ page, net, context }).catch((e) => [false, String(e).slice(0, 300)]);
  if (!fine) bad += 1;
  console.log(`${fine ? "✓" : "✗"} ${name}: ${text}`);
  await context.close(); void net.close(); port += 2;
}
console.log(`${engine} ${dist}: ${bad} in trouble`);
await browser.close(); process.exit(0);
