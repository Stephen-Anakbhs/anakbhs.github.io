// Films whose graphics are taken away, films drawn by hand, pictures in a window that changes its size for a moment.
//   node round15.mjs <dist> [engine] [--only a,b] [--port N] [--shots dir]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const shots = option("shots", "");
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 4980));
const dist = resolve(argv[0]), engine = argv[1] ?? "chromium";
let change = (html) => html;
const net = await serve({ dist, main: port, backup: port + 1, page: (html) => change(html) });
const base = `http://127.0.0.1:${port}`;
const args = engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", "--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [];
const browser = await playwright[engine].launch({ args });
let failed = 0, passed = 0;
async function test(name, run, context = {}) {
  if (only.length && !only.includes(name)) return;
  net.faults.length = 0; change = (html) => html;
  const own = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...context }), page = await own.newPage();
  await own.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
  const errors = [], notes = [];
  page.on("pageerror", (error) => { if (!/due to access control checks\.$|^Context is stopped$/.test(error.message)) errors.push(error.message.slice(0, 200)); });
  const ok = (what, good, detail = "") => { notes.push(`${good ? "ok" : "NOT"} ${what}${detail !== "" ? ` (${detail})` : ""}`); if (good) passed += 1; else failed += 1; };
  try { await run(page, ok, own, errors); } catch (error) { failed += 1; notes.push(`NOT finished: ${String(error).slice(0, 300)}`); }
  if (errors.length) { failed += 1; notes.push(`NOT without errors: ${errors.slice(0, 3).join(" | ")}`); }
  console.log(`${notes.some((n) => n.startsWith("NOT")) ? "✗" : "✓"} ${name}\n    ${notes.join("\n    ")}`);
  await own.close();
}
const wait = (page, ms) => page.waitForTimeout(ms);
const near = (page) => page.evaluate(() => { const all = [...document.querySelectorAll(".site-backdrop img[data-file], .about-portrait img[data-file], .publication-section img[data-file]")].filter((i) => !i.closest("[hidden]") && i.getBoundingClientRect().top < innerHeight * 2); return { here: all.filter((i) => i.dataset.arrived !== undefined).length, all: all.length }; });
const until = async (page, ms) => { const from = Date.now(); let now; do { now = await near(page); if (now.all && now.here === now.all) return { s: (Date.now() - from) / 1000, ...now }; await wait(page, 100); } while (Date.now() - from < ms); return { s: Infinity, ...now }; };
/** Whether what is shown is, to the byte, a file of this build: the picture itself or its AVIF. */
const sums = new Map();
const sum = (path) => { if (!sums.has(path)) sums.set(path, existsSync(join(dist, path)) ? createHash("sha256").update(readFileSync(join(dist, path))).digest("hex") : ""); return sums.get(path); };
const genuine = async (page, selector) => {
  const shown = await page.evaluate(async (selector) => Promise.all([...document.querySelectorAll(selector)].filter((i) => i.dataset.arrived !== undefined).map(async (i) => {
    const bytes = await (await fetch(i.src)).arrayBuffer();
    return { file: i.dataset.file, size: bytes.byteLength, sum: [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("") };
  })), selector);
  return shown.map((one) => ({ ...one, right: [one.file, one.file.replace(/\.[^.]+$/, ".avif")].some((path) => sum(path) === one.sum) }));
};
const PICTURES = /\.(webp|avif|jpg|png)$/;

const state = (page) => page.evaluate(() => {
  const section = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
  return { view: document.documentElement.dataset.view, at: location.pathname + location.hash, y: Math.round(scrollY), dialogs: document.querySelectorAll("dialog[open]").length, locked: document.documentElement.classList.contains("glass-dialog-open"),
    away: section ? Math.round(section.getBoundingClientRect().top - (parseFloat(getComputedStyle(section).scrollMarginTop) || 0)) : null, marked: [...document.querySelectorAll('.site-header a[aria-current], .site-header a.active')].map((a) => a.textContent.trim()).join(","), cover: document.getElementById("home")?.dataset.cover ?? "", grab: document.getElementById("home")?.hasAttribute("data-cover-grab") };
});
const start = async (page, at = "/?scene=glacier") => { await page.goto(base + at); await page.waitForFunction(() => window.rgApp && document.querySelector(".nav-links a"), null, { timeout: 20_000 }); await wait(page, 2500); };
const nav = (page, name) => page.locator(".nav-links a", { hasText: name }).first().click();
const wheel = async (page, delta) => { await page.mouse.move(640, 420); await page.mouse.wheel(0, delta); };


const swipe = async (page, from, to) => {
  const cdp = await page.context().newCDPSession(page), x = 200, n = 14;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: from }] });
  for (let i = 1; i <= n; i += 1) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: from + (to - from) * i / n }] }); await wait(page, 12); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const phone = engine === "chromium" ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 390, height: 844 }, hasTouch: true };
/** The canvas's picture, as one number per look: does it change? */
const moving = async (page, selector, ms = 1500) => page.evaluate(async ([selector, ms]) => {
  const canvas = [...document.querySelectorAll(selector)].find((c) => { const r = c.getBoundingClientRect(); return r.width > 40 && r.bottom > 0 && r.top < innerHeight; });
  if (!canvas) return "no canvas";
  const small = document.createElement("canvas"); small.width = 64; small.height = 36; const g = small.getContext("2d", { willReadFrequently: true });
  const look = () => new Promise((done) => requestAnimationFrame(() => { g.clearRect(0, 0, 64, 36); try { canvas.repaint?.(); g.drawImage(canvas, 0, 0, 64, 36); } catch (e) { done(String(e)); return; } done([...g.getImageData(0, 0, 64, 36).data].join()); }));
  const seen = new Set(); for (const until = performance.now() + ms; performance.now() < until;) { seen.add(await look()); await new Promise((r) => setTimeout(r, 90)); }
  return seen.size;
}, [selector, ms]);


const decodes = async (page) => { await page.goto(`${base}/robots.txt`); return page.evaluate(() => typeof VideoDecoder !== "undefined"); }; // only in a page of a server
const cover = (page) => page.evaluate(() => { const v = document.querySelector(".hero-video"), c = document.querySelector(".hero-fallback"); return { t: v ? +v.currentTime.toFixed(2) : null, ready: v?.readyState, net: v?.networkState, src: v?.currentSrc.replace(/.*\//, "").replace(/\?.*/, ""), why: rgCover.fallback, hand: c ? { ready: c.dataset.mediaReady, time: c.dataset.time } : null }; });
const film = (page) => page.evaluate(() => { const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; if (!e) return null; const v = e.querySelector("video"); return { playing: e.dataset.playing, t: +v.currentTime.toFixed(2), ready: v.readyState, net: v.networkState, src: v.currentSrc.replace(/.*\//, "").replace(/\?.*/, ""), canvas: Boolean(e.querySelector("canvas")) }; });
const comes = async (page, look, good, ms) => { const from = Date.now(); let now; do { now = await look(page).catch(() => null); if (now && good(now)) return [Date.now() - from, now]; await wait(page, 60); } while (Date.now() - from < ms); return [Infinity, now]; };
const toProjects = async (page) => { await page.evaluate(() => { document.querySelector(".transparent-video").scrollIntoView({ block: "center", behavior: "instant" }); }); };

// ---------- Films whose graphics are taken away ----------
// The graphics driver starts anew while a film plays, and for a while no page gets a context.
const lose = `(() => { const get = HTMLCanvasElement.prototype.getContext; window.none = false; window.gls = []; window.asked = [];
  HTMLCanvasElement.prototype.getContext = function (kind, options) { const film = /webgl/.test(kind) && this.classList.contains("transparent-video-canvas"); if (film) window.asked.push(Math.round(performance.now())); if (film && window.none) return null; const gl = get.call(this, kind, options); if (film && gl) window.gls.push(gl); return gl; }; })()`;
const refusing = () => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); }; };
const rested = (page) => page.evaluate(() => { const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; return { paused: e.querySelector("video").paused, canvases: e.querySelectorAll("canvas").length, playing: e.dataset.playing, poster: Number(getComputedStyle(e.querySelector(".transparent-video-poster")).opacity) }; });
for (const how of ["by-the-browser", "by-hand"]) for (const [away, name] of [[4500, "4-seconds"], [11_000, "11-seconds"], [Infinity, "for-good"]]) await test(`graphics-taken-away-${name}-${how}`, async (page, ok) => {
  if (how === "by-hand" && !await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(lose); if (how === "by-hand") await page.addInitScript(refusing);
  await start(page, "/?scene=glacier#projects"); await toProjects(page);
  const [ms] = await comes(page, film, (f) => f.playing === "true", 25_000); ok("it plays", ms < Infinity, `${ms} ms`); await wait(page, 800);
  await page.evaluate(() => { window.none = true; for (const gl of window.gls) gl.getExtension("WEBGL_lose_context")?.loseContext(); }); await wait(page, 900);
  const now = await rested(page); ok("the picture stands for it", now.playing === "false" && now.poster > 0.9, JSON.stringify(now));
  if (away === Infinity) {
    await wait(page, 4000); const then = await rested(page); ok("the film rests meanwhile", then.paused, JSON.stringify(then));
    await wait(page, 60_000); const asked = await page.evaluate(() => window.asked.length); const films = await page.evaluate(() => document.querySelectorAll(".showcase-card .transparent-video").length); ok("nothing asks without end", asked <= 7 * films, `${asked} for ${films} films`); return;
  }
  await wait(page, away - 900); await page.evaluate(() => { window.none = false; });
  const [again, last] = await comes(page, film, (f) => f.playing === "true", 20_000); ok("it comes back by itself", again < 14_000, `${again} ms after there were some ${JSON.stringify(last)}`);
  const frames = await moving(page, ".transparent-video-canvas"); ok("and moves", frames > 4, frames);
});

// The browser stops playing half way and has nothing to draw the frames by hand with: the picture, and nothing over it.
await test("refused-half-way-without-a-decoder", async (page, ok) => {
  await page.addInitScript(() => { delete window.VideoDecoder; window.VideoDecoder = undefined; });
  await start(page, "/?scene=glacier#projects"); await toProjects(page);
  const [ms] = await comes(page, film, (f) => f.t > 3 && f.playing === "true", 25_000); ok("it plays", ms < Infinity, `${ms} ms`);
  await page.evaluate(() => { window.true = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); }; const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; e.querySelector("video").pause(); });
  await wait(page, 2500); const now = await rested(page); ok("the picture stands for it, alone", now.playing === "false" && now.poster > 0.9 && now.canvases === 0, JSON.stringify(now));
  await page.evaluate(() => { HTMLMediaElement.prototype.play = window.true; }); await page.mouse.click(12, 400);
  const [again, last] = await comes(page, film, (f) => f.playing === "true", 8000); ok("a touch brings it back", again < 5000, `${again} ms ${JSON.stringify(last)}`);
});

// ---------- Drawn by hand ----------
// The first server does not have it, the second one's line breaks half way: the first one is asked next, not the second again.
await test("by-hand-the-servers-take-turns", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(refusing); const FILM = /hero-background/;
  net.faults.push({ match: FILM, on: "main", kind: "status", status: 503, times: 1 }, { match: FILM, on: "backup", kind: "cut", after: 1_200_000, times: 6 });
  const from = net.log.length; await page.goto(`${base}/?scene=glacier`, { waitUntil: "commit" }); await comes(page, cover, (c) => Number(c.hand?.time) > 4, 30_000);
  const asked = net.log.slice(from).filter((e) => FILM.test(e.path)), turns = asked.filter((e, i) => !i || e.server !== asked[i - 1].server).map((e) => e.server);
  const breaks = asked.filter((e) => e.server === "backup" && e.fault === "cut").length, last = await cover(page);
  ok("it plays", Number(last.hand?.time) > 4, JSON.stringify(last)); ok("and the first one is asked again", turns.length >= 3 && turns[turns.length - 1] === "main", `${turns.join(" → ")}; ${breaks} cut`);
});

// A phone's shutter drawn and let go, a call that is over at once: the film's canvas is never there before its first picture.
await test("hidden-and-shown-again-at-once", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(refusing); await start(page); await comes(page, cover, (c) => c.hand?.ready === "true", 20_000);
  const { black, times } = await page.evaluate(async () => {
    let hidden = false; Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); const black = []; let times = 0;
    const look = () => { const c = document.querySelector(".hero-fallback"); if (c && c.dataset.mediaReady === "true" && !c.dataset.frame) black.push(Math.round(performance.now())); };
    const watch = new MutationObserver(look); watch.observe(document.querySelector(".hero-fallback-layer").parentNode, { childList: true, subtree: true, attributes: true });
    let on = true; const frames = () => { look(); if (on) requestAnimationFrame(frames); }; frames();
    for (const gap of [0, 0, 1, 2, 4, 8, 12, 16, 24, 32, 50, 0, 1, 3, 6]) for (const by of ["visibilitychange", "click"]) {
      const flip = (value) => { hidden = value; if (by === "click") { const e = document.createElement("i"); document.body.append(e); e.addEventListener("click", () => document.dispatchEvent(new Event("visibilitychange"))); e.click(); e.remove(); } else document.dispatchEvent(new Event("visibilitychange")); };
      flip(true); if (gap) await new Promise((r) => setTimeout(r, gap)); else await Promise.resolve(); flip(false); times += 1; await new Promise((r) => setTimeout(r, 260));
    }
    on = false; watch.disconnect(); return { black: black.length, times };
  });
  ok("no black canvas over the picture", !black, `${black} looks in ${times} times`); const [ms, now] = await comes(page, cover, (c) => c.hand?.ready === "true" && Number(c.hand.time) > 0.5, 10_000); ok("the film goes on", ms < 8000, `${ms} ms ${JSON.stringify(now)}`);
});

// ---------- Pictures ----------
// The window made larger for a moment only: the larger pictures not yet begun are not fetched.
await test("larger-for-a-moment", async (page, ok, own) => {
  await page.setViewportSize({ width: 700, height: 800 }); await start(page, "/?scene=glacier#publications"); await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 120)); } document.getElementById("publications").scrollIntoView({ behavior: "instant" }); }); await wait(page, 4000);
  const seen = () => page.evaluate(() => [...document.querySelectorAll("#publications img[data-file]")].map((i) => [i.dataset.file.replace(/.*\//, ""), i.dataset.arrived !== undefined, i.complete && i.naturalWidth > 0]));
  const before = await seen(); for (const width of [1500, 700, 1500, 700]) { await page.setViewportSize({ width, height: 800 }); await wait(page, 620); }
  await wait(page, 3000); const after = await seen(); ok("every picture is still there", after.length === before.length && after.every(([, here, drawn]) => here && drawn), JSON.stringify(after.filter(([, here, drawn]) => !here || !drawn)));
  await page.setViewportSize({ width: 1500, height: 800 }); await wait(page, 4000); const large = await seen(); ok("and sharp enough in a large window", large.every(([, here, drawn]) => here && drawn), JSON.stringify(large.map(([f]) => f).slice(0, 4)));
});

console.log(`${passed} right, ${failed} wrong`);
await browser.close(); await net.close(); process.exit(failed ? 1 : 0);
