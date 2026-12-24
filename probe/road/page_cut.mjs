// The page itself is cut off half way: not a line that falls silent, but one that is closed there and then (a network that changes, a proxy that starts anew, a reset).
// Does the visitor get the site?
//   node page_cut.mjs <dist>[,<dist>…] [--engine=chromium|firefox|webkit] [--port=9900] [--latency=60] [--after=6,14,24,33,40 (KB of the page as it travels)] [--paths=/,/about/] [--how=cut (this answer) | drop (the whole connection)] [--shots=folder] [--until=16 s] [--rounds=1]
import { createRequire } from "node:module"; import { basename } from "node:path"; import { mkdtempSync, mkdirSync } from "node:fs"; import { tmpdir } from "node:os";
import { serve, TRUST } from "./lines.mjs";
const pw = createRequire(import.meta.url)("playwright");
const flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or;
const dists = flags.find((f) => !f.startsWith("--")).split(","), engine = option("engine", "chromium"), port = Number(option("port", 9900)), s = (ms) => (ms == null ? "never" : (ms / 1000).toFixed(2));
const shots = option("shots", ""); if (shots) mkdirSync(shots, { recursive: true });
const nets = [];
for (const [i, dist] of dists.entries()) nets.push([basename(dist), await serve({ dist, main: port + 20 * i, backup: port + 20 * i + 1, latency: Number(option("latency", 60)), h2: true, inTurn: true }), `https://127.0.0.1:${port + 20 * i}`]);
const bad = [];
for (let round = 1; round <= Number(option("rounds", 1)); round += 1) for (const path of option("paths", "/").split(",")) for (const after of [0, ...option("after", "6,14,24,33,40").split(",").map(Number)]) for (const [dist, line, base] of nets) {
  line.clear(); line.faults.length = 0;
  const context = await pw[engine].launchPersistentContext(mkdtempSync(`${tmpdir()}/page-cut-`), { viewport: { width: 1440, height: 860 }, ignoreHTTPSErrors: true,
    ...(engine === "chromium" ? { channel: "chromium", args: [TRUST, "--disable-quic", "--disable-gpu", "--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9"] }
      : engine === "firefox" ? { headless: !process.env.DISPLAY, firefoxUserPrefs: { "network.dns.localDomains": "stats.renjun.one,renjun-stats.pages.dev" } } : {}) });
  if (after) line.faults.push({ match: new RegExp(`^${path}$`), on: "main", kind: "cut", after: after * 1000, times: 1, pause: 200, whole: option("how", "cut") === "drop" });
  const page = await context.newPage(), wrong = [], told = [];
  page.on("pageerror", (e) => wrong.push(e.message.slice(0, 120)));
  await page.addInitScript(() => { window.cutSeen = []; for (const type of ["DOMContentLoaded", "load"]) addEventListener(type, () => window.cutSeen.push(`${type} ${Math.round(performance.now())} (${document.getElementsByTagName("*").length} elements)`)); });
  if (engine === "chromium") { // what the browser says of the page's own request
    const cdp = await context.newCDPSession(page), kinds = new Map(); await cdp.send("Network.enable");
    cdp.on("Network.requestWillBeSent", ({ requestId, type }) => kinds.set(requestId, type));
    cdp.on("Network.loadingFailed", ({ requestId, errorText }) => { if (kinds.get(requestId) === "Document") told.push(`page failed: ${errorText}`); });
    cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => { if (kinds.get(requestId) === "Document") told.push(`page finished: ${encodedDataLength}`); });
  }
  const from = Date.now();
  await page.goto(base + path, { waitUntil: "commit" }).catch((e) => wrong.push(`goto: ${e.message.slice(0, 80)}`));
  let seen = {};
  while (Date.now() - from < 1000 * Number(option("until", 16))) {
    await new Promise((r) => setTimeout(r, 200));
    seen = await page.evaluate(() => ({ app: Boolean(window.rgApp), whole: Boolean(window.rgWhole), state: document.readyState, events: window.cutSeen?.join(", "), root: document.getElementById("root")?.childElementCount ?? -1, text: document.body?.innerText.trim().length ?? -1, cover: document.querySelector(".hero-video")?.currentTime ?? -1,
      loads: performance.getEntriesByType("navigation")[0]?.type, plain: document.querySelector(".plain-page")?.offsetHeight ?? 0 })).catch(() => seen);
    if (seen.app && seen.root > 0 && (path !== "/" || seen.cover > 0.05 || engine === "webkit")) { seen.at = Date.now() - from; break; }
  }
  if (!seen.at) bad.push(`${dist} ${path} after ${after} KB`);
  await page.waitForTimeout(700);
  if (shots) await page.screenshot({ path: `${shots}/${engine}-${dist}-${path.replace(/\W/g, "") || "cover"}-${after}.png` }).catch(() => {});
  const pages = line.log.filter((e) => e.path === path).length, rests = line.log.filter((e) => /\/rest-/.test(e.path)).map((e) => e.server).join(" ");
  console.log(`${seen.at ? "ok " : "BAD"} ${engine} ${dist.padEnd(11)} ${path} ${after ? `cut after ${after} KB` : "all well"}: ${seen.at ? `there at ${s(seen.at)}` : "NEVER there"}  ${seen.state}  program ${seen.app}  root ${seen.root}  text ${seen.text}  cover at ${Number(seen.cover ?? -1).toFixed(1)}  ${seen.whole ? "completed  " : ""}${seen.loads}  page asked for ${pages}×${rests ? `, its rest from ${rests}` : ""}  ${told.join(", ")}  ${seen.events ?? ""}${wrong.length ? `  ERRORS ${[...new Set(wrong)].slice(0, 2).join(" | ")}` : ""}`);
  await page.goto("about:blank").catch(() => {}); await context.close();
}
console.log(bad.length ? `BAD: ${bad.join(", ")}` : "all well");
process.exit(0);
