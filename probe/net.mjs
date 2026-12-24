// The site as it reaches real Safari in the test: one pair of servers per case (a case's pictures never come out of another
// case's cache), faults between them and the page, and a small server the page and the touch test talk to.
//   node probe/net.mjs <dist> <out dir> [case,case]
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createSafe } from "node:https";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { serve } from "./faults.mjs";

const [dist, out, only = ""] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const PICTURE = /\/media\/.*\.(avif|webp|png|jpe?g|svg)$/, FILM = /\.mp4$/, COVER = /hero-background/, PROGRAM = /\/assets\/index-.*\.js$/, ANY = /\/(assets|media|fonts)\//;
const content = "/?scene=stone#about";
/** A fault that ends `seconds` after it first struck. */
const passing = (pattern, seconds) => { let first = 0; return { test: (path) => { if (!pattern.test(path)) return false; first ||= Date.now(); return Date.now() - first < seconds * 1000; } }; };
let seed = 7;
const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const some = (share) => ({ test: (path) => ANY.test(path) && dice() < share });

/** What must be true at the end: every picture here (`pictures`), the cover's film moving (`film`), the program there (`program`). */
export const cases = {
  "walk": { path: "/", ms: 8000, film: true, program: true },
  "content": { path: content, ms: 13000, pictures: true, program: true },
  "pictures-silent": { path: content, ms: 24000, faults: [{ match: PICTURE, on: "main", kind: "hang" }], pictures: true, program: true },
  "pictures-404": { path: content, ms: 12000, faults: [{ match: PICTURE, on: "main", kind: "status", status: 404 }], pictures: true, program: true },
  "pictures-cut": { path: content, ms: 16000, faults: [{ match: PICTURE, on: "main", kind: "cut", after: 5000 }], pictures: true, program: true },
  "pictures-stall": { path: content, ms: 40000, faults: [{ match: PICTURE, on: "main", kind: "stall", after: 5000 }], pictures: true, program: true },
  "pictures-gone-then-back": { path: content, ms: 34000, faults: [{ match: passing(PICTURE, 12), on: "both", kind: "reset" }], pictures: true, program: true },
  "wallpaper-silent": { path: "/?scene=dune#about", ms: 14000, faults: [{ match: /\/scenes\//, on: "main", kind: "hang" }], pictures: true, program: true },
  "film-silent": { path: "/", ms: 16000, faults: [{ match: COVER, on: "main", kind: "hang" }], film: true, program: true },
  "film-cut": { path: "/", ms: 28000, rate: 2000, faults: [{ match: COVER, on: "main", kind: "cut", after: 1500000 }], film: true, program: true },
  "film-stall": { path: "/", ms: 32000, rate: 2000, faults: [{ match: COVER, on: "main", kind: "stall", after: 1500000 }], film: true, program: true },
  "film-gone": { path: "/", ms: 14000, faults: [{ match: FILM, on: "both", kind: "reset" }], film: "poster", program: true },
  "program-silent": { path: "/", ms: 16000, faults: [{ match: PROGRAM, on: "main", kind: "hang" }], film: true, program: true },
  "program-404": { path: content, ms: 14000, faults: [{ match: PROGRAM, on: "main", kind: "status", status: 404 }], pictures: true, program: true },
  "program-gone": { path: "/", ms: 22000, faults: [{ match: PROGRAM, on: "both", kind: "reset" }], film: true, program: false },
  "all-silent": { path: "/", ms: 24000, faults: [{ match: ANY, on: "main", kind: "hang" }], film: true, program: true },
  "all-silent-content": { path: content, ms: 34000, faults: [{ match: ANY, on: "main", kind: "hang" }], pictures: true, program: true },
  "one-in-ten": { path: content, ms: 44000, faults: [{ match: some(0.1), on: "both", kind: "hang" }, { match: some(0.1), on: "both", kind: "reset" }], pictures: true, program: true },
  "slow-250": { path: "/", ms: 20000, rate: 250, film: true, program: true },
  "slow-700": { path: "/", ms: 16000, rate: 700, film: true, program: true },
  // This site as slow as it is for some, the second server quick: everything comes from there, the films too.
  "second": { path: "/?scene=glacier", ms: 12000, rates: [25, 2000], film: true, program: true },
  // And with the second server itself on a narrow line: the lighter versions of the films are for that.
  "second-650": { path: "/?scene=glacier", ms: 12000, rates: [25, 650], film: true, program: true },
  // The same page opened four times in turn: this site slow and the second server quick, and both slow; as it is live, and as it will be.
  // (Twice, and in changing order: a phone's first cases are its slowest.)
  ...Object.fromEntries([["", ["", "live-"]], ["-b", ["live-", ""]]].flatMap(([turn, order]) => [["quick", [560, 5700]], ["slow", [560, 560]], ["even", [2000, 2000]]].flatMap(([what, rates]) => order.map((which) => [`again-${which}${what}${turn}`, { path: "/?scene=glacier", ms: 12000, rates, dist: which ? "dist-live" : undefined, film: true, program: true }])))),
  // Projects opened over a narrow line and a good one, as the site is live and as it will be, by turns and in changing order; the first only warms the phone up.
  "cards-warm": { path: "/?scene=glacier", ms: 12000, rates: [25, 650], film: true, program: true },
  ...Object.fromEntries([["a", ["", "live-"]], ["b", ["live-", ""]], ["c", ["", "live-"]], ["d", ["live-", ""]]].flatMap(([turn, order]) => [["650", [25, 650]], ...(turn < "c" ? [["2000", [25, 2000]]] : [])].flatMap(([what, rates]) => order.map((which) => [`cards-${which}${what}-${turn}`, { path: "/?scene=glacier", ms: 12000, rates, dist: which ? "dist-live" : undefined, film: true, program: true }])))),
  // The first card alone, many times over: how long a simulator takes differs by seconds from one time to the next.
  ...Object.fromEntries(Array.from({ length: 12 }, (_, n) => [["650", [25, 650]], ["2000", [25, 2000]]].flatMap(([what, rates]) => (n % 2 ? ["live-", ""] : ["", "live-"]).map((which) => [`first-${which}${what}-${n + 1}`, { path: "/?scene=glacier", ms: 12000, rates, dist: which ? "dist-live" : undefined, film: true, program: true }]))).flat()),
  // And three builds, in each order twice: as the site is live, the candidate before, and the one after it. For an iPad, where the three cards stand side by side, on a better line.
  ...Object.fromEntries([["first3", 650], ["firstpad", 2000]].flatMap(([set, rate]) => Array.from({ length: 12 }, (_, n) => [["", "prev-", "live-"], ["prev-", "live-", ""], ["live-", "", "prev-"], ["", "live-", "prev-"], ["live-", "prev-", ""], ["prev-", "", "live-"]][n % 6].map((which) => [`${set}-${which}${rate}-${n + 1}`, { path: "/?scene=glacier", ms: 12000, rates: [25, rate], dist: which ? `dist-${which.slice(0, -1)}` : undefined, film: true, program: true }])).flat())),
  // The same with the second server itself, as the build names it (MEDIA_BACKUP).
  "real": { path: "/?scene=glacier", ms: 12000, rates: [25, 2000], real: true, film: true, program: true },
  // The second server sends one file after the other, and figures are on their way when Projects is opened: as it is live, and as it will be.
  "busy-live": { path: "/?scene=glacier", ms: 12000, rates: [25, 1000], turn: true, dist: "dist-live", film: true, program: true },
  "busy": { path: "/?scene=glacier", ms: 12000, rates: [25, 1000], turn: true, film: true, program: true },
  "busy-live-b": { path: "/?scene=glacier", ms: 12000, rates: [25, 1000], turn: true, dist: "dist-live", film: true, program: true },
  "busy-b": { path: "/?scene=glacier", ms: 12000, rates: [25, 1000], turn: true, film: true, program: true },
  // The connection to the second server dies so many seconds after Projects has been opened: it stays open, but nothing passes any more, and new
  // ones work. Over HTTP/2, as with the real one; as it is live, and as it will be.
  ...Object.fromEntries(["live-1", "1", "live-4", "4", "live-0", "0", "b-1", "b-0"].map((what) => [`cable-${what}`, { path: "/?scene=glacier", ms: 12000, rates: [25, 2000], h2: true, relay: true, dist: /live/.test(what) ? "dist-live" : undefined, film: true, program: true }])),
  // The same, and the next connection dies as well a few seconds later.
  "cable-twice-1": { path: "/?scene=glacier", ms: 12000, rates: [25, 2000], h2: true, relay: true, film: true, program: true },
  "cable-twice-b-1": { path: "/?scene=glacier", ms: 12000, rates: [25, 2000], h2: true, relay: true, film: true, program: true },
  // Behind a proxy with deep buffers, as an iPhone with Shadowrocket is: what has been asked for comes, wanted or not, one file after the other.
  ...Object.fromEntries([650, 1000, 2000, 12000].flatMap((deep) => ["", "live-"].map((what) => [`deep-${what}${deep}`, { path: "/?scene=glacier", ms: 12000, rates: [25, 20000], turn: true, h2: true, relay: true, deep, dist: what ? "dist-live" : undefined, film: true, program: true }]))),
  // The first connection to the second server dies with the request for the program.
  ...Object.fromEntries([1, 2, 3].map((round) => [`program-dies-${round}`, { path: "/?scene=glacier", ms: 16000, rates: [25, 2000], h2: true, relay: true, dies: true, film: true, program: true }])),
  // The page itself stops half way, its connection open and dead; everything else is well. So many bytes of it, packed.
  "dies-14": { path: "/?scene=glacier", ms: 12000, faults: [{ match: /^\/$/, on: "main", kind: "stall", after: 14000, times: 1 }], film: true, program: true },
  "dies-24": { path: "/?scene=glacier", ms: 12000, faults: [{ match: /^\/$/, on: "main", kind: "stall", after: 24000, times: 1 }], film: true, program: true },
  "dies-33": { path: "/?scene=glacier", ms: 12000, faults: [{ match: /^\/$/, on: "main", kind: "stall", after: 33000, times: 1 }], film: true, program: true },
  "dies-24-content": { path: content, ms: 12000, faults: [{ match: /^\/$/, on: "main", kind: "stall", after: 24000, times: 1 }], pictures: true, program: true },
  "slow-content": { path: content, ms: 45000, rate: 120, pictures: "still coming", program: true },
};
const wanted = only.split(","), chosen = Object.entries(cases).filter(([name]) => name === "walk" || !only || wanted.some((one) => (one.endsWith("*") ? name.startsWith(one.slice(0, -1)) : one === name)));
const nets = {};
let port = 4200;
const beacon = '<script src="http://127.0.0.1:8123/beacon.js"></script>', safely = (text) => text.replaceAll("http://127.0.0.1:8123", "https://127.0.0.1:8124"); // a safe page may not talk to an unsafe server
for (const [name, plan] of chosen) {
  const net = await serve({ dist: plan.dist ?? dist, main: port, backup: port + 1, other: plan.relay ? port + 2 : 0, realBackup: plan.real, h2: plan.h2, relay: plan.relay, deep: plan.deep, far: plan.deep ? 150 : 0, page: (html) => html.replace("<head>", `<head>${plan.h2 ? safely(beacon) : beacon}`) });
  if (plan.rate) net.limit(plan.rate);
  if (plan.rates) net.limit(...plan.rates);
  if (plan.turn) net.inTurn();
  if (plan.faults) net.faults.push(...plan.faults);
  if (plan.dies) net.faults.push({ match: PROGRAM, on: "backup", kind: "hang", times: 1, when: () => { setImmediate(() => write(`DEADEN ${name}: ${net.deaden("backup")} connections`)); return true; } });
  nets[name] = net;
  plan.port = port;
  port += 3; // the third: the second server's other port, where it is wanted
}
console.log(`${chosen.length} cases on ports 4200 to ${port - 1}`);

// The same cold start again and again, by turns as the site is now and as it will be: how long does the page stand still?
const stalls = [];
if (existsSync("dist-old")) {
  let stallPort = 4500;
  for (let round = 1; round <= 9; round += 1) for (const kind of ["old", "new", ...(existsSync("dist-rest") ? ["rest"] : [])]) {
    await serve({ dist: kind === "new" ? dist : `dist-${kind}`, main: stallPort, backup: stallPort + 1, page: (html) => html.replace("<head>", `<head>${beacon}`) });
    stalls.push({ name: `cold-${kind}-${round}`, port: stallPort, url: `http://127.0.0.1:${stallPort}/?scene=stone${round % 3 ? "" : "#about"}` });
    stallPort += 2;
  }
}


// The film lab (filmlab.html): the films as ffmpeg wrote them (old) and in half-second chunks (new), over lines of so many
// kilobytes a second. The page goes from one to the next by itself; /lab says where.
const lab = [];
if (existsSync("probe/films")) {
  cpSync("probe/films", `${out}/../lab`, { recursive: true });
  copyFileSync("probe/filmlab.html", `${out}/../lab/index.html`);
  const tries = [["light", 250], ["light", 500], ["light", 1000], ["1080p", 1000], ["1080p", 2000], ["1080p", 4000]];
  const list = tries.flatMap(([film, rate]) => ["old", "new"].map((kind) => ({ film, rate, kind, mode: "auto" }))).concat([{ film: "light", rate: 500, kind: "new", mode: "hold" }, { film: "1080p", rate: 2000, kind: "new", mode: "hold" }]);
  let labPort = 4400;
  for (const { film, rate, kind, mode } of list) {
    const net = await serve({ dist: `${out}/../lab`, main: labPort, backup: labPort + 1 });
    net.limit(rate);
    const name = `${film}-${kind}-${rate}${mode === "hold" ? "-hold" : ""}`;
    lab.push({ name, url: `http://127.0.0.1:${labPort}/?name=${name}&film=/${kind}/hero-background-${film}.mp4&mode=${mode}&ms=16000` });
    labPort += 2;
  }
}
const started = Date.now(), log = `${out}/log.txt`, cmd = { id: 0 };
let said = 0, steady = 0; // when the page last said how it is, and since when it has done so without a break
const write = (text) => appendFileSync(log, `${((Date.now() - started) / 1000).toFixed(1)} ${text}\n`);
// More builds, given by their folders in EXTRA, on ports 4700, 4702, …
const extra = [];
for (const [i, folder] of (process.env.EXTRA ?? "").split(",").filter(Boolean).entries()) {
  await serve({ dist: folder, main: 4700 + 2 * i, backup: 4701 + 2 * i, page: (html) => html.replace("<head>", `<head>${beacon}`) });
  extra.push([String(4700 + 2 * i), folder]);
}
const names = Object.fromEntries([...chosen.map(([name, plan]) => [String(plan.port), name]), ...stalls.map(({ name, port }) => [String(port), name]), ...extra, ["8123", "plain"]]);
const own = (request, response) => {
  const cut = request.url.indexOf("?"), path = cut < 0 ? request.url : request.url.slice(0, cut), rest = cut < 0 ? "" : decodeURIComponent(request.url.slice(cut + 1));
  const head = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "cache-control": "no-store" };
  const answer = (body = "", type = "text/plain") => { response.writeHead(body ? 200 : 204, { ...head, "content-type": type }); response.end(body || undefined); };
  if (request.method === "OPTIONS") return answer();
  if (path === "/log") { if (/^@\d+ STATE/.test(rest)) { const now = Date.now(); if (now - said > 2500) steady = now; said = now; } write(rest.replace(/^@(\d+) /, (all, at) => `[${names[at] ?? at}] `)); return answer(); }
  if (path === "/go") { cmd.id += 1; cmd.url = rest; delete cmd.js; write(`GO ${rest}`); return answer(); }
  if (path === "/run") { cmd.id += 1; cmd.js = rest; delete cmd.url; write(`RUN ${rest}`); return answer(); }
  if (path === "/steady") return answer(Date.now() - said < 2500 ? String(Math.round((said - steady) / 1000)) : "0"); // for how many seconds the page has not stood still
  if (path === "/cmd") return answer(JSON.stringify(cmd), "application/json");
  if (path === "/cases") return answer(JSON.stringify(chosen.map(([name, plan]) => ({ name, url: `http${plan.h2 ? "s" : ""}://127.0.0.1:${plan.port}${plan.path}`, ms: plan.ms }))), "application/json");
  if (path === "/beacon.js") { const script = readFileSync(new URL("./beacon.js", import.meta.url), "utf8"); return answer(request.socket.encrypted ? safely(script) : script, "application/javascript"); }
  if (path === "/deaden") { const net = nets[rest], count = net.deaden("backup"); write(`DEADEN ${rest}: ${count} connections, ${net.dead().join(" ")}`); return answer(); }
  if (path === "/plain") return answer(`<!doctype html><meta name="viewport" content="width=device-width"><title>A plain page</title>${beacon}<h1>A plain page</h1><p>${new Date().toISOString()}`, "text/html");
  if (path === "/then") return answer(`<!doctype html><meta name="viewport" content="width=device-width"><title>Between two visits</title><script>addEventListener("load", () => setTimeout(() => { location.href = ${JSON.stringify(rest)}; }, 2000))</script><h1>Between two visits</h1>`, "text/html");
  if (path === "/other") return answer(`<!doctype html><meta name="viewport" content="width=device-width"><title>Another page</title>${beacon}<script>addEventListener("load", () => setTimeout(() => history.back(), 2500))</script><h1>Another page</h1>`, "text/html");
  if (path === "/requests") {
    writeFileSync(`${out}/requests.json`, JSON.stringify(Object.fromEntries(Object.entries(nets).map(([name, net]) => [name, net.log.map((e) => [e.at, e.server, e.path, e.range, e.status ?? "", e.sent, e.fault, e.line])]))));
    return answer("written");
  }
  if (path === "/stalls") return answer(JSON.stringify(stalls), "application/json");
  if (path === "/openurl") { spawn("xcrun", ["simctl", "openurl", "booted", rest]); write(`OPENURL ${rest}`); return answer(); }
  if (path === "/lab") { const at = lab.findIndex(({ name }) => name === new URLSearchParams(rest).get("after")); return answer(lab[at + 1]?.url ?? ""); }
  if (path === "/data") {
    const parts = [];
    request.on("data", (part) => parts.push(part)).on("end", () => { writeFileSync(`${out}/lab-${rest.replace(/[^\w.-]/g, "_")}.json`, Buffer.concat(parts)); write(`LAB ${rest}`); answer(); });
    return;
  }
  if (path === "/shot") {
    const parts = [];
    request.on("data", (part) => parts.push(part)).on("end", () => { const data = Buffer.concat(parts); writeFileSync(`${out}/${rest.replace(/[^\w.-]/g, "_")}.${data[0] === 0xff ? "jpg" : "png"}`, data); answer(); });
    return;
  }
  response.writeHead(404, head); response.end();
};
createServer(own).listen(8123, "127.0.0.1", () => console.log("the page's and the test's own server listens on 8123"));
if (chosen.some(([, plan]) => plan.h2)) createSafe({ key: readFileSync(new URL("./tls-key.pem", import.meta.url)), cert: readFileSync(new URL("./tls-cert.pem", import.meta.url)) }, own).listen(8124, "127.0.0.1");
