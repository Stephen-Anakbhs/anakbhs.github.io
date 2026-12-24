// What came up while the line was down: an app's own browser that plays films only over the whole screen, a tab put to sleep.
//   node round13.mjs <dist> [engine] [--only a,b] [--port N] [--shots dir]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const shots = option("shots", "");
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 4990));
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

// An app's own browser on an iPhone (allowsInlineMediaPlayback off, as it is unless the app asks for it): a film can only be
// played over the whole screen, so play() is refused, or after a touch takes the screen.
const FILLS = (decoder) => {
  HTMLVideoElement.prototype.webkitSupportsPresentationMode = (mode) => mode !== "inline";
  window.plays = [];
  HTMLMediaElement.prototype.play = function () { window.plays.push(`${this.className}${window.touched ? " after a touch" : ""}`); return Promise.reject(new DOMException("Fullscreen restriction", "NotAllowedError")); };
  for (const type of ["touchend", "click", "pointerdown"]) addEventListener(type, () => { window.touched = true; }, true);
  if (!decoder) { delete window.VideoDecoder; window.VideoDecoder = undefined; }
};
for (const decoder of [true, false]) await test(`films-that-would-fill-the-screen-${decoder ? "drawn-by-hand" : "nothing-to-draw-them"}`, async (page, ok) => {
  await page.addInitScript(FILLS, decoder);
  await page.goto(`${base}/?scene=glacier`, { waitUntil: "commit" });
  for (let i = 0; i < 6; i += 1) { await page.touchscreen.tap(200, 300).catch(() => {}); await wait(page, 250); } // while it still loads
  await page.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(page, 3500);
  ok("nothing asked the browser to play", !(await page.evaluate(() => plays.length)), await page.evaluate(() => plays.join()));
  if (decoder && await page.evaluate(() => typeof VideoDecoder !== "undefined")) { const frames = await moving(page, ".hero-fallback"); ok("the cover's film moves, drawn by hand", frames > 4, frames); }
  else ok("the cover shows its picture", await page.evaluate(() => { const p = document.querySelector(".hero-photo"); return p.naturalWidth > 1000 && getComputedStyle(p).opacity === "1" && getComputedStyle(p).visibility === "visible"; }));
  await page.touchscreen.tap(200, 300); await wait(page, 1200); await page.touchscreen.tap(120, 420); await wait(page, 1200);
  ok("nor after touches on the cover", !(await page.evaluate(() => plays.length)), await page.evaluate(() => plays.join()));
  await page.evaluate(() => { location.hash = "#projects"; }); await wait(page, 4000);
  await page.touchscreen.tap(8, 500); await wait(page, 3500);
  const films = await page.evaluate(() => [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 80 && r.top < innerHeight - 80; }).map((e) => ({ playing: e.dataset.playing, poster: Number(getComputedStyle(e.querySelector(".transparent-video-poster")).opacity) })));
  if (decoder && await page.evaluate(() => typeof VideoDecoder !== "undefined")) ok("the project's film moves, drawn by hand", films.length > 0 && films.some((f) => f.playing === "true"), JSON.stringify(films));
  else ok("the project shows its picture", films.length > 0 && films.every((f) => f.playing === "false" && f.poster === 1), JSON.stringify(films));
  ok("nor after touches there", !(await page.evaluate(() => plays.length)), await page.evaluate(() => plays.join()));
  if (shots) await page.screenshot({ path: `${shots}/${engine}-fills-${decoder}.png` });
}, phone);

// A tab put to sleep by the browser (memory, battery) and woken again.
if (engine === "chromium") for (const [where, at] of [["cover", "/?scene=glacier"], ["projects", "/?scene=glacier#projects"]]) await test(`asleep-on-the-${where}`, async (page, ok, own) => {
  const cdp = await own.newCDPSession(page);
  await start(page, at); await wait(page, 2500);
  const film = () => page.evaluate((where) => { const v = where === "cover" ? document.querySelector(".hero-video") : [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 200 && r.top < innerHeight - 200; }).map((e) => e.querySelector("video"))[0]; return v ? { t: v.currentTime, paused: v.paused } : null; }, where);
  const one = await film(); await wait(page, 700); const two = await film(); ok("its film plays", one && two && one.t !== two.t, JSON.stringify([one, two]));
  for (const ms of [1500, 9000]) {
    await cdp.send("Page.setWebLifecycleState", { state: "frozen" }); await wait(page, ms); await cdp.send("Page.setWebLifecycleState", { state: "active" });
    await wait(page, 1500); const a = await film(); await wait(page, 700); const b = await film();
    ok(`and again after ${ms / 1000} s asleep`, a && b && a.t !== b.t && !b.paused, JSON.stringify([a, b]));
  }
  const now = await state(page); ok("nothing is locked", !now.dialogs && !now.locked && now.view === (where === "cover" ? "cover" : "content"), JSON.stringify(now));
  ok("the browser still plays the cover by itself", where !== "cover" || !(await page.evaluate(() => rgCover.fallback)), await page.evaluate(() => String(rgCover.fallback)));
});

// The page opened at a section, or brought to one from the cover, before its fonts are here: once they are, lines break elsewhere.
const LOOK = JSON.stringify({ look: "none", calm: 100, scenes: { glacier: { look: "sheets", calm: 100, clarity: 80, transparency: 70 } } });
const late = async (own, ms) => {
  await own.route(/\/site-config/, (route) => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: LOOK }));
  await own.route(/\.woff2?(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, ms)); await route.continue().catch(() => {}); });
};
const away = (page, id) => page.evaluate((id) => { const e = document.getElementById(id), end = scrollY + innerHeight >= document.documentElement.scrollHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tail")) || 0) - 2; const by = Math.round(e.getBoundingClientRect().top - (parseFloat(getComputedStyle(e).scrollMarginTop) || 0)); return { by, end, there: Math.abs(by) <= 2 || (end && by > 0), fonts: document.fonts.check("700 20px Raleway") && document.fonts.check("16px Inter"), y: Math.round(scrollY) }; }, id);
const sections = ["publications", "projects", "awards", "membership"];
for (const [kind, context] of [["phone", phone], ["desktop", {}]]) {
  await test(`fonts-late-at-a-section-${kind}`, async (page, ok, own) => {
    await late(own, 1300);
    for (const id of sections) {
      const one = await own.newPage(); await one.goto(`${base}/?scene=glacier#${id}`, { waitUntil: "commit" });
      await one.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(one, 500); const before = await away(one, id);
      await one.waitForFunction(() => document.fonts.check("16px Inter") && document.fonts.check("700 20px Raleway"), null, { timeout: 15_000 }).catch(() => {}); await wait(one, 600); const after = await away(one, id);
      ok(`#${id} is where the page opens, and still when the fonts are here`, before.there && after.there, JSON.stringify([before, after])); await one.close();
    }
  }, context);
  await test(`fonts-late-under-the-cover-${kind}`, async (page, ok, own) => {
    await late(own, 4200);
    await page.goto(`${base}/?scene=glacier`, { waitUntil: "commit" }); await page.waitForFunction(() => window.rgApp && document.querySelector(".nav-links a"), null, { timeout: 20_000 }); await wait(page, 700);
    await page.evaluate(() => [...document.querySelectorAll(".nav-links a")].find((a) => /Projects/.test(a.textContent)).click());
    await wait(page, 1900); const before = await away(page, "projects");
    await page.waitForFunction(() => document.fonts.check("16px Inter") && document.fonts.check("700 20px Raleway"), null, { timeout: 15_000 }).catch(() => {}); await wait(page, 600); const after = await away(page, "projects");
    ok("the cover lifts onto Projects, and the page stays there when the fonts are here", before.there && after.there, JSON.stringify([before, after]));
  }, context);
  for (const how of ["the wheel", "something else"]) await test(`moved-on-before-the-fonts-by-${how.replace(" ", "-")}-${kind}`, async (page, ok, own) => {
    await late(own, 2600);
    await page.goto(`${base}/?scene=glacier#projects`, { waitUntil: "commit" }); await page.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(page, 500);
    if (how === "the wheel") { await page.mouse.move(180, 420); await page.mouse.wheel(0, 700); } else await page.evaluate(() => window.scrollBy({ top: 700, behavior: "instant" }));
    await wait(page, 700); const before = await away(page, "projects");
    await page.waitForFunction(() => document.fonts.check("16px Inter") && document.fonts.check("700 20px Raleway"), null, { timeout: 15_000 }).catch(() => {}); await wait(page, 600); const after = await away(page, "projects");
    ok("the visitor is left where they went", before.by < -500 && after.by < -450, JSON.stringify([before, after]));
  }, context);
}

console.log(`${passed} right, ${failed} wrong`);
await browser.close(); process.exit(failed ? 1 : 0);
