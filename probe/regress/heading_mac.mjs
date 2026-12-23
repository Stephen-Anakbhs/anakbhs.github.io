// The glass letters of the headings in an engine of choice, at one, one and a half and two pixels to a point, old and new side by side
// if two addresses are given: node heading_mac.mjs <dir> <engine> <name=base>...
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const playwright = createRequire(import.meta.url)("playwright");
const [dir, engine, ...sites] = process.argv.slice(2); mkdirSync(dir, { recursive: true });
const browser = await playwright[engine].launch();
for (const site of sites) { const [name, base] = site.split("=");
  for (const deviceScaleFactor of [1, 1.5, 2]) for (const scene of ["stone", "glacier", "labradorite"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor }), page = await context.newPage();
    await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
    await page.goto(`${base}/?scene=${scene}#publications`); await page.waitForTimeout(5000);
    const box = await page.evaluate(() => { const r = document.querySelector("#publications :is(h1, h2)").getBoundingClientRect(); return { x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: Math.min(560, r.width + 20), height: r.height + 20 }; });
    await page.screenshot({ path: `${dir}/${engine}-${name}-${scene}-${deviceScaleFactor}.png`, clip: box });
    console.log(name, scene, deviceScaleFactor, JSON.stringify(box));
    await context.close();
  }
}
await browser.close();
