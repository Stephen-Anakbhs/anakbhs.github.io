// Every section from its own address, keys held down, another section on the way, the viewer, the award photos, and films in the states they can stop in.
//   node round14.mjs <dist> [engine] [--only a,b] [--port N] [--shots dir]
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
  page.on("pageerror", (error) => { if (!/due to access control checks\.$|^Context is stopped$|^This page has its program already/.test(error.message)) errors.push(error.message.slice(0, 200)); });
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


// ---------- Every section, from its own address ----------
const SECTIONS = ["about", "news", "publications", "research", "projects", "experience", "education", "awards", "membership"];
const place = (page, id) => page.evaluate((id) => { const e = document.getElementById(id) ?? document.querySelector(`[name="${id}"]`); if (!e) return { by: null, y: Math.round(scrollY) }; const tail = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tail")) || 0; const end = scrollY + innerHeight >= document.documentElement.scrollHeight - tail - 2; const by = Math.round(e.getBoundingClientRect().top - (parseFloat(getComputedStyle(e).scrollMarginTop) || 0)); return { by, end, y: Math.round(scrollY), max: Math.round(document.documentElement.scrollHeight - innerHeight) }; }, id);
for (const [kind, context] of [["phone", phone], ["desktop", {}]]) await test(`every-section-from-its-address-${kind}`, async (page, ok, own) => {
  for (const id of SECTIONS) {
    const one = await own.newPage(); await one.goto(`${base}/?scene=glacier#${id}`, { waitUntil: "load" });
    await one.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(one, 1200); const a = await place(one, id); await wait(one, 2500); const b = await place(one, id);
    ok(`#${id}`, b.by !== null && a.y === b.y && (id === "about" ? b.y <= 2 : Math.abs(b.by) <= 2 || (b.end && b.by > 0)), JSON.stringify([a, b])); await one.close();
  }
}, context);

// ---------- Keys held down ----------
await test("key-held-while-the-cover-lifts", async (page, ok) => {
  await start(page); await page.mouse.move(640, 420);
  for (let i = 0; i < 70; i += 1) { await page.keyboard.down("PageDown"); await wait(page, 33); }
  const held = await state(page); ok("the page rests at its top while the key is held", held.view === "content" && held.y <= 2, JSON.stringify(held));
  await page.keyboard.up("PageDown"); await wait(page, 300); await page.keyboard.press("PageDown"); await wait(page, 900);
  const then = await state(page); ok("pressed again, the page goes on", then.y > 300, JSON.stringify(then));
  await page.keyboard.press("Home"); await wait(page, 900); ok("Home leads to the page's top, not to the cover", (await state(page)).view === "content" && (await state(page)).y <= 2);
  await page.keyboard.press("PageUp"); await wait(page, 1800); ok("PageUp from there brings the cover", (await state(page)).view === "cover");
});
await test("keys-while-the-cover-comes-back", async (page, ok) => {
  await start(page, "/?scene=glacier#about"); await page.mouse.move(640, 420);
  await page.evaluate(() => { window.ys = []; const look = () => { ys.push(Math.round(scrollY)); requestAnimationFrame(look); }; look(); });
  await page.keyboard.press("PageUp"); await wait(page, 120); await page.keyboard.press("PageDown"); await wait(page, 80); await page.keyboard.press("End"); await wait(page, 1800);
  const most = await page.evaluate(() => Math.max(...ys)); ok("nothing scrolls under the cover", most <= 2, most);
  ok("the cover is here", (await state(page)).view === "cover");
});

// ---------- Another section on the way, and back ----------
for (const [from, to] of [["Publications", "Projects"], ["Projects", "About"]]) await test(`another-section-while-it-lifts-${from}-${to}`, async (page, ok) => {
  await start(page); const before = await page.evaluate(() => history.length);
  await page.evaluate(async ([a, b]) => { const link = (name) => [...document.querySelectorAll(".nav-links a")].find((x) => x.textContent.trim() === name); link(a).click(); await new Promise((r) => setTimeout(r, 160)); link(b).click(); }, [from, to]);
  await wait(page, 2600); const now = await state(page);
  ok(`it lands on ${to}`, now.at === `/${to === "About" ? "#about" : "#projects"}` && now.view === "content" && now.marked === to && Math.abs(now.away) <= (to === "About" ? 200 : 2), JSON.stringify(now));
  const more = await page.evaluate(() => history.length) - before; ok("one step in the history", more === 1, more);
  await page.goBack(); await wait(page, 1800); ok("back leads to the cover", (await state(page)).view === "cover", JSON.stringify(await state(page)));
});
for (const quiet of [false, true]) await test(`back-while-the-page-is-on-its-way${quiet ? "-no-scrollend" : ""}`, async (page, ok) => {
  if (quiet) await page.addInitScript(() => { addEventListener("scrollend", (event) => event.stopImmediatePropagation(), true); document.addEventListener("scrollend", (event) => event.stopImmediatePropagation(), true); });
  await start(page, "/?scene=glacier#about");
  await nav(page, "Projects"); await wait(page, 110); await page.evaluate(() => history.back()); await wait(page, 2600);
  const now = await state(page);
  const shown = await page.evaluate(() => { let name = "About"; for (const [id, label] of [["publications", "Publications"], ["projects", "Projects"]]) { const e = document.getElementById(id); if (e && e.getBoundingClientRect().top <= innerHeight * 0.5) name = label; } return name; });
  ok("the navigation marks what is on the screen", now.marked === shown, JSON.stringify([now, shown]));
  await page.mouse.move(640, 420); await page.mouse.wheel(0, 900); await wait(page, 900); const later = await state(page);
  ok("and follows the visitor on", later.y > now.y + 300, JSON.stringify(later));
});

// ---------- The viewer ----------
await test("photos-changed-fast-in-the-viewer", async (page, ok) => {
  await start(page, "/?scene=glacier#awards"); await wait(page, 1500);
  await page.evaluate(() => { const card = [...document.querySelectorAll(".honor-card")].find((c) => c.querySelectorAll(".honor-dots button").length > 2) ?? document.querySelector(".honor-card"); card.scrollIntoView({ block: "center", behavior: "instant" }); card.querySelector(".honor-thumbnail").click(); });
  await page.waitForFunction(() => document.querySelector("dialog[open] .lightbox-dots button"), null, { timeout: 8000 }); await wait(page, 1500);
  await page.evaluate(() => { window.boxes = []; const sheet = document.querySelector("dialog[open] .lightbox-sheet") ?? document.querySelector("dialog[open]").firstElementChild; let last = performance.now(); const look = (now) => { const r = sheet.getBoundingClientRect(); boxes.push([Math.round(now - last), r.x, r.y, r.width, r.height]); last = now; requestAnimationFrame(look); }; requestAnimationFrame(look); });
  for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowRight", "ArrowRight"]) { await page.keyboard.press(key); await wait(page, 110); }
  await wait(page, 900);
  const jump = await page.evaluate(() => { let most = 0, across = 0; const all = window.boxes; for (let i = 1; i < all.length; i += 1) { const [ms, x, y, w, h] = all[i], [, a, b, c, d] = all[i - 1]; const by = Math.max(Math.abs(x - a), Math.abs(y - b), Math.abs(w - c), Math.abs(h - d)); if (ms < 40) most = Math.max(most, by); } for (const at of [1, 2, 3, 4]) { const v = all.map((b) => b[at]); across = Math.max(across, Math.max(...v) - Math.min(...v)); } return { most: Math.round(most), across: Math.round(across), frames: all.length }; });
  ok("its frame never jumps", jump.across < 5 || jump.most < jump.across * 0.34, JSON.stringify(jump));
  await page.keyboard.press("Escape"); await wait(page, 900); ok("it closes", !(await state(page)).dialogs);
});
await test("award-photos-go-on-changing", async (page, ok) => {
  await start(page, "/?scene=glacier#awards"); await wait(page, 1200);
  const at = () => page.evaluate(() => { const c = [...document.querySelectorAll(".honor-card")].find((c) => c.querySelectorAll(".honor-dots button").length > 2); c.scrollIntoView({ block: "center", behavior: "instant" }); return [...c.querySelectorAll(".honor-dots button")].findIndex((b) => b.getAttribute("aria-current") === "true"); });
  const changes = async (ms) => { const seen = new Set(); for (const from = Date.now(); Date.now() - from < ms;) { seen.add(await at()); await wait(page, 200); } return seen.size; };
  await page.mouse.move(5, 300); ok("they change by themselves", await changes(5200) > 1);
  const box = await page.evaluate(() => { const r = [...document.querySelectorAll(".honor-card")].find((c) => c.querySelectorAll(".honor-dots button").length > 2).querySelector(".honor-thumbnail").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(box.x, box.y); await wait(page, 200); ok("and stay under the pointer", await changes(5200) === 1);
  await page.mouse.click(box.x, box.y); await page.waitForFunction(() => document.querySelector("dialog[open]"), null, { timeout: 8000 }); await wait(page, 900);
  await page.mouse.click(8, 400); await wait(page, 1200); ok("the viewer is closed", !(await state(page)).dialogs);
  await page.mouse.move(5, 300); await wait(page, 200); ok("with the viewer closed and the pointer away they go on", await changes(9000) > 1);
  await page.evaluate(() => { const c = [...document.querySelectorAll(".honor-card")].find((c) => c.querySelectorAll(".honor-dots button").length > 2); c.querySelector(".honor-thumbnail").focus({ focusVisible: true }); });
  await page.keyboard.press("Tab"); await wait(page, 200); const inside = await page.evaluate(() => document.activeElement.closest(".honor-card") !== null && document.activeElement.matches(":focus-visible"));
  ok("with the keyboard on them they stay", !inside || await changes(5200) === 1, `inside ${inside}`);
});

// ---------- Films ----------
const decodes = async (page) => { await page.goto(`${base}/robots.txt`); return page.evaluate(() => typeof VideoDecoder !== "undefined"); }; // only in a page of a server
const cover = (page) => page.evaluate(() => { const v = document.querySelector(".hero-video"), c = document.querySelector(".hero-fallback"); return { t: v ? +v.currentTime.toFixed(2) : null, ready: v?.readyState, net: v?.networkState, src: v?.currentSrc.replace(/.*\//, "").replace(/\?.*/, ""), why: rgCover.fallback, hand: c ? { ready: c.dataset.mediaReady, time: c.dataset.time } : null }; });
const film = (page) => page.evaluate(() => { const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; if (!e) return null; const v = e.querySelector("video"); return { playing: e.dataset.playing, t: +v.currentTime.toFixed(2), ready: v.readyState, net: v.networkState, src: v.currentSrc.replace(/.*\//, "").replace(/\?.*/, ""), canvas: Boolean(e.querySelector("canvas")) }; });
const comes = async (page, look, good, ms) => { const from = Date.now(); let now; do { now = await look(page).catch(() => null); if (now && good(now)) return [Date.now() - from, now]; await wait(page, 60); } while (Date.now() - from < ms); return [Infinity, now]; };
const toProjects = async (page) => { await page.evaluate(() => { document.querySelector(".transparent-video").scrollIntoView({ block: "center", behavior: "instant" }); }); };

// Some browsers fetch nothing ahead (saving data, little memory) or no more than a film's beginning (a mobile line).
for (const much of ["none", "metadata"]) await test(`nothing-fetched-ahead-${much}`, async (page, ok) => {
  await page.addInitScript((much) => {
    const { set } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "preload"), put = Element.prototype.setAttribute;
    Object.defineProperty(HTMLMediaElement.prototype, "preload", { configurable: true, get() { return much; }, set() { set.call(this, much); } });
    Element.prototype.setAttribute = function (name, value) { return put.call(this, name, this instanceof HTMLMediaElement && name === "preload" ? much : value); };
  }, much);
  await page.goto(`${base}/?scene=glacier`, { waitUntil: "commit" });
  const [ms, now] = await comes(page, cover, (c) => c.t > 0.3, 12_000); ok("the cover's film plays", ms < 8000 && !now.why, `${ms} ms ${JSON.stringify(now)}`);
  await page.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(page, 1500); await page.evaluate(() => { location.hash = "#projects"; }); await wait(page, 1500); await toProjects(page);
  const [at, then] = await comes(page, film, (f) => f.playing === "true", 14_000); ok("the project's film plays", at < 9000, `${at} ms ${JSON.stringify(then)}`);
});

// The browser stops playing in the middle (an iPhone begins to save power): the frames are drawn by hand from there.
const visible = () => { const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; const c = e.querySelector("canvas"), p = e.querySelector(".transparent-video-poster"); const s = document.createElement("canvas"); s.width = 64; s.height = 36; const g = s.getContext("2d", { willReadFrequently: true }); if (c) { try { g.drawImage(c, 0, 0, 64, 36); } catch {} } const d = g.getImageData(0, 0, 64, 36).data; let sum = 0; for (let i = 3; i < d.length; i += 4) sum += d[i]; return { canvas: Math.round(sum / 64 / 36), poster: Number(getComputedStyle(p).opacity), playing: e.dataset.playing }; };
await test("refused-in-the-middle-of-a-project-film", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, options) { return get.call(this, kind, /webgl/.test(kind) && this.classList.contains("transparent-video-canvas") ? { ...options, preserveDrawingBuffer: true } : options); }; });
  await start(page, "/?scene=glacier#projects"); await toProjects(page);
  const [ms, now] = await comes(page, film, (f) => f.t > 6, 25_000); ok("it plays", ms < Infinity, `${ms} ms ${JSON.stringify(now)}`);
  const before = await page.evaluate(visible);
  await page.evaluate(`(() => { window.look = ${visible}; window.seen = []; const go = () => { seen.push([Math.round(performance.now()), look()]); setTimeout(go, 40); }; go(); HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); }; const e = [...document.querySelectorAll(".transparent-video")].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight - 100; })[0]; e.querySelector("video").pause(); })()`);
  await wait(page, 5000);
  const { seen, empty } = await page.evaluate(() => { const start = seen[0][0]; const empty = seen.filter(([, s]) => s.canvas < 4 && s.poster < 0.5); return { seen: seen.filter((_, i) => i % 12 === 0).map(([at, s]) => `${at - start}:${s.canvas}/${s.poster}`).join(" "), empty: empty.length ? `${empty.length} looks, from ${empty[0][0] - start} to ${empty[empty.length - 1][0] - start} ms` : "" }; });
  ok("something is to be seen all the time", !empty, `before ${JSON.stringify(before)}; ${empty}; ${seen}`);
  const frames = await moving(page, ".transparent-video-canvas"); ok("it goes on, drawn by hand", frames > 4, frames);
});

// A film that is damaged wherever it comes from, in a browser that cannot draw it by hand: a touch does not have it fetched again.
await test("a-damaged-film-is-not-asked-for-at-every-touch", async (page, ok) => {
  await page.addInitScript(() => { delete window.VideoDecoder; window.VideoDecoder = undefined; });
  net.faults.push({ match: /bus-film/, kind: "wrong all" }); await start(page, "/?scene=glacier#about"); // it may come before anybody is near
  await page.evaluate(() => { location.hash = "#projects"; }); await wait(page, 1500); await toProjects(page);
  await wait(page, 26_000); const count = () => net.log.filter((e) => /bus-film-card\.mp4/.test(e.path)).length;
  const before = count(); ok("the picture stands for it", (await film(page)).playing === "false", JSON.stringify(await film(page)));
  for (let i = 0; i < 6; i += 1) { await page.mouse.click(12, 400); await wait(page, 700); }
  const more = count() - before; ok("six clicks ask for nothing", more === 0, `${before} before, ${more} more`);
});

// The line is slower than the film and the frames are drawn by hand.
for (const rate of [60, 150]) await test(`drawn-by-hand-at-${rate}-KB-a-second`, async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(() => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); }; });
  await page.goto(`${base}/?scene=glacier`, { waitUntil: "load" }); await wait(page, 300);
  // the program is here: from now on the line is slow, and the film is fetched anew
  net.limit(rate); await page.reload({ waitUntil: "commit" });
  const [ms, now] = await comes(page, cover, (c) => Number(c.hand?.time) > 0, 60_000); net.limit(0);
  ok("it moves in time", ms < (rate < 100 ? 50_000 : 14_000), `${ms} ms ${JSON.stringify(now)}`);
});

// Back on the cover, its picture is the film's first frame until the first one is drawn by hand: the film begins there, too.
await test("back-to-the-cover-drawn-by-hand", async (page, ok) => {
  if (!await decodes(page)) { ok("no decoder here", true); return; }
  await page.addInitScript(() => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); }; });
  await start(page); await comes(page, cover, (c) => Number(c.hand?.time) > 5, 20_000);
  await page.evaluate(() => { window.first = []; let live = false; document.addEventListener("hero-media-frame", () => { const c = document.querySelector(".hero-fallback"); if (c && !live) { live = true; first.push(Number(c.dataset.time)); } }); document.addEventListener("rg-view-change", () => { live = document.documentElement.dataset.view !== "cover"; }); });
  await wheel(page, 200); await wait(page, 2500); ok("the page is here", (await state(page)).view === "content"); await page.keyboard.press("PageUp"); await wait(page, 3000);
  const first = await page.evaluate(() => window.first); ok("the film begins where its picture is", first.length > 1 && first[first.length - 1] < 0.2, JSON.stringify(first));
});

// The cover is lifted at the very moment its film changes to the version for slow lines: the sheet shows what the screen did.
await test("lifted-while-the-film-changes", async (page, ok) => {
  await page.addInitScript(() => {
    window.drawn = [];
    for (const kind of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) for (const name of ["texImage2D", "texSubImage2D"]) {
      const was = kind?.prototype[name]; if (!was) continue;
      kind.prototype[name] = function (...all) { const source = all[all.length - 1]; if (window.lifting && this.canvas?.closest?.(".cover-sheet") && source instanceof Element) drawn.push([source.className, source instanceof HTMLVideoElement ? +source.currentTime.toFixed(2) : null, source instanceof HTMLVideoElement ? source.readyState : null, source instanceof HTMLVideoElement ? source.seeking : null]); return was.apply(this, all); };
    }
  });
  await start(page); await comes(page, cover, (c) => c.t > 2, 12_000);
  const before = await cover(page);
  // The change, as film.ts makes it, held at its worst moment: the new source is here, but still on its way to its place.
  const what = await page.evaluate(async () => {
    const hero = document.getElementById("home"), video = hero.querySelector(".hero-video"), still = document.createElement("canvas");
    still.className = "hero-still"; still.width = video.videoWidth; still.height = video.videoHeight; still.getContext("2d").drawImage(video, 0, 0); video.after(still); window.lifting = true;
    return { seeking: video.seeking, ready: video.readyState };
  });
  await page.keyboard.press("PageDown"); await wait(page, 220); const drawn = await page.evaluate(() => { window.lifting = false; return window.drawn; });
  const kinds = [...new Set(drawn.map(([name]) => name))]; ok("the sheet shows the still that is on the screen", kinds.length > 0 && kinds.every((k) => /hero-still/.test(k)), JSON.stringify([before, what, kinds, drawn.length]));
});

// The site has been updated since the page was opened, and its tab is in the background: nothing is decoded there.
await test("updated-while-in-the-background", async (page, ok) => {
  await page.addInitScript(() => { HTMLImageElement.prototype.decode = function () { return new Promise(() => {}); }; });
  net.faults.push({ match: /\/media\/.*\.(avif|webp|jpg|png)$/, kind: "updated" });
  const from = net.log.length; await page.goto(`${base}/?scene=glacier#about`, { waitUntil: "commit" }); await page.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(page, 16_000);
  const asked = {}; for (const e of net.log.slice(from)) if (PICTURES.test(e.path.replace(/\?.*/, ""))) { const name = e.path.replace(/\?.*/, "").replace(/^\/[0-9a-f]{10}/, ""); asked[name] = (asked[name] ?? 0) + 1; }
  const worst = Object.entries(asked).sort((a, b) => b[1] - a[1]).slice(0, 3); ok("no picture is asked for again and again", worst[0][1] <= 4, JSON.stringify(worst));
  const seen = await near(page); ok("they are all shown", seen.here === seen.all && seen.all > 2, JSON.stringify(seen));
});

// No graphics to be had for a while (a driver starting anew).
await test("graphics-not-to-be-had-at-first", async (page, ok) => {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; window.none = true; HTMLCanvasElement.prototype.getContext = function (kind, options) { return window.none && /webgl/.test(kind) && this.classList.contains("transparent-video-canvas") ? null : get.call(this, kind, options); }; });
  await start(page, "/?scene=glacier#projects"); await toProjects(page); await wait(page, 5000);
  ok("the picture stands for the film", (await film(page)).playing === "false"); await page.evaluate(() => { window.none = false; });
  const [ms, now] = await comes(page, film, (f) => f.playing === "true", 20_000); ok("the film comes once there are some", ms < 15_000, `${ms} ms ${JSON.stringify(now)}`);
});

// A window that is moved to a monitor with fewer pixels to the inch keeps the pictures it has.
if (engine === "chromium") await test("moved-to-a-coarser-screen", async (page, ok, own) => {
  const cdp = await own.newCDPSession(page);
  const density = async (scale) => { await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: scale, mobile: false }); await page.evaluate(() => { dispatchEvent(new Event("resize")); }); };
  await density(2); await start(page, "/?scene=glacier#about"); await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 120)); } scrollTo({ top: 0, behavior: "instant" }); }); await wait(page, 4000);
  const before = net.log.length; await density(1); await wait(page, 4000);
  const more = net.log.slice(before).filter((e) => PICTURES.test(e.path.replace(/\?.*/, ""))).map((e) => e.path); ok("nothing is fetched again", !more.length, more.slice(0, 4).join(" "));
});

console.log(`${passed} right, ${failed} wrong`);
await browser.close(); await net.close(); process.exit(failed ? 1 : 0);
