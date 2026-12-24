// Keys, links and Back pressed while the page turns over; the window left after a photo; the end of an iPad's page.
//   node round16.mjs <dist> [engine] [--only a,b] [--port N] [--shots dir]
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



/** The page's own clock for its frames, slowed on request: a turn of the page then takes seconds, and there is time to press something. */
const slowly = () => { const raf = window.requestAnimationFrame.bind(window); window.pace = 1; let from = 0; window.requestAnimationFrame = (call) => raf((t) => { if (window.pace === 1) { from = t; call(t); } else call(from + (t - from) * window.pace); }); };
const ghost = (page) => page.waitForFunction(() => document.getElementById("home").dataset.cover === "ghost", null, { timeout: 8000, polling: "raf" });
const settled = (page) => page.waitForFunction(() => !document.getElementById("home").dataset.cover, null, { timeout: 15_000, polling: 50 });
const length = (page) => page.evaluate(() => history.length);

// ---------- A key pressed again as the page lands ----------
for (const key of ["ArrowDown", "PageDown", "Space"]) await test(`${key}-again-and-held-as-it-lands`, async (page, ok) => {
  await start(page); await page.keyboard.press(key); await ghost(page); const from = (await state(page)).y;
  for (let i = 0; i < 40; i += 1) { await page.keyboard.down(key); await wait(page, 33); }
  await page.keyboard.up(key); await wait(page, 700); const now = await state(page);
  ok("the page scrolls on while it is held", now.y - from > (key === "ArrowDown" ? 400 : 1200), `${now.y - from} px`);
});
// ... and one that is simply held on does not carry the page past its target.
await test("a-key-held-through-the-turn", async (page, ok) => {
  await start(page); for (let i = 0; i < 50; i += 1) { await page.keyboard.down("ArrowDown"); await wait(page, 33); }
  await page.keyboard.up("ArrowDown"); await wait(page, 500); const now = await state(page); ok("it rests at About", now.view === "content" && Math.abs(now.y) <= 2, JSON.stringify(now));
  await page.keyboard.press("ArrowDown"); await wait(page, 500); ok("and goes on when it is pressed again", (await state(page)).y > 20, (await state(page)).y);
});

// ---------- The same link again as the page lands ----------
await test("the-same-link-again-as-it-lands", async (page, ok) => {
  await start(page); const before = await length(page);
  await nav(page, "Publications"); await ghost(page); await nav(page, "Publications"); await settled(page); await wait(page, 900);
  const now = await state(page); ok("at Publications", now.at === "/#publications" && Math.abs(now.away) <= 3 && now.marked === "Publications", JSON.stringify(now));
  ok("one step in the history", await length(page) === before + 1, `${before} → ${await length(page)}`);
  await page.goBack(); await wait(page, 2200); const back = await state(page); ok("Back is the cover, at once", back.view === "cover" && back.marked === "Home", JSON.stringify(back));
});
await test("home-while-the-cover-goes-up", async (page, ok) => {
  await page.addInitScript(slowly); await start(page); await page.evaluate(() => { window.pace = 0.15; });
  await nav(page, "About"); await wait(page, 700); await nav(page, "Home"); await wait(page, 300); await page.evaluate(() => { window.pace = 1; }); await wait(page, 3500);
  const now = await state(page); ok("the cover is back, and so is the address", now.view === "cover" && !now.at.includes("about") && now.marked === "Home", JSON.stringify(now));
});

// ---------- Back and a link, one after the other, on the way ----------
await test("back-then-a-link-on-the-way", async (page, ok) => {
  await page.addInitScript(slowly); await start(page, "/?scene=glacier#publications"); await nav(page, "Home"); await page.waitForFunction(() => document.documentElement.dataset.view === "cover" && location.hash === "", null, { timeout: 15_000 }).catch(() => {}); await wait(page, 600);
  ok("on the cover", (await state(page)).view === "cover"); await page.evaluate(() => { window.pace = 0.1; });
  await nav(page, "About"); await wait(page, 500); await page.evaluate(() => history.back()); await wait(page, 500); await nav(page, "Projects"); await wait(page, 200);
  await page.evaluate(() => { window.pace = 1; }); await settled(page); await wait(page, 1800);
  const now = await state(page); ok("the link, being the later one, counts: address, place and mark agree", now.at === "/#projects" && Math.abs(now.away) <= 3 && now.marked === "Projects", JSON.stringify(now));
});
await test("a-link-then-back-on-the-way", async (page, ok) => {
  await page.addInitScript(slowly); await start(page, "/?scene=glacier#publications"); await nav(page, "About"); await wait(page, 1800); await page.evaluate(() => { window.pace = 0.1; });
  await nav(page, "Home"); await wait(page, 500); await nav(page, "Projects"); await wait(page, 300); await page.evaluate(() => history.back()); await wait(page, 500);
  await page.evaluate(() => { window.pace = 1; }); await wait(page, 5000);
  const now = await state(page); ok("Back, being the later one, counts: address, place and mark agree", now.at === "/#publications" && Math.abs(now.away) <= 3 && now.marked === "Publications", JSON.stringify(now));
});

// ---------- The mark in the navigation ----------
await test("about-stays-marked-all-the-way", async (page, ok) => {
  await page.addInitScript(slowly); await start(page); await page.evaluate(() => { window.pace = 0.1; });
  await page.evaluate(() => { window.marks = []; const look = () => { const now = document.querySelector(".nav-links a[aria-current], .nav-links a.active")?.textContent.trim(); if (now !== window.marks.at(-1)) window.marks.push(now); requestAnimationFrame(look); }; look();
    window.grow = setInterval(() => { const e = document.querySelector("main"); e.style.paddingBottom = e.style.paddingBottom ? "" : "5px"; }, 120); });
  await nav(page, "About"); await wait(page, 1800); await page.evaluate(() => { window.pace = 1; }); await settled(page); await wait(page, 600);
  const marks = await page.evaluate(() => { clearInterval(window.grow); return window.marks; }); ok("Home, then About, and nothing between", marks.join() === "Home,About", marks.join(" → "));
});

// ---------- The window is left after a photo ----------
await test("the-window-left-after-a-photo", async (page, ok) => {
  await start(page, "/?scene=glacier#awards");
  const card = page.locator(".honor-card:has(.honor-dots) .honor-thumbnail").first(); await card.scrollIntoViewIfNeeded(); await wait(page, 600); await card.click();
  await page.waitForFunction(() => document.querySelector("dialog[open]")); await wait(page, 1200); await page.mouse.click(12, 400);
  await page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 6000 }); await wait(page, 500);
  const quiet = () => page.evaluate(() => { const e = document.activeElement; return { on: e?.className, quiet: e?.dataset.quietFocus !== undefined, ring: (() => { try { return e.matches(":focus-visible"); } catch { return null; } })(), outline: getComputedStyle(e).outlineStyle }; });
  const first = await quiet(); ok("the photo has the focus back, without a ring", first.on.includes("honor-thumbnail") && first.quiet, JSON.stringify(first));
  // what a browser does to the element in focus when its window loses the focus and gets it back
  await page.evaluate(() => { const e = document.activeElement; for (const [type, bubbles] of [["blur", false], ["focusout", true]]) e.dispatchEvent(new FocusEvent(type, { bubbles })); });
  await wait(page, 300); await page.evaluate(() => { const e = document.activeElement; for (const [type, bubbles] of [["focus", false], ["focusin", true]]) e.dispatchEvent(new FocusEvent(type, { bubbles })); });
  const then = await quiet(); ok("and still none after the window was left and come back to", then.quiet && then.on.includes("honor-thumbnail"), JSON.stringify(then));
  const shown = () => page.evaluate(() => [...document.activeElement.querySelectorAll("img")].findIndex((i) => i.dataset.active !== undefined));
  const one = await shown(); await wait(page, 4600); ok("the photos go on changing", await shown() !== one, `${one} → ${await shown()}`);
  await page.evaluate(() => { window.was = document.activeElement; document.querySelector(".nav-links a").focus({ preventScroll: true }); });
  ok("left for good, it is like any other", await page.evaluate(() => window.was.dataset.quietFocus === undefined));
});

// ---------- What was enlarged has the focus back ----------
// Looked at only afterwards: a look on the way makes the browser work out its styles, and with them what this is about.
for (const [name, card, section] of [["a-photo", ".honor-card:has(.honor-dots) .honor-thumbnail", "awards"], ["a-paper", ".publication-thumbnail", "publications"], ["a-project", 'button[aria-haspopup="dialog"]', "projects"]]) for (const how of ["mouse", "keyboard"]) await test(`${name}-closed-by-the-${how}`, async (page, ok) => {
  await start(page, `/?scene=glacier#${section}`); const one = page.locator(card).first(); await one.scrollIntoViewIfNeeded(); await wait(page, 700);
  for (let time = 0; time < 2; time += 1) {
    if (how === "mouse") await one.click(); else { await one.focus(); await page.keyboard.press("Enter"); }
    await page.waitForFunction(() => document.querySelector("dialog[open]"), null, { timeout: 8000 }); await wait(page, 1300);
    if (how === "mouse") await page.mouse.click(8, 500); else await page.keyboard.press("Escape");
    await wait(page, 1500); const now = await one.evaluate((e) => ({ closed: !document.querySelector("dialog[open]"), focus: document.activeElement === e, at: `${document.activeElement.tagName}.${document.activeElement.className}`, quiet: e.dataset.quietFocus !== undefined }));
    ok(`it has the focus again, ${how === "mouse" ? "without" : "with"} a ring`, now.closed && now.focus && now.quiet === (how === "mouse"), JSON.stringify(now));
  }
});

// ---------- The end of an iPad's page ----------
// The styles that only an iPhone or iPad takes, taken by this browser too; the letters arrive late.
await test("the-last-section-of-an-ipads-page", async (page, ok) => {
  change = (html) => html.replaceAll("@supports (-webkit-touch-callout:none)", "@media all").replaceAll("@supports not (-webkit-touch-callout:none)", "@media not all");
  net.faults.push({ match: /\.woff2/, on: "both", kind: "late", ms: 2500, times: 99 });
  await page.addInitScript(() => { window.seen = []; const look = () => { const root = document.documentElement; if (!root) { requestAnimationFrame(look); return; } const tail = parseFloat(getComputedStyle(root).getPropertyValue("--tail")) || 0; if (document.getElementById("membership") && scrollY > 200) window.seen.push([Math.round(performance.now()), Math.round(scrollY - (root.scrollHeight - innerHeight - tail)), tail, Math.round(root.scrollHeight)]); requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await page.goto(`${base}/?scene=glacier#membership`); await wait(page, 7000);
  const seen = await page.evaluate(() => window.seen), heights = new Set(seen.map((s) => s[3]));
  ok("laid out as on an iPad", seen.length > 60 && seen[0][2] === 140, `${seen.length} frames, tail ${seen[0]?.[2]}, heights ${[...heights].slice(0, 5)}`);
  const past = seen.filter((s) => s[1] > 2); ok("never past its end", past.length === 0, `${past.length} frames, by ${Math.max(0, ...past.map((s) => s[1]))} px at ${past.slice(0, 3).map((s) => s[0])}`);
  ok("and at its end when all is there", Math.abs(seen.at(-1)[1]) <= 2, seen.at(-1)[1]);
}, { viewport: { width: 834, height: 1194 }, hasTouch: true });

console.log(`${passed} right, ${failed} wrong`);
await browser.close(); await net.close(); process.exit(0);
