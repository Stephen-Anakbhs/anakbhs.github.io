// A copy of faults.mjs with one more kind of fault: trickle (all files it matches share a line of so many KB a second, its rate).
// A stand-in for GitHub Pages and for the backup host, with faults on demand. Real sockets, real HTTP cache, ranges.
//   const net = await serve({ dist, main: 4394, backup: 4395 });
//   net.faults.push({ match: /logo/, on: "main", kind: "reset", times: 1 });
// h2: true serves HTTP/2 over TLS as the real hosts do (own certificate: ignoreHTTPSErrors), all requests of a page on one line
// kinds: drop (h2: the whole connection is cut, all that travels on it with it) · freeze (h2: this connection falls silent for good) · hang (accepts, never answers) · mute (headers, then nothing) · reset (connection dropped) ·
//        cut (stops after `after` bytes and drops the line) · stall (stops after `after` bytes, line stays open) ·
//        wall (drops the line wherever `at` bytes of the file are reached: nobody ever gets past them) · late (answers after `ms`) · short (six tenths of it, ending as if it were whole) · updated (a whole file, but another one than the page expects) · status (answers `status`) · html (200 with a web page) · wrong (right length, other bytes) · headers (all well, with these `headers` as well)
// inTurn: true sends the files of one connection one after the other, first asked first, as Cloudflare does over HTTP/2 (12-24); several connections share the line
// also: further ports of the backup host (its :8443 …), one or a list
// own: an address on this PC for the backup host (127.0.0.21), with all the ports the real one has; or OWN=127.0.0.21 in the environment: the first pair of servers has it there, the next at .22 and so on
// slowStart: true: a new connection takes two more trips (latency) to open, before any request goes out on it, sends 14.6 KB in the first and twice as much in each further one, as long as it is busy
//        "open": only the two trips, as behind a proxy, whose own way to the server is short
//        (up to 12-25 the two trips came after the request: to a browser that had opened its connection ahead, the way seemed to be three times as long)
// cut: (path, from) => how many bytes of it the backup host gives at most when it is asked for all from there on (0: all)
// pipe: true: the line is a pipe with deep buffers, as behind a proxy (Clash): the servers send as fast as the browser allows them to, and what they have sent
//        comes, wanted or not (12-24: over HTTP/2 Chromium allows 6 MB for each file, and a film called off costs as much)
// fresh: for how many seconds the browser need not ask whether what the site itself has sent is still so (GitHub Pages: 600; what the backup host sends is good for a year)
// net.limit(kilobytes a second, main and backup share it) or net.limit(main's, backup's); net.log: every request
import { createServer } from "node:http";
import { connect, createServer as createRelay } from "node:net";
import { createServer as createTls } from "node:https";
import { createSecureServer } from "node:http2";
import { createHash, X509Certificate } from "node:crypto";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { gzipSync } from "node:zlib";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".mp4": "video/mp4", ".webm": "video/webm", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" };
const text = /\.(html|js|css|json|svg|txt)$/;
let pairs = 0;
/** Chromium started with this takes the stand-ins' certificate for a good one, and keeps what comes over it (over a faulty one it keeps nothing). */
export const TRUST = `--ignore-certificate-errors-spki-list=${createHash("sha256").update(new X509Certificate(readFileSync(new URL("./tls-cert.pem", import.meta.url))).publicKey.export({ type: "spki", format: "der" })).digest("base64")}`;

export async function serve({ dist, main = 4394, backup = 4395, latency = 0, h2 = false, tls = false, realBackup = false, inTurn = false, slowStart = false, pipe = false, fresh = 600, own: place = process.env.OWN && !realBackup ? process.env.OWN.replace(/\d+$/, (n) => Number(n) + pairs++) : "", also = 0, cut = () => 0, page = (html) => html }) {
  const scheme = h2 || tls ? "https" : "http"; // tls: HTTP/1.1 over TLS
  const second = place ? `${scheme}://${place}` : `${scheme}://127.0.0.1:${backup}`;
  const faults = [];
  const log = [];
  let orders = 0, ways = 0;
  const shared = { budget: Infinity, perSecond: Infinity, queue: [] };
  const own = { main: { budget: 0, perSecond: Infinity, queue: [] }, backup: { budget: 0, perSecond: Infinity, queue: [] } };
  const thin = { budget: 0, perSecond: 25000, queue: [] };
  let lines = { main: shared, backup: shared }; // one line for both, or one each
  const zipped = new Map(), tags = new Map();
  const started = Date.now();
  let ticked = performance.now();
  const refill = setInterval(() => {
    // by the clock: a timer of 20 ms comes every 31 on Windows
    const now = performance.now(), passed = (now - ticked) / 1000;
    ticked = now;
    for (const line of [shared, own.main, own.backup, thin]) {
      line.budget = line.perSecond === Infinity ? Infinity : Math.min(line.perSecond * 0.15, line.budget + line.perSecond * passed);
      // one packet to each waiting response in turn, as a line shared by several connections
      let turns = line.queue.length * 400;
      const blocked = new Set();
      while (line.budget > 0 && line.queue.length && turns-- > 0) {
        let next;
        if (!inTurn || line.perSecond === Infinity) next = line.queue.shift();
        else {
          const ready = line.queue.filter((send) => !blocked.has(send)), ways = [...new Set(ready.map((send) => send.way))].sort((a, b) => a.number - b.number);
          if (!ways.length) break;
          const way = ways[line.turn = ((line.turn ?? -1) + 1) % ways.length];
          next = ready.filter((send) => send.way === way).reduce((a, b) => (b.order < a.order ? b : a));
          line.queue.splice(line.queue.indexOf(next), 1);
        }
        const used = next();
        if (used > 0) line.budget -= used; else blocked.add(next);
        if (used < 0) for (const other of line.queue) if (other.way === next.way) blocked.add(other); // it is still its turn
      }
    }
  }, 20);

  const find = (server, path, entry) => {
    const index = faults.findIndex((f) => (f.on ?? "both") !== "none" && ((f.on ?? "both") === "both" || f.on === server) && f.match.test(path) && (f.times ?? Infinity) > 0 && (!f.when || f.when(entry)));
    if (index < 0) return null;
    const fault = faults[index];
    if (fault.times !== undefined) fault.times -= 1;
    return fault;
  };

  const handler = (server) => (request, response) => {
    const url = new URL(request.url, "http://x");
    let path = decodeURIComponent(url.pathname);
    const entry = { at: Date.now() - started, server, path: path + url.search, range: request.headers.range ?? "", priority: request.headers.priority, method: request.method, sent: 0, fault: "", port: (request.stream?.session?.socket ?? request.socket)?.remotePort };
    log.push(entry);
    const base = { "access-control-allow-origin": "*", "accept-ranges": "bytes" };
    let line = lines[server];
    if (server === "backup") Object.assign(base, { "access-control-allow-origin": request.headers.origin ?? "*", "access-control-allow-credentials": "true", vary: "Origin", "timing-allow-origin": "*", "access-control-expose-headers": "content-range, content-length", "access-control-allow-headers": "range" });
    if (request.method === "OPTIONS") { response.writeHead(204, base); response.end(); return; }
    // the backup keeps pictures under their version: /<version>/media/x.png, and the program under /a/assets/…
    if (server === "backup") path = path.replace(/^\/[^/]+/, "");
    const fault = find(server, path, entry);
    entry.fault = fault?.kind ?? "";
    if (fault?.kind === "trickle") { line = thin; thin.perSecond = fault.rate * 1000; }
    const answer = () => {
      if (request.stream?.session?.frozen) return;
      if (fault?.kind === "freeze") { if (request.stream) request.stream.session.frozen = true; return; }
      if (fault?.kind === "hang") return;
      if (fault?.kind === "drop") { sever(request); return; }
      if (fault?.kind === "reset") { if (request.stream) request.stream.close(2); else request.socket.destroy(); return; }
      if (fault?.kind === "status") { response.writeHead(fault.status ?? 503, base); response.end("no"); return; }
      if (fault?.kind === "html") { response.writeHead(200, { ...base, "content-type": "text/html" }); response.end("<!doctype html><title>Sign in to this network</title>"); return; }
      let file = normalize(join(dist, path));
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
      let status = 200;
      if (!existsSync(file)) { status = 404; file = join(dist, "404.html"); if (!existsSync(file)) { response.writeHead(404, base); response.end(); return; } }
      let body = readFileSync(file);
      // the build names the real backup host; here it is the second port
      if (!realBackup && /\.(html|js)$|\/rest-\w+\.txt$/.test(file.replaceAll("\\", "/"))) body = Buffer.from(body.toString("utf8").replaceAll("https://renjun-media.pages.dev", second));
      if (/\.html$/.test(file)) {
        // the page says how long its program is: as long as it is here, with the other port in it
        const text = body.toString("utf8"), name = /data-path="(\/assets\/[^"]+)"/.exec(text)?.[1];
        const long = name && !realBackup && existsSync(join(dist, name)) ? Buffer.byteLength(readFileSync(join(dist, name), "utf8").replaceAll("https://renjun-media.pages.dev", second)) : 0;
        // and how long the file with its remainder is (12-24)
        const rest = /data-rest="(\/assets\/[^"]+)"/.exec(text)?.[1], far = rest && !realBackup && existsSync(join(dist, rest)) ? readFileSync(join(dist, rest), "utf8").replaceAll("https://renjun-media.pages.dev", second).length : 0;
        body = Buffer.from(page((long ? text.replace(/data-bytes="\d+"/, `data-bytes="${long}"`) : text).replace(/data-length="(\d+)"/, (_, was) => `data-length="${far || was}"`)));
      }
      const made = `${file} ${/\.html$/.test(file) ? body.length + createHash("sha1").update(body).digest("hex") : statSync(file).mtimeMs}`;
      if (!tags.has(made)) tags.set(made, `"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"`);
      if (fault?.kind === "wrong") { body = Buffer.from(body); for (let i = Math.floor(body.length * 0.3); i < body.length; i += 1) body[i] = (body[i] + 91) & 255; }
      if (fault?.kind === "wrong all") body = Buffer.alloc(body.length, 7);
      if (fault?.spoil) { body = Buffer.from(body); for (let i = Math.floor(body.length * 0.05); i < Math.min(body.length, 200_000); i += 1) body[i] = (body[i] + 91) & 255; } // with any other kind: its first part is not what it should be
      if (fault?.kind === "updated") body = Buffer.concat([body, Buffer.alloc(16)]);
      if (fault?.kind === "altered") body = Buffer.concat([body, Buffer.from("\n/* seen by the proxy */")]); // whole and working, but longer than the page expects
      const headers = { ...base, "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": server === "main" ? `max-age=${fresh}` : "public, max-age=31536000, immutable", etag: tags.get(made), ...fault?.headers };
      if (status === 200 && request.headers["if-none-match"] === tags.get(made)) { response.writeHead(304, headers); response.end(); entry.status = 304; return; }
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
      let offset = 0;
      if (status === 200 && range) {
        const from = Number(range[1]), most = server === "backup" && !range[2] ? cut(path, from) : 0, to = range[2] ? Math.min(Number(range[2]), body.length - 1) : Math.min(body.length, most ? from + most : Infinity) - 1;
        if (from >= body.length) { response.writeHead(416, { ...headers, "content-range": `bytes */${body.length}` }); response.end(); return; }
        headers["content-range"] = `bytes ${from}-${to}/${body.length}`;
        body = body.subarray(from, to + 1);
        offset = from;
        status = 206;
      } else if (text.test(file) && /gzip/.test(request.headers["accept-encoding"] ?? "")) {
        const key = `${made}${fault?.kind ?? ""}`;
        if (!zipped.has(key)) zipped.set(key, gzipSync(body));
        body = zipped.get(key);
        headers["content-encoding"] = "gzip";
      }
      if (fault?.kind === "short") { body = body.subarray(0, Math.floor(body.length * 0.6)); } // ends as if that were all of it, and does not say how long it is
      else headers["content-length"] = body.length;
      entry.status = status;
      entry.size = body.length;
      response.writeHead(status, headers);
      if (request.method === "HEAD") { response.end(); return; }
      if (fault?.kind === "mute") { response.flushHeaders(); return; }
      const end = fault?.kind === "wall" ? Math.max(0, Math.min(body.length, fault.at - offset)) : fault && (fault.kind === "cut" || fault.kind === "stall") ? Math.min(fault.after ?? 0, body.length) : body.length;
      let at = 0;
      let open = true;
      response.on("close", () => { open = false; });
      const send = () => {
        if (!open || request.stream?.session?.frozen) return 0;
        if (at >= end) {
          if (end < body.length) { if (fault.kind !== "stall") setTimeout(() => { if (request.stream && !fault.whole) request.stream.close(2); else sever(request); }, fault.pause ?? 0); } else response.end();
          return 0;
        }
        const way = send.way, now = performance.now(), held = response.stream?.writableLength ?? response.writableLength;
        if (held > (pipe ? 2_000_000 : 262144)) {
          line.queue.push(send);
          if (!inTurn || !pipe) return 0;
          if (send.held !== held) { send.held = held; send.since = now; }
          return now - send.since < 150 ? -1 : 0; // held up by the browser's window: the others may go on
        }
        if (slowStart === true) {
          way.window ??= 14600;
          if (now - (way.trip ?? -Infinity) >= latency) { if (way.used >= way.window * 0.9) way.window *= 2; way.trip = now; way.used = 0; }
          if (way.used >= way.window) { line.queue.push(send); return 0; }
        }
        const piece = body.subarray(at, Math.min(end, at + (line.perSecond === Infinity ? 262144 : 1440)));
        at += piece.length;
        way.used = (way.used ?? 0) + piece.length;
        entry.sent = at;
        response.write(piece);
        line.queue.push(send);
        return piece.length;
      };
      send.order = orders += 1; send.way = request.stream?.session ?? request.socket; send.way.number ??= ways += 1; entry.way = send.way.number;
      if (line.perSecond === Infinity && end === body.length) { entry.sent = body.length; response.end(body); } else line.queue.push(send);
    };
    const way = request.stream?.session ?? request.socket, wait = latency * (slowStart && !(h2 || tls) && !way.greeted ? 3 : 1) + (fault?.ms ?? 0);
    way.greeted = true;
    if (wait) setTimeout(answer, wait); else answer();
  };
  const sessions = new Set(), sockets = new Map(); // by the browser's port
  // The connection goes as it does when a network goes: without a word. (A session that node destroys says goodbye to each stream first, as if all were well, and Chromium then takes what it has of a page for the whole of it.)
  const sever = (request) => (sockets.get(request.stream?.session?.socket?.remotePort) ?? request.socket).destroy();
  const open = (server, port, address = "127.0.0.1") => new Promise((done, fail) => {
    const made = h2
      ? createSecureServer({ key: readFileSync(new URL("./tls-key.pem", import.meta.url)), cert: readFileSync(new URL("./tls-cert.pem", import.meta.url)), allowHTTP1: true }, handler(server))
      : tls ? createTls({ key: readFileSync(new URL("./tls-key.pem", import.meta.url)), cert: readFileSync(new URL("./tls-cert.pem", import.meta.url)) }, handler(server)) : createServer(handler(server));
    if (h2) made.on("secureConnection", (socket) => { const port = socket.remotePort; sockets.set(port, socket); socket.on("close", () => sockets.delete(port)); });
    if (h2) made.on("session", (session) => { sessions.add(session); session.on("close", () => sessions.delete(session)); session.on("error", () => {}); });
    made.keepAliveTimeout = 5000;
    made.on("error", fail);
    if (!slowStart || !latency || !(h2 || tls)) return void made.listen(port, address, () => done(made));
    const door = createRelay({ pauseOnConnect: true }, (socket) => { socket.on("error", () => {}); setTimeout(() => { if (!socket.destroyed) made.emit("connection", socket); }, 2 * latency); });
    door.on("error", fail);
    door.listen(port, address, () => done(Object.assign(door, { closeAllConnections: () => made.closeAllConnections?.() })));
  });
  // The pipe: a relay before each server, with one queue for each connection; all of a line share its pace, packet by packet.
  const FAST = 60_000_000, pipes = { shared: { perSecond: Infinity, budget: 0, queue: [] }, main: { perSecond: Infinity, budget: 0, queue: [] }, backup: { perSecond: Infinity, budget: 0, queue: [] } }, relays = [];
  let flows = { main: pipes.shared, backup: pipes.shared }, pumped = performance.now();
  const pump = pipe && setInterval(() => {
    const now = performance.now(), passed = (now - pumped) / 1000;
    pumped = now;
    for (const one of Object.values(pipes)) {
      one.budget = one.perSecond === Infinity ? Infinity : Math.min(one.perSecond * 0.1, one.budget + one.perSecond * passed);
      while (one.budget > 0 && one.queue.length) {
        const flow = one.queue.shift(), data = flow.parts[0];
        if (!data) { flow.waiting = false; continue; }
        const piece = data.subarray(0, 1440);
        if (piece.length === data.length) flow.parts.shift(); else flow.parts[0] = data.subarray(1440);
        one.budget -= piece.length;
        flow.held -= piece.length;
        if (!flow.socket.destroyed) flow.socket.write(piece);
        one.queue.push(flow);
      }
    }
  }, 10);
  const relay = async (server, port, address = "127.0.0.1") => {
    const inner = await open(server, 0), to = inner.address().port;
    const made = createRelay((socket) => {
      const far = connect(to, "127.0.0.1"), flow = { socket, parts: [], held: 0, waiting: false };
      const add = (data) => { flow.parts.push(data); flow.held += data.length; if (!flow.waiting) { flow.waiting = true; flows[server].queue.push(flow); } };
      socket.on("error", () => {}); far.on("error", () => socket.destroy());
      far.on("data", add); far.on("end", () => { const last = setInterval(() => { if (!flow.held) { clearInterval(last); socket.end(); } }, 20); });
      socket.on("data", (data) => far.write(data)); socket.on("close", () => { far.destroy(); flow.parts.length = 0; });
    });
    relays.push(made);
    await new Promise((done, fail) => { made.on("error", fail); made.listen(port, address, done); });
    return inner;
  };
  const there = pipe ? relay : open;
  const servers = [await there("main", main), await there("backup", backup), ...await Promise.all((place ? [h2 || tls ? 443 : 80, 8443, 2053, 2083, 2087, 2096] : []).map((port) => there("backup", port, place))), ...await Promise.all([also].flat().filter(Boolean).map((port) => there("backup", port)))];
  return {
    faults, log, began: started, base: `${scheme}://127.0.0.1:${main}/`,
    limit(kilobytes, second) {
      if (pipe) {
        for (const line of [shared, own.main, own.backup]) Object.assign(line, { perSecond: FAST, budget: 0 });
        lines = own;
        flows = second === undefined ? { main: pipes.shared, backup: pipes.shared } : pipes;
        for (const [name, rate] of Object.entries(second === undefined ? { shared: kilobytes } : { main: kilobytes, backup: second })) pipes[name].perSecond = rate ? rate * 1000 : Infinity;
        return;
      }
      const set = (line, rate) => { line.perSecond = rate ? rate * 1000 : Infinity; line.budget = rate ? 0 : Infinity; };
      if (second === undefined) { lines = { main: shared, backup: shared }; set(shared, kilobytes); return; }
      lines = own;
      set(own.main, kilobytes); set(own.backup, second);
    },
    clear() { faults.length = 0; log.length = 0; },
    async close() { clearInterval(refill); if (pump) clearInterval(pump); for (const one of relays) one.close(); for (const session of sessions) session.destroy(); for (const s of servers) { s.closeAllConnections?.(); await Promise.race([new Promise((r) => s.close(r)), new Promise((r) => setTimeout(r, 1500))]); } },
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const [dist, main = "4394", backup = "4395", kilobytes = "0"] = process.argv.slice(2);
  const net = await serve({ dist, main: Number(main), backup: Number(backup) });
  net.limit(Number(kilobytes));
  console.log(`serving ${dist} at ${net.base} and 127.0.0.1:${backup}`);
}
