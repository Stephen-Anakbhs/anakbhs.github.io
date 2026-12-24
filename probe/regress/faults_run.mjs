// Breaks one thing after another between the site and the visitor and looks at what the visitor sees.
//   node faults_run.mjs <dist> [--engine chromium|firefox|webkit] [--only name,name] [--at-once 4] [--shots dir] [--mobile]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { serve } from "./faults.mjs";
const require = createRequire(import.meta.url);
const playwright = require("./playwright.cjs");
const dist = process.argv[2];
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const engine = option("engine", "chromium"), only = option("only", ""), atOnce = Number(option("at-once", 4)), shots = option("shots", "");
const mobile = process.argv.includes("--mobile"), h2 = !process.argv.includes("--h1");
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PICTURE = /\/media\/.*\.(avif|webp|png|jpe?g|svg)$/;
const LOGO = /\/media\/derived\/.*logo/;
const FILM = /hero-background/;
const PROGRAM = /\/assets\/index-.*\.js$/;
const content = "/?scene=stone#about";

/** What each case must end with: all pictures here (`pictures`), the film moving (`film`), the program there (`program`). */
const cases = {
  "nothing wrong, cover": { path: "/", ms: 8000, film: true, program: true },
  "nothing wrong, content": { path: content, ms: 8000, pictures: true, program: true },

  "logos reset once": { path: content, ms: 9000, faults: [{ match: LOGO, on: "main", kind: "reset", times: 3 }], pictures: true },
  "logos never answered here": { path: content, ms: 14000, faults: [{ match: LOGO, on: "main", kind: "hang" }], pictures: true },
  "every picture never answered here": { path: content, ms: 24000, faults: [{ match: PICTURE, on: "main", kind: "hang" }], pictures: true },
  "every picture 404 here": { path: content, ms: 12000, faults: [{ match: PICTURE, on: "main", kind: "status", status: 404 }], pictures: true },
  "every picture 503 on both, twice each": { path: content, ms: 30000, faults: [{ match: PICTURE, on: "both", kind: "status", status: 503, times: 120 }], pictures: true },
  "every picture cut half way here": { path: content, ms: 15000, faults: [{ match: PICTURE, on: "main", kind: "cut", after: 5000 }], pictures: true },
  "every picture stalls half way here": { path: content, ms: 40000, faults: [{ match: PICTURE, on: "main", kind: "stall", after: 5000 }], pictures: true },
  "every picture spoiled here": { path: content, ms: 20000, faults: [{ match: PICTURE, on: "main", kind: "wrong" }], pictures: true },
  "the site was updated meanwhile": { path: content, ms: 12000, faults: [{ match: PICTURE, on: "main", kind: "updated" }, { match: PICTURE, on: "backup", kind: "status", status: 404 }], pictures: true },
  "a web page instead of every picture here": { path: content, ms: 15000, faults: [{ match: PICTURE, on: "main", kind: "html" }], pictures: true },
  "pictures dead on both": { path: content, ms: 20000, faults: [{ match: PICTURE, on: "both", kind: "reset" }], pictures: "or stand-in", calm: 700 },
  "pictures hang on both": { path: content, ms: 20000, faults: [{ match: PICTURE, on: "both", kind: "hang" }], pictures: "or stand-in", calm: 300 },
  "no second server": { path: content, ms: 15000, faults: [{ match: /./, on: "backup", kind: "reset" }, { match: PICTURE, on: "main", kind: "reset", times: 20 }], pictures: true },
  "line lost, then back": { path: content, ms: 26000, pictures: true, async steps(page, context, net) { net.faults.push({ match: PICTURE, on: "both", kind: "reset" }); await context.setOffline(true).catch(() => {}); await wait(6000); net.clear(); await context.setOffline(false).catch(() => {}); }, before: true },

  "film reset once": { path: "/", ms: 10000, faults: [{ match: FILM, on: "main", kind: "reset", times: 1 }], film: true },
  "film never answered here": { path: "/", ms: 14000, faults: [{ match: FILM, on: "main", kind: "hang" }], film: true },
  "film 404 here": { path: "/", ms: 10000, faults: [{ match: FILM, on: "main", kind: "status", status: 404 }], film: true },
  "film cut after 1.5 MB here": { path: "/", ms: 26000, rate: 2000, faults: [{ match: FILM, on: "main", kind: "cut", after: 1500000 }], film: true },
  "film stalls after 1.5 MB here": { path: "/", ms: 30000, rate: 2000, faults: [{ match: FILM, on: "main", kind: "stall", after: 1500000 }], film: true },
  "film spoiled here": { path: "/", ms: 26000, faults: [{ match: FILM, on: "main", kind: "wrong" }], film: "or poster" },
  "a web page instead of the film here": { path: "/", ms: 12000, faults: [{ match: FILM, on: "main", kind: "html" }], film: true },
  "film dead on both": { path: "/", ms: 16000, faults: [{ match: FILM, on: "both", kind: "reset" }], film: "poster", calm: 60 },
  "film dead on both, then back": { path: "/", ms: 30000, faults: [{ match: FILM, on: "both", kind: "reset", times: 5 }], film: true },
  "poster never answered here": { path: "/", ms: 9000, faults: [{ match: /hero-video-poster/, on: "main", kind: "hang" }], film: true },

  "program reset": { path: "/", ms: 9000, faults: [{ match: PROGRAM, on: "main", kind: "reset" }], film: true, program: true },
  "program 404": { path: "/", ms: 9000, faults: [{ match: PROGRAM, on: "main", kind: "status", status: 404 }], film: true, program: true },
  "program never answered": { path: "/", ms: 14000, faults: [{ match: PROGRAM, on: "main", kind: "hang" }], film: true, program: true },
  "program never answered, content": { path: content, ms: 16000, faults: [{ match: PROGRAM, on: "main", kind: "hang" }], pictures: true, program: true },
  "program cut half way": { path: "/", ms: 12000, faults: [{ match: PROGRAM, on: "main", kind: "cut", after: 60000 }], film: true, program: true },
  "program stalls half way": { path: "/", ms: 16000, faults: [{ match: PROGRAM, on: "main", kind: "stall", after: 60000 }], film: true, program: true },
  "a web page instead of the program": { path: "/", ms: 10000, faults: [{ match: PROGRAM, on: "main", kind: "html" }], film: true, program: true },
  "program dead on both for a while": { path: "/", ms: 30000, faults: [{ match: PROGRAM, on: "both", kind: "reset", times: 5 }], film: true, program: true },
  "program dead on both": { path: "/", ms: 20000, faults: [{ match: PROGRAM, on: "both", kind: "reset" }], film: true, program: false, calm: 40 },
  "fonts never answered": { path: content, ms: 9000, faults: [{ match: /\.woff2$/, on: "both", kind: "hang" }], pictures: true, program: true },
  "fonts dead": { path: "/", ms: 9000, faults: [{ match: /\.woff2$/, on: "both", kind: "reset" }], film: true, program: true },
  "wallpaper never answered here": { path: "/?scene=dune#about", ms: 12000, faults: [{ match: /\/scenes\//, on: "main", kind: "hang" }], pictures: true, wallpaper: true },
  "wallpaper cut here": { path: "/?scene=dune#about", ms: 14000, faults: [{ match: /\/scenes\//, on: "main", kind: "cut", after: 60000 }], pictures: true, wallpaper: true },
  "wallpaper dead on both for a while": { path: "/?scene=dune#about", ms: 26000, faults: [{ match: /\/scenes\//, on: "both", kind: "reset", times: 5 }], pictures: true, wallpaper: true },
  "everything from here never answered after the page": { path: "/", ms: 20000, faults: [{ match: /\/(assets|media|fonts)\//, on: "main", kind: "hang" }], film: true, program: true },
  "everything from here never answered after the page, content": { path: content, ms: 30000, faults: [{ match: /\/(assets|media|fonts)\//, on: "main", kind: "hang" }], pictures: true, program: true, wallpaper: true },
  "connection cut while everything is under way": { path: content, ms: 15000, faults: [{ match: /\/honors\//, on: "main", kind: "drop", times: 1 }], pictures: true, wallpaper: true },
  "connection cut again and again": { path: content, ms: 25000, faults: [{ match: /\/(honors|derived)\//, on: "main", kind: "drop", times: 6 }], pictures: true, wallpaper: true },
  "connection falls silent for good": { path: content, ms: 20000, faults: [{ match: /\/derived\//, on: "main", kind: "freeze", times: 1 }], pictures: true, wallpaper: true },
  "both connections fall silent": { path: content, ms: 30000, faults: [{ match: /\/derived\//, on: "main", kind: "freeze", times: 1 }, { match: /\/derived\//, on: "backup", kind: "freeze", times: 1 }], pictures: true, wallpaper: true },
  "connection falls silent under the film": { path: "/", ms: 20000, faults: [{ match: /poster/, on: "main", kind: "freeze", times: 1 }], film: true, program: true },
  "one request in fifty never answered, one in fifty reset": { path: content, ms: 20000, random: 0.02, pictures: true, program: true, wallpaper: true },
  "one request in ten never answered, one in ten reset": { path: content, ms: 40000, random: 0.1, pictures: true, program: true, wallpaper: true },
};

let port = Number(option("port", 4600));
async function run(name, plan) {
  const main = port, backup = port + 1;
  port += 3;
  const net = await serve({ dist, main, backup, other: backup + 1, latency: 20, h2, realBackup: process.argv.includes("--real-backup") });
  if (plan.rate) net.limit(plan.rate);
  if (plan.faults) net.faults.push(...plan.faults.map((fault) => ({ ...fault })));
  if (plan.random) {
    let seed = 7;
    const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const match = (kind) => ({ kind, on: "both", match: { test: (path) => /\/(assets|media|fonts)\//.test(path) && dice() < plan.random } });
    net.faults.push(match("hang"), match("reset"));
  }
  const args = engine === "chromium" ? ["--disable-gpu", "--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9"] : [];
  const browser = await playwright[engine].launch({ headless: true, args });
  try {
    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: mobile ? 2 : 1, ...(mobile && engine !== "firefox" ? { isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => { if (!/has its program already/.test(error.message)) errors.push(error.message.slice(0, 200)); });
    await page.addInitScript(() => {
      const seen = window.__seen = [];
      setInterval(() => {
        const images = [...document.querySelectorAll(".site-shell img, .hero img")].filter((img) => !img.closest(".sheet-picture") && !img.matches(".hero-photo"));
        const video = document.querySelector("video.hero-video");
        seen.push({
          at: Math.round(performance.now()), total: images.length, arrived: images.filter((img) => img.dataset.arrived !== undefined).length,
          away: images.filter((img) => img.dataset.file && img.dataset.arrived === undefined).map((img) => img.dataset.file.split("/").pop()),
          blank: images.filter((img) => img.naturalWidth <= 1).map((img) => (img.dataset.file ?? img.getAttribute("src") ?? "").split("/").pop()),
          broken: images.filter((img) => img.complete && img.getAttribute("src") && !img.naturalWidth).map((img) => (img.dataset.file ?? img.getAttribute("src")).split("/").pop()),
          t: video ? video.currentTime : null, app: Boolean(window.rgApp), mounted: Boolean(document.querySelector(".nav-links")), shown: Boolean(window.rgCover?.showing),
          note: document.getElementById("boot-note")?.hidden === false,
          wall: [...document.querySelectorAll(".scene-backdrop, .site-scene, [data-scene-ready]")].map((el) => el.dataset.sceneReady ?? "").join(),
        });
      }, 200);
    });
    if (plan.before) await plan.steps(page, context, net).catch(() => {});
    await page.goto(net.base.replace(/\/$/, "") + plan.path, { waitUntil: "commit", timeout: 20000 });
    const running = plan.steps && !plan.before ? plan.steps(page, context, net) : null;
    await wait(plan.ms);
    await running;
    const seen = await page.evaluate(() => window.__seen);
    const end = seen.at(-1);
    const wallpaper = await page.evaluate(() => { const el = document.querySelector(".site-backdrop img"); return el ? (el.dataset.arrived !== undefined && el.naturalWidth > 1000 ? "here" : `stand-in ${el.naturalWidth}`) : "none"; });
    if (shots) {
      const path = `${shots}/${engine}-${name.replace(/[^a-z0-9]+/gi, "-")}.png`;
      // page.screenshot waits for fonts that never come; the browser's own does not
      if (engine === "chromium") { const session = await context.newCDPSession(page); const { data } = await session.send("Page.captureScreenshot", { format: "png" }); writeFileSync(path, Buffer.from(data, "base64")); }
      else if (!/font|everything|request in|silent/.test(name)) await page.screenshot({ path, timeout: 15000 }).catch(() => {});
    }
    // ---- judging ----
    const faulty = [];
    const heavy = (file) => /anim\./.test(file) && !/still/.test(file);
    const complete = seen.find((s) => s.mounted && s.total && s.away.filter((f) => !/anim|still/.test(f)).length === 0);
    const moves = seen.findIndex((s, i) => i && s.t !== null && seen[i - 1].t !== null && s.t > seen[i - 1].t);
    const recent = seen.filter((s) => s.at > end.at - 1500 && s.t !== null);
    const moving = recent.length > 2 && recent.at(-1).t !== recent[0].t;
    let still = 0, longest = 0;
    if (moves > 0) for (let i = moves + 1; i < seen.length; i += 1) { if (seen[i].t === seen[i - 1].t) { still += seen[i].at - seen[i - 1].at; longest = Math.max(longest, still); } else still = 0; }
    const everBroken = [...new Set(seen.flatMap((s) => s.broken))];
    // How long after the page has been put together a picture that lies within it was still empty: Firefox takes a moment for those, more on a busy machine.
    const mountedAt = seen.find((s) => s.mounted)?.at ?? Infinity, blankFor = new Map();
    for (const s of seen) if (s.at >= mountedAt) for (const file of new Set(s.blank)) blankFor.set(file, [blankFor.get(file)?.[0] ?? s.at, s.at]);
    const blankMounted = [...blankFor].filter(([, [first, last]]) => last - first > 1000).map(([file, [first, last]]) => `${file.slice(0, 60)} (${((last - first) / 1000).toFixed(1)} s)`);
    if (everBroken.length) faulty.push(`broken pictures: ${everBroken.slice(0, 5).join(" ")}`);
    if (blankMounted.length) faulty.push(`blank pictures: ${blankMounted.slice(0, 5).join(" ")}`);
    if (plan.pictures === true && !complete) faulty.push(`not all pictures here: ${end.away.slice(0, 6).join(" ")}`);
    if (plan.film === true && !moving) faulty.push("the film stands still at the end");
    if (plan.wallpaper && wallpaper !== "here") faulty.push(`wallpaper: ${wallpaper}`);
    if (plan.program !== undefined && plan.program !== end.app) faulty.push(plan.program ? "no program" : "a program?!");
    if (plan.calm && net.log.length > plan.calm * (engine === "firefox" ? 10 : 1)) faulty.push(`${net.log.length} requests: too many`);
    if (errors.length) faulty.push(`errors: ${errors.slice(0, 3).join(" | ")}`);
    const about = [
      complete ? `pictures ${(complete.at / 1000).toFixed(1)} s` : plan.pictures ? `${end.arrived}/${end.total} pictures` : "",
      plan.film ? (moves > 0 ? `film moves ${(seen[moves].at / 1000).toFixed(1)} s, longest stop ${(longest / 1000).toFixed(1)} s, at ${end.t?.toFixed(1)} s` : `no movement, shown ${end.shown}`) : "",
      `program ${end.app ? (seen.find((s) => s.app).at / 1000).toFixed(1) + " s" : "none"}`, plan.wallpaper ? `wallpaper ${wallpaper}` : "",
      `${net.log.filter((e) => e.server === "main").length}+${net.log.filter((e) => e.server === "backup").length} requests`, seen.some((s) => s.note) ? "note shown" : "",
    ].filter(Boolean).join(" · ");
    return `${faulty.length ? "✗" : "✓"} ${name}: ${about}${faulty.length ? `\n     ${faulty.join("\n     ")}` : ""}`;
  } catch (error) {
    return `✗ ${name}: ${error.message.split("\n")[0]}`;
  } finally {
    await browser.close().catch(() => {});
    await net.close();
  }
}

const list = Object.entries(cases).filter(([name]) => !only || only.split(",").some((part) => name.includes(part.trim())));
const queue = [...list];
let bad = 0;
await Promise.all(Array.from({ length: atOnce }, async () => {
  while (queue.length) { const [name, plan] = queue.shift(); const line = await run(name, plan); if (line.startsWith("✗")) bad += 1; console.log(line); }
}));
console.log(`${list.length - bad} of ${list.length} as they should be`);
process.exit(0);
