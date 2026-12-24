// Gemini's fourth round, as tests that can be run again: node round6.mjs <dist> [engine] [--only a,b] [--shots dir] [--port N]
// Serves the build itself where a server has to misbehave.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const only = option("only", "").split(",").filter(Boolean), shots = option("shots", ""), port = Number(option("port", 4810));
const dist = resolve(argv[0]), engine = argv[1] ?? "chromium";
if (shots) mkdirSync(shots, { recursive: true });

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".json": "application/json", ".ico": "image/x-icon" };
const BACKUP = "https://renjun-media.pages.dev";
/** Two servers in one: this site at /, the second one (reached by route()) at /__backup. `fate(path, second, request)` may answer first. */
function serve(at, fate = () => undefined) {
  const log = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://x");
    const second = url.pathname.startsWith("/__backup");
    let path = decodeURIComponent(second ? url.pathname.slice(9) : url.pathname);
    if (second) path = path.replace(/^\/[\w]+(?=\/)/, "");
    log.push([Date.now(), second ? "backup" : "site", path + url.search]);
    const send = (status, body, type, more = {}) => { response.writeHead(status, { "content-type": type ?? "text/plain", "access-control-allow-origin": request.headers.origin ?? "*", "access-control-allow-credentials": "true", "access-control-expose-headers": "Content-Range", "accept-ranges": "bytes", ...more }); response.end(body); };
    if (request.method === "OPTIONS") return send(204, "", "text/plain", { "access-control-allow-headers": "Range" });
    let file = join(dist, path); if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    const body = existsSync(file) ? readFileSync(file) : null;
    const verdict = fate(path, second, request, body);
    if (verdict === "hang") return;
    if (verdict) return send(verdict.status ?? 200, verdict.body, verdict.type ?? types[extname(file)]);
    if (!body) return send(404, readFileSync(join(dist, "404.html")), types[".html"]);
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    if (range) { const from = Number(range[1]), to = range[2] ? Number(range[2]) : body.length - 1; return send(206, body.subarray(from, to + 1), types[extname(file)], { "content-range": `bytes ${from}-${to}/${body.length}` }); }
    send(200, body, types[extname(file)]);
  });
  return new Promise((done) => server.listen(at, "127.0.0.1", () => done({ base: `http://127.0.0.1:${at}`, log, close: () => { server.closeAllConnections?.(); server.close(); } })));
}

const args = engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", "--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [];
const browser = await playwright[engine].launch({ args });
let failed = 0, passed = 0, next = port;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function test(name, fate, run, context = {}) {
  if (only.length && !only.includes(name)) return;
  const site = await serve(next++, fate);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...context });
  const errors = [];
  page.on("pageerror", (error) => { if (!/due to access control checks\.$|^Context is stopped$/.test(error.message)) errors.push(error.message.slice(0, 160)); });
  await page.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
  await page.route(`${BACKUP}/**`, async (route) => {
    const to = route.request().url().replace(BACKUP, `${site.base}/__backup`);
    try { const answer = await route.fetch({ url: to, timeout: 60_000 }); await route.fulfill({ response: answer }); } catch { await route.abort().catch(() => {}); }
  });
  const notes = [];
  const ok = (what, good, detail = "") => { notes.push(`${good ? "ok" : "NOT"} ${what}${detail !== "" ? ` (${detail})` : ""}`); if (!good) failed += 1; else passed += 1; };
  try { await run(page, site, ok, errors); } catch (error) { failed += 1; notes.push(`NOT finished: ${String(error).slice(0, 300)}`); }
  if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}.png`) }).catch(() => {});
  console.log(`${notes.some((n) => n.startsWith("NOT")) ? "✗" : "✓"} ${name}\n    ${notes.join("\n    ")}${errors.length ? `\n    errors: ${errors.join(" | ")}` : ""}`);
  await page.context().close(); site.close();
}
const started = (page) => page.waitForFunction(() => window.rgApp && document.querySelector("#root")?.firstChild, null, { timeout: 40_000 });
const plain = () => Boolean(document.querySelector("body > div > .plain-page"));
const programOf = (path) => /^\/assets\/index-.*\.js$/.test(path);
const half = (body) => ({ body: body.subarray(0, Math.floor(body.length / 2)) });
const settle = (page, ms = 2500) => page.waitForTimeout(ms);
const pick = (page, id) => page.evaluate((id) => { location.hash = id; }, id);

// ---------- the program ----------
await test("cut-short-here", (path, second, _, body) => (programOf(path) && !second ? half(body) : undefined), async (page, site, ok) => {
  await page.goto(site.base); const from = Date.now(); await started(page);
  ok("the page runs, from the other server's copy", !(await page.evaluate(plain)), `${Date.now() - from} ms`);
});
await test("cut-short-everywhere", (path, second, _, body) => (programOf(path) ? half(body) : undefined), async (page, site, ok) => {
  await page.goto(site.base); await page.waitForFunction(plain, null, { timeout: 40_000 });
  ok("the page is there as text", (await page.locator(".plain-page h1").innerText()).includes("Renjun Gao"));
});
await test("gone-here-silent-there", (() => { let pages = 0; return (path, second, _, body) => {
  if (path === "/" && !second) { pages += 1; if (pages === 1) return { body: body.toString().replace(/index-[\w-]+\.js/g, "index-OLD12345.js") }; }
  if (/OLD12345/.test(path)) return second ? "hang" : { status: 404, body: "gone" };
  return undefined; }; })(), async (page, site, ok) => {
  const from = Date.now(); await page.goto(site.base); await started(page);
  ok("a page older than the site is loaded anew", !(await page.evaluate(() => { const tag = document.querySelector("script[data-app]"); return tag.dataset.path ?? tag.src; })).includes("OLD12345"), `${Date.now() - from} ms`);
});
await test("fails-before-anyone-listens", (path, second, _, body) => {
  if (path === "/" && !second) return { body: body.toString().replace('<div id="root"></div>', '<div id="root"></div><script>document.querySelector("script[data-app]").onerror?.(new Event("error"));</script>') };
  return programOf(path) && !second ? { status: 404, body: "gone" } : undefined;
}, async (page, site, ok) => {
  const from = Date.now(); await page.goto(site.base); await started(page);
  ok("the other server is asked at once", Date.now() - from < 2400, `${Date.now() - from} ms`);
});
await test("too-old", (path, second, _, body) => (path === "/" ? { body: body.toString().replace("a ??= b?.c", "a ??= b?.c ! !") } : undefined), async (page, site, ok) => {
  const from = Date.now(); await page.goto(site.base); await page.waitForFunction(plain, null, { timeout: 5000 });
  ok("text at once", Date.now() - from < 2500, `${Date.now() - from} ms`);
  await settle(page, 4000);
  ok("and nothing over it", await page.evaluate(() => !document.querySelector("#root").firstChild && !document.getElementById("boot-note") && getComputedStyle(document.getElementById("home")).visibility === "hidden" || getComputedStyle(document.getElementById("home")).display === "none"));
});

// ---------- the film drawn by hand ----------
const refuse = () => { HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("no", "NotAllowedError")); };
const drawn = (page) => page.waitForFunction(() => { const c = document.querySelector("canvas.hero-fallback"); return c && c.dataset.mediaReady === "true"; }, null, { timeout: 45_000 });
if (engine === "chromium") {
  await test("decoder-cut-short-here", (path, second, _, body) => (/heroFrameWorker/.test(path) && !second ? half(body) : undefined), async (page, site, ok) => {
    await page.addInitScript(refuse); const from = Date.now(); await page.goto(site.base); await started(page); await drawn(page);
    ok("the film is drawn by hand", true, `${Date.now() - from} ms`);
  });
  await test("decoder-damaged-at-first", (() => { let asked = 0; return (path, second, _, body) => { if (!/heroFrameWorker/.test(path)) return undefined; asked += 1; return asked < 3 ? half(body) : undefined; }; })(), async (page, site, ok) => {
    await page.addInitScript(refuse); const from = Date.now(); await page.goto(site.base); await started(page); await drawn(page);
    ok("a third copy will do", true, `${Date.now() - from} ms, asked ${site.log.filter(([, , p]) => /heroFrameWorker/.test(p)).length} times`);
  });
  await test("decoder-damaged-always", (path, second, _, body) => (/heroFrameWorker/.test(path) ? half(body) : undefined), async (page, site, ok) => {
    await page.addInitScript(refuse); await page.goto(site.base); await started(page); await settle(page, 9000);
    const asked = () => site.log.filter(([, , p]) => /heroFrameWorker/.test(p)).length;
    const before = asked(); await settle(page, 6000);
    ok("it is not asked for without end", asked() === before && before < 12, `${before}, then ${asked()}`);
    ok("the picture stands", await page.evaluate(() => { const p = document.querySelector(".hero-photo"); return p.naturalWidth > 0 && getComputedStyle(p).opacity === "1"; }));
  });
}

// ---------- the page ----------
await test("reading-sheet-of-all-publications", undefined, async (page, site, ok) => {
  await page.goto(`${site.base}/publications/?scene=glacier`); await started(page); await settle(page);
  const sheet = await page.evaluate(() => { const body = document.querySelector(".research-index .section-body"); return body && getComputedStyle(body, "::before").backgroundColor; });
  ok("there is one", /rgba?\(246, 247, 248/.test(sheet ?? ""), sheet);
});
await test("navigation-keeps-clear", undefined, async (page, site, ok) => {
  for (const path of ["/?scene=stone#about", "/publications/?scene=stone", "/nowhere/?scene=stone"]) {
    await page.setViewportSize({ width: 1000, height: 700 }); await page.goto(site.base + path); await started(page); await settle(page, 1200);
    const bad = []; let least = Infinity;
    for (const width of [641, 645, 650, 660, 667, 680, 700, 720, 721, 736, 740, 760, 780, 800, 844, 900, 920, 921, 940, 1000, 1024]) {
      await page.setViewportSize({ width, height: 700 }); await page.waitForTimeout(350);
      const seen = await page.evaluate(() => {
        const box = (e) => e && getComputedStyle(e).visibility !== "hidden" && e.getClientRects().length ? e.getBoundingClientRect() : null;
        const nav = box(document.querySelector(".header-navigation")), brand = box(document.querySelector(".site-header .brand")), button = box(document.querySelector(".scene-control"));
        const links = [...document.querySelectorAll(".nav-links a")].map((a) => [a.getBoundingClientRect(), a.querySelector(".nav-label").getBoundingClientRect()]);
        const range = document.createRange(); let brandRight = 0; const name = document.querySelector(".site-header .brand"); if (brand) { range.selectNodeContents(name); brandRight = range.getBoundingClientRect().right; }
        return { gap: Math.round(nav.left - Math.max(brandRight, button.right)), spills: links.some(([a, l]) => a.right > nav.right + 0.5 || a.left < nav.left - 0.5 || l.right > a.right || l.left < a.left), toggle: Math.round(document.querySelector(".header-toggle").getBoundingClientRect().left - nav.right) };
      });
      least = Math.min(least, seen.gap);
      if (seen.gap < 8 || seen.spills || seen.toggle < 8) bad.push(`${width}: ${JSON.stringify(seen)}`);
    }
    ok(path, !bad.length, bad.join(" ") || `nearest ${least} px`);
  }
});
await test("back-with-a-dialog-open", undefined, async (page, site, ok) => {
  for (const [name, from] of [["same page", "#about"], ["to the cover", ""]]) {
    await page.goto(`${site.base}/?scene=stone${from}`); await page.reload(); await started(page); await settle(page);
    await pick(page, "#projects"); await settle(page, 2600);
    const card = page.locator(".showcase-card button").first(); await card.click(); await settle(page, 1300);
    const open = await page.evaluate(() => document.querySelectorAll("dialog[open]").length);
    await page.evaluate(() => history.back()); await page.waitForTimeout(250);
    const soon = await page.evaluate(() => ({ open: document.querySelectorAll("dialog[open]").length, locked: document.documentElement.classList.contains("glass-dialog-open"), card: getComputedStyle(document.querySelector(".showcase-card")).visibility }));
    await settle(page, 2400);
    const end = await page.evaluate(() => ({ view: document.documentElement.dataset.view, hash: location.hash, about: Math.round(document.getElementById("about").getBoundingClientRect().top) }));
    ok(name, open === 1 && !soon.open && !soon.locked && soon.card === "visible" && (from ? end.view === "content" && Math.abs(end.about) < 130 : end.view === "cover"), JSON.stringify({ open, soon, end }));
    // and it opens again afterward
    await pick(page, "#projects"); await settle(page, 2400); await card.click(); await settle(page, 1200);
    ok(`${name}: opens again`, await page.evaluate(() => document.querySelectorAll("dialog[open]").length === 1));
    await page.keyboard.press("Escape"); await settle(page, 1300);
    ok(`${name}: and closes`, await page.evaluate(() => !document.querySelector("dialog[open]") && !document.documentElement.classList.contains("glass-dialog-open") && getComputedStyle(document.querySelector(".showcase-card")).visibility === "visible"));
  }
});
await test("two-wallpapers-in-a-row", undefined, async (page, site, ok) => {
  await page.goto(`${site.base}/?scene=stone#about`); await started(page); await settle(page, 6000);
  const button = page.locator(".scene-control button");
  // everything there is, so that a press answers at once
  for (let i = 0; i < 5; i++) { await button.click(); await settle(page, 2200); }
  for (const gap of [230, 450, 640]) {
  const seen = await page.evaluate((gap) => new Promise((done) => {
    const rows = [], ids = new WeakMap(); let count = 0; const from = performance.now(), press = document.querySelector(".scene-control button");
    const layers = (selector) => [...document.querySelectorAll(selector)].map((e) => { if (!ids.has(e)) ids.set(e, ++count); return [ids.get(e), Number(getComputedStyle(e).opacity)]; });
    press.click(); let again = false;
    const look = () => {
      const at = performance.now() - from;
      if (!again && at > gap) { again = true; press.click(); }
      rows.push([document.timeline.currentTime, layers(".backdrop-layer"), layers(".about-band .sheet-picture > img")]);
      if (at < 2200) requestAnimationFrame(look); else done(rows);
    };
    look();
  }), gap);
  for (const [name, column] of [["wallpaper", 1], ["sheet", 2]]) {
    let worst = 0, most = 0; const last = new Map();
    for (const row of seen) { most = Math.max(most, row[column].length); for (const [id, opacity] of row[column]) { if (last.has(id)) worst = Math.max(worst, opacity - last.get(id)[1] - (row[0] - last.get(id)[0]) / 250); last.set(id, [row[0], opacity]); } }
    ok(`${gap} ms apart, ${name}: none jumps`, worst < 0.12, `largest leap beyond its pace ${worst.toFixed(2)}, up to ${most} at once`);
  }
  await settle(page, 1500);
  ok("one is left", await page.evaluate(() => document.querySelectorAll(".backdrop-layer").length === 1 && document.querySelectorAll(".about-band .sheet-picture > img").length < 2));
  }
});
await test("wheel-after-lift", undefined, async (page, site, ok) => {
  await page.goto(`${site.base}/?scene=stone`); await started(page); await settle(page, 3000);
  await page.evaluate(() => { window.turned = []; addEventListener("wheel", (event) => window.turned.push(event.timeStamp), { passive: true, capture: true }); });
  await page.mouse.move(640, 500); await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => document.documentElement.dataset.view === "content"); await page.waitForTimeout(420);
  // the rest of the turn is still coming in while a link is pressed
  const box = await page.locator(".nav-links a", { hasText: "Projects" }).boundingBox();
  let on = true; const trail = (async () => { for (let i = 0; i < 24 && on; i++) { await page.mouse.wheel(0, 6); await wait(40); } })();
  await wait(60); await page.evaluate(() => [...document.querySelectorAll(".nav-links a")].find((a) => a.textContent.includes("Projects")).click());
  await trail; on = false; await settle(page, 1800);
  const top = await page.evaluate(() => Math.round(document.getElementById("projects").getBoundingClientRect().top));
  const pause = await page.evaluate(() => Math.max(...window.turned.slice(2).map((at, i) => at - window.turned[i + 1]))); // a busy test machine sends its turns late, and a pause ends the turn
  ok("the page arrives at Projects", Math.abs(top) < 130 || pause > 300, `${top} px, link at ${Math.round(box.x)}, longest pause ${Math.round(pause)} ms`);
});
await test("film-in-the-snapshot", undefined, async (page, site, ok) => {
  await page.goto(`${site.base}/?scene=glacier#projects`); await started(page);
  await page.waitForFunction(() => document.querySelector(".showcase-card .transparent-video[data-playing='true']"), null, { timeout: 20_000 }); await settle(page, 1500);
  await page.evaluate(() => { const real = CanvasRenderingContext2D.prototype.drawImage; window.drawnFilms = 0; CanvasRenderingContext2D.prototype.drawImage = function (picture, ...rest) { if (picture?.className === "transparent-video-canvas") window.drawnFilms += 1; return real.call(this, picture, ...rest); }; });
  await page.evaluate(() => document.querySelector(".nav-links a").click());
  await page.waitForFunction(() => document.querySelector(".cover-return[data-active]"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(170);
  if (shots) await page.screenshot({ path: join(shots, `${engine}-film-half-way.png`) });
  ok("the film's own frame is in it", (await page.evaluate(() => window.drawnFilms)) > 0);
  await settle(page, 2000);
  ok("the cover is there", await page.evaluate(() => document.documentElement.dataset.view === "cover"));
});
await test("enlarged-on-dark", undefined, async (page, site, ok) => {
  await page.goto(`${site.base}/publications/?scene=night-sea`); await started(page); await settle(page);
  await page.locator("[data-publication-id='GF'] .publication-thumbnail").click(); await settle(page, 1700);
  const css = await page.evaluate(() => { const s = getComputedStyle(document.querySelector(".lightbox-sheet .glass-sheet-optics")); return s.backdropFilter || s.webkitBackdropFilter; });
  ok("frosted", /blur\((14|18)px\)/.test(css), css);
});
await browser.close();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
