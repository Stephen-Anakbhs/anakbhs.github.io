// Visitors who do not just point and scroll: keyboard, enlarged pages, settings changed in the middle, the browser's own
// Back cache, two tabs, a lost line.   node round7.mjs <dist> [engine] [--only a,b] [--shots dir] [--port N]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const only = option("only", "").split(",").filter(Boolean), shots = option("shots", ""), port = Number(option("port", 4920));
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

await test("keys-on-the-cover", async (page, ok) => {
  await open(page, "/?scene=stone");
  const seen = [];
  for (let i = 0; i < 9; i++) { await page.keyboard.press(TAB); await wait(page, 120); const f = await focus(page); seen.push(f); if (!f) break; }
  const there = seen.filter(Boolean);
  ok("everything the Tab key reaches can be seen", there.every((f) => f.shown && !f.hidden), there.filter((f) => !f.shown || f.hidden).map((f) => `${f.tag} ${f.name}`).join(" | ") || there.map((f) => f.name).join(" > "));
  ok("and has a ring", there.every((f) => f.ring), there.filter((f) => !f.ring).map((f) => `${f.tag} ${f.name}`).join(" | "));
  await page.evaluate(() => document.activeElement?.blur());
  for (const [key, how] of [["PageDown", "Page Down"], ["Space", "Space"], ["ArrowDown", "Arrow Down"], ["End", "End"]]) {
    await page.evaluate(() => { location.hash = "#home"; }); await wait(page, 1800);
    await page.evaluate(() => { document.activeElement?.blur(); });
    await page.keyboard.press(key); await wait(page, 2200);
    ok(`${how} leaves the cover`, (await view(page)).view === "content", JSON.stringify(await view(page)));
  }
  for (const [key, how] of [["Home", "Home"], ["PageUp", "Page Up"], ["ArrowUp", "Arrow Up"], ["Shift+Space", "Shift+Space"]]) {
    await page.evaluate(() => { location.hash = "#about"; }); await wait(page, 2300);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); }); await wait(page, 700);
    await page.keyboard.press(key); await wait(page, 2200);
    const now = await view(page); ok(`${how} at the top of the content brings it back`, now.view === "cover", JSON.stringify(now));
  }
});

await test("keys-through-the-content", async (page, ok) => {
  await open(page, "/?scene=stone#about");
  const seen = [];
  for (let i = 0; i < 70; i++) { await page.keyboard.press(TAB); await wait(page, 60); let f = await focus(page); if (!f) break; for (let more = 0; more < 12 && !f.shown; more++) { await wait(page, 100); f = await focus(page); } seen.push(f); } // focus scrolls smoothly
  await wait(page, 300);
  ok("everything reached can be seen", seen.every((f) => f.shown && !f.hidden), `${seen.length} stops; ${seen.filter((f) => !f.shown || f.hidden).map((f) => `${f.tag} "${f.name}" at ${f.top}`).slice(0, 6).join(" | ")}`);
  ok("and has a ring", seen.every((f) => f.ring), seen.filter((f) => !f.ring).map((f) => `${f.tag} "${f.name}"`).slice(0, 6).join(" | "));
  const covered = seen.filter((f) => f.top < 60 && f.top > 0 && !/^(Home|About|Publications|Projects|Collapse|Expand|Domain|Renjun|Skip)/.test(f.name));
  ok("none is under the navigation", covered.length === 0, covered.map((f) => `${f.name} at ${f.top}`).slice(0, 4).join(" | "));
});

await test("keys-in-the-dialogs", async (page, ok) => {
  await open(page, "/?scene=stone#projects");
  for (const [what, selector] of [["project", ".showcase-card button"], ["figure", "[data-publication-id='GF'] .publication-thumbnail"], ["honor", ".honor-card .honor-thumbnail"]]) {
    await page.locator(selector).first().scrollIntoViewIfNeeded(); await wait(page, 500);
    await page.locator(selector).first().focus(); await page.keyboard.press("Enter"); await wait(page, 1700);
    const inside = [];
    for (let i = 0; i < 9; i++) { await page.keyboard.press(TAB); await wait(page, 120); inside.push(await page.evaluate(() => { const e = document.activeElement; return e === document.body || Boolean(e.closest("dialog[open]")); })); }
    ok(`${what}: opens with Enter`, await page.evaluate(() => Boolean(document.querySelector("dialog[open]"))));
    ok(`${what}: Tab stays in it`, inside.every(Boolean));
    const close = await page.evaluate(() => { const b = document.querySelector("dialog[open] .glass-close, dialog[open] .lightbox-close, dialog[open] button[aria-label*='lose']"); b?.focus(); return b ? getComputedStyle(b).opacity : null; });
    ok(`${what}: its × shows for the keyboard`, close !== null, close);
    await page.keyboard.press("Escape"); await wait(page, 1300);
    const back = await page.evaluate((selector) => ({ open: Boolean(document.querySelector("dialog[open]")), home: document.activeElement === document.querySelector(selector) }), selector);
    ok(`${what}: Escape closes it and the focus is back where it was`, !back.open && back.home, JSON.stringify(back));
  }
});

for (const [name, width, height, scale] of [["enlarged-200", 640, 400, 2], ["enlarged-400", 320, 200, 4], ["reflow-320", 320, 256, 4]]) await test(name, async (page, ok) => {
  await open(page, "/?scene=glacier");
  const cover = await page.evaluate(() => { const box = (s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; }; return { title: box("#home h1"), cue: box("#home .scroll-cue"), high: innerHeight, wide: innerWidth }; });
  if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}-cover.png`) });
  ok("the name is on the cover", cover.title && cover.title.top >= -2 && cover.title.bottom <= cover.high && cover.title.right <= cover.wide + 1, JSON.stringify(cover));
  await page.evaluate(() => { location.hash = "#publications"; }); await wait(page, 2600);
  ok("nothing runs over the side", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}-publications.png`) });
  await page.locator(".showcase-card button").first().scrollIntoViewIfNeeded(); await wait(page, 700); await page.locator(".showcase-card button").first().click(); await wait(page, 1800);
  const dialog = await page.evaluate(() => { const s = document.querySelector("dialog[open] .project-sheet"), b = s?.getBoundingClientRect(), inner = document.querySelector("dialog[open] .project-detail"); if (!b) return null; const scroller = [s, inner, ...s.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return { top: Math.round(b.top), bottom: Math.round(b.bottom), high: innerHeight, scrolls: Boolean(scroller), text: inner.scrollHeight }; });
  if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}-project.png`) });
  ok("the whole project can be read", dialog && dialog.top >= -1 && dialog.bottom <= dialog.high + 1 && (dialog.scrolls || dialog.text <= dialog.high), JSON.stringify(dialog));
  await page.keyboard.press("Escape"); await wait(page, 1200);
}, { viewport: { width, height }, deviceScaleFactor: engine === "firefox" ? undefined : scale });

await test("settings-changed-in-the-middle", async (page, ok) => {
  await open(page, "/?scene=night-sea");
  await page.waitForFunction(() => { const v = document.querySelector("video.hero-video"); return v && !v.paused; }, null, { timeout: 12000 }).catch(() => {});
  await page.emulateMedia({ reducedMotion: "reduce" }); await wait(page, 1500);
  const calm = await page.evaluate(() => { const v = document.querySelector("video.hero-video"), p = document.querySelector(".hero-photo"); return { film: Boolean(v && !v.paused), picture: p.complete && p.naturalWidth > 0, cover: document.documentElement.dataset.view }; });
  ok("less motion: the film rests, its picture stands", !calm.film && calm.picture, JSON.stringify(calm));
  if (shots) await page.screenshot({ path: join(shots, `${engine}-less-motion.png`) });
  await page.evaluate(() => { location.hash = "#projects"; }); await wait(page, 1500);
  await page.locator(".showcase-card button").first().click(); await wait(page, 700);
  ok("and a project opens", await page.evaluate(() => Boolean(document.querySelector("dialog[open]")))); await page.keyboard.press("Escape"); await wait(page, 600);
  await page.locator(".scene-control button").click(); await wait(page, 1800);
  ok("and the background changes, one layer left", await page.evaluate(() => document.documentElement.dataset.scene !== "night-sea" && document.querySelectorAll(".backdrop-layer").length === 1), String(await page.evaluate(() => document.querySelectorAll(".backdrop-layer").length)));
  await page.emulateMedia({ reducedMotion: "no-preference" }); await wait(page, 600);
  await page.evaluate(() => { location.hash = "#home"; }); await wait(page, 4000);
  ok("motion again: the film goes on", await page.evaluate(() => { const v = document.querySelector("video.hero-video"); return Boolean(v && !v.paused); }));
  if (engine === "chromium") {
    await page.emulateMedia({ forcedColors: "active" }); await page.evaluate(() => { location.hash = "#about"; }); await wait(page, 2500);
    if (shots) await page.screenshot({ path: join(shots, `${engine}-forced-colors.png`) });
    ok("high contrast turned on: the page is there", await page.evaluate(() => document.querySelectorAll("main section").length === 8));
    await page.emulateMedia({ forcedColors: "none" }); await wait(page, 500);
  }
});

await test("two-tabs", async (page, ok, own) => {
  await open(page, "/?scene=stone#about");
  const other = await own.newPage(); await open(other, "/#about");
  for (let i = 0; i < 3; i++) { await page.locator(".scene-control button").click(); await other.locator(".scene-control button").click(); await wait(page, 1500); }
  const two = [await page.evaluate(() => [document.documentElement.dataset.scene, document.querySelectorAll(".backdrop-layer").length]), await other.evaluate(() => [document.documentElement.dataset.scene, document.querySelectorAll(".backdrop-layer").length])];
  ok("each keeps its own background", two.every(([scene, layers]) => scene && layers === 1), JSON.stringify(two));
  await other.close();
});

if (engine === "chromium") await test("away-and-back-from-memory", async (page, ok) => {
  for (const [name, path, want] of [["the cover", "/?scene=glacier", "cover"], ["the content", "/?scene=glacier#publications", "content"]]) {
    await open(page, path, 5000);
    await page.evaluate(() => { window.__kept = true; addEventListener("pageshow", (e) => { window.__persisted = e.persisted; }); });
    const before = await view(page);
    await page.goto(`${base}/elsewhere`); await wait(page, 1200);
    await page.goBack(); await wait(page, 3500);
    const kept = await page.evaluate(() => [window.__kept, window.__persisted]), now = await view(page);
    ok(`${name}: the same page as before`, now.view === want && Math.abs(now.y - before.y) < 60, `${kept[0] ? "from memory" : "loaded again"} ${JSON.stringify(before)} -> ${JSON.stringify(now)}`);
    if (want === "cover") ok("its film goes on", await page.evaluate(() => { const v = document.querySelector("video.hero-video"); return Boolean(v && !v.paused); }));
    else ok("its films go on", await page.evaluate(async () => { document.querySelector("#projects").scrollIntoView({ behavior: "instant" }); await new Promise((r) => setTimeout(r, 2500)); return [...document.querySelectorAll(".transparent-video video, .transparent-video")].some((e) => e.dataset?.playing === "true" || e.paused === false); }));
    if (shots) await page.screenshot({ path: join(shots, `${engine}-back-${want}.png`) });
    ok("and the background still changes", await page.evaluate(async () => { const was = document.documentElement.dataset.scene; document.querySelector(".scene-control button").click(); await new Promise((r) => setTimeout(r, 2200)); return document.documentElement.dataset.scene !== was; }));
  }
});

await test("the-line-is-gone-for-a-while", async (page, ok) => {
  await page.route("**/*", async (route) => { if (down) await route.abort("connectionreset"); else await route.continue(); });
  await page.goto(`${base}/?scene=glacier#about`); await page.waitForFunction(() => window.rgApp && document.querySelector("#root").firstChild);
  down = true; await wait(page, 9000);
  const away = await page.evaluate(() => document.querySelectorAll("main img[data-file]:not([data-arrived])").length);
  const broken = await page.evaluate(() => [...document.querySelectorAll("main img")].filter((i) => i.complete && i.getAttribute("src") && !i.naturalWidth).length);
  down = false; await page.evaluate(() => window.dispatchEvent(new Event("online")));
  // an animated figure far from the screen waits with its first frame
  const here = await page.waitForFunction(() => ![...document.querySelectorAll("main img[data-file]:not([data-arrived])")].some((i) => !/still/.test(i.dataset.file) || i.src.startsWith("data:")), null, { timeout: 45_000 }).then(() => true, () => false);
  ok("no broken picture meanwhile", broken === 0, `${away} pictures were still missing`);
  ok("all pictures come by themselves afterward", here);
  await page.evaluate(() => { location.hash = "#projects"; });
  ok("and the films play", await page.waitForFunction(() => document.querySelector(".transparent-video[data-playing='true']"), null, { timeout: 25_000 }).then(() => true, () => false));
});

await test("odd-addresses", async (page, ok) => {
  for (const [path, want] of [["/#nothing-like-this", "content"], ["/?utm_source=x&scene=dune#projects", "content"], ["/publications/#nothing", "content"], ["/publications?x=1", "content"], ["/publications//", "content"], ["/#%E4%B8%AD", "content"], ["/#a b\"c", "content"], ["/index.html", null], ["/PUBLICATIONS", null], ["/#home", "cover"], ["/?#", "cover"]]) {
    await open(page, path, 1600);
    const now = await page.evaluate(() => ({ view: document.documentElement.dataset.view, text: (document.documentElement.dataset.view === "cover" ? document.querySelector("#home .hero-content") : document.querySelector("main"))?.innerText.trim().length ?? 0, title: document.title, plain: Boolean(document.querySelector("body > div > .plain-page")) }));
    ok(path, now.text > 30 && !now.plain && (want === null || now.view === want), JSON.stringify(now));
  }
});
await browser.close(); server.closeAllConnections?.(); server.close();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
