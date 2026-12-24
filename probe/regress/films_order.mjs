// Who gets a slow line on the way to the projects, and when each project film moves:
//   node films_order.mjs <dist[,dist]> <KB/s[,KB/s]> <direct|cover|scroll> [--phone] [--engine firefox] [--times 1] [--latency 40] [--soft] [--stay 5000] [--port 4720]
// direct: the page is opened at #projects. cover: opened at the cover, Projects chosen 5 s later. scroll: opened at #about, scrolled down at a reader's pace.
import { createRequire } from "node:module";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const args = process.argv.slice(2), option = (name, other) => { const at = args.indexOf(`--${name}`); return at < 0 ? other : args[at + 1]; };
const [dists, rates, how] = args, phone = args.includes("--phone"), engine = option("engine", "chromium"), times = Number(option("times", 1)), latency = Number(option("latency", 40));
let port = Number(option("port", 4720));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const flags = engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", ...(args.includes("--soft") ? ["--disable-gpu"] : ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"])] : [];
const browser = await playwright[engine].launch({ args: flags });
const nameOf = (path) => /hero-background-light/.test(path) ? "cover-light" : /hero-background/.test(path) ? "cover" : /(\w+)-film-(card|detail)/.exec(path)?.slice(1).join("-") ?? null;

async function once(dist, rate) {
  const at = port; port += 2;
  const net = await serve({ dist, main: at, backup: at + 1, latency }); net.limit(rate);
  const context = await browser.newContext({ ...(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, ...(engine === "firefox" ? {} : { isMobile: true }) } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }) });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  const page = await context.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.moved = {}; window.began = {};
    const look = () => {
      for (const v of document.querySelectorAll("video")) {
        const name = /hero-background/.test(v.currentSrc) ? "cover" : /(\w+)-film-card/.exec(v.currentSrc)?.[1]; if (!name) continue;
        const now = Math.round(performance.now()); window.began[name] ??= now;
        if (v.currentTime > 0.05 && !v.paused) window.moved[name] ??= now;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto(`${net.base.replace(/\/$/, "")}/?scene=glacier${how === "cover" ? "" : how === "direct" ? "#projects" : "#about"}`, { waitUntil: "commit" });
  let from = 0;
  if (how === "cover") {
    await wait(Number(option("stay", 5000))); from = await page.evaluate(() => performance.now());
    await page.evaluate(() => { const link = [...document.querySelectorAll("nav a, .nav-links a, .mobile-menu a")].find((a) => a.textContent.trim() === "Projects"); if (link) link.click(); else location.hash = "#projects"; });
  } else if (how === "scroll") {
    await page.waitForFunction(() => window.rgApp && document.querySelector(".transparent-video"), null, { timeout: 60_000 }); await wait(1500);
    from = await page.evaluate(async () => { // half a screen every 1.2 s, till the first film is in the middle
      for (;;) { const top = document.querySelector(".transparent-video").getBoundingClientRect(); const away = top.top + top.height / 2 - innerHeight / 2; if (away < 20) return performance.now(); scrollBy({ top: Math.min(away, innerHeight / 2), behavior: "smooth" }); await new Promise((done) => setTimeout(done, 1200)); }
    });
  }
  const before = {}; for (const e of net.log) { const n = nameOf(e.path); if (n) before[n] = (before[n] ?? 0) + e.sent; }
  const rows = []; const start = performance.now();
  for (;;) {
    await wait(500); const sums = {}; for (const e of net.log) { const n = nameOf(e.path) ?? "other"; sums[n] = (sums[n] ?? 0) + e.sent; }
    rows.push([Math.round(performance.now() - start), sums]);
    const moved = await page.evaluate(() => window.moved);
    if ((["bus", "wheel", "hand"].every((n) => moved[n])) || performance.now() - start > 60_000) break;
    if (phone && how !== "scroll" && performance.now() - start > 45_000) break;
  }
  const { moved, began, places } = await page.evaluate(() => ({ moved: window.moved, began: window.began, places: [...document.querySelectorAll(".showcase-card .transparent-video")].map((e) => Math.round(e.getBoundingClientRect().top)) }));
  const s = (ms) => (ms === undefined ? "  –  " : ((ms - from) / 1000).toFixed(1).padStart(5));
  console.log(`${dist.padEnd(12)} ${rate} KB/s ${how}${phone ? " phone" : ""}: moves bus ${s(moved.bus)}  wheel ${s(moved.wheel)}  hand ${s(moved.hand)}   asked for ${s(began.bus)} ${s(began.wheel)} ${s(began.hand)}   tops ${places.join("/")}${errors.length ? `   ERRORS ${errors.join(" | ").slice(0, 200)}` : ""}`);
  for (const second of [2, 5, 10, 15]) { const row = rows.find(([ms]) => ms >= second * 1000 - 300); if (row) console.log(`     by ${String(second).padStart(2)} s, KB: ${Object.entries(row[1]).map(([n, b]) => `${n} ${Math.round((b - (n === "cover" || n === "cover-light" ? before[n] ?? 0 : 0)) / 1000)}`).join("  ")}`); }
  await context.close(); await net.close?.();
  return { bus: moved.bus - from, wheel: moved.wheel - from, hand: moved.hand - from };
}
for (const rate of rates.split(",").map(Number)) {
  const all = {};
  for (let i = 0; i < times; i++) for (const dist of dists.split(",")) (all[dist] ??= []).push(await once(dist, rate));
  if (times > 1) for (const [dist, rows] of Object.entries(all)) console.log(`== ${dist} ${rate} KB/s ${how}, middle: ${["bus", "wheel", "hand"].map((n) => { const list = rows.map((r) => r[n]).sort((a, b) => a - b); return `${n} ${(list[Math.floor(list.length / 2)] / 1000).toFixed(1)}`; }).join("  ")}`);
}
await browser.close(); process.exit(0);
