// The weak spots of the second round: node round2.mjs <dist> [engine] [--only a,b]
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const media = JSON.parse(readFileSync(new URL("../../src/content/media.json", import.meta.url), "utf8"));
const args = process.argv.slice(2), only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const [dist, engine = "chromium"] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--only");
const program = `/assets/${readdirSync(`${dist}/assets`).find((f) => /^index-.*\.js$/.test(f))}`;
const PROGRAM = /\/assets\/index-.*\.js$/, PICTURE = /\/media\/.*\.(avif|webp|png|jpe?g|svg)$/, content = "/?scene=stone#about";
const browser = await playwright[engine].launch({ headless: true, args: engine === "chromium" ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [] });
let port = 14400 + (process.argv.includes("firefox") ? 100 : process.argv.includes("webkit") ? 150 : 0); // clear of the previews
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A fault that strikes each file `times` times. */
const each = (pattern, times) => { const seen = new Map(); return { test: (path) => { if (!pattern.test(path)) return false; const n = seen.get(path) ?? 0; seen.set(path, n + 1); return n < times; } }; };
const pictures = (page) => page.evaluate(() => {
  const all = [...document.querySelectorAll("img[data-file]:not(.hero-photo)")].filter((i) => !/anim|still/.test(i.dataset.file));
  return { of: all.length, here: all.filter((i) => i.dataset.arrived !== undefined && i.naturalWidth > 1).length, broken: all.filter((i) => i.complete && i.getAttribute("src") && !i.naturalWidth).map((i) => i.dataset.file.split("/").pop()) };
});
/** Whether every picture on the page is, to the byte, one the build made. */
const sizes = {};
for (const path of Object.keys(media)) for (const file of [path, path.replace(/\.(webp|png|jpe?g)$/, ".avif")]) if (existsSync(`${dist}${file}`)) (sizes[path] ??= []).push(statSync(`${dist}${file}`).size);
const whole = (page) => page.evaluate(async (sizes) => {
  const wrong = [];
  for (const image of document.querySelectorAll("img[data-file][data-arrived]:not(.hero-photo)")) {
    const right = sizes[image.dataset.file]; if (!right) continue;
    const size = (await (await fetch(image.src)).blob()).size;
    if (!right.includes(size)) wrong.push(`${image.dataset.file.split("/").pop()} ${size} not ${right.join("/")}`);
  }
  return wrong;
}, sizes).catch((e) => [String(e).slice(0, 100)]);

const cases = {
  "program hangs here, 404 there": { path: "/", faults: [{ match: PROGRAM, on: "main", kind: "hang", times: 1 }, { match: PROGRAM, on: "backup", kind: "status", status: 404 }],
    async look({ page, net }) { await wait(12000); const asked = net.log.filter((e) => PROGRAM.test(e.path.split("?")[0])).length; const app = await page.evaluate(() => Boolean(window.rgApp)); return [app && asked < 8, `program ${app ? "here" : "MISSING"}, asked for ${asked} times`]; } },
  "program hangs here for good, 404 there for good": { path: "/", faults: [{ match: PROGRAM, on: "main", kind: "hang" }, { match: PROGRAM, on: "backup", kind: "status", status: 404 }],
    async look({ page, net }) { await wait(20000); const asked = net.log.filter((e) => PROGRAM.test(e.path.split("?")[0])).length; const scripts = await page.evaluate(() => document.scripts.length); return [asked < 12, `asked for ${asked} times, ${scripts} scripts on the page`]; } },
  "page from before an update": { path: "/", old: 1, async look({ page, net }) { await wait(9000); const app = await page.evaluate(() => Boolean(window.rgApp)); return [app, `program ${app ? "here" : "MISSING"}, page asked for ${net.log.filter((e) => e.path.startsWith("/?") || e.path === "/").length} times`]; } },
  "page from before an update, still old at the first look": { path: "/", old: 2, async look({ page, net }) { await wait(16000); const app = await page.evaluate(() => Boolean(window.rgApp)); return [app, `program ${app ? "here" : "MISSING"}, page asked for ${net.log.filter((e) => e.path.startsWith("/?") || e.path === "/").length} times`]; } },
  "page from before an update, no storage": { path: "/", old: 1, init: () => { for (const s of ["localStorage", "sessionStorage"]) Object.defineProperty(window, s, { get() { throw new DOMException("denied", "SecurityError"); } }); },
    async look({ page, net }) { await wait(9000); const app = await page.evaluate(() => Boolean(window.rgApp)); return [app, `program ${app ? "here" : "MISSING"}, page asked for ${net.log.filter((e) => e.path.startsWith("/?") || e.path === "/").length} times`]; } },
  "a web page for every picture here, two resets there": { path: content, faults: [{ match: PICTURE, on: "main", kind: "html" }, { match: each(PICTURE, 2), on: "backup", kind: "reset" }],
    async look({ page }) { let broken = new Set(), last; for (let i = 0; i < 30; i++) { await wait(500); last = await pictures(page).catch(() => null) ?? last; last?.broken.forEach((b) => broken.add(b)); } return [last.here === last.of && !broken.size, `${last.here}/${last.of} pictures, broken at some time: ${[...broken].slice(0, 5).join(" ") || "none"}`]; } },
  "a web page for every picture on both for two seconds": { path: content, faults: [{ match: { test: (p) => PICTURE.test(p) && Date.now() < globalThis.until }, on: "both", kind: "html" }], start: () => { globalThis.until = Date.now() + 4000; },
    async look({ page }) { let broken = new Set(), last; for (let i = 0; i < 34; i++) { await wait(500); last = await pictures(page).catch(() => null) ?? last; last?.broken.forEach((b) => broken.add(b)); } return [last.here === last.of && !broken.size, `${last.here}/${last.of} pictures, broken at some time: ${[...broken].slice(0, 5).join(" ") || "none"}`]; } },
  "every picture ends short, twice on both": { path: content, faults: [{ match: each(PICTURE, 2), on: "main", kind: "short" }, { match: each(PICTURE, 2), on: "backup", kind: "short" }],
    async look({ page }) { await wait(22000); const last = await pictures(page), wrong = await whole(page); return [last.here === last.of && !wrong.length, `${last.here}/${last.of} pictures, not whole: ${wrong.length} ${wrong.slice(0, 3).join(" · ")}`]; } },
  "still picture only, poster stops half way here": { path: "/", reduced: true, faults: [{ match: /hero-video-poster/, on: "main", kind: "stall", after: 40000 }],
    async look({ page }) { await wait(22000); const state = await page.evaluate(() => { const p = document.querySelector(".hero-photo"); return `${p.naturalWidth} complete ${p.complete} ${p.currentSrc.slice(0, 5)}`; }); return [/complete true/.test(state), state]; } },
  "still picture only, poster cut here": { path: "/", reduced: true, faults: [{ match: /hero-video-poster/, on: "main", kind: "cut", after: 40000 }],
    async look({ page }) { await wait(7000); const state = await page.evaluate(() => { const p = document.querySelector(".hero-photo"); return `${p.naturalWidth} complete ${p.complete} ${p.currentSrc.slice(0, 5)}`; }); return [/1920 complete true/.test(state), state]; } },
  "body font hangs, then a scene with the other font, which hangs too": { path: content, faults: [{ match: /\.woff2$/, on: "main", kind: "hang" }],
    async look({ page }) { await wait(9000); const before = await page.evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.status}`).join(", ")); await page.evaluate(() => { document.documentElement.style.setProperty("--x", "1"); }); await page.locator("[aria-label^='Domain randomization']").first().click({ timeout: 4000 }).catch(() => {}); let state = ""; for (let i = 0; i < 40; i++) { await wait(500); state = await page.evaluate(() => `${document.documentElement.dataset.scene}: ${[...document.fonts].map((f) => `${f.family} ${f.status}`).join(", ")}`); if (/Raleway"? loaded/.test(state)) return [true, `${((i + 1) / 2).toFixed(1)} s after the click: ${state}`]; if (i % 6 === 5 && !/Raleway/.test(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--scene-heading-font")))) await page.locator("[aria-label^='Domain randomization']").first().click({ timeout: 4000 }).catch(() => {}); } return [false, `${before} -> ${state}`]; } },
  "player refused, worker hangs here": { path: "/", faults: [{ match: /heroFrameWorker/, on: "main", kind: "hang" }], init: () => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("no", "NotAllowedError")); }; },
    async look({ page }) { let first = 0; for (let i = 0; i < 60; i++) { await wait(500); const n = await page.evaluate(() => Number(document.querySelector("canvas.hero-fallback")?.dataset.frame ?? 0)); if (n > 5) { first = (i + 1) / 2; break; } } return [first > 0, first ? `moving after ${first} s` : `no movement in 30 s: ${await page.evaluate(() => document.querySelector(".hero-fallback-layer")?.dataset.mode)}`]; } },
  "window resized again and again": { path: "/?scene=night-sea#about", async look({ page }) { await wait(5000); const bad = []; let url = ""; for (const [w, h] of [[1440, 900], [1180, 740], [980, 620], [820, 560], [700, 500], [1000, 640], [1300, 820], [1600, 1000], [1900, 1190], [1500, 940]]) { await page.setViewportSize({ width: w, height: h }); await wait(520); } await wait(5000);
      const urls = await page.evaluate(async () => { const all = [...document.querySelectorAll(".sheet-picture img, img.sheet-picture")]; const out = []; for (const i of all) { try { const b = await (await fetch(i.src)).blob(); out.push(`${b.size > 1000}`); } catch { out.push("gone"); } } return out; }); return [urls.length > 0 && !urls.includes("gone"), `${urls.length} sheets, gone: ${urls.filter((u) => u === "gone").length}`]; } },
};
let bad = 0;
for (const [name, plan] of Object.entries(cases)) {
  if (only && !only.some((o) => name.includes(o))) continue;
  let shown = 0;
  const net = await serve({ dist, main: port, backup: port + 1, page: (html) => (plan.old && shown++ < plan.old ? html.replaceAll(program, "/assets/index-Gone1234.js") : html) });
  if (plan.faults) net.faults.push(...plan.faults.map((f) => ({ ...f })));
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: plan.reduced ? "reduce" : "no-preference" });
  await context.route(/stats\.renjun\.one|renjun-stats/, (r) => r.abort());
  if (plan.init) await context.addInitScript(plan.init);
  const page = await context.newPage();
  plan.start?.();
  await page.goto(`http://127.0.0.1:${port}${plan.path}`, { waitUntil: "commit" });
  const [fine, text] = await plan.look({ page, net, context }).catch((e) => [false, String(e).slice(0, 200)]);
  if (!fine) bad += 1;
  console.log(`${fine ? "✓" : "✗"} ${name}: ${text}`);
  await context.close(); void net.close(); port += 2;
}
console.log(`${engine} ${dist}: ${bad} in trouble`);
await browser.close(); process.exit(0);
