// Several visits one after the other in the same browser: when does the cover move each time, in which version, from which server, and what does the page keep for the next one?
//   node visits_in_turn.mjs --dist=dist-a,dist-b --main=560 --second=5700 --latency=300 [--visits=3] [--stay=8] [--rounds=3] [--port=9820] [--slow-start | --proxy] [--even] [--engine=chromium]
//     [--then=5700x560 (from the second visit on the two are as fast as this: main x second)] [--dead=2 (from that visit on the second server never answers)]
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import http from "node:http"; import net from "node:net"; import { createRequire } from "node:module"; import { basename } from "node:path";
import { serve, TRUST } from "./lines.mjs";
const pw = createRequire(import.meta.url)("playwright");
const flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or, on = (n) => flags.includes(`--${n}`);
const engine = option("engine", "chromium"), port = Number(option("port", 9820)), PORTS = [8443, 2053, 2083, 2087, 2096], stay = Number(option("stay", 8)), dists = option("dist").split(","), visits = Number(option("visits", 3)), dead = Number(option("dead", 0));
const s = (ms) => (ms === null || ms === undefined ? "never" : (ms / 1000).toFixed(2));
const nets = [];
for (const [i, dist] of dists.entries()) {
  const p = port + 20 * i, line = await serve({ dist, main: p, backup: p + 1, latency: Number(option("latency", 40)), h2: true, inTurn: !on("even"), slowStart: on("slow-start") || (on("proxy") && "open"), realBackup: true, also: PORTS.map((_, n) => p + 10 + n) });
  const names = new Map([["renjun.one:443", p], ["renjun-media.pages.dev:443", p + 1], ...PORTS.map((far, n) => [`renjun-media.pages.dev:${far}`, p + 10 + n])]);
  const gate = http.createServer((q, a) => { a.statusCode = 403; a.end(); }), open = new Set();
  gate.on("connect", (request, socket, head) => {
    socket.on("error", () => {}); const to = names.get(request.url);
    if (!to) return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    if (line.gone && /pages\.dev/.test(request.url)) { open.add(socket); return; } // nobody there
    const near = net.connect(to, "127.0.0.1", () => { near.setNoDelay(true); socket.setNoDelay(true); socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); near.write(head); socket.pipe(near); near.pipe(socket); });
    near.on("error", () => socket.destroy()); socket.on("close", () => near.destroy());
  });
  await new Promise((r) => gate.listen(p + 2, "127.0.0.1", r));
  nets.push([dist, p, line]);
}
const sums = new Map(dists.map((dist) => [dist, Array.from({ length: visits }, () => [])]));
for (let round = 1; round <= Number(option("rounds", 3)); round += 1) for (const [dist, p, line] of round % 2 ? nets : [...nets].reverse()) {
  line.gone = false; line.limit(Number(option("main", 12000)), Number(option("second", 12000)));
  const context = await pw[engine].launchPersistentContext(mkdtempSync(`${tmpdir()}/first-look-`), { proxy: { server: `http://127.0.0.1:${p + 2}` }, viewport: { width: 1536, height: 791 }, ignoreHTTPSErrors: true,
    ...(engine === "chromium" ? { channel: "chromium", args: [TRUST, "--disable-quic", "--disable-gpu"] } : { headless: !process.env.DISPLAY, firefoxUserPrefs: { "network.http.http3.enable": false, "webgl.force-enabled": true } }) });
  for (let visit = 1; visit <= visits; visit += 1) {
    if (visit === 2 && option("then", "")) line.limit(...option("then").split("x").map(Number));
    if (dead && visit >= dead) line.gone = true;
    line.clear();
    const page = await context.newPage(), wrong = [];
    page.on("pageerror", (e) => wrong.push(e.message.slice(0, 120)));
    await page.goto("https://renjun.one/", { waitUntil: "commit" }).catch((e) => wrong.push(e.message.slice(0, 90)));
    const seen = await page.evaluate(async (stay) => {
      const out = { moves: null, src: "", program: null, stops: 0, kept: "" };
      let at = -1, since = 0, held = false;
      while (performance.now() < stay * 1000) {
        await new Promise((r) => setTimeout(r, 30));
        const now = performance.now(), v = document.querySelector(".hero-video");
        out.program ??= window.rgApp ? performance.getEntriesByName("rg-program")[0]?.startTime ?? now : null;
        if (!v) continue;
        if (v.currentTime > 0.05) out.moves ??= now;
        if (v.currentTime !== at) { held = false; since = now; } else if (out.moves && !held && now - since > 350) { held = true; out.stops += 1; }
        at = v.currentTime;
        if (v.videoHeight) out.src = `${v.videoHeight}${/light/.test(v.currentSrc) ? " light" : ""} ${/pages\.dev/.test(v.currentSrc) ? "second" : "site"}`;
      }
      const film = localStorage.getItem("rg-cover") ?? "";
      out.kept = [localStorage.getItem("rg-second-first") ? "second first" : "", film ? `film from ${/pages\.dev/.test(film) ? "second" : "site"}` : ""].filter(Boolean).join(", ") || "nothing";
      out.better = window.rgBetter ?? "-"; out.far = window.rgFar;
      return out;
    }, stay).catch((e) => { wrong.push(e.message.slice(0, 160)); return {}; });
    sums.get(dist)[visit - 1].push(seen.moves ?? null);
    const asked = line.log.filter((e) => /hero-background/.test(e.path)).slice(0, 4).map((e) => `${s(e.at - (line.log[0]?.at ?? e.at))} ${e.server} ${/light/.test(e.path) ? "light" : "whole"} ${e.range?.replace("bytes=", "") ?? ""}`);
    console.log(`${round}.${visit} ${basename(dist).padEnd(10)} moves ${s(seen.moves)}  ${(seen.src || "-").padEnd(16)} program ${s(seen.program)}  stops ${seen.stops}  better ${seen.better}  far ${seen.far}  keeps ${seen.kept}  | ${asked.join(" ; ")}${wrong.length ? `  ERRORS ${wrong.join(" | ")}` : ""}`);
    await page.goto("about:blank").catch(() => {}); await page.close(); await new Promise((r) => setTimeout(r, 1200));
  }
  await context.close();
}
const middle = (list) => { const all = list.map((x) => x ?? Infinity).sort((a, b) => a - b); return `${s(all[all.length >> 1] === Infinity ? null : all[all.length >> 1])} (${s(all[0])}–${s(all.at(-1) === Infinity ? null : all.at(-1))})`; };
for (const [dist, all] of sums) console.log(`SUM ${basename(dist).padEnd(10)} ${all.map((list, i) => `visit ${i + 1}: ${middle(list)}`).join("   ")}`);
process.exit(0);
