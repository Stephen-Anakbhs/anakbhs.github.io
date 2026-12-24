// Project films that arrive ahead of the visitor (lib/film.ts, `ahead`): what they take, from whom, and what is left of it
// when the visitor goes on, comes back, opens a card, hides the tab, or the line fails.
//   node round20.mjs <dist> [engine] [--only a,b] [--port N] [--chip] (--chip: Chromium with the graphics chip) [--long 40]
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { statSync } from "node:fs";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const flag = (name) => { const at = argv.indexOf(`--${name}`); if (at < 0) return false; argv.splice(at, 1); return true; };
const only = option("only", "").split(",").filter(Boolean), port = Number(option("port", 9600)), long = Number(option("long", 40)), chip = flag("chip"), live = flag("live");
const dist = resolve(argv[0]), engine = argv[1] ?? "chromium";
const net = await serve({ dist, main: port, backup: port + 1, latency: 40 });
const base = `http://127.0.0.1:${port}`;
const launch = {
  chromium: { args: ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", ...(chip ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : ["--disable-gpu"])] },
  firefox: { firefoxUserPrefs: { "network.dns.localDomains": "stats.renjun.one,renjun-stats.pages.dev" } },
  webkit: {},
}[engine];
const browser = await playwright[engine].launch(launch);
// The browser's own first page is slow: not one of the checks.
{ const page = await browser.newPage(); await page.goto(base).catch(() => {}); await page.waitForTimeout(1500); await page.close(); }
let failed = 0, passed = 0;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const FILM = /(bus|wheel|hand)-film-card\.(mp4|webm)/, LARGE = /film-detail/;
const sizeOf = (path) => statSync(join(dist, "media", /[^/]+\.(mp4|webm)/.exec(path)[0])).size;
/** What has been asked for of the films, one after the other. */
const asked = (what = FILM) => net.log.filter((e) => what.test(e.path) && e.method !== "OPTIONS").map((e) => ({ at: e.at, film: /(\w+)-film/.exec(e.path)?.[1], path: e.path, server: e.server, from: Number(/=(\d+)/.exec(e.range)?.[1] ?? 0), sent: e.sent, status: e.status ?? 0, fault: e.fault }));
/** How often each film has come, in whole films. */
const shares = (list = asked()) => { const sums = {}; for (const e of list) { sums[e.film] ??= { sent: 0, size: sizeOf(e.path), asks: 0 }; sums[e.film].sent += e.sent; sums[e.film].asks += 1; } return Object.fromEntries(Object.entries(sums).map(([film, { sent, size, asks }]) => [film, { times: +(sent / size).toFixed(2), asks }])); };
const said = (list = asked()) => `${Object.entries(shares(list)).map(([film, { times, asks }]) => `${film} ${times} times in ${asks}`).join(", ") || "none"}`;
const tellAll = (list = asked()) => list.map((e) => `${(e.at / 1000).toFixed(1)} s ${e.film} ${e.server} from ${Math.round(e.from / 1000)} KB: ${Math.round(e.sent / 1000)}${e.fault ? ` ${e.fault}` : ""}`).join(" · ");

async function test(name, run, context = {}, own = browser) {
  if (only.length && !only.includes(name)) return;
  net.faults.length = 0; net.log.length = 0; net.limit(0);
  const visit = await own.newContext({ viewport: { width: 1280, height: 800 }, ...context }), page = await visit.newPage();
  await visit.addInitScript(() => {
    // Every film: when it first moved, and each time it stood still while it should have been moving.
    const films = window.__films = {};
    let clock = 0, last = performance.now(); // runs only while the page does
    window.__page = [];
    const look = () => {
      const now = performance.now();
      if (now - last > 250) window.__page.push([Math.round(last), Math.round(now - last)]);
      clock += Math.min(now - last, 60); last = now;
      for (const video of document.querySelectorAll("video")) {
        const name = /hero-background/.test(video.currentSrc) ? "cover" : /(\w+)-film-card/.exec(video.currentSrc)?.[1]; if (!name) continue;
        const film = films[name] ??= { began: Math.round(now), moved: 0, at: -1, since: clock, still: [], light: false };
        film.light = /light/.test(video.currentSrc);
        const onScreen = name === "cover" ? document.documentElement.dataset.view !== "content" : (() => { const { top, bottom } = video.parentElement.getBoundingClientRect(); return bottom > 0 && top < innerHeight; })();
        if (video.currentTime !== film.at || !onScreen || document.hidden) {
          if (film.moved && clock - film.since > 400 && film.at !== -1 && film.was) film.still.push([Math.round(now - (clock - film.since)), Math.round(clock - film.since)]);
          if (video.currentTime > 0.05 && video.currentTime !== film.at && !film.moved) film.moved = Math.round(now);
          film.at = video.currentTime; film.since = clock;
        }
        film.was = onScreen && !document.hidden;
        film.now = { paused: video.paused, state: video.networkState, ready: video.readyState, time: +video.currentTime.toFixed(2), stood: Math.round(clock - film.since) };
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const errors = [], notes = [];
  page.on("pageerror", (error) => { errors.push(error.message.slice(0, 200)); });
  const ok = (what, good, detail = "") => { notes.push(`${good ? "ok" : "NOT"} ${what}${detail !== "" ? ` (${detail})` : ""}`); if (good) passed += 1; else failed += 1; };
  const note = (what) => notes.push(`   ${what}`);
  try { await run(page, ok, note, visit); } catch (error) { failed += 1; notes.push(`NOT finished: ${String(error).slice(0, 300)}`); }
  if (errors.length) { failed += 1; notes.push(`NOT without errors: ${errors.slice(0, 3).join(" | ")}`); }
  console.log(`${notes.some((n) => n.startsWith("NOT")) ? "✗" : "✓"} ${name}\n    ${notes.join("\n    ")}`);
  await visit.close();
}
const films = (page) => page.evaluate(() => window.__films);
const open = async (page, path = "/?scene=stone") => { await page.goto(base + path, { waitUntil: "commit" }); await page.waitForFunction(() => window.rgApp && document.getElementById("root")?.firstChild, null, { timeout: 60_000 }); };
const goTo = (page, name) => page.evaluate((name) => { const link = [...document.querySelectorAll("nav a, .nav-links a, .mobile-menu a")].find((a) => a.textContent.trim() === name); if (link) link.click(); else throw new Error(`no ${name}`); }, name);
const now = (page) => page.evaluate(() => performance.now());
/** Waits until the films on the way are all here, or so many seconds. */
async function settled(seconds, number = 3) { for (let i = 0; i < seconds * 2; i++) { await wait(500); const s = shares(); if (Object.keys(s).length >= number && Object.values(s).every(({ times }) => times > 0.97)) return true; } return false; }
/** Until so much of one film is here (a share of it). */
async function until(film, share, seconds = 60) { for (let i = 0; i < seconds * 10; i++) { const { times } = shares()[film] ?? { times: 0 }; if (times >= share) return times; await wait(100); } throw new Error(`${film} did not reach ${share}: ${said()}`); }
/** The first film on its way. */
async function first(share, seconds = 60) { for (let i = 0; i < seconds * 10; i++) { const at = Object.entries(shares()).find(([, { times }]) => times >= share); if (at) return at[0]; await wait(100); } throw new Error(`no film reached ${share}: ${said()}`); }
/** Goes to the projects and tells how long each film that is on the screen took to move. */
async function projects(page, seconds = 12) {
  const from = await now(page), before = await films(page);
  await goTo(page, "Projects");
  const seen = {}; let turned = 0;
  for (let i = 0; i < seconds * 10; i++) {
    await wait(100);
    const all = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".showcase-card video")].map((v) => { const { top, bottom } = v.parentElement.getBoundingClientRect(); return [/(\w+)-film-card/.exec(v.currentSrc)?.[1] ?? "?", { on: bottom > 0 && top < innerHeight, time: v.currentTime, paused: v.paused }]; })));
    const t = await now(page);
    for (const [name, { on, time, paused }] of Object.entries(all)) if (name !== "?" && on && !paused && time > (before[name]?.at > 0 ? before[name].at + 0.05 : 0.05)) seen[name] ??= Math.round(t - from);
    if (!turned && await page.evaluate(() => document.documentElement.dataset.view === "content")) turned = Math.round(t - from);
    const shown = Object.entries(all).filter(([, { on }]) => on).map(([name]) => name);
    if (i > 15 && shown.length && shown.every((name) => seen[name])) break;
  }
  return seen;
}
const stood = (film, after = 0) => (film?.still ?? []).filter(([at]) => at >= after);
const sum = (list) => list.reduce((all, [, ms]) => all + ms, 0);

// ---------- the cover, for long ----------
for (const rate of [300, 400, 550, 800, 1200, 2500, 8000]) await test(`cover-for-long-at-${rate}-KB`, async (page, ok, note) => {
  net.limit(rate);
  await open(page);
  await wait(long * 1000);
  const { cover } = await films(page), list = asked();
  note(`cover film${cover.light ? ", the light one," : ""} moved at ${cover.moved} ms, stood still ${stood(cover).length} times, ${sum(stood(cover))} ms in all; project films: ${said()}`);
  if (list.length) note(tellAll(list.slice(0, 14)) + (list.length > 14 ? ` … ${list.length} in all` : ""));
  if (!live) ok("nothing comes more than once", Object.values(shares()).every(({ times }) => times < 1.12), said());
  ok("the cover's film does not stop once it moves", sum(stood(cover)) < 700, JSON.stringify(stood(cover)));
  const seen = await projects(page);
  note(`in Projects they move after ${JSON.stringify(seen)} ms`);
  await wait(1500);
  if (!live) ok("nothing comes twice afterwards either", Object.values(shares()).every(({ times }) => times < 1.12), said());
});

// ---------- going on before they are here ----------
await test("gone-on-half-way-and-back", async (page, ok, note) => {
  net.limit(900); await open(page);
  const film = await first(0.35); note(`${film} is on its way, ${said()}`);
  await goTo(page, "About"); await wait(6000); note(`after 6 s in About: ${said()}`);
  const seen = await projects(page, 20); note(`in Projects they move after ${JSON.stringify(seen)} ms`);
  await settled(40); note(tellAll());
  ok("each film comes about once", Object.values(shares()).every(({ times }) => times < (engine === "chromium" ? 1.12 : 1.55)), said());
  const all = await films(page); ok("they move on without a stop", Object.entries(all).filter(([n]) => n !== "cover").every(([, f]) => sum(stood(f)) < 1500), JSON.stringify(Object.fromEntries(Object.entries(all).map(([n, f]) => [n, f.still]))));
});
await test("projects-and-cover-in-turns", async (page, ok, note) => {
  net.limit(700); await open(page); await wait(3000);
  for (let i = 0; i < 4; i++) { await goTo(page, "Projects"); await wait(2500); await page.evaluate(() => { location.hash = "#home"; }); await wait(2500); }
  const seen = await projects(page, 25); note(`in Projects they move after ${JSON.stringify(seen)} ms`);
  await settled(40); note(tellAll()); note(`cover: ${asked(/hero-background/).map((e) => `${e.server} from ${Math.round(e.from / 1000)}: ${Math.round(e.sent / 1000)}`).join(" · ")}`);
  ok("each film comes about once", Object.values(shares()).every(({ times }) => times < (engine === "chromium" ? 1.12 : 2.1)), said());
  await wait(2000); const all = await films(page);
  ok("those on the screen move", (await page.evaluate(() => [...document.querySelectorAll(".showcase-card video")].filter((v) => { const { top, bottom } = v.parentElement.getBoundingClientRect(); return bottom > 100 && top < innerHeight - 100; }).every((v) => !v.paused && v.currentTime > 0))), JSON.stringify(Object.fromEntries(Object.entries(all).map(([n, f]) => [n, f.now]))));
});
await test("a-card-opened-half-way", async (page, ok, note) => {
  net.limit(900); await open(page); const film = await first(0.2); note(`${film} is on its way`);
  await goTo(page, "Projects"); await wait(1200);
  await page.evaluate(() => document.querySelector(".showcase-image").click()); await page.waitForFunction(() => document.querySelector("dialog[open]"), null, { timeout: 5000 });
  await wait(9000); note(`with the card open: ${said()}; large: ${said(asked(LARGE))}`);
  const large = await page.evaluate(() => [...document.querySelectorAll("dialog[open] video")].map((v) => ({ paused: v.paused, time: v.currentTime })));
  ok("the card's own film moves", !large.length || large.some((v) => !v.paused && v.time > 0), JSON.stringify(large));
  await page.keyboard.press("Escape"); await wait(500);
  for (let i = 0; i < 60; i++) { await wait(500); if (await page.evaluate(() => [...document.querySelectorAll(".showcase-card video")].filter((v) => { const { top, bottom } = v.parentElement.getBoundingClientRect(); return bottom > 100 && top < innerHeight - 100; }).every((v) => !v.paused && v.currentTime > 0.1))) break; }
  const at = await films(page); ok("back on the page, those on the screen move", Object.values(at).some((f) => !f.now.paused), JSON.stringify(Object.fromEntries(Object.entries(at).map(([n, f]) => [n, f.now]))));
  await settled(30); note(tellAll());
  ok("each film comes about once", Object.values(shares()).every(({ times }) => times < (engine === "chromium" ? 1.12 : 2.1)), said());
});
await test("another-page-half-way", async (page, ok, note) => {
  net.limit(900); await open(page); const film = await first(0.3); note(`${film} is on its way`);
  const before = net.log.length;
  await page.evaluate(() => { const link = [...document.querySelectorAll("a")].find((a) => /\/publications/.test(a.getAttribute("href") ?? "")); link.click(); });
  await wait(4000); note(`at ${page.url().replace(base, "")}: ${said()}`);
  const then = asked().map((e) => e.sent); await wait(2500); const later = asked().map((e) => e.sent);
  ok("no film goes on arriving there", then.join() === later.join(), `${then} → ${later}`);
  await page.goBack(); await wait(1500); const seen = await projects(page, 25); note(`back, in Projects they move after ${JSON.stringify(seen)} ms; ${net.log.length - before} requests since`);
  await settled(30); note(tellAll());
  ok("each film comes about once", Object.values(shares()).every(({ times }) => times < (engine === "chromium" ? 1.12 : 2.1)), said());
});

// ---------- who does not get them ----------
const none = (name, run, context, own) => test(name, async (page, ok, note, visit) => { await run?.(page, visit); await wait(500); ok("no project film is asked for on the cover", !asked().length, `${said()}`); const { cover } = await films(page); note(`cover: ${JSON.stringify(cover?.now)}`); }, context, own);
if (engine === "chromium") await none("a-phone", async (page) => { await open(page); await wait(14_000); }, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
if (engine === "chromium") await none("a-tablet-on-its-side", async (page) => { await open(page); await wait(14_000); }, { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
if (engine === "firefox" && (!only.length || only.includes("touch-only"))) {
  const touch = await playwright.firefox.launch({ firefoxUserPrefs: { ...launch.firefoxUserPrefs, "ui.primaryPointerCapabilities": 1, "ui.allPointerCapabilities": 1 } });
  await none("touch-only", async (page) => { await open(page); await wait(14_000); }, {}, touch); await touch.close();
}
if (engine === "webkit") await none("safari", async (page) => { await open(page); await wait(14_000); });
if (engine === "chromium") await none("saves-data", async (page, visit) => { await visit.addInitScript(() => { Object.defineProperty(navigator.connection, "saveData", { get: () => true }); }); await open(page); await wait(14_000); });
await none("wants-no-motion", async (page) => { await open(page); await wait(12_000); }, { reducedMotion: "reduce" });
await none("a-slow-line", async (page) => { net.limit(130); await open(page); await wait(35_000); });
await test("a-hidden-tab", async (page, ok, note) => {
  net.limit(3000);
  await page.addInitScript(() => { window.__hidden = false; Object.defineProperty(document, "hidden", { get: () => window.__hidden }); Object.defineProperty(document, "visibilityState", { get: () => (window.__hidden ? "hidden" : "visible") }); window.__hide = (hidden) => { window.__hidden = hidden; document.dispatchEvent(new Event("visibilitychange")); }; });
  await open(page); await page.evaluate(() => __hide(true)); const already = asked().length; await wait(12_000);
  ok("none is begun while nobody looks", asked().length === already, said());
  await page.evaluate(() => __hide(false)); const all = await settled(25); ok("they come once somebody does", all, said());
  await page.evaluate(() => __hide(true)); await wait(3000); await page.evaluate(() => __hide(false)); await wait(1500);
  const { cover } = await films(page); ok("the cover's film goes on", !cover.now.paused && cover.now.stood < 500, JSON.stringify(cover.now));
  const seen = await projects(page); note(`in Projects they move after ${JSON.stringify(seen)} ms`); ok("nothing came twice", Object.values(shares()).every(({ times }) => times < 1.12), said());
});

// ---------- when something is wrong ----------
for (const [name, fault] of [["never-answered", { kind: "hang" }], ["fall-silent-half-way", { kind: "stall", after: 900_000 }], ["cut-off-half-way", { kind: "cut", after: 900_000 }], ["refused", { kind: "status", status: 503 }], ["missing", { kind: "status", status: 404 }]]) await test(`films-${name}-here`, async (page, ok, note) => {
  net.limit(4000); net.faults.push({ match: FILM, on: "main", ...fault }); await open(page);
  const all = await settled(75); note(tellAll(asked().slice(0, 16))); ok("they come from the second server, unasked", all, said());
  ok("without a storm", asked().length < 25, asked().length);
  const seen = await projects(page); note(`in Projects they move after ${JSON.stringify(seen)} ms`); ok("and move at once", Object.keys(seen).length > 0 && Object.values(seen).every((ms) => ms < 2500), JSON.stringify(seen));
});
await test("films-hang-on-both-then-come", async (page, ok, note) => {
  net.limit(4000); net.faults.push({ match: FILM, on: "both", kind: "hang" }); await open(page); await wait(45_000);
  const { cover } = await films(page); ok("the cover's film does not stop", sum(stood(cover)) < 700, JSON.stringify(stood(cover)));
  note(`${asked().length} requests in 45 s`); ok("few requests meanwhile", asked().length < 16, asked().length);
  net.faults.length = 0; const seen = await projects(page, 25); note(`the line is well again: in Projects they move after ${JSON.stringify(seen)} ms`);
  ok("they move", Object.keys(seen).length > 0, JSON.stringify(seen));
});
await test("films-refused-on-both-for-a-minute", async (page, ok, note) => {
  net.limit(4000); net.faults.push({ match: FILM, on: "both", kind: "reset" }); await open(page); await wait(60_000);
  const number = asked().length, tries = number / (engine === "firefox" ? 20 : 2); note(`${number} requests in a minute, ${Math.round(tries)} tries for the three films`); ok("no storm", tries < 40, tries);
  net.faults.length = 0; const seen = await projects(page, 40); note(`well again: in Projects they move after ${JSON.stringify(seen)} ms`); ok("they move", Object.keys(seen).length > 0, JSON.stringify(seen));
});
await test("no-line-for-a-while", async (page, ok, note, visit) => {
  net.limit(900); await open(page); const film = await first(0.25); await visit.setOffline(true); await wait(20_000); const during = asked().length; await visit.setOffline(false);
  const { cover } = await films(page); note(`${film} was on its way; the cover stood still ${JSON.stringify(stood(cover))}, ${JSON.stringify(cover.now)}`);
  const all = await settled(60); ok("they come once the line is back", all, said()); note(tellAll(asked().slice(0, 16)));
  ok("without a storm", asked().length < 30, `${during} by the end of it, ${asked().length} in all`);
  const seen = await projects(page); ok("and move", Object.keys(seen).length > 0, JSON.stringify(seen));
});
await test("films-the-browser-may-not-play", async (page, ok, note) => {
  // The visitor's browser starts no video by itself: every film is drawn by hand, from a copy fetched for that.
  await page.addInitScript(() => { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("no", "NotAllowedError")); }; });
  net.limit(4000); await open(page); await wait(15_000); note(`on the cover: ${said()}`);
  await goTo(page, "Projects"); await wait(9000); note(tellAll());
  const shown = await page.evaluate(() => [...document.querySelectorAll(".showcase-card .transparent-video")].filter((e) => { const { top, bottom } = e.getBoundingClientRect(); return bottom > 100 && top < innerHeight - 100; }).map((e) => e.dataset.playing));
  ok("those on the screen move", shown.length > 0 && shown.every((p) => p === "true"), shown.join());
  ok("no film comes three times", Object.values(shares()).every(({ times }) => times < 2.2), said());
});
await test("the-page-turned-anew-half-way", async (page, ok, note) => {
  net.limit(900); await open(page); await first(0.3); const from = Date.now();
  await page.reload({ waitUntil: "load", timeout: 60_000 }); note(`load after ${Date.now() - from} ms`); ok("the tab stops turning soon", Date.now() - from < 2500, Date.now() - from);
  const number = asked().length; await wait(400); const orphans = asked().slice(0, number).map((e) => e.sent); await wait(1500);
  ok("nothing of the page before goes on arriving", orphans.join() === asked().slice(0, number).map((e) => e.sent).join(), `${orphans}`);
});
await browser.close();
await net.close?.();
console.log(`${engine}${chip ? " with the chip" : ""} ${dist.split(/[\\/]/).pop()}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
