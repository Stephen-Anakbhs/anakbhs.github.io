// What the eighth round of bug hunting turned up in long use: a card pressed while the cover comes down, Back and Forward
// while it turns over or the page still scrolls, a window changed under a dialog, a window left with the cover in hand.
//   node round12.mjs <dist> [engine] [--only a,b] [--port N]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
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

for (const [name, selector] of [["project", ".showcase-card"], ["paper", ".publication-thumbnail"]]) for (const after of [60, 180, 300]) await test(`a-${name}-pressed-${after}-ms-after-back`, async (page, ok) => {
  await start(page); await nav(page, name === "project" ? "Projects" : "Publications"); await wait(page, 2200);
  const spot = await page.evaluate((selector) => { const r = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect()).find((r) => r.top > 90 && r.bottom < innerHeight + 200 && r.width > 40); return r && [r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 40)]; }, selector);
  await page.mouse.move(...spot);
  await page.evaluate(() => history.back()); await wait(page, after);
  await page.mouse.down(); await page.mouse.up();
  await wait(page, 1800);
  const now = await state(page);
  ok("the cover is back, with nothing open under it", now.view === "cover" && !now.dialogs && !now.locked, JSON.stringify(now));
  await wheel(page, 120); await wait(page, 1500);
  const then = await state(page);
  ok("and lifts again", then.view === "content", JSON.stringify(then));
});
await test("a-card-pressed-as-the-cover-lifts", async (page, ok) => {
  await start(page); await wheel(page, 120);
  await page.waitForFunction(() => document.documentElement.dataset.view === "content", null, { timeout: 4000 });
  await page.evaluate(() => document.querySelector(".showcase-image").click()); await wait(page, 1500);
  const now = await state(page);
  ok("the page is usable", now.view === "content" && now.locked === now.dialogs > 0, JSON.stringify(now));
  await page.evaluate(() => document.querySelector(".showcase-image").click()); await wait(page, 1200);
  ok("and the card opens", (await state(page)).dialogs === 1);
});
const settledAt = async (page, ok, what, at, mark) => { await wait(page, 3200); const now = await state(page); ok(what, now.at.endsWith(at) && now.view === "content" && Math.abs(now.away) <= 3 && now.marked === mark, JSON.stringify(now)); };
for (const gap of [60, 160, 280]) await test(`back-while-the-cover-lifts-${gap}`, async (page, ok) => {
  await start(page); await nav(page, "Projects"); await wait(page, 2200); await nav(page, "Home"); await wait(page, 2200);
  ok("on the cover", (await state(page)).view === "cover");
  await wheel(page, 120); await wait(page, gap); await page.evaluate(() => history.back());
  await settledAt(page, ok, "the page is where the address says", "#projects", "Projects");
});
for (const gap of [60, 200, 340, 500]) await test(`forward-twice-${gap}`, async (page, ok) => {
  await start(page); await wheel(page, 120); await wait(page, 2000); await nav(page, "Projects"); await wait(page, 2200);
  await page.evaluate(() => history.back()); await wait(page, 1500); await page.evaluate(() => history.back()); await wait(page, 2200);
  ok("on the cover", (await state(page)).view === "cover", JSON.stringify(await state(page)));
  await page.evaluate(() => history.forward()); await wait(page, gap); await page.evaluate(() => history.forward());
  await settledAt(page, ok, "the page is where the address says", "#projects", "Projects");
});
for (const gap of [60, 200, 340]) await test(`back-and-forward-${gap}`, async (page, ok) => {
  await start(page); await nav(page, "Projects"); await wait(page, 2200);
  await page.evaluate(() => history.back()); await wait(page, gap); await page.evaluate(() => history.forward());
  await settledAt(page, ok, "the page is where the address says", "#projects", "Projects");
});
for (const from of ["cover", "content"]) await test(`to-the-list-from-the-${from}-while-it-moves`, async (page, ok) => {
  await start(page, "/publications/?scene=glacier");
  await page.locator(".brand").click(); await wait(page, 1800);
  let back = -2;
  if (from === "content") { await wheel(page, 120); await wait(page, 1800); back = -3; }
  await nav(page, "Projects"); if (from === "content") await wait(page, 180); else await page.waitForFunction(() => location.hash === "#projects", null, { timeout: 5000 }); // from the cover: as soon as it has landed
  await page.evaluate((n) => history.go(n), back); await wait(page, 1800);
  const now = await state(page);
  ok("the list is the one marked", now.at.startsWith("/publications") && now.marked === "Publications", JSON.stringify(now));
});
await test("home-pressed-and-off-to-the-list", async (page, ok) => {
  await start(page, "/publications/?scene=glacier");
  await page.locator(".brand").click(); await wait(page, 1800); await wheel(page, 120); await wait(page, 1800);
  await nav(page, "Home"); await wait(page, 150); await page.evaluate(() => history.go(-2)); await wait(page, 1800);
  const now = await state(page);
  ok("the list is the one marked", now.at.startsWith("/publications") && now.marked === "Publications" && now.view === "content", JSON.stringify(now));
});
await test("a-window-changed-under-a-dialog", async (page, ok) => {
  await page.addInitScript(() => { window.__shots = []; const look = setInterval(() => { const r = window.__liquidGLRenderer__; if (!r || r.__watched) return; r.__watched = true; const take = r.captureSnapshot; r.captureSnapshot = function (...a) { window.__shots.push({ at: Math.round(performance.now()), dialog: Boolean(document.querySelector("dialog[open]")) }); return take.apply(this, a); }; }, 20); });
  await start(page, "/?scene=glacier#publications"); await wait(page, 3500);
  await page.evaluate(() => document.querySelector(".publication-thumbnail").click()); await wait(page, 1200);
  await page.setViewportSize({ width: 1200, height: 760 }); await wait(page, 1200);
  await page.keyboard.press("Escape"); await wait(page, 700);
  const closed = await page.evaluate(() => Math.round(performance.now()));
  await wait(page, 1500);
  const shots = await page.evaluate(() => window.__shots);
  const last = shots.at(-1);
  ok("the navigation's glass looks at the page again once the dialog is gone", last && !last.dialog, `${JSON.stringify(shots.slice(-4))}, closed before ${closed}`);
  ok("the veil that the page draws under a dialog is not in it", await page.evaluate(() => document.querySelector(".page-veil").hasAttribute("data-liquid-ignore")));
});
for (const way of ["blur", "hidden"]) await test(`left-with-the-cover-in-hand-${way}`, async (page, ok) => {
  await start(page);
  await page.mouse.move(300, 760); await page.mouse.down();
  for (let y = 750; y > 640; y -= 10) { await page.mouse.move(300, y); await wait(page, 16); }
  ok("the cover is in hand", (await state(page)).cover !== "", JSON.stringify(await state(page)));
  await page.evaluate((way) => { if (way === "blur") window.dispatchEvent(new Event("blur")); else { Object.defineProperty(document, "hidden", { get: () => true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); } }, way);
  await wait(page, 1500);
  const now = await state(page);
  ok("it goes back to its place", now.view === "cover" && now.cover === "" && !now.grab, JSON.stringify(now));
  await page.keyboard.press("PageDown"); await wait(page, 1500);
  ok("and the keys work", (await state(page)).view === "content");
});
await test("cut-short-and-on-with-the-second-at-once", async (page, ok) => {
  net.faults.push({ match: /cold-stone\.(avif|webp)/, on: "main", kind: "short" });
  net.log.length = 0;
  await page.goto(`${base}/?scene=stone#about`);
  await page.waitForFunction(() => [...document.querySelectorAll(".site-backdrop img[data-arrived]")].some((i) => /cold-stone\./.test(i.dataset.file)), null, { timeout: 20_000 });
  const shown = (await genuine(page, ".site-backdrop img[data-file]")).find(({ file }) => /cold-stone\./.test(file)) ?? {};
  const asked = net.log.filter(({ path }) => /cold-stone\./.test(path));
  ok("the right one is shown", shown.right, `${shown.size}`);
  ok("the second server is asked for the rest only", asked.filter(({ server }) => server === "backup").every(({ range }) => /bytes=\d{6,}-/.test(range ?? "")) && asked.some(({ server }) => server === "backup"), asked.map(({ at, server, range, status, sent }) => `${((at - net.log[0].at) / 1000).toFixed(1)} s ${server} ${range || "whole"} → ${status}, ${sent}`).join(" | "));
});
await test("a-cover-script-that-breaks-in-its-player", async (page, ok, own, errors) => {
  await page.addInitScript(() => { const add = document.addEventListener; let broken = false; document.addEventListener = function (type, ...rest) { if (type === "WeixinJSBridgeReady" && !broken) { broken = true; throw new Error("broken from outside"); } return add.call(this, type, ...rest); }; });
  await page.goto(`${base}/`); await wait(page, 9000);
  const look = () => page.evaluate(async () => {
    const drawn = document.querySelector("#home canvas.hero-fallback"), sum = () => { if (!drawn) return ""; const c = document.createElement("canvas"); c.width = 32; c.height = 18; const x = c.getContext("2d"); x.drawImage(drawn, 0, 0, 32, 18); return [...x.getImageData(0, 0, 32, 18).data].reduce((a, b, i) => (a * 31 + b * (i % 7 + 1)) % 1e9, 7); };
    const first = sum(); await new Promise((r) => setTimeout(r, 700));
    return { films: document.querySelectorAll("#home video").length, drawn: Boolean(drawn), moves: Boolean(drawn) && first !== sum(), why: document.getElementById("home").dataset.mediaFallback ?? "", nav: document.querySelectorAll(".nav-links a").length };
  });
  const now = await look();
  ok("the film is drawn by hand, and moves", now.films === 0 && now.drawn && now.moves && now.nav > 3, JSON.stringify(now));
  await wheel(page, 120); await wait(page, 2000); await page.evaluate(() => history.back()); await wait(page, 3000);
  const then = await look();
  ok("and still does after a visit to the page", then.films === 0 && then.drawn && then.moves, JSON.stringify(then));
  const rest = errors.filter((e) => !/broken from outside/.test(e)); errors.length = 0; errors.push(...rest);
});
await browser.close(); await net.close();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
