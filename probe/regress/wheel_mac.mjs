// On a Mac: how far do the wheel and held keys take the page, here and on the site as it is live? node wheel_mac.mjs <dist> [engine]
import { createRequire } from "node:module";
import { serve } from "./faults.mjs";
const playwright = createRequire(import.meta.url)("playwright");
const [dist, engine = "webkit"] = process.argv.slice(2), port = 5290;
const net = await serve({ dist, main: port, backup: port + 1 }), browser = await playwright[engine].launch();
const wait = (page, ms) => page.waitForTimeout(ms), at = (page) => page.evaluate(() => Math.round(scrollY));
async function run(base, name, go, address = "/?scene=glacier#about") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await context.newPage();
  await context.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
  try {
    await page.goto(base + address); await page.waitForFunction(() => document.querySelector(".nav-links a"), null, { timeout: 30_000 }); await wait(page, 3500);
    await page.evaluate(() => { window.heard = []; for (const t of ["wheel", "keydown"]) window.addEventListener(t, (e) => setTimeout(() => window.heard.push(`${t}${e.defaultPrevented ? "!" : ""}`)), { passive: true }); });
    const said = await go(page), heard = await page.evaluate(() => window.heard.reduce((all, one) => { all[one] = (all[one] ?? 0) + 1; return all; }, {}));
    console.log(`${base.includes("127") ? "new " : "live"} ${name.padEnd(34)} ${said} ${JSON.stringify(heard)}`);
  } catch (error) { console.log(`${base.includes("127") ? "new " : "live"} ${name.padEnd(34)} ${String(error).slice(0, 160)}`); }
  await context.close();
}
const wheel = async (page) => { const from = await at(page); await page.mouse.move(640, 420); await page.mouse.wheel(0, 900); await wait(page, 1200); const one = await at(page); await page.mouse.wheel(0, 900); await wait(page, 1200); return `${from} → ${one} → ${await at(page)}`; };
const held = (key, times = 40) => async (page) => { const from = await at(page); for (let i = 0; i < times; i += 1) { await page.keyboard.down(key); await wait(page, 33); } const down = await at(page); await page.keyboard.up(key); await wait(page, 900); return `${from} → ${down} held → ${await at(page)}`; };
const nav = (page, name) => page.locator(".nav-links a", { hasText: name }).first().click();
for (const base of [`http://127.0.0.1:${port}`, "https://renjun.one"]) {
  await run(base, "wheel at About", wheel);
  await run(base, "wheel after Projects and Back", async (page) => { await nav(page, "Projects"); await wait(page, 110); await page.evaluate(() => history.back()); await wait(page, 2600); return wheel(page); });
  await run(base, "wheel after Projects", async (page) => { await nav(page, "Projects"); await wait(page, 2600); return wheel(page); });
  await run(base, "wheel at Publications", wheel, "/?scene=glacier#publications");
  for (const key of ["PageDown", "Space", "ArrowDown"]) await run(base, `${key} held at About`, held(key));
  for (const key of ["PageDown", "Space"]) await run(base, `${key} pressed five times`, async (page) => { const from = await at(page); for (let i = 0; i < 5; i += 1) { await page.keyboard.press(key); await wait(page, 450); } return `${from} → ${await at(page)}`; });
}
await browser.close(); await net.close(); process.exit(0);
