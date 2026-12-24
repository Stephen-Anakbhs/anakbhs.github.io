// A stand-in for GitHub Pages and for the backup host, with faults on demand. Real sockets, real HTTP cache, ranges.
//   const net = await serve({ dist, main: 4394, backup: 4395 });
//   net.faults.push({ match: /logo/, on: "main", kind: "reset", times: 1 });
// h2: true serves HTTP/2 over TLS as the real hosts do (own certificate: ignoreHTTPSErrors), all requests of a page on one line
// kinds: drop (h2: the whole connection is cut, all that travels on it with it) · freeze (h2: this connection falls silent for good) · hang (accepts, never answers) · mute (headers, then nothing) · reset (connection dropped) ·
//        cut (stops after `after` bytes and drops the line) · stall (stops after `after` bytes, line stays open) ·
//        wall (drops the line wherever `at` bytes of the file are reached: nobody ever gets past them) · late (answers after `ms`) · short (six tenths of it, ending as if it were whole) · updated (a whole file, but another one than the page expects) · status (answers `status`) · html (200 with a web page) · wrong (right length, other bytes) · headers (all well, with these `headers` as well)
// relay: true puts a cable before each server that can go dead (net.deaden("main" | "backup")): what is open stays open, nothing passes any more,
//   in neither direction, not even the browser's own question whether anyone is there; what is opened after that works
// deep: so many KB a second, with relay: the cable to the backup host is a proxy with deep buffers: it takes in what the host sends as fast as that comes,
//   and hands all of it on at this pace, wanted or not, `far` ms later (its own limit is to be a high one)
// net.limit(kilobytes a second, main and backup share it) or net.limit(main's, backup's); net.log: every request
import { createServer } from "node:http";
import { createSecureServer } from "node:http2";
import { createServer as createCable, connect } from "node:net";
import { createHash } from "node:crypto";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { gzipSync } from "node:zlib";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".mp4": "video/mp4", ".webm": "video/webm", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" };
const text = /\.(html|js|css|json|svg|txt)$/;

// The second server's other port, which Firefox takes when a connection to it has died: `other` here, or, without that, the same port with
// /@8443 before the path (with HTTP/1 every request that waits has a connection of its own anyway).
const OTHER = /(?:\$\{([\w$]+)\}|https:\/\/renjun-media\.pages\.dev)\$\{([\w$]+&&[\w$]+\(\))\?`:8443`:``\}/g;
// Since 12-24 (4-own-lines) films that stand side by side have ports of their own there, out of a list of them. `other` is then the first of
// them, and the rest are wherever there is room.
const ROADS = /(?:\$\{([\w$]+)\}|https:\/\/renjun-media\.pages\.dev)\$\{([\w$]+\[2\*([\w$]+)\+Number\([\w$]+\(\3\)\)\])\}/g;
// And since the fifth version one list for the whole page, of which two are in use at a time: `${host}${doors[+!!aside()]}`.
const DOORS = /\$\{([\w$]+)\}\$\{([\w$]+\[\+!![\w$]+(?:\(\))?\])\}/g; // the sixth version hands the way over: `${host}${doors[+!!way]}`
const PORTS = [":8443", ":2053", ":2083", ":2087", ":2096"];

export async function serve({ dist, main = 4394, backup = 4395, other = 0, latency = 0, h2 = false, relay = false, deep = 0, far: farAway = 0, realBackup = false, page = (html) => html }) {
  const scheme = h2 ? "https" : "http";
  const faults = [];
  const log = [];
  const shared = { budget: Infinity, perSecond: Infinity, queue: [] };
  const own = { main: { budget: 0, perSecond: Infinity, queue: [] }, backup: { budget: 0, perSecond: Infinity, queue: [] } };
  let lines = { main: shared, backup: shared }; // one line for both, or one each
  const zipped = new Map(), tags = new Map();
  const others = other ? { ":8443": other } : {}; // where the second server's other ports are here
  const started = Date.now();
  let ticked = performance.now();
  const refill = setInterval(() => {
    // by the clock: a timer of 20 ms comes every 31 on Windows
    const now = performance.now(), passed = (now - ticked) / 1000;
    ticked = now;
    for (const line of [shared, own.main, own.backup]) {
      line.budget = line.perSecond === Infinity ? Infinity : Math.min(line.perSecond * 0.15, line.budget + line.perSecond * passed);
      // one packet to each waiting response in turn, as a line shared by several connections
      let turns = line.queue.length * 400;
      while (line.budget > 0 && line.queue.length && turns-- > 0) { const next = line.queue.shift(); const used = next(); if (used) { line.budget -= used; if (line.inTurn && line.queue.at(-1) === next) line.queue.unshift(line.queue.pop()); } }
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
    const entry = { at: Date.now() - started, server, path: path + url.search, range: request.headers.range ?? "", method: request.method, line: (request.stream?.session?.socket ?? request.socket)?.remotePort, sent: 0, fault: "" };
    log.push(entry);
    const base = { "access-control-allow-origin": "*", "accept-ranges": "bytes" };
    const line = lines[server];
    if (server === "backup") Object.assign(base, { "access-control-allow-origin": request.headers.origin ?? "*", "access-control-allow-credentials": "true", vary: "Origin", "timing-allow-origin": "*", "access-control-expose-headers": "content-range, content-length", "access-control-allow-headers": "range" });
    if (request.method === "OPTIONS") { response.writeHead(204, base); response.end(); return; }
    // the backup keeps pictures under their version: /<version>/media/x.png, and the program under /a/assets/…
    if (server === "backup") path = path.replace(/^\/@\d+/, "").replace(/^\/[^/]+/, "");
    const fault = find(server, path, entry);
    entry.fault = fault?.kind ?? "";
    const answer = () => {
      if (request.stream?.session?.frozen) return;
      if (fault?.kind === "freeze") { if (request.stream) request.stream.session.frozen = true; return; }
      if (fault?.kind === "hang") return;
      if (fault?.kind === "drop") { (request.stream?.session ?? request.socket).destroy(); return; }
      if (fault?.kind === "reset") { if (request.stream) request.stream.close(2); else request.socket.destroy(); return; }
      if (fault?.kind === "status") { response.writeHead(fault.status ?? 503, base); response.end("no"); return; }
      if (fault?.kind === "html") { response.writeHead(200, { ...base, "content-type": "text/html" }); response.end("<!doctype html><title>Sign in to this network</title>"); return; }
      let file = normalize(join(dist, path));
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
      let status = 200;
      if (!existsSync(file)) { status = 404; file = join(dist, "404.html"); if (!existsSync(file)) { response.writeHead(404, base); response.end(); return; } }
      let body = readFileSync(file);
      // the build names the real backup host; here it is the second port
      const local = (what) => {
        const made = what.replace(OTHER, (_, usual, when) => `\${${when}?\`${scheme}://127.0.0.1:${other || `${backup}/@8443`}\`:${usual ?? "`https://renjun-media.pages.dev`"}}`);
        const roads = made.replace(ROADS, (_, usual, which) => `\${${JSON.stringify(Object.fromEntries(PORTS.map((port) => [port, `${scheme}://127.0.0.1:${others[port] ?? `${backup}/@${port.slice(1)}`}`])))}[${which}]??${usual ?? "`https://renjun-media.pages.dev`"}}`);
        const here = JSON.stringify(Object.fromEntries(PORTS.map((port) => [port, `${scheme}://127.0.0.1:${others[port] ?? `${backup}/@${port.slice(1)}`}`])));
        const doors = roads.replace(DOORS, (_, usual, which) => `\${${here}[${which}]??${usual}}`)
          .replaceAll("https://renjun-media.pages.dev${port}", `\${port ? ${here}[port] : "https://renjun-media.pages.dev"}`); // the page's own loader
        if (doors === made && made.includes(":8443`")) throw new Error("the other port is written in a way this server does not know");
        return doors.replaceAll("https://renjun-media.pages.dev", `${scheme}://127.0.0.1:${backup}`);
      };
      if (!realBackup && /\.(html|js)$|[\\/]rest-\w+\.txt$/.test(file)) body = Buffer.from(local(body.toString("utf8")));
      if (/\.html$/.test(file)) {
        // the page says how long its program is: as long as it is here, with the other port in it
        const text = body.toString("utf8"), name = /data-path="(\/assets\/[^"]+)"/.exec(text)?.[1];
        const long = name && !realBackup && existsSync(join(dist, name)) ? Buffer.byteLength(local(readFileSync(join(dist, name), "utf8"))) : 0;
        // and how long the second half of the page is, which is a file of its own as well (since 12-24)
        const rest = /data-rest="(\/assets\/rest-\w+\.txt)"/.exec(text)?.[1], far = rest && !realBackup && existsSync(join(dist, rest)) ? local(readFileSync(join(dist, rest), "utf8")).length : 0;
        body = Buffer.from(page((long ? text.replace(/data-bytes="\d+"/, `data-bytes="${long}"`) : text).replace(/data-length="(\d+)"/, (all) => (far ? `data-length="${far}"` : all))));
      }
      const made = `${file} ${/\.html$/.test(file) ? body.length + createHash("sha1").update(body).digest("hex") : statSync(file).mtimeMs}`;
      if (!tags.has(made)) tags.set(made, `"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"`);
      if (fault?.kind === "wrong") { body = Buffer.from(body); for (let i = Math.floor(body.length * 0.3); i < body.length; i += 1) body[i] = (body[i] + 91) & 255; }
      if (fault?.kind === "wrong all") body = Buffer.alloc(body.length, 7);
      if (fault?.spoil) { body = Buffer.from(body); for (let i = Math.floor(body.length * 0.05); i < Math.min(body.length, 200_000); i += 1) body[i] = (body[i] + 91) & 255; } // with any other kind: its first part is not what it should be
      if (fault?.kind === "updated") body = Buffer.concat([body, Buffer.alloc(16)]);
      if (fault?.kind === "altered") body = Buffer.concat([body, Buffer.from("\n/* seen by the proxy */")]); // whole and working, but longer than the page expects
      const headers = { ...base, "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": server === "main" ? "max-age=600" : "public, max-age=31536000, immutable", etag: tags.get(made), ...fault?.headers };
      if (status === 200 && request.headers["if-none-match"] === tags.get(made)) { response.writeHead(304, headers); response.end(); entry.status = 304; return; }
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
      let offset = 0;
      if (status === 200 && range) {
        const from = Number(range[1]), to = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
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
          if (end < body.length) { if (fault.kind !== "stall") { if (request.stream) request.stream.close(2); else request.socket.destroy(); } } else response.end();
          return 0;
        }
        if ((response.stream?.writableLength ?? response.writableLength) > 262144) { line.queue.push(send); return 0; }
        const piece = body.subarray(at, Math.min(end, at + (line.perSecond === Infinity ? 262144 : 1440)));
        at += piece.length;
        entry.sent = at;
        response.write(piece);
        line.queue.push(send);
        return piece.length;
      };
      if (line.perSecond === Infinity && end === body.length) { entry.sent = body.length; response.end(body); } else line.queue.push(send);
    };
    const wait = latency + (fault?.ms ?? 0);
    if (wait) setTimeout(answer, wait); else answer();
  };
  const sessions = new Set();
  const open = (server, port) => new Promise((done, fail) => {
    const made = h2
      ? createSecureServer({ key: readFileSync(new URL("./tls-key.pem", import.meta.url)), cert: readFileSync(new URL("./tls-cert.pem", import.meta.url)), allowHTTP1: true }, handler(server))
      : createServer(handler(server));
    if (h2) made.on("session", (session) => { sessions.add(session); session.on("close", () => sessions.delete(session)); session.on("error", () => {}); });
    made.keepAliveTimeout = 5000;
    made.on("error", fail);
    made.listen(port, "127.0.0.1", () => done(made));
  });
  const servers = [await open("main", relay ? 0 : main), await open("backup", relay ? 0 : backup)];
  const further = other ? PORTS.slice(1) : [];
  if (other && !relay) {
    servers.push(await open("backup", other));
    for (const port of further) { const one = await open("backup", 0); others[port] = one.address().port; servers.push(one); }
  }
  const cables = new Set();
  let share = 0, poured = performance.now(), whose = 0;
  const pump = deep && setInterval(() => {
    const now = performance.now();
    share = Math.min(deep * 60, share + deep * (now - poured));
    poured = now;
    let ready = [...cables].filter((one) => !one.dead && one.parts[0]?.at <= now);
    while (share > 0 && ready.length) {
      const one = ready[whose = (whose + 1) % ready.length], part = one.parts[0], piece = part.bytes.subarray(0, 1440);
      if (piece.length === part.bytes.length) one.parts.shift(); else part.bytes = part.bytes.subarray(1440);
      share -= piece.length;
      if (!one.near.destroyed) one.near.write(piece);
      if (!(one.parts[0]?.at <= now)) ready = ready.filter((other) => other !== one);
    }
  }, 5);
  if (relay) for (const [name, port, as] of [["main", main], ["backup", backup], ...(other ? [["backup", other], ...further.map((as) => ["backup", 0, as])] : [])]) {
    const behind = servers[name === "main" ? 0 : 1].address().port;
    const cable = createCable((near) => {
      const far = connect(behind, "127.0.0.1"), one = { name, dead: false, near, far, parts: [] };
      cables.add(one);
      near.on("data", (bytes) => { if (!one.dead) far.write(bytes); });
      if (deep && name === "backup") far.on("data", (bytes) => { one.parts.push({ at: performance.now() + farAway, bytes }); });
      else far.on("data", (bytes) => { if (!one.dead && !near.write(bytes)) { far.pause(); near.once("drain", () => far.resume()); } });
      const gone = () => { if (!one.dead) { near.destroy(); far.destroy(); } cables.delete(one); };
      near.on("close", () => { far.destroy(); cables.delete(one); }); far.on("close", gone); near.on("error", () => {}); far.on("error", () => {});
    });
    await new Promise((done, fail) => { cable.on("error", fail); cable.listen(port, "127.0.0.1", done); });
    if (as) others[as] = cable.address().port;
    servers.push(cable);
  }
  return {
    faults, log, base: `${scheme}://127.0.0.1:${main}/`,
    limit(kilobytes, second) {
      const set = (line, rate) => { line.perSecond = rate ? rate * 1000 : Infinity; line.budget = rate ? 0 : Infinity; };
      if (second === undefined) { lines = { main: shared, backup: shared }; set(shared, kilobytes); return; }
      lines = own;
      set(own.main, kilobytes); set(own.backup, second);
    },
    /** The second server sends one file after the other, whoever asked first (with its own limit). */
    inTurn(on = true) { own.backup.inTurn = on; },
    /** All that is open to this server now is dead from here on. */
    deaden(name = "backup") { let count = 0; for (const one of cables) if (one.name === name && !one.dead) { one.dead = true; one.far.pause(); count += 1; } return count; },
    /** The connections of theirs that are dead, by the port the requests in the log came from (line). */
    dead: () => [...cables].filter((one) => one.dead).map((one) => one.far.localPort),
    clear() { faults.length = 0; log.length = 0; },
    async close() { clearInterval(refill); clearInterval(pump); for (const session of sessions) session.destroy(); for (const s of servers) { s.closeAllConnections?.(); await Promise.race([new Promise((r) => s.close(r)), new Promise((r) => setTimeout(r, 1500))]); } },
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const [dist, main = "4394", backup = "4395", kilobytes = "0"] = process.argv.slice(2);
  const net = await serve({ dist, main: Number(main), backup: Number(backup) });
  net.limit(Number(kilobytes));
  console.log(`serving ${dist} at ${net.base} and 127.0.0.1:${backup}`);
}
