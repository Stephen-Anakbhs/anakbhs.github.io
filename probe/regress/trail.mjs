// A link pressed while the wheel that lifted the cover is still turning: where the page is at each moment, and what became
// of every turn.   node trail.mjs <base> [engine]
import { createRequire } from "node:module";
const playwright = createRequire(import.meta.url)("playwright");
const [base, engine = "webkit"] = process.argv.slice(2);
const browser = await playwright[engine].launch({ args: engine === "chromium" ? ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9"] : [] });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
for (const [name, turns, size] of [["no turns", 0, 0], ["24 small turns", 24, 6], ["24 small turns again", 24, 6], ["60 small turns", 60, 6], ["one press, turns before it only", -10, 6]]) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route(/stats\.renjun\.one|renjun-stats\.pages\.dev|renjun-media\.pages\.dev/, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(`${base}/?scene=stone`);
  await page.waitForFunction(() => window.rgApp && document.querySelector("#root").firstChild); await wait(5000);
  await page.evaluate(() => {
    window.told = { turns: [], way: [] };
    addEventListener("wheel", (event) => { const at = performance.now(); queueMicrotask(() => window.told.turns.push([Math.round(at), event.deltaY, event.defaultPrevented, event.cancelable, Math.round(event.timeStamp)])); }, { passive: true });
    const look = () => { window.told.way.push([Math.round(performance.now()), Math.round(document.getElementById("projects").getBoundingClientRect().top)]); requestAnimationFrame(look); };
    window.lookAgain = look;
  });
  await page.mouse.move(640, 500); await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => document.documentElement.dataset.view === "content"); await wait(420);
  await page.evaluate(() => window.lookAgain());
  if (turns < 0) for (let i = 0; i < -turns; i++) { await page.mouse.wheel(0, size); await wait(40); }
  const trail = (async () => { for (let i = 0; i < turns; i++) { await page.mouse.wheel(0, size); await wait(40); } })();
  await wait(60);
  const pressed = await page.evaluate(() => { [...document.querySelectorAll(".nav-links a")].find((a) => a.textContent.includes("Projects")).click(); return Math.round(performance.now()); });
  await trail; await wait(6000);
  const { turns: all, way } = await page.evaluate(() => window.told);
  const after = way.filter(([at]) => at >= pressed), end = after.at(-1)[1];
  const moving = after.filter(([, y], i) => i && y !== after[i - 1][1]), gaps = after.slice(1).map(([at], i) => at - after[i][0]);
  console.log(`== ${name}: Projects at ${end} px; it was ${after[0][1]} px away; moved from ${moving[0]?.[0] - pressed} to ${moving.at(-1)?.[0] - pressed} ms after the press; longest frame ${Math.max(...gaps)} ms, ${after.length} frames`);
  let next = pressed; const track = []; for (const [at, y] of after) if (at >= next) { track.push(y); next = at + 150; }
  console.log(`   every 150 ms: ${track.slice(0, 44).join(" ")}`);
  const late = all.filter(([at]) => at >= pressed);
  console.log(`   turns: ${all.length}, held back ${all.filter(([, , held]) => held).length}, not to be held back ${all.filter(([, , , can]) => !can).length}; after the press ${late.length}, let through ${late.filter(([, , held]) => !held).map(([at]) => at - pressed).join(" ") || "none"}`);
  const spaces = all.slice(1).map((turn, i) => turn[4] - all[i][4]).slice(1);
  console.log(`   between two turns, by their own times: ${spaces.join(" ")}`);
  await context.close();
}
await browser.close();
