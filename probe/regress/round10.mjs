// What the seventh round of bug hunting turned up: files cut short without a word, with the second server slow or after
// others had been altered; a beginning that belongs to no file; a visitor's browser named like a search engine; a cover
// script that breaks half way.
//   node round10.mjs <dist> [engine] [--only a,b] [--port N]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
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

await test("cut-short-and-the-second-server-slow", async (page, ok) => {
  net.faults.push({ match: PICTURES, on: "main", kind: "short" }, { match: PICTURES, on: "backup", kind: "late", ms: 6000 });
  await page.goto(`${base}/?scene=dune#about`); await page.waitForFunction(() => document.querySelector(".about-portrait img[data-file]"), null, { timeout: 30_000 });
  const done = await until(page, 30_000);
  ok("the pictures come from the second server", done.s < 15, `${done.s} s, ${done.here} of ${done.all}`);
  const shown = await genuine(page, ".site-backdrop img[data-file], .about-portrait img[data-file]");
  ok("and are the right ones", shown.length > 0 && shown.every(({ right }) => right), shown.map(({ file, size, right }) => `${file} ${size} ${right}`).join(", "));
});
await test("cut-short-after-altered-files", async (page, ok) => {
  net.faults.push({ match: /dune/, kind: "updated" }, { match: /pub-|lc4dvit/, on: "main", kind: "short", ms: 2500 });
  await page.goto(`${base}/publications/?scene=dune`); await page.waitForFunction(() => document.querySelector(".site-backdrop img[data-arrived]"), null, { timeout: 30_000 });
  const from = Date.now();
  const all = () => page.evaluate(() => { const all = [...document.querySelectorAll("main .publication-thumbnail img[data-file]")].slice(0, 6); return [all.filter((i) => i.dataset.arrived !== undefined).length, all.length]; });
  let now = await all(); while (now[0] < now[1] && Date.now() - from < 25_000) { await wait(page, 100); now = await all(); }
  const asked = net.log.filter(({ path }) => /pub-|lc4dvit/.test(path));
  ok("the pictures come from the second server", now[1] > 0 && now[0] === now[1], `${((Date.now() - from) / 1000).toFixed(1)} s, ${now.join(" of ")}, asked ${asked.filter(({ server }) => server === "main").length} times here, ${asked.filter(({ server }) => server === "backup").length} there`);
  const shown = await genuine(page, "main .publication-thumbnail img[data-file]");
  ok("and are the right ones", shown.length > 0 && shown.every(({ right }) => right), shown.filter(({ right }) => !right).map(({ file, size }) => `${file} ${size}`).join(", "));
});
const stone = async (page, ms) => {
  await page.goto(`${base}/?scene=stone#about`);
  await page.waitForFunction(() => [...document.querySelectorAll(".site-backdrop img[data-arrived]")].some((i) => /cold-stone\./.test(i.dataset.file)), null, { timeout: ms });
  await wait(page, 300);
  const shown = (await genuine(page, ".site-backdrop img[data-file]")).find(({ file }) => /cold-stone\./.test(file)) ?? {};
  const asked = net.log.filter(({ path }) => /cold-stone\./.test(path)).map(({ at, server, range, status, sent, fault }) => `${((at - net.log[0].at) / 1000).toFixed(1)} s ${server} ${range || "whole"} → ${status}, ${sent}${fault ? ` ${fault}` : ""}`);
  return { ...shown, asked };
};
await test("a-beginning-that-belongs-to-no-file", async (page, ok) => {
  // The first answer of each server is spoiled and then cut: gone on with, it makes a file of the right length that is none.
  net.faults.push({ match: /cold-stone\.(avif|webp)/, on: "main", kind: "cut", after: 400_000, spoil: true, times: 1 }, { match: /cold-stone\.(avif|webp)/, on: "backup", kind: "cut", after: 390_000, spoil: true, times: 1 });
  net.log.length = 0; net.limit(6000);
  const shown = await stone(page, 40_000);
  net.limit(0);
  ok("the right one is shown in the end", shown.right, `${shown.size} bytes\n      ${shown.asked.join("\n      ")}`);
});
await test("a-large-file-cut-short", async (page, ok) => {
  // It ends as if it were whole, and there is no second server: gone on with from where it ended.
  net.faults.push({ match: /./, on: "backup", kind: "reset" }, { match: /cold-stone\.(avif|webp)/, on: "main", kind: "short", times: 1 });
  net.log.length = 0;
  const shown = await stone(page, 40_000);
  ok("the right one is shown", shown.right, `${shown.size} bytes\n      ${shown.asked.join("\n      ")}`);
  ok("only the rest is asked for", shown.asked.some((one) => /main bytes=/.test(one)));
});
for (const [name, agent] of [["sogou-visitor", "Mozilla/5.0 (Linux; Android 13; V2241A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 SogouMSE,SogouMobileBrowser/5.32.8"], ["sogou-search-app", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/110.0.0.0 Mobile Safari/537.36 SogouSearch Android1.0 version3.0"]]) await test(name, async (page, ok) => {
  net.faults.push({ match: PICTURES, on: "main", kind: "reset" });
  await page.goto(`${base}/?scene=dune#about`); await page.waitForFunction(() => document.querySelector(".about-portrait img[data-file]"), null, { timeout: 30_000 });
  const done = await until(page, 20_000);
  ok("pictures come from the second server", done.s < 15, `${done.s} s, ${done.here} of ${done.all}`);
}, { userAgent: agent });
await test("sogou-spider", async (page, ok) => {
  await page.goto(`${base}/publications/?scene=dune`); await wait(page, 5000);
  const list = await page.evaluate(() => [...document.querySelectorAll("main img[data-file]")].map((i) => i.getAttribute("src")));
  ok("pictures are named by their addresses", list.length > 3 && list.every((src) => /^\/media\//.test(src)), `${list.filter((src) => /^\/media\//.test(src)).length} of ${list.length}`);
}, { userAgent: "Sogou web spider/4.0(+http://www.sogou.com/docs/help/webmasters.htm#07)" });
await test("a-cover-script-that-breaks-half-way", async (page, ok, own, errors) => {
  // Something put into the browser breaks the cover's script once, after the film has been put on the page.
  await page.addInitScript(() => { const add = window.addEventListener; let broken = false; window.addEventListener = function (type, ...rest) { if (type === "load" && !broken && document.querySelector(".hero-video")) { broken = true; throw new Error("broken from outside"); } return add.call(this, type, ...rest); }; });
  await page.goto(`${base}/`); await wait(page, 7000);
  const now = await page.evaluate(() => ({ films: document.querySelectorAll("#home video").length, playing: [...document.querySelectorAll("#home video")].filter((v) => !v.paused && v.currentTime > 0).length, fallback: document.getElementById("home").dataset.mediaFallback ?? "", app: Boolean(window.rgApp), nav: document.querySelectorAll(".nav-links a").length }));
  ok("one film, and it plays", now.films === 1 && now.playing === 1 && !now.fallback && now.nav > 3, JSON.stringify(now));
  const own2 = errors.filter((e) => !/broken from outside/.test(e)); errors.length = 0; errors.push(...own2);
});
await browser.close(); await net.close();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
