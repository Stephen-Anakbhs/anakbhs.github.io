// Whether every address the site links to answers: node links.mjs <dist>
import { readFileSync } from "node:fs";
const page = readFileSync(`${process.argv[2]}/index.html`, "utf8");
const plain = page.slice(page.indexOf('<noscript id="plain">'), page.indexOf("</noscript>", page.indexOf('<noscript id="plain">')));
const links = [...new Set([...plain.matchAll(/href="(https?:[^"]+)"/g)].map(([, href]) => href.replace(/&#38;/g, "&")))];
const agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const ask = async (url, method) => { const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25_000); try { const answer = await fetch(url, { method, redirect: "follow", signal: stop.signal, headers: { "user-agent": agent, accept: "text/html,*/*" } }); await answer.body?.cancel(); return [answer.status, answer.url]; } catch (error) { return [0, String(error.cause?.code ?? error.message)]; } finally { clearTimeout(timer); } };
let bad = 0;
const rows = await Promise.all(links.map(async (url) => { let [status, at] = await ask(url, "GET"); if (!status || status >= 400) { await new Promise((r) => setTimeout(r, 2000)); [status, at] = await ask(url, "GET"); } return { url, status, at }; }));
for (const { url, status, at } of rows) { const good = status >= 200 && status < 400; if (!good) bad += 1; console.log(good ? "✓" : "✗", status, url, at !== url ? `→ ${at}` : ""); }
console.log(`${rows.length} addresses, ${bad} without a good answer`);
