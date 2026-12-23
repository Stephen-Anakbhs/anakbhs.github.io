// Uses the site at random, the way an impatient person does, and looks after every bout whether it still is as it should be:
// nothing locked, nothing left hidden, address and page agree, every picture there, every film moving, the links and cards
// still work, and it looks like a page that has just been opened there.
//   node monkey.mjs <base address> [engine] [--seed 1] [--rounds 8] [--steps 14] [--size desktop|phone|mixed] [--mode gpu|soft] [--shots dir]
//     [--touch yes]  a computer with a touch screen: every press is a finger or the mouse, by chance
//     [--slow 6]     a processor so many times slower          [--line 1500]  a line of so many kbit/s, 150 ms away
//     [--fps 30]     a page that is drawn so many times a second at most ("free": as often as the computer can)
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const playwright = require("playwright"), sharp = require("sharp");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const seed = Number(option("seed", 1)), rounds = Number(option("rounds", 8)), steps = Number(option("steps", 14));
const size = option("size", "desktop"), mode = option("mode", "gpu"), shots = option("shots", "output/probe/monkey");
const touch = option("touch", "") !== "", slow = Number(option("slow", 0)), line = Number(option("line", 0)), fps = option("fps", "");
const [base = "http://127.0.0.1:4396", engine = "chromium"] = argv;
const patience = (slow ? 1 + slow / 3 : 1) * (line ? 1.6 : 1); // how much longer everything may take
mkdirSync(shots, { recursive: true });

let s = seed * 2654435761 >>> 0;
const rnd = () => { s = s + 0x6D2B79F5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (list) => list[Math.floor(rnd() * list.length)];
const phone = size === "phone";

const args = engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9",
  ...(fps === "free" ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : []),
  ...(mode === "gpu" ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : ["--disable-gpu"])] : [];
const browser = await playwright[engine].launch({ args });
const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  ...(phone && engine === "chromium" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : touch ? { hasTouch: true } : {}) });
await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
// A page drawn less often than sixty times a second (a battery saver, an iPhone in Low Power Mode): every frame it asks for waits for its turn.
if (Number(fps)) await context.addInitScript((fps) => {
  const ask = window.requestAnimationFrame.bind(window), drop = window.cancelAnimationFrame.bind(window), waiting = new Map(); let id = 0, frame = 0, last = 0;
  const tick = (now) => { frame = 0; if (now - last < 1000 / fps - 3) { frame = ask(tick); return; } last = now; const due = [...waiting]; waiting.clear(); for (const [, work] of due) { try { work(now); } catch (error) { reportError(error); } } };
  window.requestAnimationFrame = (work) => { waiting.set(++id, work); frame ||= ask(tick); return id; };
  window.cancelAnimationFrame = (which) => { waiting.delete(which); if (!waiting.size && frame) { drop(frame); frame = 0; } };
}, Number(fps));
const page = await context.newPage();
let ours = false; // a page this test opens itself
context.on("page", (other) => { if (other !== page && !ours) void other.close().catch(() => {}); });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message.slice(0, 240)));
let going = 0; // when the page was last left; Safari then says of everything still on its way that access control forbade it
page.on("request", (request) => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) going = Date.now(); });
page.on("console", (message) => {
  if (message.type() !== "error" || /Failed to load resource|net::ERR|NS_ERROR|blocked|CORS|Cross-Origin/i.test(message.text())) return;
  const after = Date.now() - going; if (/due to access control checks/.test(message.text()) && after < 1500) return;
  errors.push(`console, ${after} ms after the page was gone to: ${message.text().slice(0, 240)}`);
});
const cdp = engine === "chromium" ? await context.newCDPSession(page) : null;
const wait = (ms) => page.waitForTimeout(ms);
const hinder = async (session) => {
  if (slow) await session.send("Emulation.setCPUThrottlingRate", { rate: slow });
  if (line) { await session.send("Network.enable"); await session.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: line * 125, uploadThroughput: line * 125 }); }
};
if (cdp) await hinder(cdp);
let density = 0; // of the screen the window has been moved to
const show = async (session, width, height) => { if (density) await session.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: density, mobile: false }); };
const log = [];
const from = Date.now();
const say = (what) => { log.push(`${((Date.now() - from) / 1000).toFixed(2)} ${what}`); };

/** A point on each of these that can be pressed as the page stands. */
const spots = (selector) => page.evaluate((selector) => [...document.querySelectorAll(selector)].map((element) => {
  const r = element.getBoundingClientRect();
  const left = Math.max(r.left, 2), right = Math.min(r.right, innerWidth - 2), top = Math.max(r.top, 2), bottom = Math.min(r.bottom, innerHeight - 2);
  if (right - left < 6 || bottom - top < 6) return null;
  const x = (left + right) / 2, y = (top + bottom) / 2, at = document.elementFromPoint(x, y);
  return at && (element.contains(at) || at.contains(element)) ? { x, y, left, right, top, bottom, name: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40) } : null;
}).filter(Boolean), selector).catch(() => []);
const press = async (x, y) => { if (phone && cdp || touch && rnd() < 0.5) { if (touch) say("  with a finger"); await page.touchscreen.tap(x, y); } else await page.mouse.click(x, y); };
const swipe = async (x, y, dx, dy, ms) => {
  const n = Math.max(2, Math.round(ms / 16));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= n; i += 1) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * i / n, y: y + dy * i / n }] }); await wait(12); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const inDialog = () => page.evaluate(() => Boolean(document.querySelector("dialog[open]"))).catch(() => false);
const pressOne = async (what, selector) => { const all = await spots(selector); if (!all.length) return false; const one = pick(all); say(`${what}: ${one.name} at ${Math.round(one.x)},${Math.round(one.y)}`); await press(one.x, one.y); return true; };
const openMenu = async () => { const [button] = await spots(".header-toggle button[aria-expanded='false']"); if (button) { say("menu"); await press(button.x, button.y); await wait(int(120, 500)); } };

const SIZES = [[1280, 800], [1440, 900], [1024, 768], [834, 1194], [700, 900], [641, 800], [640, 800], [390, 844], [844, 390], [360, 640], [1920, 1080], [1100, 500]];
const KEYS = ["PageDown", "PageUp", "ArrowDown", "ArrowUp", "End", "Home", "Space", "Tab", "Tab", "Shift+Tab", "Enter", "Escape", "ArrowLeft", "ArrowRight"];
const actions = [
  [18, "wheel", async () => {
    const n = int(1, 7), delta = pick([60, 120, 240, 600, 1200]) * pick([1, 1, -1]); say(`wheel ${delta} × ${n}`);
    if (cdp && (phone || touch && rnd() < 0.5)) { const h = page.viewportSize().height, up = delta > 0; if (touch) say("  with a finger"); await swipe(int(60, page.viewportSize().width - 60), up ? h * 0.75 : h * 0.3, int(-12, 12), (up ? -1 : 1) * int(40, h * 0.5), int(60, 420)); return; }
    await page.mouse.move(int(20, page.viewportSize().width - 20), int(120, page.viewportSize().height - 20));
    for (let i = 0; i < n; i += 1) { await page.mouse.wheel(0, delta); await wait(int(8, 60)); }
  }],
  [9, "section", async () => { if (await inDialog()) return; await openMenu(); await pressOne("nav", ".nav-links a"); }],
  [2, "name", async () => { await pressOne("brand", ".brand"); }],
  [11, "card", async () => { await pressOne("card", ".showcase-card, .publication-thumbnail, .honor-thumbnail, .about-portrait button"); }],
  [7, "escape", async () => { say("Escape"); await page.keyboard.press("Escape"); }],
  [6, "leave the dialog", async () => { if (!await inDialog()) return; if (rnd() < 0.5 && await pressOne("close", "dialog[open] .glass-close")) return; say("beside the sheet"); await press(4, page.viewportSize().height - 6); }],
  [6, "photos", async () => { if (!await inDialog()) return; if (rnd() < 0.5) { const key = pick(["ArrowRight", "ArrowLeft"]), n = int(1, 4); say(`${key} × ${n}`); for (let i = 0; i < n; i += 1) { await page.keyboard.press(key); await wait(int(0, 260)); } } else await pressOne("dot", "dialog[open] .lightbox-dots button"); }],
  [6, "background", async () => { const n = int(1, 3); for (let i = 0; i < n; i += 1) { if (!await pressOne("background", ".scene-toggle button")) break; await wait(int(0, 300)); } }],
  [4, "window", async () => { const [width, height] = phone ? pick([[390, 844], [844, 390], [360, 640], [390, 700]]) : pick(SIZES); say(`window ${width}×${height}`); if (density) { density = 0; await cdp.send("Emulation.clearDeviceMetricsOverride"); } await page.setViewportSize({ width, height }); }],
  [2, "screen", async () => { if (phone || !cdp) return; const { width, height } = page.viewportSize(); density = pick([1, 1.25, 1.5, 2]); say(`a screen of ${density} pixels to a point`); await show(cdp, width, height); }],
  [6, "history", async () => { const way = pick(["back", "back", "forward"]); say(way); await page.evaluate((way) => { if (way === "back" && !sessionStorage.monkeyLow) history.back(); else if (way === "forward") history.forward(); }, way); }],
  [4, "hover", async () => { if (phone) return; const all = await spots("main a, main button, .site-header a, .site-header button, .icon-control"); if (all.length) { const one = pick(all); say(`over ${one.name}`); await page.mouse.move(one.x, one.y, { steps: 3 }); } }],
  [9, "key", async () => { const key = pick(KEYS), n = int(1, 3); say(`${key} × ${n}`); for (let i = 0; i < n; i += 1) { await page.keyboard.press(key); await wait(int(0, 120)); } }],
  [3, "awards", async () => { await pressOne("awards", ".awards-toggle"); }],
  [3, "dots", async () => { await pressOne("photo", ".honor-dots button"); }],
  [4, "cover by hand", async () => {
    const { height } = page.viewportSize(); if ((await page.evaluate(() => document.documentElement.dataset.view)) !== "cover") return;
    const far = int(20, height * 0.8); say(`cover by hand, ${far}px`);
    if (cdp && (phone || touch && rnd() < 0.5)) { await swipe(300, height - 60, 0, -far, int(80, 500)); return; }
    await page.mouse.move(300, height - 40); await page.mouse.down(); for (let d = 0; d <= far; d += int(8, 40)) { await page.mouse.move(300, height - 40 - d); await wait(int(4, 20)); } await wait(int(0, 200)); await page.mouse.up();
  }],
  [2, "bar", async () => { const [bar] = await spots(".os-scrollbar-vertical .os-scrollbar-handle"); if (!bar) return; const y = int(60, page.viewportSize().height - 60); say(`bar to ${y}`); await page.mouse.move(bar.x, bar.y); await page.mouse.down(); await page.mouse.move(bar.x, y, { steps: 6 }); await page.mouse.up(); }],
  [3, "away", async () => { say("another tab for a moment"); await page.evaluate(async (ms) => { Object.defineProperty(document, "hidden", { get: () => true, configurable: true }); Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }); window.dispatchEvent(new Event("blur")); document.dispatchEvent(new Event("visibilitychange")); await new Promise((r) => setTimeout(r, ms)); delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); }, int(20, 900)); }],
  [3, "asleep", async () => { if (!cdp) return; const ms = int(300, 6000); say(`the tab is put to sleep for ${ms} ms`); await cdp.send("Page.setWebLifecycleState", { state: "frozen" }); await wait(ms); await cdp.send("Page.setWebLifecycleState", { state: "active" }); }],
  [2, "contrast", async () => { const what = pick([{ contrast: "more" }, { forcedColors: "active" }]); say(`for a while ${JSON.stringify(what)}`); await page.emulateMedia(what); await wait(int(100, 1500)); if (rnd() < 0.5) await page.mouse.wheel(0, pick([-300, 300])); await wait(int(50, 600)); await page.emulateMedia({ contrast: null, forcedColors: null }); }],
  [phone ? 6 : 1, "pinch", async () => {
    if (!cdp || !phone && !touch) return; const { width, height } = page.viewportSize(), x = int(60, width - 60), y = int(140, height - 80), by = pick([1.4, 2, 3]); say(`two fingers apart, ${by} times, at ${x},${y}`);
    await cdp.send("Input.synthesizePinchGesture", { x, y, scaleFactor: by, relativeSpeed: 800 }); await wait(int(50, 700));
    const doing = pick(["swipe", "press", "Escape", "turn", "none"]); say(`  then ${doing}`);
    if (doing === "swipe") await swipe(width / 2, height / 2, int(-120, 120), int(-220, 220), int(60, 300)); else if (doing === "press") { const all = await spots("main a:not([target]), main button, .icon-control, .nav-links a"); if (all.length) { const one = pick(all); say(`  ${one.name}`); await press(one.x, one.y); } } else if (doing === "Escape") await page.keyboard.press("Escape"); else if (doing === "turn") await page.setViewportSize({ width: height, height: width });
    await wait(int(50, 900)); const now = page.viewportSize(), scale = await page.evaluate(() => visualViewport.scale); if (scale > 1.01) await cdp.send("Input.synthesizePinchGesture", { x: Math.round(now.width / 2 / scale), y: Math.round(now.height / 2 / scale), scaleFactor: 0.9 / scale, relativeSpeed: 1200 }); await wait(200); say(`  back to ${await page.evaluate(() => visualViewport.scale)}`);
  }],
  [2, "offline", async () => { const ms = int(200, 2500); say(`no line for ${ms} ms`); await context.setOffline(true); await wait(ms); await context.setOffline(false); }],
  [1, "motion", async () => { const reducedMotion = pick(["reduce", "no-preference"]); say(`motion ${reducedMotion}`); await page.emulateMedia({ reducedMotion }); }],
  [2, "list", async () => { await pressOne("list", "a[href='/publications'], a[href='/publications/']"); }],
  [1, "again", async () => { say("reload"); await page.reload({ waitUntil: "commit" }).catch(() => {}); await wait(int(200, 2500)); }],
  [2, "marking", async () => { if (phone) return; const [text] = await spots("main p"); if (!text) return; say("marks some words"); await page.mouse.move(text.left + 6, text.y); await page.mouse.down(); await page.mouse.move(Math.min(text.right - 6, text.left + 220), text.y + 10, { steps: 5 }); await page.mouse.up(); }],
  [3, "anywhere", async () => { const { width, height } = page.viewportSize(), x = int(3, width - 3), y = int(3, height - 3); const out = await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest("a[target='_blank'], a[href^='mailto']")), [x, y]); if (out) return; say(`presses at ${x},${y}`); await press(x, y); }],
];
const total = actions.reduce((sum, [w]) => sum + w, 0);
const act = async () => { let at = rnd() * total; for (const [w, , run] of actions) { at -= w; if (at < 0) return run(); } };

const HIDE = `.hero, .typewriter-line, .transparent-video, .publication-thumbnail img, .honor-thumbnail img, .honor-label, .honor-dots, .icon-tooltip, .os-scrollbar, .awards-block, .site-header { visibility: hidden !important } .monkey-lens { opacity: 0 !important } *, *::before, *::after { caret-color: transparent !important }`;
const look = () => page.evaluate(async () => {
  const root = document.documentElement, bad = [], $ = (q) => [...document.querySelectorAll(q)];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ($("dialog[open]").length) bad.push("a dialog cannot be closed");
  if (root.classList.contains("glass-dialog-open")) bad.push("the page is still held as if a dialog were open");
  const gone = $("main *").filter((e) => e.style.visibility === "hidden"); if (gone.length) bad.push(`left hidden: ${gone.slice(0, 3).map((e) => e.className)}`);
  const home = location.pathname === "/", cover = home && (location.hash === "" || location.hash === "#home"), view = root.dataset.view;
  if (home && (view === "cover") !== cover) bad.push(`the address is ${location.hash || "/"}, the page shows the ${view}`);
  if (!home && view === "cover") bad.push("a cover where there is none");
  const hero = document.getElementById("home");
  if (hero && (hero.dataset.cover || hero.hasAttribute("data-cover-grab"))) bad.push(`the cover is stuck half way (${hero.dataset.cover ?? "in hand"})`);
  if (hero?.querySelector(".hero-content")?.style.transform) bad.push("the cover's lettering is out of place");
  if ($(".cover-return[data-active], .cover-return-plain[data-active]").length) bad.push("the returning sheet is still there");
  const active = $(".nav-links a[aria-current]"), lens = document.querySelector(".nav-lens"), open = document.querySelector(".site-header")?.dataset.menuOpen === "true";
  if (active.length > 1) bad.push(`${active.length} sections are marked`);
  if (home && active.length !== 1) bad.push(`${active.length} sections are marked on the homepage`);
  if (open && active[0] && lens && (Math.abs(lens.offsetLeft - active[0].offsetLeft) > 2 || Math.abs(lens.offsetWidth - active[0].offsetWidth) > 2)) bad.push(`the lens is at ${lens.offsetLeft}+${lens.offsetWidth}, the link at ${active[0].offsetLeft}+${active[0].offsetWidth}`);
  if (root.scrollWidth > innerWidth + 1) bad.push(`the page is ${root.scrollWidth} wide in a window of ${innerWidth}`);
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 4 && r.top < innerHeight - 4 && r.right > 0 && r.left < innerWidth && getComputedStyle(e).visibility !== "hidden" && !e.closest("[inert], dialog:not([open])"); };
  const missing = $("img[data-file]:not(.hero-photo)").filter((e) => seen(e) && !(e.dataset.arrived !== undefined && e.complete && e.naturalWidth)); if (missing.length) bad.push(`not there: ${missing.slice(0, 4).map((e) => e.dataset.file)}`);
  const back = document.querySelector(".site-backdrop")?.getBoundingClientRect();
  if (back) { const scale = Math.max(back.width / 2560, back.height / 1520), left = back.left + (back.width - 2560 * scale) / 2, top = back.top + (back.height - 1520 * scale) / 2;
    for (const h of $(".section-heading :is(h1, h2)").filter(seen)) { const r = h.getBoundingClientRect(), [x, y] = h.style.getPropertyValue("--wall-position").split(" ").map(parseFloat); if (Math.abs(x - (left - r.left)) > 1.5 || Math.abs(y - (top - r.top)) > 1.5) bad.push(`the glass of "${h.textContent}" shows the wallpaper ${Math.round(x - left + r.left)},${Math.round(y - top + r.top)} from where it is`); } }
  const layers = $(".backdrop-layer").length; if (layers > 4 || (!still && layers > 2)) bad.push(`${layers} wallpapers on top of each other`);
  if (!still) {
    const webgl = Boolean(document.createElement("canvas").getContext("webgl"));
    const films = $(".transparent-video").filter((e) => seen(e) && !e.closest("dialog"));
    const now = (e) => e.querySelector("video")?.currentTime ?? -1, before = films.map(now), film = view === "cover" ? document.querySelector(".hero-video") : null, was = film?.currentTime;
    await new Promise((r) => setTimeout(r, 900));
    films.forEach((e, i) => { const r = e.getBoundingClientRect(), part = (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height; if (webgl && part > 0.5 && now(e) === before[i]) bad.push(`a project's film stands still at ${before[i]}`); }); // without WebGL its picture stays
    if (film && film.currentTime === was && !hero.querySelector(".hero-fallback[data-media-ready='true']")) bad.push(`the cover's film stands still at ${was}`);
  }
  return { bad, at: location.pathname + location.search + location.hash, scene: root.dataset.scene, view, y: Math.round(scrollY), exact: scrollY, w: innerWidth, h: innerHeight, open, still, more: Boolean(document.querySelector(".awards-more[data-expanded]")) };
});

/** Where two pictures differ, a line that landed one pixel higher or lower (a scroll position between two pixels) aside. */
const differ = (one, two, width, height) => [0, -1, 1].map((by) => differAt(one, two, width, height, by)).sort((a, b) => a.count - b.count)[0];
const differAt = (one, whole, width, height, by) => {
  const two = by ? Buffer.concat(by > 0 ? [whole.subarray(0, width * 3), whole.subarray(0, width * (height - 1) * 3)] : [whole.subarray(width * 3), whole.subarray(width * (height - 1) * 3)]) : whole;
  const at = (a, b, i, j) => Math.max(Math.abs(a[i * 3] - b[j * 3]), Math.abs(a[i * 3 + 1] - b[j * 3 + 1]), Math.abs(a[i * 3 + 2] - b[j * 3 + 2]));
  const mark = Buffer.alloc(width * height * 3); let count = 0, x0 = width, x1 = 0, y0 = height, y1 = 0;
  for (let i = 0; i < width * height; i += 1) {
    if (at(one, two, i, i) <= 28) continue;
    const y = Math.floor(i / width), near = [i, ...(y ? [i - width] : []), ...(y < height - 1 ? [i + width] : [])];
    if (Math.min(...near.map((j) => at(one, two, i, j))) <= 28 && Math.min(...near.map((j) => at(two, one, i, j))) <= 28) continue;
    count += 1; const x = i % width; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); mark[i * 3] = 255;
  }
  return { count, x0, x1, y0, y1, mark };
};

/** The page as it is now against one that has just been opened at the same place. */
const compare = async (now, name) => {
  await page.mouse.move(2, now.h - 2).catch(() => {});
  await page.evaluate(() => { document.activeElement?.blur?.(); getSelection()?.removeAllRanges(); });
  ours = true; const other = await context.newPage(); ours = false;
  try {
    await other.setViewportSize({ width: now.w, height: now.h });
    if (cdp && (density || slow || line)) { const session = await context.newCDPSession(other); await show(session, now.w, now.h); if (slow) await session.send("Emulation.setCPUThrottlingRate", { rate: Math.min(slow, 2) }); }
    if (now.still) await other.emulateMedia({ reducedMotion: "reduce" });
    const at = new URL(base + now.at); at.searchParams.set("scene", now.scene);
    await other.goto(at.href, { waitUntil: "load" });
    await other.waitForTimeout(3800 * Math.min(patience, 2));
    if (now.more) { await other.evaluate(() => document.querySelector(".awards-toggle")?.click()); await other.waitForTimeout(1200); }
    await other.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), now.exact);
    await other.mouse.move(2, now.h - 2);
    await other.waitForTimeout(1200);
    const y = await other.evaluate(() => Math.round(scrollY));
    // The bar with its lens, as it is; what moves on the page may well be under it (the lens keeps a picture of the page).
    const bar = now.view === "content" ? await page.evaluate(() => { const r = document.querySelector(".site-header").getBoundingClientRect(); const busy = [...document.querySelectorAll(".transparent-video, .honor-media, .publication-media")].some((e) => { const b = e.getBoundingClientRect(); return b.bottom > -20 && b.top < 110; }); return busy ? null : { x: 0, y: 0, width: innerWidth, height: Math.round(Math.min(110, r.bottom + 6)) }; }) : null;
    const bars = bar && await Promise.all([page, other].map((p) => p.screenshot({ scale: "css", clip: bar })));
    const styles = await Promise.all([page, other].map((p) => p.addStyleTag({ content: HIDE })));
    await Promise.all([page, other].map((p) => p.evaluate(() => window.__liquidGLRenderer__?.canvas?.classList.add("monkey-lens"))));
    await other.waitForTimeout(500);
    const [a, b] = [await page.screenshot({ scale: "css" }), await other.screenshot({ scale: "css" })];
    await styles[0].evaluate((style) => style.remove());
    await page.evaluate(() => window.__liquidGLRenderer__?.canvas?.classList.remove("monkey-lens"));
    const found = [];
    if (bars && Math.abs(y - now.y) <= 2) {
      const [one, two] = await Promise.all(bars.map((png) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
      const { count, x0, x1 } = differ(one.data, two.data, one.info.width, one.info.height);
      if (count > 250) { await sharp(bars[0]).toFile(`${shots}/${name}-bar-used.png`); await sharp(bars[1]).toFile(`${shots}/${name}-bar-fresh.png`); found.push(`the bar differs in ${count} pixels from one just opened, between ${x0} and ${x1} (${name}-bar-*.png)`); }
    }
    if (Math.abs(y - now.y) > 2) return [`a page opened there is ${y} down, this one ${now.y}`];
    const [one, two] = await Promise.all([a, b].map((png) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
    const { width, height } = one.info, { count, x0, x1, y0, y1, mark } = differ(one.data, two.data, width, height);
    // Firefox stops scrolling between two pixels, and draws every edge a little otherwise there.
    if (count > (engine === "firefox" ? 6000 : 800)) { await sharp(a).toFile(`${shots}/${name}-used.png`); await sharp(b).toFile(`${shots}/${name}-fresh.png`); await sharp(mark, { raw: { width, height, channels: 3 } }).png().toFile(`${shots}/${name}-where.png`); found.push(`${count} pixels look different from a page just opened there, within ${x0},${y0}–${x1},${y1} (${name}-*.png)`); }
    return found;
  } finally { await other.close(); }
};

const goSomewhere = async () => {
  const bad = [];
  await openMenu(); await wait(500);
  const all = (await spots(".nav-links a")).filter((one) => one.name !== "Home"); if (!all.length) return ["no section can be pressed"];
  const one = pick(all); say(`then on to ${one.name}`); await press(one.x, one.y);
  await wait(3600 * patience);
  const now = await page.evaluate(() => { const list = location.pathname.startsWith("/publications"), section = list ? document.querySelector("main h1, main h2") : document.getElementById(location.hash.slice(1)); if (!section) return { away: NaN, at: location.href }; const margin = list ? 0 : parseFloat(getComputedStyle(section).scrollMarginTop) || 0, end = Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight) < 3; return { away: list ? 0 : Math.round(section.getBoundingClientRect().top - margin), end, at: location.pathname + location.hash, view: document.documentElement.dataset.view, marked: document.querySelector(".nav-links a[aria-current]")?.textContent }; });
  if (now.view !== "content" || !(Math.abs(now.away) <= 3 || (now.end && now.away > 0))) bad.push(`pressing ${one.name} does not lead there: ${JSON.stringify(now)}`);
  if (now.marked !== one.name) bad.push(`${now.marked} is marked after pressing ${one.name}`);
  const cards = await spots(".showcase-card, .publication-thumbnail, .honor-thumbnail");
  if (cards.length) {
    const card = pick(cards); say(`opens ${card.name}`); await press(card.x, card.y); await wait(1300 * patience);
    const open = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (!d) return null; const sheet = d.querySelector(".glass-sheet"), r = sheet?.getBoundingClientRect(), full = d.querySelector("img[data-file]"); return { settled: d.dataset.settled !== undefined, inside: r && r.left >= -1 && r.right <= innerWidth + 1, w: r?.width, h: r?.height, picture: full ? full.dataset.arrived !== undefined : null }; });
    if (!open) bad.push(`${card.name} does not open`); else if (!open.settled || !open.inside || !(open.w > 40)) bad.push(`${card.name} opens wrongly: ${JSON.stringify(open)}`);
    await page.keyboard.press("Escape"); await wait(1100 * patience);
    if (await inDialog()) bad.push(`${card.name} does not close`);
  }
  return bad;
};

let wrong = 0;
await page.goto(`${base}/`, { waitUntil: "commit" }); await wait(int(100, 3500));
for (let round = 1; round <= rounds; round += 1) {
  const start = log.length;
  for (let step = 0; step < steps; step += 1) {
    try { await act(); } catch (error) { if (/closed|crash/i.test(String(error))) throw error; say(`(${String(error).split("\n")[0].slice(0, 120)})`); }
    const r = rnd(); await wait(r < 0.35 ? int(0, 50) : r < 0.75 ? int(50, 450) : int(450, 1500));
  }
  say("rest");
  const bad = [];
  if (!page.url().startsWith(base)) { say("left the site"); await page.goto(`${base}/`); }
  await page.keyboard.press("Tab").catch(() => {}); // a person who only used the mouse has none, one with keys has a ring somewhere
  for (let i = 0; i < 3 && await inDialog(); i += 1) { await page.keyboard.press("Escape"); await wait(1000 * patience); }
  await wait(3500 * patience);
  if (await page.locator("#root main, #root .site-header").count() < 2) bad.push("the program is not there");
  else {
    let now = await look(); if (now.bad.some((what) => /^not there|stands still/.test(what))) { await wait(4000 * patience * (line ? 3 : 1)); const again = await look(); again.bad.push(...now.bad.filter((what) => !again.bad.includes(what)).map((what) => `(for a while: ${what})`)); now = again; }
    bad.push(...now.bad);
    bad.push(...await compare(now, `${engine}-${size}-${seed}-${round}`));
    bad.push(...await goSomewhere());
  }
  if (errors.length) bad.push(...new Set(errors.splice(0)));
  const real = bad.filter((what) => !what.startsWith("(")); if (real.length) wrong += 1;
  console.log(`${real.length ? "✗" : "✓"} ${engine} ${size} seed ${seed} round ${round}${bad.length ? `\n    ${bad.join("\n    ")}` : ""}${real.length ? `\n      ${log.slice(start).join("\n      ")}` : ""}`);
  if (real.length) await page.screenshot({ path: `${shots}/${engine}-${size}-${seed}-${round}-then.png` }).catch(() => {});
  if (real.length) { await page.goto(`${base}/`, { waitUntil: "commit" }).catch(() => {}); await wait(1500); }
}
console.log(`${engine} ${size} seed ${seed}: ${rounds - wrong} of ${rounds} bouts in order`);
await browser.close();
