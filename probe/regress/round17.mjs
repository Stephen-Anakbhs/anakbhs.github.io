// Back and Forward before the router has told of the place that is left; the focus of a visitor who has moved on; films whose graphics go; films drawn by hand on a slow device.
//   node round17.mjs <dist> [engine] [--only a,b] [--port N] [--shots dir]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const shots = option("shots", "");
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 4970));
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



/** The page's own clock for its frames, slowed on request: a turn of the page then takes seconds, and there is time to press something. */
const slowly = () => { const raf = window.requestAnimationFrame.bind(window); window.pace = 1; let from = 0; window.requestAnimationFrame = (call) => raf((t) => { if (window.pace === 1) { from = t; call(t); } else call(from + (t - from) * window.pace); }); };
const ghost = (page) => page.waitForFunction(() => document.getElementById("home").dataset.cover === "ghost", null, { timeout: 8000, polling: "raf" });
const settled = (page) => page.waitForFunction(() => !document.getElementById("home").dataset.cover, null, { timeout: 15_000, polling: 50 });
const length = (page) => page.evaluate(() => history.length);

const decodes = async (page) => { await page.goto(`${base}/robots.txt`); return page.evaluate(() => typeof VideoDecoder !== "undefined"); }; // only in a page of a server
const cover = (page) => page.evaluate(() => { const v = document.querySelector(".hero-video"), c = document.querySelector(".hero-fallback"); return { t: v ? +v.currentTime.toFixed(2) : null, ready: v?.readyState, net: v?.networkState, src: v?.currentSrc.replace(/.*\//, "").replace(/\?.*/, ""), why: rgCover.fallback, hand: c ? { ready: c.dataset.mediaReady, time: c.dataset.time } : null }; });
const film = (page) => page.evaluate(() => { const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; if (!e) return null; const v = e.querySelector("video"); return { playing: e.dataset.playing, t: +v.currentTime.toFixed(2), ready: v.readyState, net: v.networkState, src: v.currentSrc.replace(/.*\//, "").replace(/\?.*/, ""), canvas: Boolean(e.querySelector("canvas")) }; });
const comes = async (page, look, good, ms) => { const from = Date.now(); let now; do { now = await look(page).catch(() => null); if (now && good(now)) return [Date.now() - from, now]; await wait(page, 60); } while (Date.now() - from < ms); return [Infinity, now]; };
const refusing = () => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); }; };

/** React hears of nothing that may wait until `lag` ms later: a page with its hands full. */
const late = () => { window.lag = 0; window.setImmediate = (call) => setTimeout(call, window.lag); };
const lag = (page, ms) => page.evaluate((ms) => { window.lag = ms; }, ms);
const landed = (page, at) => page.waitForFunction((at) => location.hash === at && !document.getElementById("home").dataset.cover, at, { timeout: 15_000, polling: "raf" });

// ---------- Back and Forward before the router knows ----------
for (const open of [false, true]) await test(`back-right-after-landing${open ? "-with-a-paper-open" : ""}`, async (page, ok) => {
  await page.addInitScript(late); await start(page); await nav(page, "Publications"); await ghost(page); await lag(page, 2500); await landed(page, "#publications"); await wait(page, 120);
  if (open) { await page.locator(".publication-thumbnail").first().click(); await page.waitForFunction(() => document.querySelector("dialog[open]"), null, { timeout: 5000 }); await wait(page, 200); }
  await page.evaluate(() => history.back()); await wait(page, 1900); const now = await state(page);
  ok("the cover is back before the router has said a word", now.view === "cover" && now.at.startsWith("/") && !now.at.includes("#") && !now.dialogs && !now.locked, JSON.stringify(now));
  await lag(page, 0); await wait(page, 2600); const then = await state(page); ok("and stays", then.view === "cover" && !then.at.includes("#") && then.marked === "Home" && !then.cover, JSON.stringify(then));
  await nav(page, "Projects"); await wait(page, 2200); const on = await state(page); ok("and everything goes on as ever", on.at === "/#projects" && on.view === "content" && Math.abs(on.away) <= 3 && on.marked === "Projects", JSON.stringify(on));
});
await test("back-right-after-the-cover-came-down", async (page, ok) => {
  await page.addInitScript(late); await start(page, "/?scene=glacier#publications"); await nav(page, "Home"); await page.waitForFunction(() => document.documentElement.dataset.view === "cover"); await lag(page, 2500);
  await page.waitForFunction(() => location.hash === "", null, { timeout: 8000, polling: "raf" }); await wait(page, 120); await page.evaluate(() => history.back()); await wait(page, 1900);
  const now = await state(page); ok("the page is back at its section", now.view === "content" && now.at.endsWith("#publications") && Math.abs(now.away) <= 3, JSON.stringify(now));
  await lag(page, 0); await wait(page, 2600); const then = await state(page); ok("and stays", then.view === "content" && Math.abs(then.away) <= 3 && then.marked === "Publications", JSON.stringify(then));
});
await test("back-right-after-a-link-in-the-page", async (page, ok) => {
  await page.addInitScript(late); await start(page, "/?scene=glacier#about"); await lag(page, 1500);
  await nav(page, "Projects"); await wait(page, 110); await page.evaluate(() => history.back()); await wait(page, 900); await lag(page, 0); await wait(page, 2600);
  const now = await state(page); ok("at About, and that is what is marked", now.at.endsWith("#about") && Math.abs(now.away) <= 3 && now.marked === "About", JSON.stringify(now));
});
await test("a-photo-open-and-back-without-news", async (page, ok) => {
  await page.addInitScript(late); await start(page, "/?scene=glacier#awards"); await lag(page, 2500); await page.evaluate(() => history.pushState(null, "", "/#awards"));
  await page.locator(".honor-thumbnail").first().click(); await page.waitForFunction(() => document.querySelector("dialog[open]"), null, { timeout: 5000 }); await wait(page, 700);
  await page.evaluate(() => history.back()); await wait(page, 900); const now = await state(page); ok("the photo is closed, the page where it was", !now.dialogs && !now.locked && now.view === "content", JSON.stringify(now));
});

// ---------- A visitor who has moved on keeps the focus ----------
for (const [name, frames] of [["at-once", 0], ["a-frame-later", 1], ["two-frames-later", 2]]) await test(`focus-elsewhere-${name}`, async (page, ok) => {
  await start(page, "/?scene=glacier#publications"); await page.locator(".publication-thumbnail").first().click(); await page.waitForFunction(() => document.querySelector("dialog[open]"), null, { timeout: 8000 }); await wait(page, 1200);
  await page.evaluate((frames) => { window.took = []; document.addEventListener("focusin", (e) => window.took.push(e.target.textContent.trim().slice(0, 14) || e.target.className)); const go = (n) => { if (n) requestAnimationFrame(() => go(n - 1)); else document.querySelectorAll(".nav-links a")[2].focus({ preventScroll: true }); }; document.querySelector("dialog[open]").addEventListener("close", () => go(frames), { once: true }); }, frames);
  await page.keyboard.press("Escape"); await wait(page, 1300); const now = await page.evaluate(() => ({ closed: !document.querySelector("dialog[open]"), on: document.activeElement.textContent.trim().slice(0, 14), took: window.took }));
  ok("it stays where the visitor went", now.closed && now.on === "Publications", JSON.stringify(now));
});

// ---------- Graphics that go while nobody looks ----------
const canvases = (page) => page.evaluate(() => document.querySelectorAll(".transparent-video canvas").length);
const onFilm = async (page) => { await start(page, "/?scene=glacier#projects"); return (await comes(page, film, (f) => f.playing === "true" && f.t > 0.8, 25_000))[0]; };
await test("graphics-gone-before-anybody-tells", async (page, ok) => {
  const ms = await onFilm(page); ok("a film plays", ms < Infinity, `${ms} ms`); if (ms === Infinity) return;
  await page.evaluate(async () => {
    let hidden = false; Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    const flip = (value) => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); }; flip(true); await new Promise((r) => setTimeout(r, 400));
    const real = HTMLCanvasElement.prototype.getContext; window.giveBack = () => { HTMLCanvasElement.prototype.getContext = real; };
    for (const c of document.querySelectorAll(".transparent-video canvas")) real.call(c, "webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /^webgl/.test(kind) && this.closest(".transparent-video") ? null : real.call(this, kind, ...more); };
    flip(false);
  });
  await wait(page, 900); const gone = await film(page); ok("the picture stands for the film", gone.playing === "false" || gone.canvas, JSON.stringify(gone));
  await page.evaluate(() => window.giveBack()); const [back, now] = await comes(page, film, (f) => f.playing === "true" && f.canvas, 16_000); ok("which comes back by itself", back < Infinity, `${back} ms ${JSON.stringify(now)}`);
});
await test("nothing-to-draw-on-for-a-film-that-is-over", async (page, ok) => {
  await page.addInitScript(() => { delete window.VideoDecoder; window.VideoDecoder = undefined; });
  const ms = await onFilm(page); ok("a film plays", ms < Infinity, `${ms} ms`); if (ms === Infinity) return;
  await page.evaluate(async () => {
    HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); };
    for (const c of document.querySelectorAll(".transparent-video canvas")) c.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
    await new Promise((r) => setTimeout(r, 300)); for (const v of document.querySelectorAll(".transparent-video video")) v.pause();
  });
  await wait(page, 1500); const refused = await film(page); await wait(page, 3500); ok("the picture stands for it, and no canvas is made for nothing", refused.playing === "false" && await canvases(page) === 0, `${JSON.stringify(refused)} ${await canvases(page)} canvases`);
});

// ---------- An iPad that throws a page it has just loaded to its top ----------
await test("thrown-to-the-top-while-loading", async (page, ok) => {
  change = (html) => html.replaceAll("@supports (-webkit-touch-callout:none)", "@media all").replaceAll("@supports not (-webkit-touch-callout:none)", "@media not all");
  await page.goto(`${base}/?scene=glacier#membership`); await page.waitForFunction(() => window.rgApp && document.getElementById("membership") && scrollY > 200, null, { timeout: 20_000 }); await wait(page, 900);
  const past = () => { const root = document.documentElement; return Math.round(scrollY - (root.scrollHeight - innerHeight - (parseFloat(getComputedStyle(root).getPropertyValue("--tail")) || 0))); };
  await page.evaluate((past) => { const p = new Function(`return (${past})()`); window.seen = []; const look = () => { window.seen.push(p()); requestAnimationFrame(look); }; scrollTo({ top: 0, behavior: "instant" }); requestAnimationFrame(() => requestAnimationFrame(look)); }, String(past));
  await wait(page, 2200); const seen = await page.evaluate(() => window.seen); ok("it goes back to its end, not past it", Math.max(...seen) <= 2 && Math.abs(seen.at(-1)) <= 2, `most ${Math.max(...seen)}, last ${seen.at(-1)}, ${seen.length} frames`);
  await page.evaluate(() => { document.getElementById("news").style.paddingBottom = "90px"; }); await wait(page, 900);
  const now = await page.evaluate(past); ok("and keeps to it when what lies above grows", Math.abs(now) <= 2, now);
}, { viewport: { width: 834, height: 1194 }, hasTouch: true });

// ---------- Drawn by hand on a slow device ----------
/** Frames come in fits and starts: nothing for `hold` ms in every `each`. */
const fitful = ([hold, each]) => { const Real = window.Worker; window.Worker = class extends Real { set onmessage(call) { const waiting = []; let timer = 0; const flush = () => { timer = 0; for (const e of waiting.splice(0)) call.call(this, e); }; super.onmessage = call && ((e) => { const at = performance.now() % each; if (at < hold) { waiting.push(e); timer ||= setTimeout(flush, hold - at); } else { if (waiting.length) flush(); call.call(this, e); } }); } get onmessage() { return super.onmessage; } }; };
await test("moving-figures-come-while-a-film-is-drawn-by-hand", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  net.limit(1400); // the film takes the line first, and has run dry before the figures have their turn
  await page.addInitScript(refusing); await page.addInitScript(fitful, [1000, 4000]); await start(page, "/?scene=glacier#projects");
  const [ms] = await comes(page, film, (f) => f.playing === "true", 25_000); ok("a film is drawn by hand", ms < Infinity, `${ms} ms`);
  const figures = () => page.evaluate(() => { const all = [...document.querySelectorAll("main img[data-file]")].filter((i) => /pub-(brick-but-agile-anim|high-order-tog|lagrange-rotation|shape-transformation)/.test(i.dataset.file)).filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > -innerHeight * 1.4 && r.top < innerHeight * 2.4; }); return { of: all.length, here: all.filter((i) => i.dataset.arrived !== undefined && i.dataset.file.includes(".thumb.")).length, files: all.map((i) => i.dataset.file.replace(/.*\//, "")) }; });
  const [after, now] = await comes(page, figures, (f) => f.of > 0 && f.here === f.of, 45_000); ok("the moving figures near by come all the same", after < Infinity, `${after} ms ${JSON.stringify(now)}`); net.limit(0);
});
if (argv.includes("--long")) await test("short-waits-far-apart-are-forgiven", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(refusing); await page.addInitScript(fitful, [1150, 23_000]); await start(page); await comes(page, cover, (c) => Number(c.hand?.time) > 0.5, 20_000);
  await wait(page, 175_000); const asked = net.log.filter((e) => /hero-background-light/.test(e.path)).length, slow = await page.evaluate(() => Boolean(window.rgSlowLine)); ok("the film stays as it is", !asked && !slow, `light version asked for ${asked} times, called slow: ${slow}`);
});

console.log(`${passed} right, ${failed} wrong`);
await browser.close(); await net.close(); process.exit(0);
