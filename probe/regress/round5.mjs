// What the third report named (pictures, start, wallpapers): node round5.mjs <dist> [engine] [--only a,b]
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const args = process.argv.slice(2), only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const [dist, engine = "chromium"] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--only");
const chromium = engine === "chromium";
const PICTURE = /\.(webp|avif|png|jpe?g|svg)$/, CONTENT = "/?scene=stone#about";
const browser = await playwright[engine].launch({ headless: true, args: chromium ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [] });
let port = 15000 + (process.argv.includes("firefox") ? 100 : process.argv.includes("webkit") ? 150 : 0);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Pictures on the page: how many, how many are the real ones, which are not. */
const pictures = (page) => page.evaluate(() => {
  const all = Array.from(document.querySelectorAll("img[data-file]:not(.hero-photo)")).filter((i) => i.offsetWidth);
  const away = all.filter((i) => !/^(blob|http)/.test(i.src)); // a stand-in; the first frame of an animated figure counts as here
  return { total: all.length, away: away.map((i) => i.dataset.file.split("/").pop()), broken: all.filter((i) => i.complete && !i.naturalWidth).map((i) => i.dataset.file.split("/").pop()), kinds: [...new Set(all.filter((i) => i.dataset.arrived !== undefined).map((i) => i.src.slice(0, 5)))] };
});
const allHere = async (page, most) => { const from = Date.now(); let s; while (Date.now() - from < most) { s = await pictures(page).catch(() => null); if (s?.total > 20 && !s.away.length) return { ms: Date.now() - from, ...s }; await wait(150); } return { ms: null, ...s }; };
const roll = async (page) => { for (const y of [0.3, 0.6, 1]) { await page.evaluate((y) => window.scrollTo(0, document.documentElement.scrollHeight * y), y); await wait(300); } };

const cases = {
  "one logo cut short every time, from both servers, for 20 s": { path: CONTENT, faults: [{ match: /bba-hand/, on: "both", kind: "short" }],
    async look({ page, net }) {
      await wait(20000);
      const during = await page.evaluate(() => Array.from(document.querySelectorAll('img[data-file*="bba-hand"]')).map((i) => ({ arrived: i.dataset.arrived !== undefined, src: i.src.slice(0, 22), w: i.naturalWidth })));
      const rest = await pictures(page);
      net.faults.length = 0;
      const after = await allHere(page, 32000);
      const asked = net.log.filter((e) => /bba-hand/.test(e.path)).map((e) => `${(e.at / 1000).toFixed(1)} ${e.server[0]} ${e.path.split(".").pop().slice(0, 4)}`);
      return [during.length > 0 && during.every((d) => !d.arrived && d.w > 0) && after.ms !== null && rest.away.every((f) => /bba-hand|anim/.test(f)), `meanwhile ${JSON.stringify(during)}, others away ${rest.away.filter((f) => !/bba-hand/.test(f)).join(" ") || "none"}; all here ${after.ms} ms after; asked ${asked.join(" | ")}`];
    } },
  "no AVIF anywhere (404), the originals there": { path: CONTENT, faults: [{ match: /\.avif$/, on: "both", kind: "status", status: 404 }],
    async look({ page }) { const s = await allHere(page, 40000); return [s.ms !== null && !s.broken.length, `all ${s.total} here after ${s.ms} ms; away ${s.away.join(" ") || "none"}`]; } },
  "pictures the browser cannot read any more": { path: CONTENT,
    async look({ page }) {
      const first = await allHere(page, 30000);
      const hit = await page.evaluate(() => { const all = Array.from(document.querySelectorAll("img[data-arrived]")).filter((i) => i.src.startsWith("blob:")).slice(0, 8); window.hit = all; all.forEach((i) => { URL.revokeObjectURL(i.src); const s = i.src; i.removeAttribute("src"); i.src = s; }); return all.map((i) => i.dataset.file.split("/").pop()); });
      await wait(400);
      const soon = await pictures(page);
      const again = await allHere(page, 15000);
      return [first.ms !== null && hit.length > 5 && !soon.broken.length && again.ms !== null && !again.broken.length, `${hit.length} taken away (${hit.join(" ")}); 0.4 s later broken ${soon.broken.join(" ") || "none"}, away ${soon.away.join(" ") || "none"}; all here again after ${again.ms} ms`];
    } },
  "the button pressed three times at once on a slow line": { path: "/?scene=stone#about", rate: 350,
    async look({ page }) {
      await wait(5000);
      const button = page.locator(".scene-toggle button");
      const log = [];
      const state = () => page.evaluate(() => ({ scene: document.documentElement.dataset.scene, icon: document.querySelector(".scene-glyph").dataset.mode, mode: document.documentElement.dataset.sceneMode, wall: Array.from(document.querySelectorAll(".site-backdrop img")).map((i) => `${i.dataset.file?.split("/").pop()}${i.dataset.arrived !== undefined ? "" : " (stand-in)"}`).join(" + ") }));
      log.push(await state());
      for (let i = 0; i < 3; i += 1) { await button.click(); await wait(120); }
      await wait(100); log.push(await state()); await wait(2600); log.push(await state()); await wait(14000); log.push(await state());
      const [before, during, , end] = log;
      return [during.icon !== before.icon && end.mode === end.icon && !/stand-in/.test(end.wall) && end.wall.includes(end.scene.replace("stone", "cold-stone")), log.map((s) => JSON.stringify(s)).join(" → ")];
    } },
  "the next wallpaper is here before the press": { path: "/?scene=stone#about",
    async look({ page, net }) {
      await allHere(page, 30000); await wait(2500);
      const ahead = [...new Set(net.log.filter((e) => /\/scenes\//.test(e.path) && !/calm/.test(e.path)).map((e) => e.path.split("/").pop().split("?")[0]))];
      const count = net.log.length;
      const took = await page.evaluate(() => new Promise((done) => { const from = performance.now(), root = document.documentElement, was = root.dataset.scene; new MutationObserver(() => { if (root.dataset.scene !== was) done({ ms: Math.round(performance.now() - from), scene: root.dataset.scene, real: Array.from(document.querySelectorAll(".site-backdrop img")).at(-1)?.src.slice(0, 5) }); }).observe(root, { attributes: true }); document.querySelector(".scene-toggle button").click(); }));
      await wait(500);
      const wall = await page.evaluate(() => Array.from(document.querySelectorAll(".site-backdrop img")).at(-1)?.dataset.arrived !== undefined);
      const asked = net.log.slice(count).filter((e) => e.path.includes(`scenes/${took.scene}`)).length;
      return [ahead.length === 1 && ahead[0].startsWith(took.scene) && took.ms < 200 && wall && !asked, `fetched ahead: ${ahead.join(" ")}; the press brought ${took.scene} in ${took.ms} ms, real ${wall}, asked for again ${asked} times`];
    } },
  "on a phone the button's label leaves by itself": { path: "/?scene=stone#about", touch: true, chromium: true,
    async look({ page }) {
      await wait(3500);
      const opacity = () => page.evaluate(() => (getComputedStyle(document.querySelector(".scene-tooltip")).visibility === "visible" ? 1 : 0));
      const row = [await opacity()];
      await page.locator(".scene-toggle button").tap(); await wait(700); row.push(await opacity()); await wait(3200); row.push(await opacity());
      await page.locator(".scene-toggle button").tap(); await wait(900); row.push(await opacity()); await wait(3200); row.push(await opacity());
      return [row[1] > 0.8 && row[2] < 0.05 && row[3] > 0.8 && row[4] < 0.05, `before ${row[0]}, tapped ${row[1]}, 3.9 s later ${row[2]}; again ${row[3]}, later ${row[4]}`];
    } },
  "both servers gone for 14 s, then back": { path: CONTENT, faults: [{ match: PICTURE, on: "both", kind: "reset" }],
    async look({ page, net }) {
      await wait(14000); net.faults.length = 0; const back = net.log.length; const from = Date.now();
      const s = await allHere(page, 40000);
      const first = net.log.slice(back).find((e) => PICTURE.test(e.path.split("?")[0]));
      return [s.ms !== null && s.ms < 22000, `first asked again ${first ? first.at - 14000 : "-"} ms after, all ${s.total} here ${s.ms} ms after the line came back; away ${s.away.join(" ") || "none"} (${Date.now() - from} ms)`];
    } },
  "the program silent, sizes not told, others chattering": { path: CONTENT, faults: [{ match: /\/assets\/index-.*\.js$/, on: "main", kind: "hang" }],
    init: () => { delete PerformanceResourceTiming.prototype.transferSize; setInterval(() => { fetch(`http://127.0.0.1:${Number(location.port) + 2}/x?${performance.now()}`, { mode: "no-cors" }).catch(() => {}); }, 500); },
    async look({ page, net }) {
      const chatter = createServer((q, r) => { r.writeHead(200, { "access-control-allow-origin": "*" }); r.end("ok"); }).listen(port + 2, "127.0.0.1");
      let at = 0; for (let i = 0; i < 200; i += 1) { await wait(100); if (await page.evaluate(() => Boolean(window.rgApp)).catch(() => false)) { at = net.log.length ? Date.now() : 0; break; } }
      const asked = net.log.find((e) => e.server === "backup" && /assets/.test(e.path));
      chatter.close(); chatter.closeAllConnections();
      return [Boolean(at) && asked?.at < 9500, `second server asked at ${asked?.at ?? "never"} ms, program there: ${Boolean(at)}`];
    } },
};
let bad = 0;
for (const [name, plan] of Object.entries(cases)) {
  if (only && !only.some((o) => name.includes(o))) continue;
  if (plan.chromium && !chromium) continue;
  const net = await serve({ dist, main: port, backup: port + 1 });
  if (plan.rate) net.limit(plan.rate);
  if (plan.faults) net.faults.push(...plan.faults.map((f) => ({ ...f })));
  const context = await browser.newContext(plan.touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } });
  await context.route(/stats\.renjun\.one|renjun-stats/, (r) => r.abort());
  if (plan.init) await context.addInitScript(plan.init);
  const page = await context.newPage();
  page.on("pageerror", (e) => { if (!/due to access control checks\.$|^Context is stopped$/.test(e.message)) console.log(`   page error: ${String(e).slice(0, 160)}`); });
  await page.goto(`http://127.0.0.1:${port}${plan.path}`, { waitUntil: "commit" });
  const [fine, text] = await plan.look({ page, net, context }).catch((e) => [false, String(e).slice(0, 300)]);
  if (!fine) bad += 1;
  console.log(`${fine ? "✓" : "✗"} ${name}: ${text}`);
  await context.close(); void net.close(); port += 3;
}
console.log(`${engine} ${dist}: ${bad} in trouble`);
await browser.close(); process.exit(0);
