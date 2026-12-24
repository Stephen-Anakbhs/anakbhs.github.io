// Several visits one after the other in the same browser: when does the cover move each time, in which version, from which server, and what does the page keep for the next one?
//   node visits_in_turn.mjs --dist=dist-a,dist-b --main=560 --second=5700 --latency=300 [--visits=3] [--stay=8] [--rounds=3] [--port=9820] [--slow-start | --proxy] [--even] [--engine=chromium] [--list (every large request)] [--asks (what the page asks for of the cover's film, the browser's cache or not)]
//     [--then=5700x560 (from the second visit on the two are as fast as this: main x second)] [--dead=2 (from that visit on the second server is gone: its connections are closed, new ones never answer)]
//     [--next-day (each visit but the first one is on another day: no connection is left, and of what this site has sent the browser asks whether it is still so)]
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import http from "node:http"; import net from "node:net"; import { createRequire } from "node:module"; import { basename } from "node:path";
import { serve, TRUST } from "./lines.mjs";
const pw = createRequire(import.meta.url)("playwright");
const flags = process.argv.slice(2), option = (n, or) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3) ?? or, on = (n) => flags.includes(`--${n}`);
const engine = option("engine", "chromium"), port = Number(option("port", 9820)), PORTS = [8443, 2053, 2083, 2087, 2096], stay = Number(option("stay", 8)), dists = option("dist").split(","), visits = Number(option("visits", 3)), dead = Number(option("dead", 0)), fresh = on("next-day") ? Math.ceil(stay) + 6 : 600;
const s = (ms) => (ms === null || ms === undefined ? "never" : (ms / 1000).toFixed(2));
const nets = [];
for (const [i, dist] of dists.entries()) {
  const p = port + 20 * i, line = await serve({ dist, main: p, backup: p + 1, latency: Number(option("latency", 40)), h2: true, inTurn: !on("even"), slowStart: on("slow-start") || (on("proxy") && "open"), realBackup: true, fresh, also: PORTS.map((_, n) => p + 10 + n) });
  const names = new Map([["renjun.one:443", p], ["renjun-media.pages.dev:443", p + 1], ...PORTS.map((far, n) => [`renjun-media.pages.dev:${far}`, p + 10 + n])]);
  const gate = http.createServer((q, a) => { a.statusCode = 403; a.end(); }), there = new Set(), all = new Set(); // connections to the second server, and all of them
  gate.on("connect", (request, socket, head) => {
    socket.on("error", () => {}); const to = names.get(request.url); all.add(socket); socket.on("close", () => all.delete(socket));
    if (!to) return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    if (/pages\.dev/.test(request.url)) { there.add(socket); socket.on("close", () => there.delete(socket)); if (line.gone) return; } // nobody there
    const near = net.connect(to, "127.0.0.1", () => { near.setNoDelay(true); socket.setNoDelay(true); socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); near.write(head); socket.pipe(near); near.pipe(socket); });
    near.on("error", () => socket.destroy()); socket.on("close", () => near.destroy());
  });
  await new Promise((r) => gate.listen(p + 2, "127.0.0.1", r));
  line.cut = () => { line.gone = true; for (const socket of there) socket.destroy(); };
  line.night = () => { for (const socket of all) socket.destroy(); };
  nets.push([dist, p, line]);
}
const sums = new Map(dists.map((dist) => [dist, Array.from({ length: visits }, () => [])]));
for (let round = 1; round <= Number(option("rounds", 3)); round += 1) for (const [dist, p, line] of round % 2 ? nets : [...nets].reverse()) {
  line.gone = false; line.limit(Number(option("main", 12000)), Number(option("second", 12000)));
  const context = await pw[engine].launchPersistentContext(mkdtempSync(`${tmpdir()}/first-look-`), { proxy: { server: `http://127.0.0.1:${p + 2}` }, viewport: { width: 1536, height: 791 }, ignoreHTTPSErrors: true,
    ...(engine === "chromium" ? { channel: "chromium", args: [TRUST, "--disable-quic", "--disable-gpu"] } : { headless: !process.env.DISPLAY, firefoxUserPrefs: { "network.http.http3.enable": false, "webgl.force-enabled": true } }) });
  for (let visit = 1; visit <= visits; visit += 1) {
    if (visit === 2 && option("then", "")) line.limit(...option("then").split("x").map(Number));
    if (dead && visit === dead) line.cut();
    line.clear();
    const page = await context.newPage(), wrong = [];
    page.on("pageerror", (e) => wrong.push(e.message.slice(0, 120)));
    if (on("say")) page.on("console", (m) => { if (/^weigh/.test(m.text())) console.log(`       ${m.text()}`); });
    if (on("asks")) await page.addInitScript(() => { const real = window.fetch, asks = (window.rgAsks = []); window.fetch = (what, how) => {
      if (!/hero-background/.test(String(what))) return real(what, how);
      const one = { at: performance.now(), what: `${/light/.test(String(what)) ? "light" : "whole"} ${how?.headers?.Range?.replace("bytes=", "") ?? ""}${how?.cache && how.cache !== "default" ? ` ${how.cache}` : ""}` }; asks.push(one);
      return real(what, how).then((a) => { one.first = performance.now(); return a; }); }; });
    await page.goto("https://renjun.one/", { waitUntil: "commit" }).catch((e) => wrong.push(e.message.slice(0, 90)));
    const seen = await page.evaluate(async (stay) => {
      const out = { moves: null, src: "", program: null, stops: 0, stood: [], kept: "" };
      let at = -1, since = 0, held = false;
      while (performance.now() < stay * 1000) {
        await new Promise((r) => setTimeout(r, 30));
        const now = performance.now(), v = document.querySelector(".hero-video");
        out.program ??= window.rgApp ? performance.getEntriesByName("rg-program")[0]?.startTime ?? now : null;
        if (!v) continue;
        if (v.currentTime > 0.05) out.moves ??= now;
        if (v.currentTime !== at) { if (held) out.stood.at(-1)[2] = now - since; held = false; since = now; } else if (out.moves && !held && now - since > 350) { held = true; out.stops += 1; out.stood.push([since, at, null]); }
        at = v.currentTime;
        if (v.videoHeight) out.src = `${v.videoHeight}${/light/.test(v.currentSrc) ? " light" : ""} ${/pages\.dev/.test(v.currentSrc) ? "second" : "site"}`;
      }
      const film = localStorage.getItem("rg-cover") ?? "";
      out.kept = [localStorage.getItem("rg-second-first") ? "second first" : "", localStorage.getItem("rg-slowly") ? "slow line" : "", film ? `film from ${/pages\.dev/.test(film) ? "second" : "site"}` : ""].filter(Boolean).join(", ") || "nothing";
      out.asks = window.rgAsks?.map(({ at, what, first }) => `${(at / 1000).toFixed(3)} ${what} (${first ? Math.round(first - at) : "-"} ms)`);
      out.better = window.rgBetter ?? "-"; out.far = window.rgFar;
      return out;
    }, stay).catch((e) => { wrong.push(e.message.slice(0, 160)); return {}; });
    sums.get(dist)[visit - 1].push(seen.moves ?? null);
    const asked = line.log.filter((e) => /hero-background/.test(e.path) || (on("list") && e.sent > 20000)).slice(0, on("list") ? 60 : 4).map((e) => `${s(e.at - (line.log[0]?.at ?? e.at))} ${e.server} ${/hero-background/.test(e.path) ? (/light/.test(e.path) ? "light" : "whole") : e.path.split("/").at(-1).slice(0, 34)} ${e.range?.replace("bytes=", "") ?? ""}${on("list") ? ` ${Math.round(e.sent / 1000)} KB` : ""}`);
    console.log(`${round}.${visit} ${basename(dist).padEnd(10)} moves ${s(seen.moves)}  ${(seen.src || "-").padEnd(16)} program ${s(seen.program)}  stops ${seen.stops}${seen.stood?.length ? ` (${seen.stood.map(([when, at, ms]) => `${s(ms ?? stay * 1000 - when)}${ms ? "" : "+"} s at ${at.toFixed(1)}`).join(", ")})` : ""}  better ${seen.better}  far ${seen.far}  keeps ${seen.kept}  | ${asked.join(" ; ")}${wrong.length ? `  ERRORS ${wrong.join(" | ")}` : ""}${seen.asks ? `\n       asks: ${seen.asks.slice(0, 14).join(" ; ")}` : ""}`);
    await page.goto("about:blank").catch(() => {}); await page.close(); if (on("next-day") && visit < visits) { line.night(); await new Promise((r) => setTimeout(r, fresh * 1000)); } await new Promise((r) => setTimeout(r, 1200));
  }
  await context.close();
}
const middle = (list) => { const all = list.map((x) => x ?? Infinity).sort((a, b) => a - b); return `${s(all[all.length >> 1] === Infinity ? null : all[all.length >> 1])} (${s(all[0])}–${s(all.at(-1) === Infinity ? null : all.at(-1))})`; };
for (const [dist, all] of sums) console.log(`SUM ${basename(dist).padEnd(10)} ${all.map((list, i) => `visit ${i + 1}: ${middle(list)}`).join("   ")}`);
process.exit(0);
