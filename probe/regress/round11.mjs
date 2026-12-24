// What the eighth round of bug hunting turned up: search engines on the cover, addresses that do not exist read as text, the
// note on a slow line and the photos' names for screen readers, a video on YouTube where that is closed.
//   node round11.mjs <dist> [engine] [--only a,b] [--port N]
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 4980));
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

const GOOGLE = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/153.0.0.0 Safari/537.36";
for (const at of ["/", "/publications/"]) await test(`search-engine${at === "/" ? "-on-the-cover" : "-on-the-list"}`, async (page, ok) => {
  await page.goto(`${base}${at}`, { waitUntil: "domcontentloaded" }); await page.waitForSelector("main img[data-file]", { state: "attached" }); await wait(page, 700);
  const list = await page.evaluate(() => [...document.querySelectorAll("img[data-file]")].filter((i) => !i.closest("dialog, .site-backdrop, #home")).map((i) => i.getAttribute("src") ?? ""));
  ok("every picture has its address at once", list.length > 10 && list.every((src) => /^\/media\//.test(src)), `${list.filter((src) => /^\/media\//.test(src)).length} of ${list.length} ${list.filter((src) => !/^\/media\//.test(src)).slice(0, 3).map((s) => s.slice(0, 40)).join(" ")}`);
}, { userAgent: GOOGLE });
await test("not-found-as-text", async (page, ok, own, errors) => {
  const quiet = await browser.newContext({ javaScriptEnabled: false }), still = await quiet.newPage();
  const answer = await still.goto(`${base}/no-such-page`);
  const words = await still.evaluate(() => document.body.innerText).catch(async () => (await still.locator("body").innerText()));
  ok("without scripts it says so", /Page not found\./.test(words) && /Renjun/.test(words), `${answer.status()} ${words.slice(0, 80).replace(/\s+/g, " ")}`);
  await still.goto(`${base}/`);
  ok("the home page does not", !/Page not found\./.test(await still.locator("body").innerText()));
  await quiet.close();
  await page.route(/assets\/index-[^/]+\.js/, (route) => route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": route.request().headers().origin ?? "*", "access-control-allow-credentials": "true" }, body: "let a = 1 ?!? 2;" }));
  await page.goto(`${base}/no-such-page`); await wait(page, 3500);
  const text = await page.evaluate(() => document.querySelector(".plain-page")?.innerText ?? "");
  ok("nor does a page whose program is broken keep it to itself", /Page not found\./.test(text), text.slice(0, 80).replace(/\s+/g, " "));
  await page.unroute(/assets\/index-[^/]+\.js/); errors.length = 0;
  await page.goto(`${base}/no-such-page`); await wait(page, 2500);
  const main = await page.evaluate(() => document.querySelector("main")?.innerText ?? "");
  ok("and the program shows its own page", /Page not found\./.test(main) && !/Here is the home page/.test(main), main.replace(/\s+/g, " "));
});
net.faults.length = 0;
await test("a-note-on-a-slow-line", async (page, ok) => {
  await page.route(/assets\/index-[^/]+\.js/, async (route) => { await new Promise((resolve) => setTimeout(resolve, 9000)); await route.continue(); });
  await page.goto(`${base}/`, { waitUntil: "commit" });
  await page.waitForSelector("#boot-note", { state: "attached" });
  const region = page.getByRole("status");
  ok("there is a region for it from the start", (await region.count()) === 1 && !/slow/.test(await region.first().innerText()));
  await wait(page, 6000);
  ok("and the note comes into it", /connection seems slow/.test(await region.first().innerText()) && await page.locator("#boot-note").isVisible());
  await page.waitForFunction(() => window.rgApp, null, { timeout: 20_000 }); await wait(page, 500);
  ok("and goes with the program's coming", (await page.locator("#boot-note").count()) === 0 && (await page.evaluate(() => [...document.body.children].filter((e) => e.getAttribute("role") === "status").length)) === 0);
});
await test("photos-by-name", async (page, ok) => {
  await page.goto(`${base}/?scene=glacier#honors`); await wait(page, 3000);
  await page.evaluate(() => document.querySelector('[data-track-item="honor:institutional-scholarships"] .honor-thumbnail').click()); await wait(page, 1200);
  const look = () => page.evaluate(() => { const d = document.querySelector("dialog[open]"), c = d.querySelector(".lightbox-caption"); return { name: d.getAttribute("aria-label"), caption: c.innerText, hidden: c.getAttribute("aria-hidden"), live: c.getAttribute("aria-live") }; });
  const first = await look();
  await page.keyboard.press("ArrowRight"); await wait(page, 900);
  const second = await look();
  ok("the enlarged photo is called by its own name", first.name !== second.name && second.name === `Enlarged image: ${second.caption}` && second.hidden === null && second.live === "polite", `${first.name} → ${second.name}`);
  await page.keyboard.press("Escape"); await wait(page, 900);
  await page.evaluate(() => document.querySelector('[data-track-item="honor:prcv-outstanding-paper"] .honor-thumbnail').click()); await wait(page, 1200);
  const single = await look();
  ok("one alone is not named twice", single.hidden === "true" && single.name === `Enlarged image: ${single.caption}`, single.name);
});
const tube = async (page) => {
  await page.goto(`${base}/?scene=glacier#projects`); await wait(page, 3000);
  await page.evaluate(() => document.querySelector('[data-track-item="project:lego-bus"] .showcase-image').click()); await wait(page, 900);
  await page.evaluate(() => document.querySelector(".video-frame").scrollIntoView({ block: "center", behavior: "instant" })); await wait(page, 3000);
  return page.evaluate(() => { const frame = document.querySelector(".video-frame"), still = frame.querySelector("img"); return { frame: getComputedStyle(frame.querySelector("iframe")).visibility, words: frame.innerText, still: still.naturalWidth, opacity: getComputedStyle(still).opacity, box: [frame, still, frame.querySelector("iframe")].map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }).join(" ") }; });
};
await test("youtube-closed", async (page, ok, own) => {
  await own.route(/youtube\.com/, (route) => route.abort("connectionreset"));
  const now = await tube(page);
  ok("a still and a word about it", now.frame === "hidden" && /can’t be reached/.test(now.words) && now.still > 300 && now.opacity === "1", JSON.stringify(now));
});
await test("youtube-open", async (page, ok, own) => {
  await own.route(/youtube\.com/, (route) => route.fulfill({ contentType: "text/html", body: "<body style='margin:0;background:#000'>" }));
  const now = await tube(page);
  ok("the player", now.frame === "visible" && !now.words, JSON.stringify(now));
  const asked = own.pages()[0].frames().map((f) => f.url()).filter((u) => /youtube/.test(u));
  ok("once", asked.length === 1, asked.join(" "));
});
await test("youtube-slow", async (page, ok, own) => {
  await own.route(/youtube\.com/, () => undefined);
  const now = await tube(page);
  ok("a still until it has come", now.frame === "visible" && !now.words && now.still > 300 && now.opacity === "1", JSON.stringify(now));
});
await browser.close(); net.close?.();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
