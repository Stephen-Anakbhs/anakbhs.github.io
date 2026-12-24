// The navigation's glass with a heading behind it; a second press before the page has followed the first; Back on a busy page; a film drawn by hand a little too slowly.
//   node round18.mjs <dist> [engine] [--only a,b] [--port N] [--shots dir]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const shots = option("shots", "");
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 4960));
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

const sharp = createRequire(import.meta.url)("sharp");

// ---------- The glass over the marked section shows what is behind it ----------
/** How much the brightness changes from place to place inside the glass, beside its word. */
const texture = async (page) => {
  const at = await page.evaluate(() => { const lens = document.querySelector(".nav-lens").getBoundingClientRect(), text = document.createRange(); text.selectNodeContents(document.querySelector(".nav-links a[aria-current]")); const word = text.getBoundingClientRect(); return { x: lens.left + 10, y: lens.top + 9, width: Math.max(8, word.left - lens.left - 16), height: lens.height - 18 }; });
  const { data } = await sharp(await page.screenshot({ clip: at })).greyscale().raw().toBuffer({ resolveWithObject: true }); let sum = 0, squares = 0; for (const v of data) { sum += v; squares += v * v; }
  return Math.sqrt(Math.max(0, squares / data.length - (sum / data.length) ** 2));
};
for (const [width, scene] of [[744, "stone"], [1280, "marble"], [744, "labradorite"]]) await test(`glass-over-a-heading-${width}-${scene}`, async (page, ok) => {
  await start(page, `/?scene=${scene}&look=none#about`); await page.waitForFunction(() => window.__liquidGLRenderer__ || document.querySelector(".site-header canvas"), null, { timeout: 15_000 }).catch(() => {}); await wait(page, 2500);
  const put = async (away) => { await page.evaluate((away) => { const h = [...document.querySelectorAll(".section-heading :is(h1, h2)")].find((e) => /News/.test(e.textContent)), lens = document.querySelector(".nav-lens").getBoundingClientRect(), r = h.getBoundingClientRect(); scrollBy({ top: r.top + r.height / 2 - lens.top - lens.height / 2 - away, behavior: "instant" }); }, away); await wait(page, 900); return texture(page); };
  const beside = await put(110), behind = await put(0), past = await put(-90);
  ok("the wallpaper stays in the glass while a heading passes behind it", behind > Math.min(beside, past) * 0.6, `beside it ${beside.toFixed(1)}, behind the glass ${behind.toFixed(1)}, past it ${past.toFixed(1)}`);
}, { viewport: { width, height: 900 }, deviceScaleFactor: 1 });

// ---------- A second press before the page has followed the first ----------
for (const [gap, wait4] of [[60, 120], [60, 200], [120, 300], [200, 500]]) await test(`about-then-home-${gap}-${wait4}`, async (page, ok) => {
  await page.addInitScript(late); await start(page, "/?scene=glacier#projects"); await lag(page, wait4);
  await page.evaluate(async (gap) => { const link = (name) => [...document.querySelectorAll(".nav-links a")].find((a) => a.textContent.trim() === name); link("About").click(); await new Promise((r) => setTimeout(r, gap)); link("Home").click(); }, gap); await wait(page, 2600); const now = await state(page);
  ok("the cover comes and stays", now.view === "cover" && !now.at.includes("#"), JSON.stringify(now));
  await lag(page, 0); await wait(page, 2400); const then = await state(page); ok("for good", then.view === "cover" && !then.at.includes("#") && then.marked === "Home" && !then.cover, JSON.stringify(then));
});
await test("menu-and-back-right-after-landing", async (page, ok) => {
  const button = page.locator(".header-toggle button"), open = () => button.getAttribute("aria-expanded");
  await page.addInitScript(late); await start(page); await button.click(); await wait(page, 700); ok("the menu is open", await open() === "true");
  await nav(page, "Projects"); await ghost(page); await lag(page, 2500); await landed(page, "#projects"); await wait(page, 120); await page.evaluate(() => history.back()); await wait(page, 1500); await lag(page, 0); await wait(page, 2600);
  const now = await state(page); ok("back on the cover the menu is closed", now.view === "cover" && await open() === "false", `${JSON.stringify(now)} menu ${await open()}`);
}, phone);

// ---------- Back on a busy page ----------
const watched = () => { window.calls = []; const real = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (how) { if (this.id) window.calls.push(`${this.id} ${how?.behavior} ${Math.round(performance.now())}`); return real.call(this, how); }; };
await test("back-to-a-section-without-motion", async (page, ok) => {
  await page.addInitScript(late); await page.addInitScript(watched); await start(page, "/?scene=glacier#projects"); await nav(page, "Home"); await wait(page, 1500); await lag(page, 1500); await page.evaluate(() => { window.calls = []; });
  await page.evaluate(() => history.back()); await page.waitForFunction(() => document.documentElement.dataset.view === "content", null, { timeout: 5000, polling: "raf" }); await wait(page, 80);
  await page.evaluate(() => document.querySelector(".showcase-card, [aria-label^='Open project']").click()); await wait(page, 3600); const now = await state(page), calls = await page.evaluate(() => window.calls);
  ok("what the visitor has opened there stays open", now.dialogs === 1 && now.view === "content", `${JSON.stringify(now)} ${calls.join(", ")}`); ok("the page is taken there once", calls.length === 1, calls.join(", "));
}, { reducedMotion: "reduce" });
await test("back-to-a-section-on-a-busy-page", async (page, ok) => {
  await page.addInitScript(late); await page.addInitScript(watched); await start(page, "/?scene=glacier#projects"); await nav(page, "Home"); await wait(page, 2600); await lag(page, 2600); await page.evaluate(() => { window.calls = []; });
  await page.evaluate(() => history.back()); await page.waitForFunction(() => document.documentElement.dataset.view === "content" && !document.getElementById("home").dataset.cover, null, { timeout: 8000, polling: "raf" }); await wait(page, 700);
  await wheel(page, 500); await wait(page, 700); const before = await state(page); await lag(page, 0); await wait(page, 3600); const now = await state(page), calls = await page.evaluate(() => window.calls);
  ok("the page stays where the visitor has taken it", before.away < -300 && Math.abs(now.y - before.y) <= 2, `${JSON.stringify([before.y, now.y, now.away])} ${calls.join(", ")}`);
});
await test("a-link-of-the-text-and-back-at-once", async (page, ok) => {
  await page.addInitScript(late); await start(page, "/?scene=glacier#about"); const link = page.locator('main a[href="#projects"]').first(); await link.scrollIntoViewIfNeeded(); await wait(page, 400); await lag(page, 1500);
  await link.click(); await wait(page, 90); await page.evaluate(() => history.back()); await wait(page, 700); await lag(page, 0); await wait(page, 3000);
  const now = await state(page); ok("the page is where its address says", now.at.endsWith("#about") && Math.abs(now.away) <= 200 && now.marked === "About", JSON.stringify(now));
});

// ---------- Drawn by hand ----------
/** Frames come one by one, `ms` apart: a device that cannot quite keep up. */
const trickle = (ms) => { const Real = window.Worker; window.Worker = class extends Real { set onmessage(call) { const waiting = []; let timer = 0, last = 0; const give = () => { timer = 0; const e = waiting.shift(); if (e) { last = performance.now(); call.call(this, e); } if (waiting.length) timer = setTimeout(give, ms); }; super.onmessage = call && ((e) => { if (!e.data?.frame) { call.call(this, e); return; } waiting.push(e); timer ||= setTimeout(give, Math.max(0, ms - (performance.now() - last))); }); } get onmessage() { return super.onmessage; } }; };
// ---------- The wheel right after the page has been turned over ----------
const lifted = (page) => page.waitForFunction(() => document.documentElement.dataset.view === "content" && !document.getElementById("home").dataset.cover, null, { timeout: 8000, polling: "raf" });
/** So many turns of the wheel, one after the other without a pause: how far has the page come? */
const stream = async (page, times, delta, every) => { const from = await page.evaluate(() => scrollY); for (let i = 0; i < times; i += 1) { await page.mouse.wheel(0, delta); await wait(page, every); } await wait(page, 700); return Math.round((await page.evaluate(() => scrollY)) - from); };
for (const [name, go] of [
  ["Back", async (page) => { await page.evaluate(() => history.back()); }],
  ["a-link-to-Projects", async (page) => nav(page, "Projects")],
  ["a-link-to-About", async (page) => nav(page, "About")],
  ["Page-Down", async (page) => page.keyboard.press("PageDown")],
]) await test(`the-wheel-right-after-${name}`, async (page, ok) => {
  await start(page, "/?scene=glacier#projects"); await nav(page, "Home"); await wait(page, 2600); await page.mouse.move(640, 420);
  ok("on the cover", (await state(page)).view === "cover");
  await go(page); await lifted(page); await wait(page, 120);
  const far = await stream(page, 10, 60, 50); ok("it scrolls the page", far > 420, `${far} of 600 px`);
});
await test("the-wheel-that-lifts-the-cover-goes-no-further", async (page, ok) => {
  await start(page); await page.mouse.move(640, 420);
  await page.evaluate(() => { window.turned = []; addEventListener("wheel", (event) => window.turned.push(event.timeStamp), { passive: true, capture: true }); });
  await page.mouse.wheel(0, 120); let on = true;
  const trail = (async () => { for (let i = 0; on && i < 200; i += 1) { await page.mouse.wheel(0, 24); await wait(page, 30); } })();
  await lifted(page); await wait(page, 350); on = false; await trail; await wait(page, 100);
  const now = await state(page), pause = await page.evaluate(() => Math.round(Math.max(0, ...window.turned.slice(1).map((at, i) => at - window.turned[i]))));
  ok("the page rests at About", now.view === "content" && now.y <= 2 || pause > 300, JSON.stringify([now.at, now.y, `longest pause ${pause} ms`]));
  await wait(page, 500); const far = await stream(page, 6, 100, 60); ok("the next turn scrolls it", far > 450, `${far} of 600 px`);
});
await test("the-wheel-up-brings-the-cover-back", async (page, ok) => {
  await start(page, "/?scene=glacier#about"); await page.mouse.move(640, 420); await page.mouse.wheel(0, -120); await wait(page, 2600);
  ok("on the cover", (await state(page)).view === "cover", JSON.stringify(await state(page)));
  await page.mouse.wheel(0, 120); await wait(page, 2600); ok("and down again leaves it", (await state(page)).view === "content");
});

for (const ms of [60, 140]) await test(`a-decoder-a-little-too-slow-${ms}`, async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(refusing); await page.addInitScript(trickle, ms); const from = Date.now(); await start(page); const [at] = await comes(page, cover, (c) => Number(c.hand?.time) > 0.3, 20_000); ok("the film is drawn by hand", at < Infinity, `${at} ms`);
  const [light] = await comes(page, async () => net.log.filter((e) => /hero-background-light/.test(e.path)).length, (n) => n > 0, 25_000); ok("the light version takes over", light < Infinity, `${light} ms after`);
  const at1 = await cover(page); await wait(page, 2000); const at2 = await cover(page); ok("from where the film was, and goes on", Number(at2.hand?.time) > Number(at1.hand?.time) && Number(at2.hand?.time) > 0.5, JSON.stringify([at1.hand, at2.hand]));
});
await test("hidden-and-shown-in-one-go-by-hand", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(refusing); await start(page); const [at] = await comes(page, cover, (c) => c.hand?.ready === "true" && Number(c.hand?.time) > 0.5, 20_000); ok("the film is drawn by hand", at < Infinity, `${at} ms`);
  const seen = await page.evaluate(async () => { const canvas = document.querySelector("canvas.hero-fallback"), seen = []; const watch = new MutationObserver(() => seen.push(canvas.dataset.mediaReady)); watch.observe(canvas, { attributes: true, attributeFilter: ["data-media-ready"] });
    for (let i = 0; i < 6; i += 1) { let hidden = true; Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); hidden = false; document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; await new Promise((r) => setTimeout(r, 220)); }
    watch.disconnect(); return { seen, same: canvas.isConnected }; });
  ok("the poster does not flash over it", !seen.seen.includes("false"), JSON.stringify(seen));
});

console.log(`${passed} right, ${failed} wrong`);
await browser.close(); await net.close(); process.exit(0);
