// A page turned anew while its film is still arriving: how long does the browser's tab turn the second time? Real sockets
// for both servers, no interception by the test (Playwright's own holds a page's "load").
//   node reload_real.mjs <engine> <times> <dist> <dist> … [--rate=1000] [--after=800] [--latency=100] [--wait=30000] [--port=6400] [--path=/?scene=stone] [--trace]
import { createRequire } from "node:module";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const flags = process.argv.slice(2).filter((a) => a.startsWith("--")), [engine, times, ...builds] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flag = (name, fallback) => flags.find((f) => f.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const rate = String(flag("rate", "0")).split(",").map(Number), after = Number(flag("after", 800)), latency = Number(flag("latency", 100)), limit = Number(flag("wait", 30000)), path = flag("path", "/?scene=stone"), trace = flags.includes("--trace");
let port = Number(flag("port", 6400));
const options = engine === "firefox" ? { firefoxUserPrefs: { "network.dns.localDomains": "stats.renjun.one,renjun-stats.pages.dev" } }
  : engine === "chromium" ? { args: ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", "--disable-gpu"] } : {};
const browser = await playwright[engine].launch(options);
const nets = [];
for (const dist of builds) { const net = await serve({ dist, main: port, backup: port + 1, latency }); net.limit(...rate); nets.push(net); port += 2; }
{ const page = await browser.newPage(); await page.goto(nets[0].base); await page.waitForTimeout(3000); await page.context().close(); } // the browser's own cold start
for (let i = 0; i < Number(times); i++) for (let b = 0; b < builds.length; b++) {
  const net = nets[b], context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await context.newPage();
  await page.addInitScript(() => {
    const notes = (window.__notes = []), say = (...words) => notes.push([Math.round(performance.now()), ...words].join(" "));
    window.__before = sessionStorage.getItem("before"); addEventListener("pagehide", () => { say("goes"); sessionStorage.setItem("before", JSON.stringify(notes)); });
    addEventListener("load", () => say("LOAD"));
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
    Object.defineProperty(HTMLMediaElement.prototype, "src", { ...src, set(value) { say("src =", String(value).slice(-60)); src.set.call(this, value); } });
    const make = document.createElement;
    document.createElement = function (name, ...more) { const e = make.call(this, name, ...more); if (/^video$/i.test(name)) for (const n of ["loadeddata", "playing", "error"]) e.addEventListener(n, () => say("film", n, e.error?.message ?? "")); return e; };
    const get = window.fetch;
    window.fetch = function (what, how) { const url = String(what.url ?? what).slice(-70); say("fetch", url); const p = get.call(this, what, how); p.then((r) => say("  answer", r.status, url), (e) => say("  failed", e.name, url)); return p; };
  });
  await page.goto(net.base.replace(/\/$/, "") + path, { waitUntil: "commit" });
  await page.waitForTimeout(after);
  const mark = net.log.length, at = Date.now();
  await page.reload({ waitUntil: "commit", timeout: 60000 }).catch(() => {});
  let load = 0;
  while (!load && Date.now() - at < limit) { await page.waitForTimeout(100); load = await page.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].loadEventEnd)).catch(() => 0); }
  const s = await page.evaluate(() => ({ now: Math.round(performance.now()), before: JSON.parse(window.__before || "[]"), notes: window.__notes, app: Boolean(window.rgApp) }));
  const film = s.notes.find((n) => /film loadeddata/.test(n))?.split(" ")[0];
  console.log(`${builds[b].split(/[\\/]/).pop().padEnd(14)} ${i + 1}: load ${load || `not within ${limit}`}   film's first frame ${film ?? "-"}`);
  if (trace) { console.log("     before:", s.before.filter((n) => !/avif|webp|svg|png/.test(n)).slice(-9).join("\n             ")); console.log("     now:", s.notes.filter((n) => !/avif|webp|svg|png/.test(n)).slice(0, 14).join("\n          ")); console.log("     asked since:", net.log.slice(mark).slice(0, 14).map((e) => `${e.server} ${e.path.slice(0, 50)} ${e.range} ${e.sent}/${e.size ?? "?"}`).join("\n                  ")); }
  await context.close();
}
await browser.close();
process.exit(0);
