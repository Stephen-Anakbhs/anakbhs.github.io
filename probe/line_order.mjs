// On the real second server over the line this machine has been given: the three project films asked for at one moment, in a given order.
// How much of each has come by when, when could each set off, and what is asked for again on the next visit?
//   node line_order.mjs <host> <name for the line> <engine> <order> <plan per film> [--port 14300 --rate KB/s through a proxy here] [--until 20] [--h3] [--again]
//   a plan per film: whole, or <cut in KB>:<Priority of the first part>:<of the rest>, e.g. "bus=2100:u=2,i:u=5,i;wheel=900:u=2,i:u=5,i"
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const argv = process.argv.slice(2);
const option = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at < 0 ? fallback : argv.splice(at, 2)[1]; };
const flag = (name) => { const at = argv.indexOf(`--${name}`); return at >= 0 && Boolean(argv.splice(at, 1)); };
const h3 = flag("h3"), again = flag("again"), rate = Number(option("rate", 0)), port = Number(option("port", 14300)), until = Number(option("until", 20));
const [host, label = "", engine = "chromium", order = "bus,wheel,hand", plan = "whole"] = argv;
const playwright = createRequire(process.env.PLAYWRIGHT_FROM ?? resolve("package.json"))("playwright");
const FILMS = { bus: ["b4f5386a9d", 4878.4, 2100], wheel: ["4e3d0560cb", 4456.6, 900], hand: ["7d7bb4a19b", 2705.4, 450] };
const listed = JSON.parse(readFileSync(new URL("./film-curves.json", import.meta.url), "utf8")), curves = Object.fromEntries(Object.keys(FILMS).map((name) => [name, listed[`${name}.mp4`]]));
const line = rate ? await (await import("./slowline.mjs")).slowLine({ port, rate, delay: 20 }) : null;
const came = () => { try { return Number(readFileSync("/sys/class/net/inside/statistics/rx_bytes", "utf8")); } catch { return NaN; } };
const browser = await playwright[engine].launch({ ...(line ? { proxy: { server: line.address } } : {}), headless: engine === "chromium" || !process.env.DISPLAY,
  args: engine === "chromium" ? ["--disable-gpu", ...(h3 ? [`--origin-to-force-quic-on=${host}:443`] : [])] : [] });
const context = await browser.newContext();
const plans = Object.fromEntries(plan === "whole" ? [] : plan.split(";").map((one) => { const at = one.indexOf("="); const [cut, first, rest] = one.slice(at + 1).split(":"); return [one.slice(0, at), { cut, first, rest }]; }));
const stamp = Math.random().toString(36).slice(2, 8);
for (const visit of again ? [1, 2] : [1]) {
  const page = await context.newPage(), bytes = {}, asked = [];
  if (engine === "chromium") {
    const session = await context.newCDPSession(page), names = {}; await session.send("Network.enable");
    session.on("Network.requestWillBeSent", ({ requestId, request }) => { const m = /(bus|wheel|hand)-film/.exec(request.url); if (m) { names[requestId] = m[1]; asked.push(`${m[1]} ${request.headers.Range ?? ""}`); } });
    session.on("Network.dataReceived", ({ requestId, dataLength }) => { const name = names[requestId]; if (name) bytes[name] = (bytes[name] ?? 0) + dataLength; });
  }
  await page.goto(`https://${host}/a/media/none`, { timeout: 60_000 });
  const before = came(), told = []; let told_at = 0;
  const teller = setInterval(() => { told_at++; told.push(`${told_at}: ${order.split(",").map((name) => Math.round((bytes[name] ?? 0) / 1000)).join(" ")}`); }, 1000);
  const out = await page.evaluate(async ({ order, FILMS, plans, curves, until, stamp }) => {
    const from = performance.now(), videos = [], said = [], set = {}, full = {};
    for (const name of order) {
      const video = Object.assign(document.createElement("video"), { muted: true, preload: "auto", crossOrigin: "anonymous" }), p = plans[name];
      video.src = `/${FILMS[name][0]}/media/${name}-film-card.mp4?t=${stamp}${p ? `&cut=${p.cut}&pa=${encodeURIComponent(p.first ?? "")}&pb=${encodeURIComponent(p.rest ?? "")}` : ""}`;
      document.body.append(video); videos.push([name, video]);
    }
    const kb = (name, video) => { if (!video.buffered.length) return 0; const second = video.buffered.end(video.buffered.length - 1), curve = curves[name]; if (second >= video.duration - 0.2) return FILMS[name][1]; const low = Math.min(Math.floor(second), curve.length - 1); return Math.min(FILMS[name][1], curve[low] + ((curve[low + 1] ?? FILMS[name][1]) - curve[low]) * (second - low)); };
    let next = 1;
    while (performance.now() - from < until * 1000) {
      await new Promise((r) => setTimeout(r, 50));
      const now = (performance.now() - from) / 1000, state = videos.map(([name, video]) => kb(name, video));
      videos.forEach(([name, video], i) => { if (set[name] === undefined && state[i] >= FILMS[name][2] * 0.98) { set[name] = now; void video.play().catch(() => {}); } if (full[name] === undefined && state[i] >= FILMS[name][1] * 0.995) full[name] = now; });
      if (now >= next) { said.push(`${next}: ${state.map(Math.round).join(" ")}`); next++; }
      if (Object.keys(full).length === videos.length) break;
    }
    return { said, set, full, entries: performance.getEntriesByType("resource").filter((e) => /film-card/.test(e.name)).map((e) => `${/(bus|wheel|hand)/.exec(e.name)[1]} ${e.nextHopProtocol || "?"} asked ${(e.requestStart - from).toFixed(0)} first byte ${(e.responseStart - from).toFixed(0)} over ${(e.responseEnd - from).toFixed(0)}`) };
  }, { order: order.split(","), FILMS, plans, curves, until, stamp });
  clearInterval(teller);
  const names = order.split(",");
  console.log(`${engine}${h3 ? " h3" : ""} ${host.split(".")[0]} ${label}, asked ${order}, ${plan}, visit ${visit}: enough there after ${names.map((name) => `${name} ${out.set[name]?.toFixed(1) ?? "–"}`).join(", ")} s; all of it after ${names.map((name) => `${name} ${out.full[name]?.toFixed(1) ?? "–"}`).join(", ")} s; ${Math.round((came() - before) / 1000)} KB came`);
  console.log(`   KB by second (${order}): ${(engine === "chromium" ? told : out.said).slice(0, 16).join(" | ")}`);
  console.log(`   ${out.entries.slice(0, 7).join("; ")} (${out.entries.length})`);
  await page.goto("about:blank"); await page.close();
}
await browser.close(); line?.close(); process.exit(0);
