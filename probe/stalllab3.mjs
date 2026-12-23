// The server of stalllab3.html: the page and what it says. node stalllab3.mjs <folder>
import { createServer } from "node:http";
import { appendFileSync, readFileSync } from "node:fs";
const out = process.argv[2], page = readFileSync(new URL("./stalllab3.html", import.meta.url)), began = Date.now();
createServer((request, response) => {
  if (request.url.startsWith("/log?")) { const text = decodeURIComponent(request.url.slice(5)); appendFileSync(`${out}/log.txt`, `${((Date.now() - began) / 1000).toFixed(1)} ${text}\n`); response.end("ok"); return; }
  response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" }); response.end(page);
}).listen(8199, "127.0.0.1");
