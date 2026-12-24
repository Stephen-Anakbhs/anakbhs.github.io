// How the page gets its program (index.html, data-app): by the pace of the two servers, and whatever goes wrong with either.
//   node round19.mjs <dist> [engine] [--only a,b] [--port N]
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 5420));
const dist = resolve(argv[0]), engine = argv[1] ?? "chromium";
let change = (html) => html;
const net = await serve({ dist, main: port, backup: port + 1, latency: 40, page: (html) => change(html) });
const base = `http://127.0.0.1:${port}`, PROGRAM = /assets\/index-.*js/;
const args = engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", "--disable-gpu"] : [];
const browser = await playwright[engine].launch({ args });
// The browser's own first page is slow: not one of the checks.
{ const page = await browser.newPage(); await page.goto(base).catch(() => {}); await page.waitForTimeout(1500); await page.close(); }
let failed = 0, passed = 0;
async function test(name, run, context = {}) {
  if (only.length && !only.includes(name)) return;
  net.faults.length = 0; net.log.length = 0; net.limit(0); change = (html) => html;
  const own = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...context }), page = await own.newPage();
  await own.addInitScript(() => {
    window.__t = {};
    const look = setInterval(() => {
      if (window.rgProgram && !__t.asked) { __t.asked = 1; rgProgram.then((server) => { __t.here = Math.round(performance.now()); __t.from = server; }); }
      if (window.rgApp && !__t.runs) __t.runs = Math.round(performance.now());
      if (document.getElementById("root")?.firstChild && !__t.page) { __t.page = Math.round(performance.now()); clearInterval(look); }
    }, 10);
  });
  const errors = [], notes = [];
  page.on("pageerror", (error) => { errors.push(error.message.slice(0, 200)); });
  const ok = (what, good, detail = "") => { notes.push(`${good ? "ok" : "NOT"} ${what}${detail !== "" ? ` (${detail})` : ""}`); if (good) passed += 1; else failed += 1; };
  try { await run(page, ok, own, errors); } catch (error) { failed += 1; notes.push(`NOT finished: ${String(error).slice(0, 300)}`); }
  if (errors.length) { failed += 1; notes.push(`NOT without errors: ${errors.slice(0, 3).join(" | ")}`); }
  console.log(`${notes.some((n) => n.startsWith("NOT")) ? "✗" : "✓"} ${name}\n    ${notes.join("\n    ")}`);
  await own.close();
}
const wait = (page, ms) => page.waitForTimeout(ms);
/** Opens it and tells when the page was there (ms), which server its program came from and what was asked for. */
async function open(page, path = "/", most = 30_000) {
  await page.goto(base + path, { waitUntil: "commit" });
  await page.waitForFunction(() => window.__t?.page, null, { timeout: most });
  return told(page);
}
const told = async (page) => {
  const t = await page.evaluate(() => ({ ...window.__t, server: window.rgServer, pace: window.rgPace, plain: Boolean(document.querySelector(".plain-page")) }));
  const asked = net.log.filter((e) => PROGRAM.test(e.path)).map((e) => ({ server: e.server, sent: Math.round(e.sent / 1000), fault: e.fault }));
  return { ...t, asked, said: `${JSON.stringify(t)} asked ${asked.map((a) => `${a.server} ${a.sent} KB${a.fault ? ` ${a.fault}` : ""}`).join(", ")}` };
};
const forbid = (policy) => { change = (html) => html.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`); };

// ---------- as it should be ----------
await test("nothing-wrong", async (page, ok) => {
  const t = await open(page); await wait(page, 1500); const later = await told(page);
  ok("the program is asked for once, here", later.asked.length === 1 && later.asked[0].server === "main" && t.from === 0 && t.server === 0, later.said);
  ok("the tag for forbidden scripts is put away", await page.evaluate(() => Boolean(document.querySelector("body > template")?.content.querySelector("iframe[srcdoc]")) && !document.querySelector("iframe[srcdoc]")));
});
await test("a-second-visit", async (page, ok, own) => {
  await open(page); await wait(page, 800); net.log.length = 0; await page.goto("about:blank");
  const again = await own.newPage(), t = await open(again);
  ok("comes from what the browser has kept", t.asked.length === 0, t.said);
});
await test("a-copy-about-to-go-stale", async (page, ok, own) => {
  // The site lets browsers keep a file for ten minutes, and it may have lain on the way for nine and a half of them.
  net.faults.push({ match: PROGRAM, on: "main", kind: "headers", headers: { age: "570" } });
  const t = await open(page); await wait(page, 800); const later = await told(page);
  ok("is run without asking about it", later.asked.length === 1 && t.from === 0, later.said);
  net.log.length = 0; await page.goto("about:blank"); const again = await own.newPage(), next = await open(again);
  ok("on the next visit as well", next.asked.length === 0, next.said);
});
await test("a-copy-the-browser-does-not-give-again", async (page, ok) => {
  net.faults.push({ match: PROGRAM, on: "main", kind: "headers", headers: { vary: "*" }, times: 1 }, { match: PROGRAM, on: "main", kind: "hang" });
  const t = await open(page); ok("the program runs all the same", t.from === 0 && t.page < 3200, t.said);
});
// ---------- by the pace ----------
await test("this-site-a-hundred-times-as-slow", async (page, ok, own) => {
  net.limit(25, 2000);
  const t = await open(page);
  ok("the second server's copy, within three seconds", t.from === 1 && t.server === 1 && t.page < 3000, t.said);
  ok("this site's is called off", t.asked.find((a) => a.server === "main").sent < 60);
  await page.close(); net.log.length = 0; const again = await own.newPage(), next = await open(again, "/?x=1");
  ok("the next visit begins there", next.from === 1 && !next.asked.some((a) => a.server === "main"), next.said);
  await again.close(); net.log.length = 0; const later = await own.newPage(); await later.addInitScript(() => localStorage.setItem("rg-second-first", String(Date.now() - 4 * 864e5)));
  const old = await open(later, "/?x=2"); ok("days later this site has its chance again", old.asked[0]?.server === "main", old.said);
});
await test("the-second-server-a-hundred-times-as-slow", async (page, ok) => {
  net.limit(2000, 25); const t = await open(page); ok("this site's copy", t.from === 0 && t.page < 2500, t.said);
});
await test("a-slow-line-of-ones-own", async (page, ok) => {
  net.limit(160); const t = await open(page), second = t.asked.find((a) => a.server === "backup");
  ok("this site's copy, and hardly anything of the other", t.from === 0 && (second?.sent ?? 0) < 45, t.said);
});
await test("this-site-slows-down-half-way", async (page, ok) => {
  net.limit(400, 400); setTimeout(() => net.limit(6, 400), 900);
  const t = await open(page); ok("the second server's copy", t.from === 1 && t.page < 5000, t.said);
});
// ---------- when something is wrong ----------
const MAIN = { match: PROGRAM, on: "main" }, BOTH = { match: PROGRAM, on: "both" };
for (const [name, fault, most] of [["hangs", { kind: "hang" }, 2500], ["answers-and-falls-silent", { kind: "mute" }, 2500], ["stops-half-way", { kind: "stall", after: 90_000 }, 2500], ["is-cut-off", { kind: "cut", after: 90_000 }, 2500], ["is-refused", { kind: "reset" }, 2500], ["is-gone", { kind: "status", status: 404 }, 2500], ["is-a-web-page", { kind: "html" }, 2500], ["is-short-without-a-word", { kind: "short" }, 2500]]) await test(`this-site's-copy-${name}`, async (page, ok) => {
  net.faults.push({ ...MAIN, ...fault });
  const t = await open(page); ok("the second server's", t.from === 1 && t.server === 1 && !t.plain && t.page < most, t.said);
  await wait(page, 1500); ok("and no reload", await page.evaluate(() => Boolean(window.__t.page) && performance.getEntriesByType("navigation")[0].type === "navigate"));
});
await test("this-site's-copy-is-spoiled", async (page, ok, own, errors) => {
  net.faults.push({ ...MAIN, kind: "wrong" });
  const t = await open(page); ok("the second server's, once the first has not run", t.server === 1 && !t.plain, t.said);
  ok("one error, the browser's", errors.length === 1, errors.join(" | ")); errors.length = 0;
});
await test("both-copies-are-spoiled", async (page, ok, own, errors) => {
  net.faults.push({ ...BOTH, kind: "wrong" });
  await page.goto(base, { waitUntil: "commit" }); await page.waitForSelector(".plain-page", { timeout: 15_000 }); ok("the page as text", true); errors.length = 0;
});
await test("a-line-that-writes-into-every-program", async (page, ok) => {
  net.faults.push({ ...BOTH, kind: "altered" }); const t = await open(page); ok("it runs all the same", !t.plain && t.page < 4000, t.said);
});
await test("both-hang-once", async (page, ok) => {
  net.faults.push({ ...BOTH, kind: "hang", times: 2 }); const t = await open(page); ok("asked for again by itself", t.page < 16_000, t.said);
});
await test("both-are-refused-for-six-seconds", async (page, ok) => {
  net.faults.push({ ...BOTH, kind: "reset" }); setTimeout(() => { net.faults.length = 0; }, 6000);
  const t = await open(page); ok("there soon after", t.page < 15_500, t.said);
});
await test("the-connection-goes-and-comes", async (page, ok, own) => {
  net.faults.push({ ...BOTH, kind: "hang", times: 1 });
  await page.goto(base, { waitUntil: "commit" }); await wait(page, 200); await own.setOffline(true); await wait(page, 4000); await own.setOffline(false);
  await page.waitForFunction(() => window.__t?.page, null, { timeout: 15_000 }); const t = await told(page); ok("there soon after it is back", t.page < 9000, t.said);
});
await test("a-page-from-before-an-update", async (page, ok) => {
  let first = true;
  change = (html) => { if (!first) return html; first = false; return html.replace(/index-[\w-]+\.js/g, "index-OLD12345.js"); };
  await page.goto(base, { waitUntil: "commit" }); await page.waitForFunction(() => window.__t?.page && !document.querySelector("script[data-app]").dataset.path.includes("OLD12345"), null, { timeout: 12_000 });
  const t = await told(page); ok("is loaded anew, once", await page.evaluate(() => performance.getEntriesByType("navigation")[0].type === "reload"), t.said);
});
await test("neither-ever-comes", async (page, ok) => {
  net.faults.push({ ...BOTH, kind: "hang" });
  await page.goto(base, { waitUntil: "commit" }); await page.waitForSelector("#boot-note:not([hidden])", { timeout: 9000 }); const at = await page.evaluate(() => performance.now());
  ok("the page says so after five seconds", at > 4900 && at < 6500, `${Math.round(at)} ms`);
  await page.click("#boot-note button"); await wait(page, 500); const before = net.log.length; await wait(page, 12_000);
  ok("the text is there, and nothing is asked for any more", await page.evaluate(() => Boolean(document.querySelector(".plain-page"))) && net.log.length === before && await page.evaluate(() => !document.querySelector(".hero-video") || true));
});
// ---------- networks and extensions that forbid things ----------
for (const [name, policy] of [["scripts-in-the-page-forbidden", "script-src 'self' http: https: blob:"], ["everything-but-its-own-forbidden", "default-src 'self' http: https: data: blob:; script-src 'self'; style-src 'unsafe-inline' 'self'"], ["scripts-out-of-memory-forbidden", "script-src 'self' 'unsafe-inline' http: https:"], ["eval-forbidden", "script-src 'self' 'unsafe-inline' http: https: blob:"]]) await test(name, async (page, ok, own, errors) => {
  forbid(policy); const t = await open(page); await wait(page, 1500); const later = await told(page);
  ok("the program runs", !t.plain, t.said);
  if (/^(scripts-in|everything)/.test(name)) { // a frame has put it into the page, and says so by an error of its own
    ok("put there once", await page.evaluate(() => document.querySelectorAll('head > script[type="module"]').length) === 1); errors.splice(0, errors.length, ...errors.filter((e) => e !== "The page has its program now."));
  }
  ok("without being fetched more often than it must", later.asked.length <= (name.includes("memory") ? 2 : 1), String(later.asked.length));
});
await test("nothing-holds-the-tab", async (page, ok) => {
  // Neither the program that hangs here nor the tag for forbidden scripts: the browser is done with the page all the same.
  net.faults.push({ ...MAIN, kind: "hang" }); await open(page);
  await page.waitForFunction(() => performance.getEntriesByType("navigation")[0].loadEventEnd > 0, null, { timeout: 8000 }).catch(() => {});
  const t = await told(page), end = await page.evaluate(() => performance.getEntriesByType("navigation")[0].loadEventEnd);
  ok("the page counts as loaded", end > 0, `${Math.round(end)} ms`); ok("asked for once at each", t.asked.length === 2, t.said);
});
await test("nothing-may-be-kept", async (page, ok) => {
  await page.addInitScript(() => { for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get() { throw new DOMException("denied", "SecurityError"); } }); });
  const t = await open(page); ok("the program runs", !t.plain && t.from === 0, t.said);
});
await browser.close();
console.log(`${passed} right, ${failed} wrong`);
process.exit(failed ? 1 : 0);
