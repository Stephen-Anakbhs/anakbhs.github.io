// Why does the wheel not scroll a page that rests at its top, in WebKit on a Mac?  node wheel_lab.mjs <dist> <dist-old> [engine]
import { createRequire } from "node:module";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("playwright");
const [dist, old, engine = "webkit"] = process.argv.slice(2);
const now = await serve({ dist, main: 5290, backup: 5291 }), was = await serve({ dist: old, main: 5292, backup: 5293 });
const browser = await playwright[engine].launch(), wait = (page, ms) => page.waitForTimeout(ms);
const style = (css) => (page) => page.addStyleTag({ content: css });
const wheels = (change) => (page) => page.addInitScript(`{ const add = window.addEventListener; window.addEventListener = function (type, call, how) { if (type === "wheel" && how && typeof how === "object") how = (${change})(how); return add.call(this, type, call, how); }; }`);
async function run(name, base, { before, after, address = "/?scene=glacier#about", times = 3 } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await context.newPage();
  await context.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
  try {
    await page.addInitScript(() => { window.trail = []; addEventListener("scroll", () => window.trail.push(Math.round(scrollY)), { passive: true }); const to = window.scrollTo; window.calls = 0; window.scrollTo = function (...a) { window.calls += 1; return to.apply(this, a); }; });
    await before?.(page);
    await page.goto(base + address); await page.waitForFunction(() => document.querySelector(".nav-links a"), null, { timeout: 30_000 }); await wait(page, 3500);
    await after?.(page); await wait(page, 400);
    const from = await page.evaluate(() => { window.trail = []; window.calls = 0; return Math.round(scrollY); }), at = [];
    await page.mouse.move(640, 420);
    for (let i = 0; i < times; i += 1) { await page.mouse.wheel(0, 300); await wait(page, 900); at.push(await page.evaluate(() => Math.round(scrollY))); }
    const more = await page.evaluate(() => ({ behavior: getComputedStyle(document.documentElement).overscrollBehaviorY, scrolls: window.trail.length, most: Math.max(0, ...window.trail), calls: window.calls }));
    console.log(`${name.padEnd(52)} ${from} → ${at.join(" → ")} ${JSON.stringify(more)}`);
  } catch (error) { console.log(`${name.padEnd(52)} ${String(error).slice(0, 160)}`); }
  await context.close();
}
const a = "http://127.0.0.1:5290", b = "http://127.0.0.1:5292";
console.log(`${engine} ${browser.version()}`);
await run("new, as it is", a);
await run("live, as it is", b);
await run("new, overscroll-behavior auto", a, { after: style("html { overscroll-behavior-y: auto !important; }") });
await run("live, overscroll-behavior contain", b, { after: style("html { overscroll-behavior-y: contain !important; }") });
await run("live, overscroll-behavior none", b, { after: style("html { overscroll-behavior-y: none !important; }") });
await run("new, the wheel heard on its way up", a, { before: wheels("(how) => ({ ...how, capture: false })") });
await run("new, the wheel heard without a say", a, { before: wheels("(how) => ({ ...how, passive: true })") });
await run("new, further down", a, { after: (page) => page.evaluate(() => window.scrollBy({ top: 300, behavior: "instant" })) });
await run("new, further down and up again", a, { after: async (page) => { await page.evaluate(() => window.scrollBy({ top: 300, behavior: "instant" })); await wait(page, 600); await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await wait(page, 600); } });
await run("new, at Projects", a, { address: "/?scene=glacier#projects" });
await run("live, at Projects", b, { address: "/?scene=glacier#projects" });
await browser.close(); await now.close(); await was.close(); process.exit(0);
