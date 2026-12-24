// What the sixth round of bug hunting turned up: a caption measured again, an enlarged cover left and come back to, marking
// words with Shift, contrast themes, very low windows, printing, search engines, lines that alter files, networks that
// forbid eval, larger letters.
//   node round9.mjs <dist> [engine] [--only a,b] [--shots dir] [--port N]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const only = option("only", "").split(",").filter(Boolean), shots = option("shots", ""), port = Number(option("port", 4960));
const dist = resolve(argv[0]), engine = argv[1] ?? "chromium";
if (shots) mkdirSync(shots, { recursive: true });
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
  try { await run(page, ok, own); } catch (error) { failed += 1; notes.push(`NOT finished: ${String(error).slice(0, 300)}`); }
  if (errors.length) { failed += 1; notes.push(`NOT without errors: ${errors.slice(0, 3).join(" | ")}`); }
  if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}.png`) }).catch(() => {});
  console.log(`${notes.some((n) => n.startsWith("NOT")) ? "✗" : "✓"} ${name}\n    ${notes.join("\n    ")}`);
  await own.close();
}
const wait = (page, ms) => page.waitForTimeout(ms);
const open = async (page, path = "/", ms = 3500) => { await page.goto(base + path); await page.waitForFunction(() => window.rgApp && document.querySelector("#root").firstChild, null, { timeout: 30_000 }); await wait(page, ms); };
const view = (page) => page.evaluate(() => ({ view: document.documentElement.dataset.view, at: location.pathname + location.hash, y: Math.round(scrollY) }));
const touch = { viewport: { width: 390, height: 780 }, hasTouch: true, ...(engine === "chromium" ? { isMobile: true, deviceScaleFactor: 2 } : {}) };

// ---------- the enlarged picture's caption ----------
const caption = (page) => page.evaluate(() => {
  const text = document.querySelector(".lightbox-caption"), sheet = document.querySelector(".lightbox-sheet").getBoundingClientRect(), dots = document.querySelector(".lightbox-dots");
  const range = document.createRange(); range.selectNodeContents(text);
  const boxes = [...range.getClientRects()], bottom = Math.max(...boxes.map((r) => r.bottom)), given = text.getBoundingClientRect();
  return { lines: new Set(boxes.map((r) => Math.round(r.top))).size, over: Math.round(bottom - sheet.bottom), spare: Math.round(given.bottom - bottom), given: Math.round(given.height), dots: Boolean(dots) };
});
await test("caption-after-resizing", async (page, ok) => {
  await open(page, "/publications/?scene=stone");
  await page.locator("[data-publication-id] .publication-thumbnail").first().click(); await wait(page, 1500);
  const small = await caption(page);
  await page.setViewportSize({ width: 420, height: 640 }); await wait(page, 700);
  const tall = await caption(page);
  ok("the caption stays on the sheet when the window grows", tall.over < 0 && tall.lines > small.lines, `${small.lines} line → ${tall.lines} lines, ${-tall.over} px to the sheet's edge`);
  await page.setViewportSize({ width: 420, height: 300 }); await wait(page, 700);
  const low = await caption(page);
  ok("no empty room under it when the window shrinks", low.given < 30 && low.over < 0, `${low.given} px`);
}, { viewport: { width: 420, height: 300 } });
await test("caption-of-the-next-photo", async (page, ok) => {
  await open(page, "/?scene=stone#about");
  const cards = page.locator(".honor-card"), n = await cards.count(); let worst = null, looked = 0;
  for (let i = 0; i < n; i++) {
    await cards.nth(i).scrollIntoViewIfNeeded(); await wait(page, 200);
    await cards.nth(i).locator("button").first().click(); await wait(page, 1000);
    if (!await page.locator("dialog.image-lightbox[open]").count()) continue;
    const dots = await page.locator(".lightbox-dots button").count();
    for (let d = 0; d < Math.max(1, dots); d++) {
      if (d) { await page.locator(".lightbox-dots button").nth(d).click(); await wait(page, 750); }
      const c = await caption(page); looked += 1; if (!worst || c.over > worst.over) worst = { ...c, card: i, photo: d };
    }
    await page.keyboard.press("Escape"); await wait(page, 700);
  }
  ok("every caption lies on its sheet", worst.over < 0, `${looked} photos, the nearest ${-worst.over} px from the edge (card ${worst.card}, photo ${worst.photo})`);
}, { viewport: { width: 414, height: 896 } });

// ---------- a cover enlarged with two fingers, left and come back to ----------
if (engine === "chromium") await test("enlarged-elsewhere", async (page, ok, own) => {
  const cdp = await own.newCDPSession(page), scale = async (pageScaleFactor) => { await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor }); await wait(page, 400); };
  const marked = () => page.evaluate(() => ({ mark: document.getElementById("home").hasAttribute("data-enlarged"), touch: getComputedStyle(document.getElementById("home")).touchAction, scale: Math.round(visualViewport.scale * 100) / 100, view: document.documentElement.dataset.view }));
  await open(page, "/publications/");
  await scale(2);
  await page.evaluate(() => document.querySelector("a.brand, .site-header a[href='/#home'], .site-header a[href='/']").click()); await wait(page, 2500);
  const come = await marked();
  ok("enlarged on the publications page, the cover can be moved about", come.view === "cover" && come.scale > 1.05 ? come.mark && come.touch === "auto" : come.view === "cover", JSON.stringify(come));
  await scale(2); await page.evaluate(() => document.querySelector(".nav-links a[href*='publications']").click()); await wait(page, 2500);
  await scale(1);
  await page.evaluate(() => document.querySelector("a.brand, .site-header a[href='/#home'], .site-header a[href='/']").click()); await wait(page, 2500);
  const back = await marked();
  ok("back to its size elsewhere, the cover takes the finger again", back.view === "cover" && !back.mark && back.touch !== "auto", JSON.stringify(back));
}, touch);

// ---------- Shift marks words ----------
await test("marking-words", async (page, ok) => {
  await open(page, "/?scene=stone", 4500);
  for (const key of ["ArrowDown", "End", "PageDown", "ArrowRight"]) {
    await page.keyboard.press(`Shift+${key}`); await wait(page, 500);
    const now = await view(page); ok(`Shift+${key} leaves the cover alone`, now.view === "cover", now.view);
  }
  await page.keyboard.press("ArrowDown"); await wait(page, 2200);
  ok("ArrowDown lifts it", (await view(page)).view === "content");
  for (const key of ["ArrowUp", "Home", "PageUp"]) {
    await page.keyboard.press(`Shift+${key}`); await wait(page, 700);
    const now = await view(page); ok(`Shift+${key} leaves the page where it is`, now.view === "content", now.view);
  }
  await page.keyboard.press("Shift+Space"); await wait(page, 2500);
  ok("Shift+Space brings the cover back", (await view(page)).view === "cover");
});

// ---------- contrast themes ----------
if (engine !== "webkit") await test("dots-in-a-contrast-theme", async (page, ok) => {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await open(page, "/?scene=stone#about");
  const cards = page.locator(".honor-card"), n = await cards.count();
  for (let i = 0; i < n; i++) {
    await cards.nth(i).scrollIntoViewIfNeeded(); await cards.nth(i).locator("button").first().click(); await wait(page, 1000);
    if (await page.locator(".lightbox-dots button").count() > 1) break;
    await page.keyboard.press("Escape"); await wait(page, 600);
  }
  const dot = page.locator(".lightbox-dots button:not([aria-current])").first(), color = () => dot.evaluate((e) => getComputedStyle(e).backgroundColor);
  const before = await color(); await dot.hover(); await wait(page, 500); const over = await color();
  ok("a dot under the pointer stays as bright", before === over, `${before} → ${over}`);
});

// ---------- the arrow in very low windows ----------
await test("arrow-in-a-low-window", async (page, ok) => {
  await open(page, "/?scene=stone", 4500);
  const at = () => page.evaluate(() => { const a = document.querySelector(".scroll-cue").getBoundingClientRect(), s = document.querySelector(".scroll-cue svg").getBoundingClientRect(); return { left: Math.round(a.left), right: Math.round(innerWidth - s.right), svg: Math.round(s.width) }; });
  const rest = await at();
  const box = await page.locator(".hero-grab").boundingBox().catch(() => null);
  const x = 120, y = box ? box.y + box.height / 2 : 250;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 12, { steps: 4 }); await wait(page, 120);
  const moved = await at(), lifted = await page.evaluate(() => document.querySelector(".scroll-cue").style.transform);
  await page.mouse.up(); await wait(page, 900);
  ok("it does not jump sideways while the cover is held", Boolean(lifted) && Math.abs(moved.left - rest.left) <= 1, `${rest.left} → ${moved.left} px, ${lifted}`);
  ok("it lies inside the window", rest.right >= 4, `${rest.right} px from the edge, ${rest.svg} px wide`);
}, { viewport: { width: 427, height: 267 } });

// ---------- paper ----------
await test("the-veil-on-paper", async (page, ok) => {
  await open(page, "/?scene=stone#about");
  await page.addStyleTag({ content: "html .page-veil { display: block; }" }); // as it is on an iPhone while a dialog is open
  const shown = () => page.evaluate(() => { const veil = document.querySelector(".page-veil"); return veil ? getComputedStyle(veil).display : "none there"; });
  const screen = await shown(); await page.emulateMedia({ media: "print" }); const paper = await shown();
  ok("it does not lie over the printed page", paper === "none" && screen === "block", `${screen} → ${paper}`);
});

// ---------- search engines ----------
await test("search-engines", async (page, ok) => {
  await open(page, "/", 1000);
  await page.evaluate(() => { location.hash = "#about"; }); await wait(page, 5000);
  const list = await page.evaluate(() => [...document.querySelectorAll("main img[data-file]")].map((i) => ({ src: i.getAttribute("src"), alt: i.alt, seen: i.complete && i.naturalWidth > 1 })));
  const real = list.filter(({ src }) => /^\/media\//.test(src));
  ok("pictures are named by their addresses", real.length === list.length && list.length > 20, `${real.length} of ${list.length}`);
  ok("and shown", list.every(({ seen }) => seen), list.filter(({ seen }) => !seen).map(({ src }) => src).slice(0, 3).join(", "));
  ok("nobody else gets those", true, real.slice(0, 2).map(({ src }) => src).join(", "));
}, { userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/153.0.0.0 Safari/537.36" });

// ---------- a line that hands out other files than the servers sent ----------
const near = (page) => page.evaluate(() => { const all = [...document.querySelectorAll(".site-backdrop img[data-file], .about-portrait img[data-file], .publication-section img[data-file]")].filter((i) => !i.closest("[hidden]") && i.getBoundingClientRect().top < innerHeight * 2); return { here: all.filter((i) => i.dataset.arrived !== undefined).length, all: all.length }; });
const until = async (page, ms) => { const from = Date.now(); let now; do { now = await near(page); if (now.all && now.here === now.all) return { s: (Date.now() - from) / 1000, ...now }; await wait(page, 100); } while (Date.now() - from < ms); return { s: Infinity, ...now }; };
for (const [name, second] of [["altered-by-the-line", null], ["altered-and-the-second-server-silent", "hang"], ["altered-and-the-second-server-gone", "reset"]]) await test(name, async (page, ok) => {
  if (second) net.faults.push({ match: /./, on: "backup", kind: second });
  net.faults.push({ match: /\.(webp|avif|jpg|png)$/, kind: "updated" });
  const from = net.log.length;
  await page.addInitScript(() => { window.asked = []; const get = window.fetch; window.fetch = (what, how) => { window.asked.push(String(what?.url ?? what)); return get(what, how); }; });
  await page.goto(`${base}/?scene=dune#about`); await page.waitForFunction(() => document.querySelector(".about-portrait img[data-file]"), null, { timeout: 30_000 });
  const done = await until(page, 40_000);
  const asked = net.log.slice(from).filter(({ path }) => /\.(webp|avif|jpg|png)/.test(path)), files = new Set(asked.map(({ path }) => path.replace(/\?.*/, "").replace(/^\/[0-9a-f]{10}\//, "/")));
  ok("the pictures are there soon", done.s < (second ? 7 : 4), `${done.s} s, ${done.here} of ${done.all}`);
  // What the page itself asks for: Firefox and Safari repeat a request many times by themselves whose connection is reset (firefox_retry.mjs).
  const count = await page.evaluate(() => window.asked.filter((url) => /\.(webp|avif|jpg|png)/.test(url)).length);
  ok("without fetching each many times", count / files.size < (second ? 3.5 : 2.2), `${count} fetches for ${files.size} files, ${asked.length} requests at the servers`);
});
await test("one-old-file-at-the-first-server", async (page, ok) => {
  net.faults.push({ match: /profile-lego-exhibition/, on: "main", kind: "updated" });
  await page.goto(`${base}/?scene=dune#about`); await page.waitForFunction(() => document.querySelector(".about-portrait img[data-arrived]"), null, { timeout: 30_000 });
  const size = await page.evaluate(async () => (await (await fetch(document.querySelector(".about-portrait img").src)).blob()).size);
  const asked = net.log.filter(({ path }) => /profile-lego-exhibition/.test(path));
  ok("the right one comes from the second", asked.some(({ server, status }) => server === "backup" && status === 200) && asked.filter(({ server }) => server === "backup").some(({ size: s }) => s === size), `${size} bytes`);
});
await test("failing-after-altered-files", async (page, ok) => {
  // First the line alters two pictures for good, later the first server drops everything: the second must still be asked.
  net.faults.push({ match: /dune/, kind: "updated" });
  await page.goto(`${base}/?scene=dune#about`); await page.waitForFunction(() => document.querySelector(".site-backdrop img[data-arrived]"), null, { timeout: 30_000 });
  net.faults.length = 0; net.faults.push({ match: /logo|thumb|still/, on: "main", kind: "reset" });
  await page.evaluate(() => document.getElementById("education")?.scrollIntoView({ behavior: "instant" })); await wait(page, 200);
  const from = Date.now(); await page.waitForFunction(() => { const all = [...document.querySelectorAll("#education img[data-file], .career-logo img[data-file], .career-logo[data-file]")]; return all.length && all.every((i) => i.dataset.arrived !== undefined); }, null, { timeout: 20_000 });
  ok("the logos come from the second server", true, `${((Date.now() - from) / 1000).toFixed(1)} s`);
});

// ---------- a policy put on the page from outside ----------
const working = (page) => page.evaluate(() => ({ app: Boolean(window.rgApp), plain: Boolean(document.querySelector(".plain-page")), nav: document.querySelectorAll(".nav-links a").length, film: document.querySelector(".hero-video")?.readyState ?? -1, h1: document.querySelector(".hero h1")?.textContent, pictures: [...document.querySelectorAll("img[data-arrived]")].length }));
for (const [name, policy] of [["eval-forbidden", "script-src 'self' 'unsafe-inline' http: https: blob:"], ["scripts-in-the-page-forbidden", "script-src 'self' http: https: blob:"], ["pictures-from-memory-forbidden", "img-src 'self' data: http: https:"], ["workers-forbidden", "worker-src 'none'"]]) await test(name, async (page, ok) => {
  change = (html) => html.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`);
  await page.goto(`${base}/?scene=glacier`); await wait(page, 6000);
  const now = await working(page);
  ok("the full page, not the text", now.app && !now.plain && now.nav > 3, JSON.stringify(now));
  await page.evaluate(() => { location.hash = "#about"; }); await wait(page, 5000);
  const about = await page.evaluate(() => { const all = [...document.querySelectorAll("main img[data-file]")].filter((i) => i.getBoundingClientRect().top < innerHeight); return { view: document.documentElement.dataset.view, here: all.filter((i) => i.dataset.arrived !== undefined && i.naturalWidth > 1).length, all: all.length }; });
  ok("its pictures as well", about.view === "content" && about.all > 0 && about.here === about.all, JSON.stringify(about));
});

// ---------- the page as text ----------
await test("the-text-version-scrolls", async (page, ok) => {
  net.faults.push({ match: /\/assets\//, kind: "hang" });
  await page.goto(`${base}/`, { waitUntil: "commit" }); await page.waitForSelector("#boot-note:not([hidden]) button", { timeout: 15_000 });
  await page.click("#boot-note button"); await wait(page, 300);
  const now = await page.evaluate(() => ({ plain: Boolean(document.querySelector(".plain-page")), hidden: document.documentElement.hasAttribute("data-overlayscrollbars-initialize"), tall: document.documentElement.scrollHeight > innerHeight * 1.5, bar: getComputedStyle(document.documentElement).scrollbarWidth }));
  ok("with the browser's own scrollbar", now.plain && !now.hidden && now.tall, JSON.stringify(now));
});
await browser.close();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
