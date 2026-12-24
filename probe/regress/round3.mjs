// The weak spots of the films and the cover (second round, report B): node round3.mjs <dist> [engine] [--only a,b]
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const args = process.argv.slice(2), only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const [dist, engine = "chromium"] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--only");
const COVER = /hero-background/, FILM = /\.mp4$/, content = "/?scene=stone#about";
const chromium = engine === "chromium";
const browser = await playwright[engine].launch({ headless: true, args: chromium ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [] });
let port = 14600 + (process.argv.includes("firefox") ? 100 : process.argv.includes("webkit") ? 150 : 0);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const refusePlay = () => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("no", "NotAllowedError")); }; };
/** The cover's film every 100 ms for `ms`. */
const follow = async (page, ms) => {
  const rows = []; const from = Date.now();
  while (Date.now() - from < ms) { rows.push(await page.evaluate(() => { const v = document.querySelector("video.hero-video"), c = document.querySelector("canvas.hero-fallback"); return { at: performance.now(), t: v ? v.currentTime : c ? Number(c.dataset.frame ?? 0) / 30 : -1, ready: v?.readyState, src: (v?.currentSrc ?? "").replace(/.*:(\d+)\/.*hero-background-(\w+).*/, "$1 $2"), fallback: window.rgCover?.fallback, frame: Number(c?.dataset.frame ?? 0) }; }).catch(() => null)); await wait(100); }
  return rows.filter(Boolean);
};
const stops = (rows) => {
  const first = rows.findIndex((r, i) => i && r.t > 0 && r.t > rows[i - 1].t && rows[i - 1].t >= 0);
  if (first < 0) return { moves: 0, count: 0, longest: 0 };
  let count = 0, longest = 0, since = rows[first].at, t = rows[first].t;
  for (const r of rows.slice(first)) { if (Math.abs(r.t - t) > 0.001) { const gap = r.at - since; if (gap > 350) { count += 1; longest = Math.max(longest, gap); } since = r.at; t = r.t; } }
  const gap = rows.at(-1).at - since; if (gap > 350) { count += 1; longest = Math.max(longest, gap); }
  return { moves: Math.round(rows[first].at), count, longest: Math.round(longest) };
};
const say = (s) => `moves at ${s.moves} ms, ${s.count} stops, longest ${s.longest} ms`;

const cases = {
  "film cut in the middle, slow line": { path: "/", rate: 1500, faults: [{ match: COVER, on: "main", kind: "cut", after: 4_500_000 }],
    async look({ page }) { const rows = await follow(page, 24000), s = stops(rows); return [s.moves > 0 && s.count <= 1, `${say(s)}, sources ${[...new Set(rows.map((r) => r.src))].join(" | ")}`]; } },
  "film ends short here, as if it were whole": { path: "/", faults: [{ match: COVER, on: "main", kind: "short" }],
    async look({ page }) { const rows = await follow(page, 40000), s = stops(rows); return [s.moves > 0 && s.longest < 7000, `${say(s)}, at the end ${rows.at(-1).t.toFixed(1)} s, fallback ${rows.at(-1).fallback}, sources ${[...new Set(rows.map((r) => r.src))].join(" | ")}`]; } },
  "drawn by hand on a line of 60 KB a second": { path: "/", rate: 60, init: refusePlay,
    async look({ page, net }) { const rows = await follow(page, 60000), s = stops(rows); return [rows.at(-1).frame > 60, `${say(s)}, ${rows.at(-1).frame} frames in 60 s, film asked for ${net.log.filter((e) => COVER.test(e.path)).length} times`]; } },
  "drawn by hand on a line of 400 KB a second": { path: "/", rate: 400, init: refusePlay,
    async look({ page, net }) { const rows = await follow(page, 30000), s = stops(rows); return [rows.at(-1).frame > 500 && net.log.some((e) => /light/.test(e.path)), `${say(s)}, ${rows.at(-1).frame} frames in 30 s, light version asked for: ${net.log.some((e) => /light/.test(e.path))}`]; } },
  "the film's first frame comes late": { path: "/", faults: [{ match: COVER, on: "main", kind: "hang" }], delay: 4000,
    init: () => { window.lenses = 0; const make = HTMLElement.prototype.appendChild; HTMLElement.prototype.appendChild = function (n) { if (n instanceof HTMLCanvasElement && this === document.body) window.lenses += 1; return make.call(this, n); }; },
    async look({ page }) { await wait(9000); const s = await page.evaluate(() => ({ made: window.lenses, lenses: window.__liquidGLRenderer__?.lenses?.length, canvases: document.querySelectorAll("body > canvas").length, film: document.querySelector("video.hero-video")?.currentTime })); return [s.lenses === 1 && s.canvases <= 1, JSON.stringify(s)]; } },
  "page frozen for a while with the cover on it": { path: "/", chromium: true,
    async look({ page, context }) { await wait(5000); const cdp = await context.newCDPSession(page); const said = []; for (let i = 0; i < 3; i += 1) { await cdp.send("Page.setWebLifecycleState", { state: "frozen" }); await wait(6500); await cdp.send("Page.setWebLifecycleState", { state: "active" }); await wait(1500); said.push(await page.evaluate(() => `${window.rgCover.fallback} t ${document.querySelector("video.hero-video")?.currentTime.toFixed(1)}`)); } return [!said.some((s) => /progress|cannot|denied/.test(s)), said.join(" · ")]; } },
  "tab hidden, its clock slowed to a crawl, then back": { path: "/",
    init: () => { const real = Document.prototype; let hidden = false; Object.defineProperty(real, "hidden", { get: () => hidden, configurable: true }); Object.defineProperty(real, "visibilityState", { get: () => (hidden ? "hidden" : "visible"), configurable: true });
      const set = window.setInterval.bind(window), jobs = []; window.setInterval = (f, ms, ...rest) => { const id = set(() => { if (!hidden) f(...rest); }, ms); jobs.push(f); return id; };
      window.hide = () => { hidden = true; document.dispatchEvent(new Event("visibilitychange")); }; window.back = () => { hidden = false; document.dispatchEvent(new Event("visibilitychange")); jobs.forEach((f) => { try { f(); } catch { /* cleared */ } }); }; },
    async look({ page }) { await wait(5000); const said = []; for (let i = 0; i < 3; i += 1) { await page.evaluate(() => window.hide()); await wait(6000); await page.evaluate(() => window.back()); await wait(1500); said.push(await page.evaluate(() => `${window.rgCover.fallback} t ${document.querySelector("video.hero-video")?.currentTime.toFixed(1)}`)); } return [!said.some((s) => /progress|cannot|denied/.test(s)), said.join(" · ")]; } },
  "mouse button let go where the page cannot hear it": { path: "/",
    async look({ page }) { await wait(4000); await page.mouse.move(640, 700); await page.mouse.down(); await page.mouse.move(640, 640, { steps: 4 }); const held = await page.evaluate(() => document.getElementById("home").dataset.coverGrab !== undefined);
      await page.evaluate(() => { const eat = (e) => { e.stopImmediatePropagation(); }; window.addEventListener("pointerup", eat, { capture: true, once: true }); }); await page.mouse.up(); await wait(300); await page.mouse.move(600, 500, { steps: 3 }); await wait(1500);
      const s = await page.evaluate(() => { const h = document.getElementById("home"); return `grab ${h.dataset.coverGrab !== undefined}, cover ${h.dataset.cover ?? "at rest"}, view ${document.documentElement.dataset.view}`; }); return [held && /grab false, cover at rest/.test(s), `held ${held}, then ${s}`]; } },
  "finger lifted without a word": { path: "/", chromium: true, touch: true,
    async look({ page, context }) { await wait(4000); const cdp = await context.newCDPSession(page); const touch = (type, y, id = 1) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 200, y, id }] });
      await page.evaluate(() => { window.eat = true; window.addEventListener("touchend", (e) => { if (window.eat) e.stopImmediatePropagation(); }, { capture: true }); });
      await touch("touchStart", 700); for (let y = 690; y > 640; y -= 10) { await touch("touchMove", y); await wait(30); } await touch("touchEnd"); await wait(600);
      const stuck = await page.evaluate(() => document.getElementById("home").dataset.cover ?? "at rest"); await page.evaluate(() => { window.eat = false; });
      await touch("touchStart", 600, 2); await wait(80); await touch("touchEnd"); await wait(1500);
      const s = await page.evaluate(() => `cover ${document.getElementById("home").dataset.cover ?? "at rest"}, view ${document.documentElement.dataset.view}`); return [/cover at rest, view cover/.test(s), `left ${stuck}, after the next touch ${s}`]; } },
  "a file no browser can play": { path: "/", faults: [{ match: COVER, on: "both", kind: "wrong all" }],
    async look({ page, net }) { await wait(26000); const s = await page.evaluate(() => `fallback ${window.rgCover.fallback}, mode ${document.querySelector(".hero-fallback-layer")?.dataset.mode}, poster ${document.querySelector(".hero-photo").naturalWidth}`); const asked = net.log.filter((e) => COVER.test(e.path)).length; const before = asked; await wait(8000); const after = net.log.filter((e) => COVER.test(e.path)).length; return [/cannot-play/.test(s) && after - before < 3, `${s}, asked ${asked} times, ${after - before} more in 8 s`]; } },
  "no film from either server for twelve seconds": { path: "/", passing: [COVER, 12],
    async look({ page }) { const rows = await follow(page, 34000), s = stops(rows); return [s.moves > 0 && !rows.at(-1).fallback, `${say(s)}, fallback ${rows.at(-1).fallback}`]; } },
  "the film's drawing surface is taken away for good": { path: "/#projects",
    init: () => { window.draws = []; const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const gl = get.call(this, kind, ...rest); if (gl && this.className === "transparent-video-canvas" && !this.seen) { this.seen = true; const n = window.draws.push({ gl, count: 0, host: this.closest(".transparent-video") }) - 1; const draw = gl.drawArrays; gl.drawArrays = function (...a) { window.draws[n].count += 1; return draw.apply(this, a); }; } return gl; }; },
    async look({ page }) { await wait(9000); const before = await page.evaluate(() => window.draws.map((d) => d.count)); await page.evaluate(() => { const last = window.draws.at(-1); window.robbed = last.host; last.gl.getExtension("WEBGL_lose_context").loseContext(); }); await wait(1000); const lost = await page.evaluate(() => window.robbed.dataset.playing); await wait(6000); const after = await page.evaluate(() => window.draws.map((d) => d.count)); const [playing, same] = await page.evaluate(() => [window.robbed.dataset.playing, window.draws.at(-1).host === window.robbed]); return [before.at(-1) > 20 && after.length === before.length + 1 && same && after.at(-1) > 20 && playing === "true", `draws ${before} -> ${after}, playing ${lost} -> ${playing}`]; } },
  "a project film that runs dry and goes on": { path: "/#projects", rate: 3000,
    init: () => { window.painted = 0; const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const gl = get.call(this, kind, ...rest); if (gl && this.className === "transparent-video-canvas" && !this.seen) { this.seen = true; const draw = gl.drawArrays; gl.drawArrays = function (...a) { window.painted += 1; return draw.apply(this, a); }; } return gl; }; },
    async look({ page, net }) { let started = 0; for (let i = 0; i < 60 && !started; i += 1) { await wait(250); started = await page.evaluate(() => window.painted > 10 ? performance.now() : 0); } net.limit(15); let still = 0, last = -1; const rests = []; for (let i = 0; i < 80 && rests.length < 1; i += 1) { await wait(250); const n = await page.evaluate(() => window.painted); still = n === last ? still + 1 : 0; last = n; if (still > 5) rests.push(i); } net.limit(6000); await wait(6000); const a = await page.evaluate(() => [window.painted, document.querySelector(".transparent-video-source").currentTime]); await wait(2000); const b = await page.evaluate(() => [window.painted, document.querySelector(".transparent-video-source").currentTime]); return [b[0] - a[0] > 20 || rests.length === 0, `ran dry ${rests.length ? "yes" : "no"}; afterwards ${b[0] - a[0]} frames painted while the film went ${(b[1] - a[1]).toFixed(1)} s`]; } },
  "the pause of a rest is told after the film goes on again": { path: "/#projects",
    init: () => { window.painted = 0; const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const gl = get.call(this, kind, ...rest); if (gl && this.className === "transparent-video-canvas" && !this.seen) { this.seen = true; const draw = gl.drawArrays; gl.drawArrays = function (...a) { window.painted += 1; return draw.apply(this, a); }; } return gl; }; },
    async look({ page }) { for (let i = 0; i < 60; i += 1) { await wait(250); if (await page.evaluate(() => window.painted > 30)) break; } await page.evaluate(() => { const v = document.querySelector(".transparent-video-source"); v.pause(); v.play(); }); await wait(1500); const a = await page.evaluate(() => window.painted); await wait(1500); const b = await page.evaluate(() => window.painted); return [b - a > 15, `${b - a} frames painted in 1.5 s afterwards`]; } },
};
let bad = 0;
for (const [name, plan] of Object.entries(cases)) {
  if (only && !only.some((o) => name.includes(o))) continue;
  if (plan.chromium && !chromium) continue;
  const net = await serve({ dist, main: port, backup: port + 1 });
  if (plan.rate) net.limit(plan.rate);
  if (plan.faults) net.faults.push(...plan.faults.map((f) => ({ ...f })));
  if (plan.delay) setTimeout(() => { net.faults.length = 0; }, plan.delay);
  if (plan.passing) { const until = Date.now() + plan.passing[1] * 1000; net.faults.push({ match: { test: (p) => plan.passing[0].test(p) && Date.now() < until }, on: "both", kind: "reset" }); }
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
