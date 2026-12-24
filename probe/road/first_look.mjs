// The cover's first look, which the page itself asks for in its head (index.html): asked for where it should be and nowhere else, and what if nothing comes of it?
//   node first_look.mjs <dist>[,<dist>…] [--engine=chromium|firefox] [--port=9850] [--latency=80] [--rate=5000 KB/s] [--until=14 s] [--list] [--only=reset,hang] [--there (the second server is asked first, as after a visit that has shown it to be the quicker)]
import http from "node:http"; import { createRequire } from "node:module"; import { basename } from "node:path"; import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os";
import { serve, TRUST } from "./lines.mjs";
const pw = createRequire(import.meta.url)("playwright");
const flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or;
const dists = flags.find((f) => !f.startsWith("--")).split(","), engine = option("engine", "chromium"), port = Number(option("port", 9850)), latency = Number(option("latency", 80)), only = option("only", "").split(",").filter(Boolean), there = flags.includes("--there"), asked = there ? "backup" : "main";
const LIGHT = /hero-background-light\.mp4/, s = (ms) => (ms == null ? "never" : (ms / 1000).toFixed(2));
const nets = [];
for (const [i, dist] of dists.entries()) {
  const line = await serve({ dist, main: port + 20 * i, backup: port + 20 * i + 1, latency, h2: true, inTurn: true, slowStart: true });
  line.limit(Number(option("rate", 5000)), Number(option("rate", 5000)));
  nets.push([basename(dist), line, `https://127.0.0.1:${port + 20 * i}`]);
}
/** A film's first piece may fail in any way that a file can. `after`: bytes of it that come all the same. */
const fails = (kind, more = {}) => ({ path: "/", fault: { match: LIGHT, on: asked, kind, times: 1, ...more } });
const cases = {
  "first visit": { path: "/" }, "second visit": { path: "/", before: true }, "to projects": { path: "/#projects", away: true }, "about": { path: "/about/", away: true }, "publications": { path: "/publications/", away: true },
  "less motion": { path: "/", how: { reducedMotion: "reduce" }, away: true }, "a phone": { path: "/", how: { viewport: { width: 412, height: 839 }, isMobile: engine === "chromium", hasTouch: true, deviceScaleFactor: 2.6 } },
  reset: fails("reset"), hang: fails("hang"), mute: fails("mute"), stall: fails("stall", { after: 60_000 }), cut: fails("cut", { after: 60_000 }), "500": fails("status", { status: 500 }), "404": fails("status", { status: 404 }), html: fails("html"), drop: fails("drop"),
  "no range": fails("updated"), "gone at once": { path: "/", leave: 250 }, "gone and back": { path: "/", leave: 250, back: true },
};
const bad = [];
for (const [name, { path, fault, before, away, how = {}, leave, back }] of Object.entries(cases)) {
  if (only.length && !only.includes(name)) continue;
  for (const [dist, line, base] of nets) {
    line.clear();
    const context = await pw[engine].launchPersistentContext(mkdtempSync(`${tmpdir()}/first-look-`), { viewport: { width: 1440, height: 860 }, ignoreHTTPSErrors: true, ...how,
      ...(engine === "chromium" ? { channel: "chromium", args: [TRUST, "--disable-quic", "--disable-gpu"] } : { headless: !process.env.DISPLAY, firefoxUserPrefs: { "network.dns.localDomains": "stats.renjun.one,renjun-stats.pages.dev" } }) });
    if (there) await context.addInitScript(() => { try { localStorage.setItem("rg-second-first", String(Date.now())); } catch { /* about:blank */ } });
    const wrong = [];
    if (before) { const first = await context.newPage(); await first.goto(base, { waitUntil: "commit" }); await first.waitForTimeout(6000); await first.goto("about:blank"); await first.close(); line.clear(); }
    if (fault) line.faults.push({ ...fault });
    const page = await context.newPage();
    page.on("pageerror", (e) => wrong.push(e.message.slice(0, 140)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|stats|Cross-Origin Request Blocked/.test(m.text())) wrong.push(m.text().slice(0, 140)); });
    await page.goto(base + path, { waitUntil: "commit" });
    const early = await page.evaluate(() => performance.now() && "rgLook" in window).catch(() => null);
    if (leave) { await page.waitForTimeout(leave); await page.evaluate(() => { location.hash = "#projects"; }); if (back) { await page.waitForTimeout(900); await page.evaluate(() => { location.hash = "#home"; }); } }
    const seen = await page.evaluate(async ([away, until]) => {
      let moves = null, frame = null, hand = null;
      while (performance.now() < (away ? 3500 : until) && moves === null && hand === null) {
        await new Promise((r) => setTimeout(r, 30));
        if (Number(document.querySelector("canvas.hero-fallback")?.dataset.frame) > 0) hand = performance.now();
        const v = document.querySelector(".hero-video"); if (!v) continue;
        if (v.readyState >= 2) frame ??= performance.now();
        if (v.currentTime > 0.05) moves ??= performance.now();
      }
      await new Promise((r) => setTimeout(r, 1500));
      while (performance.now() < 9000 && document.querySelector('link[rel="icon"][href^="data:"]')) await new Promise((r) => setTimeout(r, 100)); // five seconds at most
      const v = document.querySelector(".hero-video"), at = v?.currentTime; await new Promise((r) => setTimeout(r, 1000));
      return { moves, frame, hand, goes: v ? v.currentTime !== at : null, src: v?.currentSrc.replace(/.*hero-background-/, "").slice(0, 12) ?? "", left: Boolean(window.rgLook), poster: document.querySelector(".hero-photo")?.naturalWidth ?? 0,
        icons: [...document.querySelectorAll('link[rel="icon"]')].map((l) => l.getAttribute("href").replace(/^.*\/\/[^/]+/, "").slice(0, 22)).join(" "), broken: [...document.images].filter((i) => i.currentSrc && i.complete && !i.naturalWidth).length };
    }, [Boolean(away || (leave && !back)), Number(option("until", 14)) * 1000]);
    if (flags.includes("--list")) line.log.filter((e) => /hero-background-(light|1080)/.test(e.path)).forEach((e) => console.log(`     ${s(e.at - line.log[0].at)} ${e.server} ${e.path.replace(/.*hero-background-/, "").slice(0, 10)} ${e.range} ${e.status ?? ""}`));
    const looks = line.log.filter((e) => LIGHT.test(e.path) && /^bytes=0-\d+$/.test(e.range) && e.server === asked).length;
    const first = line.log.find((e) => LIGHT.test(e.path)), program = line.log.find((e) => /assets\/index-.*js/.test(e.path)), ahead = first && program ? program.at - first.at : null;
    const ok = !wrong.length && !seen.broken && /^\/favicon-32/.test(seen.icons) && (away ? !early && !(seen.moves > 0) && !looks : leave && !back ? true : (seen.moves !== null && seen.goes) || seen.hand !== null);
    if (!ok) bad.push(`${name} ${dist}`);
    console.log(`${ok ? "ok " : "BAD"} ${name.padEnd(14)} ${dist.padEnd(11)} look in the head ${early ? "yes" : "no "}  looks ${looks}${ahead === null ? "" : ` ${ahead >= 0 ? "before" : "after"} the program`}  first frame ${s(seen.frame)}  moves ${s(seen.moves)}  ${seen.hand !== null ? `drawn by hand from ${s(seen.hand)}` : seen.goes ? "goes on" : "stands"}  ${seen.src}  poster ${seen.poster}  icons ${seen.icons}${seen.left ? "  LOOK LEFT OVER" : ""}${wrong.length ? `  ERRORS ${wrong.join(" | ")}` : ""}`);
    await page.goto("about:blank").catch(() => {}); await context.close();
  }
}
console.log(bad.length ? `BAD: ${bad.join(", ")}` : "all well");
process.exit(0);
