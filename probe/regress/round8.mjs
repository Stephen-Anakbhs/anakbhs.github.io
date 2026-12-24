// What the fifth round of bug hunting turned up: keys with a link in focus, taps on the header, tablets, a scene changed
// just before the cover comes back, an enlarged cover, cutouts, contrast themes, printing with a dialog open.
//   node round8.mjs <dist> [engine] [--only a,b] [--shots dir] [--port N]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const only = option("only", "").split(",").filter(Boolean), shots = option("shots", ""), port = Number(option("port", 4930));
const dist = resolve(argv[0]), engine = argv[1] ?? "chromium";
if (shots) mkdirSync(shots, { recursive: true });
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".ico": "image/x-icon" };
let down = false; // the line is gone
const server = createServer((request, response) => {
  if (down) { request.socket.destroy(); return; }
  const path = decodeURIComponent(request.url.split("?")[0]);
  if (path === "/elsewhere") { response.writeHead(200, { "content-type": "text/html" }); response.end("<title>elsewhere</title><p>elsewhere</p>"); return; }
  let file = join(dist, path); if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  const found = existsSync(file); if (!found) file = join(dist, "404.html");
  const body = readFileSync(file), head = { "content-type": types[extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes", "access-control-allow-origin": "*", "cache-control": "max-age=600" };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
  if (range) { const from = Number(range[1]), to = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1; response.writeHead(206, { ...head, "content-range": `bytes ${from}-${to}/${body.length}`, "content-length": to - from + 1 }); response.end(body.subarray(from, to + 1)); return; }
  response.writeHead(found ? 200 : 404, { ...head, "content-length": body.length }); response.end(body);
});
await new Promise((done) => server.listen(port, "127.0.0.1", done));
const base = `http://127.0.0.1:${port}`;
const args = engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", "--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [];
const browser = await playwright[engine].launch({ args, ...(engine === "chromium" ? { ignoreDefaultArgs: ["--disable-back-forward-cache"] } : {}) });
let failed = 0, passed = 0;
async function test(name, run, context = {}) {
  if (only.length && !only.includes(name)) return;
  down = false;
  const own = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...context }), page = await own.newPage();
  await own.route(/stats\.renjun\.one|renjun-stats\.pages\.dev|renjun-media\.pages\.dev/, (route) => route.abort());
  const errors = [], notes = [];
  page.on("pageerror", (error) => { if (!/due to access control checks\.$|^Context is stopped$/.test(error.message)) errors.push(error.message.slice(0, 200)); });
  const ok = (what, good, detail = "") => { notes.push(`${good ? "ok" : "NOT"} ${what}${detail !== "" ? ` (${detail})` : ""}`); if (good) passed += 1; else failed += 1; };
  try { await run(page, ok, own); } catch (error) { failed += 1; notes.push(`NOT finished: ${String(error).slice(0, 300)}`); }
  if (errors.length) { failed += 1; notes.push(`NOT without errors: ${errors.slice(0, 3).join(" | ")}`); }
  if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}.png`) }).catch(() => {});
  console.log(`${notes.some((n) => n.startsWith("NOT")) ? "✗" : "✓"} ${name}\n    ${notes.join("\n    ")}`);
  await own.close();
}
const wait = (page, ms) => page.waitForTimeout(ms);
const TAB = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab"; // Safari passes links by unless Option is held
const open = async (page, path = "/", ms = 3500) => { await page.goto(base + path); await page.waitForFunction(() => window.rgApp && document.querySelector("#root").firstChild, null, { timeout: 30_000 }); await wait(page, ms); };
const view = (page) => page.evaluate(() => ({ view: document.documentElement.dataset.view, at: location.pathname + location.hash, y: Math.round(scrollY) }));
/** What has the focus: its name, whether it can be seen, and whether a ring shows on it. */
const focus = (page) => page.evaluate(() => {
  const e = document.activeElement; if (!e || e === document.body) return null;
  const box = e.getBoundingClientRect(), style = getComputedStyle(e), name = (e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 46);
  const shown = box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth && style.visibility !== "hidden";
  let faint = 1; for (let up = e; up; up = up.parentElement) faint *= Number(getComputedStyle(up).opacity);
  const around = [e, e.parentElement, ...e.children, e.closest(".liquid-surface")].filter(Boolean);
  const ring = e.matches(":focus-visible") && around.some((x) => { const s = getComputedStyle(x); return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || /inset|0px 0px 0px [1-9]/.test(s.boxShadow); });
  return { name, tag: e.tagName.toLowerCase(), shown: shown && faint > 0.05, ring, hidden: Boolean(e.closest("[inert], [aria-hidden='true'], [hidden]")), top: Math.round(box.top), left: Math.round(box.left) };
});

const scenesInOrder = async (page, list) => page.addInitScript((names) => { window.wantedScenes = names; }, list);
/** Brings a scene in by the site's own button, however many presses that takes. */
const press = (page) => page.evaluate(() => document.querySelector(".scene-control button").click());
const sceneNow = (page) => page.evaluate(() => document.documentElement.dataset.scene);
const touch = { viewport: { width: 390, height: 780 }, hasTouch: true, ...(engine === "chromium" ? { isMobile: true, deviceScaleFactor: 2 } : {}) };
const finger = async (page, context) => {
  const cdp = await context.newCDPSession(page);
  const send = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  return { cdp, down: (x, y) => send("touchStart", [[x, y]]), move: (x, y) => send("touchMove", [[x, y]]), up: () => send("touchEnd", []) };
};

await test("keys-with-a-link-in-focus", async (page, ok) => {
  await open(page, "/?scene=stone");
  for (const key of ["PageDown", "ArrowDown", "End", " "]) {
    await page.evaluate(() => document.querySelector(".nav-links a[href='/publications'], .nav-links a:nth-child(3)").focus());
    await page.keyboard.press(key); await wait(page, 1800);
    const there = await view(page); ok(`cover: ${key === " " ? "Space" : key} on a navigation link lifts it`, there.view === "content", `${there.view} ${there.at}`);
    await page.evaluate(() => { document.querySelector(".nav-links a").focus(); });
    await page.keyboard.press({ PageDown: "PageUp", ArrowDown: "ArrowUp", End: "Home", " ": "Shift+Space" }[key]); await wait(page, 2200);
    const back = await view(page); ok(`content: ${key === " " ? "Shift+Space" : { PageDown: "PageUp", ArrowDown: "ArrowUp", End: "Home" }[key]} on a link brings it back`, back.view === "cover", `${back.view} ${back.at} y ${back.y}`);
    if (back.view !== "cover") { await page.evaluate(() => { location.hash = "#home"; }); await wait(page, 2200); }
  }
  // The space bar belongs to a button that has the focus.
  const before = await sceneNow(page);
  await page.evaluate(() => document.querySelector(".scene-control button").focus()); await page.keyboard.press(" "); await wait(page, 1600);
  ok("Space on the background button changes the background", await sceneNow(page) !== before && (await view(page)).view === "cover", `${before} → ${await sceneNow(page)}`);
  // Enter on a link still opens it.
  await page.evaluate(() => [...document.querySelectorAll(".nav-links a")].find((a) => /Projects/.test(a.textContent)).focus()); await page.keyboard.press("Enter"); await wait(page, 2400);
  ok("Enter on Projects goes there", (await view(page)).at.endsWith("#projects"));
});

await test("skip-link-on-the-cover", async (page, ok) => {
  await open(page, "/?scene=stone");
  await page.keyboard.press(TAB); const first = await focus(page); ok("the first Tab is the skip link", /Skip/.test(first?.name ?? ""), first?.name);
  await page.evaluate(() => { window.lit = []; const look = () => { window.lit.push(document.querySelector(".nav-links .active")?.textContent ?? "none"); requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await page.keyboard.press("Enter"); await wait(page, 2200);
  const at = await page.evaluate(() => ({ view: document.documentElement.dataset.view, focus: document.activeElement?.id, lit: [...new Set(window.lit)] }));
  ok("the cover has lifted", at.view === "content"); ok("the focus is in the content", at.focus === "main-content", at.focus || "elsewhere"); ok("the navigation always shows a place", !at.lit.includes("none"), at.lit.join(", "));
  await page.keyboard.press(TAB); await wait(page, 700); const next = await page.evaluate(() => Boolean(document.activeElement?.closest("main"))); ok("the next Tab is a link in the content", next, (await focus(page))?.name);
  // The same link from the middle of the content.
  await page.evaluate(() => { document.querySelector(".skip-link").focus(); }); await page.keyboard.press("Enter"); await wait(page, 1500);
  ok("and from the content", await page.evaluate(() => document.activeElement?.id === "main-content"), await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName));
});

if (engine === "chromium") await test("taps-on-the-header-while-it-scrolls", async (page, ok, context) => {
  await open(page, "/?scene=stone#about");
  const place = () => page.evaluate(() => { const t = document.getElementById("projects"); return { y: scrollY, off: Math.round(t.getBoundingClientRect().top - (parseFloat(getComputedStyle(t).scrollMarginTop) || 0)), lit: document.querySelector(".nav-links .active")?.textContent }; });
  const tap = async (selector) => { const box = await page.locator(selector).first().boundingBox(); await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); };
  await tap(".header-toggle button"); await wait(page, 600);
  await tap(".nav-links a[href='/#projects']"); await wait(page, 220);
  const mid = await place(); await tap(".header-toggle button"); await wait(page, 60); const lit = (await place()).lit; await wait(page, 2600); const end = await place();
  ok("still on its way as the second tap comes", Math.abs(mid.off) > 200, `${mid.off} px to go`); ok("the tap does not stop it", Math.abs(end.off) <= 3, `${end.off} px short`); ok("the navigation stays on Projects", lit === "Projects", lit);
  // A finger on the page itself does stop it.
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await wait(page, 500);
  if (!(await page.locator(".nav-links a[href='/#projects']").isVisible())) { await tap(".header-toggle button"); await wait(page, 600); }
  await tap(".nav-links a[href='/#projects']"); await wait(page, 220); await page.touchscreen.tap(195, 600); await wait(page, 1500);
  ok("a tap on the page stops it", Math.abs((await place()).off) > 100, `${(await place()).off} px short`);
}, touch);

await test("sheets-on-tablets", async (page, ok) => {
  for (const [width, height] of [[641, 900], [667, 375], [744, 1133], [768, 1024], [820, 1180], [834, 1194], [900, 700], [920, 800], [921, 800], [1024, 768], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    for (const path of ["/?scene=glacier#about", "/publications/?scene=glacier"]) {
      await page.goto(base + path); await page.waitForFunction(() => window.rgApp && document.querySelector(".section-body")); await wait(page, 500);
      const edges = await page.evaluate(() => [...document.querySelectorAll(".section-body")].map((b) => { const r = b.getBoundingClientRect(), s = getComputedStyle(b, "::before"), p = b.querySelector(".sheet-picture"), q = p?.getBoundingClientRect();
        return { left: r.left + parseFloat(s.left), right: innerWidth - (r.right - parseFloat(s.right)), same: !q || !p.offsetParent || Math.abs(q.left - r.left - parseFloat(s.left)) < 1 }; }));
      const least = Math.min(...edges.flatMap((e) => [e.left, e.right]));
      ok(`${width} px ${path.startsWith("/pub") ? "all publications" : "home"}: whole sheets`, edges.length > 0 && least >= 4 && edges.every((e) => e.same), `${least.toFixed(1)} px from the edge`);
    }
  }
});

if (engine === "chromium") await test("a-new-scene-and-back-to-the-cover", async (page, ok) => {
  await open(page, "/?scene=glacier#about", 3000);
  const picture = async (name) => page.screenshot({ path: shots ? join(shots, `scene-back-${name}.png`) : undefined });
  // A finger made in the page itself: it is down while the new wallpaper has hardly begun to show.
  await page.evaluate(() => {
    const target = document.querySelector("main .about-body") ?? document.body;
    const send = (type, y) => { const touch = new Touch({ identifier: 7, target, clientX: 195, clientY: y }), on = type === "touchend" ? [] : [touch]; target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: on, targetTouches: on, changedTouches: [touch] })); };
    window.pull = (y0, y1, steps = 10) => new Promise((done) => { send("touchstart", y0); let i = 0; const next = () => { i += 1; send("touchmove", y0 + ((y1 - y0) * i) / steps); if (i < steps) requestAnimationFrame(next); else done(); }; requestAnimationFrame(next); });
    window.letGo = (y) => new Promise((done) => { send("touchmove", y); setTimeout(() => { send("touchmove", y); send("touchend", y); done(); }, 120); });
    window.taken = null;
    window.pressAndPull = () => new Promise((done) => { new MutationObserver((_, watch) => { const layer = document.querySelector(".backdrop-layer[data-entering]"); if (!layer) return; watch.disconnect(); setTimeout(() => { window.taken = Number(getComputedStyle(layer).opacity).toFixed(2); done(window.pull(70, 880)); }, 60); }).observe(document.querySelector(".site-backdrop"), { childList: true, subtree: true, attributes: true }); document.querySelector(".scene-control button").click(); });
  });
  await page.evaluate(() => window.pressAndPull()); await wait(page, 1600); const early = await picture("early");
  await page.evaluate(() => window.letGo(78)); await wait(page, 1500); ok("let go near the top it goes back", (await view(page)).view === "content");
  // The same pull again, minutes later as it were: is the picture taken then still in use?
  await page.evaluate(() => window.pull(70, 880)); await wait(page, 700); const kept = await picture("kept");
  await page.evaluate(() => window.letGo(78)); await wait(page, 1500);
  // And once more with a picture taken now.
  await page.setViewportSize({ width: 390, height: 779 }); await wait(page, 900); await page.setViewportSize({ width: 390, height: 780 }); await wait(page, 900);
  await page.evaluate(() => scrollTo({ top: 1, behavior: "instant" })); await wait(page, 500);
  await page.evaluate(() => window.pull(70, 880)); await wait(page, 700); const fresh = await picture("fresh"); await page.evaluate(() => window.letGo(78)); await wait(page, 1200);
  const differ = (a, b) => page.evaluate(async ([a, b]) => { const load = async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement("canvas"); c.width = 98; c.height = 195; const x = c.getContext("2d"); x.drawImage(i, 0, 0, 98, 195); return x.getImageData(0, 0, 98, 195).data; }; const [p, q] = [await load(a), await load(b)]; let sum = 0; for (let i = 0; i < p.length; i += 4) sum += (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; return sum / (p.length / 4); }, [a.toString("base64"), b.toString("base64")]);
  const one = await differ(early, fresh), two = await differ(kept, fresh), taken = await page.evaluate(() => window.taken);
  ok("pulled down at once: the new wallpaper", one < 6, `off by ${one.toFixed(1)} of 255, begun with it at ${taken}`); ok("pulled down later: the new wallpaper", two < 6, `off by ${two.toFixed(1)} of 255`);
}, touch);

if (engine === "chromium") await test("an-enlarged-cover", async (page, ok, context) => {
  await open(page, "/?scene=stone"); const hand = await finger(page, context);
  await hand.cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 }); await wait(page, 700);
  const at = () => page.evaluate(() => ({ scale: Number(visualViewport.scale.toFixed(2)), x: Math.round(visualViewport.offsetLeft), y: Math.round(visualViewport.offsetTop), view: document.documentElement.dataset.view }));
  const start = await at(); ok("two fingers enlarge it", start.scale > 1.5, JSON.stringify(start));
  const drag = async (dx, dy) => { await hand.down(195, 400); for (let i = 1; i <= 12; i++) { await hand.move(195 + (dx * i) / 12, 400 + (dy * i) / 12); await wait(page, 16); } await hand.up(); await wait(page, 700); return at(); };
  const side = await drag(-120, 0); ok("one finger moves about in it, sideways", Math.abs(side.x - start.x) > 20, `${start.x} → ${side.x}`);
  const up = await drag(0, -120); ok("and up and down, and the cover stays", up.view === "cover" && Math.abs(up.y - side.y) > 20, `${side.y} → ${up.y}, ${up.view}`);
  await hand.cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 }); await wait(page, 700);
  const small = await at(); ok("and small again", small.scale < 1.05, JSON.stringify(small)); const away = await drag(0, -320); await wait(page, 1500); ok("a swipe lifts it as before", (await at()).view === "content", JSON.stringify(away));
}, touch);

if (engine === "chromium") await test("cutouts", async (page, ok, context) => {
  const cdp = await context.newCDPSession(page);
  const insets = (left, right, top = 0, bottom = 0) => cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left, right, top, bottom, leftMax: left, rightMax: right, topMax: top, bottomMax: bottom } });
  for (const [width, height, left, right] of [[860, 390, 48, 0], [860, 390, 0, 48], [852, 393, 59, 59], [693, 320, 62, 62], [721, 335, 59, 59], [725, 335, 62, 62], [760, 350, 62, 62], [641, 360, 0, 0], [667, 375, 0, 0], [720, 400, 0, 0], [744, 1133, 0, 0], [932, 430, 62, 62], [390, 844, 0, 0]]) {
    await page.setViewportSize({ width, height }); await insets(left, right);
    for (const path of ["/publications/?scene=stone", "/?scene=stone#about"]) {
      await page.goto(base + path); await page.waitForFunction(() => window.rgApp && document.querySelector(".nav-links a")); await insets(left, right); await wait(page, 700);
      const seen = await page.evaluate(() => { const box = (s) => document.querySelector(s)?.getBoundingClientRect(); const glass = box(".header-navigation"), links = [...document.querySelectorAll(".nav-links a")].map((a) => a.querySelector(".nav-label").getBoundingClientRect()), ends = [...document.querySelectorAll(".nav-links a")].map((a) => a.getBoundingClientRect()), brand = document.querySelector(".site-header .brand") ? (() => { const r = document.createRange(); r.selectNodeContents(document.querySelector(".site-header .brand")); return r.getBoundingClientRect(); })() : null;
        return { button: Math.round(box(".scene-control").left), toggle: Math.round(innerWidth - box(".header-toggle").right), cut: Math.max(glass.left - ends[0].left, ends[ends.length - 1].right - glass.right), text: Math.min(links[0].left - glass.left, glass.right - links[links.length - 1].right), gap: brand ? Math.round(glass.left - brand.right) : null, shown: getComputedStyle(document.querySelector(".header-navigation")).visibility === "visible" }; });
      const tag = `${width}, cutouts ${left}/${right}${path.startsWith("/pub") ? ", all publications" : ""}`;
      ok(`${tag}: clear of them`, seen.button >= left && seen.toggle >= right && seen.button <= Math.max(left, 44) && seen.toggle <= Math.max(right, 44), `button ${seen.button}, menu ${seen.toggle}`);
      if (seen.shown) ok(`${tag}: the navigation whole`, seen.cut <= 1 && seen.text >= 6 && (seen.gap === null || seen.gap >= 0), `cut ${seen.cut.toFixed(1)}, letters ${seen.text.toFixed(1)} from the end, ${seen.gap} from the name`);
    }
  }
});

if (engine === "chromium") await test("quick-presses-between-sheets", async (page, ok) => {
  // The order of the backgrounds is set here: always Glacier among the light ones, whose blurred picture is there from the
  // start; Blue Ridge and Night Sea among the dark, whose pictures are a long time coming.
  await page.addInitScript(() => {
    const sort = Array.prototype.sort; const want = { light: [["glacier"]], dark: [["ridge"], ["night-sea"], ["aurora"]] };
    Array.prototype.sort = function (by) { const kind = this[0]?.headingFont && this[0]?.mode; if (!kind) return sort.call(this, by); const all = [...this], ids = want[kind][0]; if (want[kind].length > 1) want[kind].push(want[kind].shift()); this.splice(0, this.length, ...ids.map((id) => all.find((one) => one.id === id))); return this; };
    const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (...args) { setTimeout(() => post.apply(this, args), window.slowWorker ?? 0); };
  });
  await open(page, "/?scene=glacier#about", 4000);
  ok("Glacier's blurred picture is there", await page.evaluate(() => document.querySelectorAll(".section-body[data-sheet-picture] .sheet-picture img").length > 0));
  await page.evaluate(() => { window.slowWorker = 2500; });
  // Every frame: is there a sheet on which nothing blurs the wallpaper?
  await page.evaluate(() => {
    window.bare = []; window.frames = 0; const near = () => [...document.querySelectorAll(".section-body[data-near]")].find((b) => { const r = b.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    const look = () => { const body = near(); window.frames += 1; if (body && document.documentElement.dataset.look === "sheets" && body.dataset.sheetPicture !== undefined) { const all = [...body.querySelectorAll(".sheet-picture img")]; const cover = 1 - all.reduce((left, i) => left * (1 - Number(getComputedStyle(i).opacity)), 1); if (cover < 0.9) window.bare.push({ at: Math.round(performance.now()), scene: document.documentElement.dataset.scene, cover: Number(cover.toFixed(2)) }); } requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  const seen = [];
  for (let round = 0; round < 6; round++) { // to a dark one, whose picture is not there, and at once back to Glacier
    await press(page); await page.waitForFunction(() => document.documentElement.dataset.sceneMode === "dark"); await wait(page, 60 + round * 60); seen.push(await sceneNow(page));
    await press(page); await page.waitForFunction(() => document.documentElement.dataset.scene === "glacier"); await wait(page, 1700);
    seen.push(await page.evaluate(() => document.querySelectorAll(".section-body[data-sheet-picture] .sheet-picture img").length ? "glacier with its picture" : "glacier, live"));
  }
  const found = await page.evaluate(() => window.bare);
  ok("never a sheet without its blur", found.length === 0, `${found.length} of ${await page.evaluate(() => window.frames)} frames${found.length ? ", " + JSON.stringify(found.slice(0, 3)) : ""}; ${[...new Set(seen)].join(", ")}`);
});

await test("a-contrast-theme-in-the-middle", async (page, ok) => {
  await open(page, "/?scene=stone#about", 2500);
  const bars = () => page.evaluate(() => ({ own: Boolean(document.querySelector(".os-scrollbar-vertical .os-scrollbar-handle")), hides: document.documentElement.hasAttribute("data-overlayscrollbars-initialize") || document.documentElement.hasAttribute("data-overlayscrollbars"), native: getComputedStyle(document.documentElement).scrollbarWidth }));
  const before = await bars(); ok("its own scrollbar before", before.own, JSON.stringify(before));
  await page.emulateMedia({ forcedColors: "active" }); await wait(page, 700);
  const during = await bars(); ok("the system's scrollbar with a contrast theme", !during.own && !during.hides, JSON.stringify(during));
  const dot = async (selector) => page.evaluate((selector) => { const all = [...document.querySelectorAll(selector)]; if (!all.length) return null; const paint = (e) => { const s = getComputedStyle(e); return s.backgroundColor; }; const around = getComputedStyle(all[0].parentElement).backgroundColor; return { on: paint(all.find((b) => b.getAttribute("aria-current") === "true")), off: paint(all.find((b) => b.getAttribute("aria-current") !== "true")), adjust: getComputedStyle(all[0]).forcedColorAdjust, around, canvas: (() => { const d = document.createElement("div"); d.style.cssText = "background:Canvas;forced-color-adjust:none"; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; })() }; }, selector);
  await page.locator(".honor-dots").first().scrollIntoViewIfNeeded(); await wait(page, 500);
  const honor = await dot(".honor-card .honor-dots button"); ok("the dots under an honor show", honor && honor.on !== honor.canvas && honor.off !== honor.canvas && honor.on !== honor.off && honor.adjust === "none", JSON.stringify(honor));
  if (shots) await page.screenshot({ path: join(shots, `${engine}-forced-honors.png`) });
  await page.locator(".honor-card .honor-thumbnail").first().click(); await wait(page, 1000);
  const box = await dot(".lightbox-dots button"); ok("and those of its enlarged photos", box && box.on !== box.canvas && box.off !== box.canvas && box.on !== box.off && box.adjust === "none", JSON.stringify(box));
  if (shots) await page.screenshot({ path: join(shots, `${engine}-forced-lightbox.png`) });
  await page.keyboard.press("Escape"); await wait(page, 700);
  await page.emulateMedia({ forcedColors: "none" }); await wait(page, 900); const after = await bars(); ok("the browser's scrollbar stays for the rest of the visit", !after.own && !after.hides, JSON.stringify(after)); // To make its own anew would take the page out of the document for a moment, and an open dialog could not be closed after.
  await page.mouse.move(640, 400); await page.mouse.wheel(0, 300); await wait(page, 700); ok("and the page scrolls", (await view(page)).y > 100);
});

await test("printing-with-a-dialog-open", async (page, ok) => {
  await open(page, "/?scene=glacier#projects", 3500);
  const paper = () => page.evaluate(() => ({ hidden: [...document.querySelectorAll("main .showcase-card, main .publication-media, main .honor-media, main .publication-thumbnail, main .honor-thumbnail")].filter((e) => getComputedStyle(e).visibility !== "visible").map((e) => e.textContent.trim().slice(0, 30) || e.className), overflow: getComputedStyle(document.documentElement).overflowY, body: getComputedStyle(document.body).overflowY, dialog: [...document.querySelectorAll("dialog[open]")].some((d) => getComputedStyle(d).display !== "none") }));
  await page.locator(".showcase-card button").first().click(); await wait(page, 1500);
  await page.emulateMedia({ media: "print" }); await wait(page, 300); const project = await paper();
  ok("a project open: its card is on the paper", project.hidden.length === 0, project.hidden.join(", ")); ok("the whole page is", !/hidden|clip/.test(project.overflow) && !project.dialog, JSON.stringify(project));
  if (engine === "chromium" && shots) { await page.emulateMedia({ media: null }); await page.pdf({ path: join(shots, "dialog-open.pdf"), format: "A4" }); }
  await page.emulateMedia({ media: null }); await page.keyboard.press("Escape"); await wait(page, 1200);
  await page.locator(".honor-card .honor-thumbnail").first().scrollIntoViewIfNeeded(); await page.locator(".honor-card .honor-thumbnail").first().click(); await wait(page, 1300);
  await page.emulateMedia({ media: "print" }); await wait(page, 300); const honor = await paper(); ok("a photo open: its card is on the paper", honor.hidden.length === 0, honor.hidden.join(", "));
  await page.emulateMedia({ media: null }); await page.keyboard.press("Escape"); await wait(page, 1200);
  // A film that is playing.
  await page.evaluate(() => document.querySelector("main .transparent-video").scrollIntoView({ block: "center" }));
  const plays = await page.waitForFunction(() => document.querySelector("main .transparent-video[data-playing='true']"), null, { timeout: 25_000 }).then(() => true, () => false);
  await page.emulateMedia({ media: "print" }); await wait(page, 500);
  const film = await page.evaluate(() => [...document.querySelectorAll("main .transparent-video")].map((f) => { const poster = f.querySelector(".transparent-video-poster"), canvas = f.querySelector("canvas"); return { playing: f.dataset.playing, poster: poster && Number(getComputedStyle(poster).opacity), shown: poster?.complete && poster.naturalWidth > 0, canvas: canvas ? getComputedStyle(canvas).display : "none" }; }));
  ok("a playing film: its still is on the paper", film.length > 0 && film.every((f) => f.poster === 1 && f.shown && f.canvas === "none"), `${plays ? "playing" : "did not play"} ${JSON.stringify(film)}`);
  await page.emulateMedia({ media: null }); await wait(page, 600); ok("and it goes on afterward", await page.evaluate(() => !document.documentElement.classList.contains("glass-dialog-open")));
});

await test("read-aloud", async (page, ok) => {
  await open(page, "/?scene=stone");
  const line = page.getByRole("img", { name: /^Work on / }); ok("the line on the cover has a role and a name", await line.count() === 1, await page.evaluate(() => document.querySelector(".typewriter-line").getAttribute("aria-label")));
  ok("which reads as one sentence", !/\.,/.test(await page.evaluate(() => document.querySelector(".typewriter-line").getAttribute("aria-label"))));
});

await test("back-from-a-figure-on-the-other-page", async (page, ok) => {
  await open(page, "/?scene=stone"); await page.evaluate(() => { location.hash = "#publications"; }); await wait(page, 2200);
  await page.locator(".publication-index-link a, a.publication-index-link, a[href='/publications'], a[href='/publications/']").first().click(); await wait(page, 1800);
  await page.locator(".publication-thumbnail").nth(1).click(); await wait(page, 1300);
  ok("a figure is open", await page.evaluate(() => document.documentElement.classList.contains("glass-dialog-open")), (await view(page)).at);
  const kept = await page.evaluate(() => new Promise((done) => { const frames = []; let left = 12; const look = () => { frames.push({ at: location.pathname + location.hash, open: document.documentElement.classList.contains("glass-dialog-open"), page: Boolean(document.querySelector("[data-publication-id]")) }); if (--left) requestAnimationFrame(look); else done(frames); }; addEventListener("popstate", () => requestAnimationFrame(look), { once: true }); history.back(); }));
  const wrong = kept.filter((f) => f.open && f.at !== "/publications" && f.at !== "/publications/"); ok("Back: no frame of the other page under the dialog's veil", wrong.length === 0, `${wrong.length} of ${kept.length}`);
  await wait(page, 800); ok("and the page can be scrolled", await page.evaluate(() => { const y = scrollY; scrollBy({ top: 200, behavior: "instant" }); return scrollY !== y || document.documentElement.dataset.view === "cover"; }));
});

console.log(`\n${passed} right, ${failed} wrong`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
