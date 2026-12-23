// Whether the glass letters show the wallpaper behind them once the cover has been lifted off them.
import { createRequire } from "node:module";
const playwright = createRequire(import.meta.url)("playwright");
const [base, engine = "chromium"] = process.argv.slice(2);
const browser = await playwright[engine].launch(engine === "chromium" ? { args: ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", "--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] } : {});
const off = (page) => page.evaluate(() => { const back = document.querySelector(".site-backdrop").getBoundingClientRect(); const scale = Math.max(back.width / 2560, back.height / 1520), left = back.left + (back.width - 2560 * scale) / 2, top = back.top + (back.height - 1520 * scale) / 2;
  return [...document.querySelectorAll(".section-heading :is(h1, h2)")].filter((h) => { const r = h.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map((h) => { const r = h.getBoundingClientRect(), [x, y] = h.style.getPropertyValue("--wall-position").split(" ").map(parseFloat); return `${h.textContent}: ${(x - left + r.left).toFixed(1)}, ${(y - top + r.top).toFixed(1)}`; }); });
for (const phone of [false, true]) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, ...(phone && engine === "chromium" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}) });
  await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  for (const way of ["wheel", "link"]) {
    const page = await context.newPage();
    await page.goto(`${base}/?scene=glacier`); await page.waitForTimeout(4000);
    if (way === "wheel") { await page.mouse.move(200, 420); await page.mouse.wheel(0, 120); } else await page.evaluate(() => [...document.querySelectorAll(".nav-links a")].find((a) => a.textContent === "Projects").click());
    const seen = []; for (const at of [300, 700, 1200, 2000, 3500]) { await page.waitForTimeout(at - (seen.at(-1)?.at ?? 0)); seen.push({ at, off: await off(page) }); }
    console.log(engine, phone ? "phone" : "desktop", way, seen.map(({ at, off }) => `${at} ms ${off.join(" / ")}`).join("  |  "));
    await page.close();
  }
  await context.close();
}
await browser.close();
