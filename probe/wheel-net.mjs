// The two versions of the site for run-wheel.sh, and where the page is (/at): node probe/wheel-net.mjs <dist> <dist-old> <out>
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
import { serve } from "./faults.mjs";
const [dist, old, out] = process.argv.slice(2);
const told = `<script>(() => { const tell = window.fetch.bind(window); let done = Number(sessionStorage.getItem("cmd") || 0), first = true;
  addEventListener("error", (e) => tell("http://127.0.0.1:8123/say?" + encodeURIComponent("ERROR " + e.message)).catch(() => {}));
  setInterval(() => { tell("http://127.0.0.1:8123/tick?" + encodeURIComponent(JSON.stringify([document.documentElement.dataset.view, Math.round(scrollY), location.hash])), { cache: "no-store" }).then((r) => r.json()).then((cmd) => {
    if (first && !done) { done = cmd.id; first = false; return; } first = false; if (cmd.id <= done) return; done = cmd.id; sessionStorage.setItem("cmd", String(done)); if (cmd.url) { location.href = cmd.url; return; } let value; try { value = (0, eval)(cmd.js); } catch (error) { value = "FAILED " + error.message; } tell("http://127.0.0.1:8123/answer?" + encodeURIComponent(cmd.id + " " + String(value))).catch(() => {}); }).catch(() => {}); }, 150); })();</script>`;
await serve({ dist, main: 4200, backup: 4201, page: (html) => html.replace("<head>", `<head>${told}`) });
await serve({ dist: old, main: 4202, backup: 4203, page: (html) => html.replace("<head>", `<head>${told}`) });
const answers = {}, cmd = { id: 0, url: "" }; let last = "nothing yet";
createServer((request, response) => {
  const [path, rest = ""] = request.url.split("?"), text = decodeURIComponent(rest);
  const answer = (body) => { response.writeHead(200, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "cache-control": "no-store", "content-type": "application/json" }); response.end(body); };
  if (path === "/tick") { if (last !== text) appendFileSync(`${out}/trail.txt`, `${Date.now()} ${text}\n`); last = text; return answer(JSON.stringify(cmd)); }
  if (path === "/say") { appendFileSync(`${out}/trail.txt`, `${Date.now()} ${text}\n`); return answer("{}"); }
  if (path === "/go") { cmd.id += 1; cmd.url = text; delete cmd.js; return answer("{}"); }
  if (path === "/ask") { cmd.id += 1; cmd.js = text; cmd.url = ""; const id = cmd.id, from = Date.now(); const look = () => { if (answers[id] !== undefined) answer(answers[id]); else if (Date.now() - from > 5000) answer("no answer"); else setTimeout(look, 40); }; look(); return; }
  if (path === "/answer") { const at = text.indexOf(" "); answers[text.slice(0, at)] = text.slice(at + 1); return answer("{}"); }
  if (path === "/at") { const [view, y] = last.startsWith("[") ? JSON.parse(last) : ["?", "?"]; return answer(`${view} ${y}`); }
  answer("{}");
}).listen(8123, "127.0.0.1", () => console.log("ready"));
