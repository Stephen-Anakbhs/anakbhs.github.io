// Words that are cut off, at any window size: every piece of text on the page against the boxes that clip it and the
// window's own edges.   node clipped.mjs <base> [--engine firefox] [--sizes 320x640,…] [--min-font 16] [--shots dir] [--root-font 24]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2);
const value = (name, or) => { const i = argv.indexOf(`--${name}`); return i < 0 ? or : argv[i + 1]; };
const base = argv[0], engine = value("engine", "chromium"), shots = value("shots", ""), minFont = value("min-font", ""), rootFont = value("root-font", "");
const sizes = value("sizes", "260x560,280x653,300x640,312x675,320x568,344x882,360x780,375x667,390x844,412x915,430x932,540x720,600x960,641x800,667x375,693x320,744x1133,768x1024,820x1180,920x700,1024x768,1280x720").split(",").map((s) => s.split("x").map(Number));
if (shots) mkdirSync(shots, { recursive: true });
const args = engine === "chromium" ? ["--disable-gpu", "--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9", ...(minFont ? [`--blink-settings=minimumFontSize=${minFont},minimumLogicalFontSize=${minFont}`] : [])] : [];
const browser = await playwright[engine].launch({ args, ...(engine === "firefox" && minFont ? { firefoxUserPrefs: { "font.minimum-size.x-western": Number(minFont) } } : {}) });
let bad = 0;
const look = () => {
  const found = [], width = document.documentElement.clientWidth;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, own = node.parentElement;
    if (!node.data.trim() || !own || own.closest("script, style, noscript, [aria-hidden='true']:not(.typewriter-line *), .hero, .skip-link, .icon-tooltip, .honor-label, .os-scrollbar, title")) continue;
    if (!own.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) continue;
    if (own.closest(".awards-more:not([data-expanded])")) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    const boxes = [...range.getClientRects()].filter((r) => r.width > 0.5);
    if (!boxes.length) continue;
    const left = Math.min(...boxes.map((r) => r.left)), right = Math.max(...boxes.map((r) => r.right)), top = Math.min(...boxes.map((r) => r.top)), bottom = Math.max(...boxes.map((r) => r.bottom));
    let cut = Math.max(0, -left, right - width), by = cut > 1 ? "window" : "";
    for (let box = own; box && box !== document.body; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (/hidden|clip/.test(style.overflowX)) {
        const r = box.getBoundingClientRect(), over = Math.max(r.left - left, right - r.right);
        if (over > cut) { cut = over; by = box.className?.baseVal ?? box.className ?? box.tagName; }
        // Letters sit well inside their line; only a box that cuts into it counts.
        const down = Math.max(r.top - top, bottom - r.bottom) - (bottom - top) * 0.2;
        if (/hidden|clip/.test(style.overflowY) && down > cut) { cut = down; by = `${box.className} (height)`; }
      }
      if (style.position === "fixed") break;
    }
    if (cut > 1) found.push({ text: node.data.trim().slice(0, 40), cut: Math.round(cut), by: String(by).slice(0, 40) });
  }
  // The buttons' insides as well: an icon before the words counts.
  for (const button of document.querySelectorAll(".glass-action")) {
    if (!button.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) continue;
    const glass = button.closest(".glass, .liquid-surface")?.getBoundingClientRect(); if (!glass) continue;
    let left = Infinity, right = -Infinity; const range = document.createRange(); range.selectNodeContents(button);
    for (const r of range.getClientRects()) if (r.width > 0.5) { left = Math.min(left, r.left); right = Math.max(right, r.right); }
    const cut = Math.max(glass.left - left, right - glass.right); if (cut > 0.5 && right > left) found.push({ text: `[button] ${button.textContent.trim().slice(0, 30) || button.getAttribute("aria-label")}`, cut: Math.round(cut * 10) / 10, by: "its glass" });
  }
  const wide = document.documentElement.scrollWidth - width;
  if (wide > 1) found.push({ text: "(the page scrolls sideways)", cut: wide, by: "page" });
  // One line for each kind.
  const seen = new Map(); for (const f of found) { const key = `${f.text}|${f.by}`; if (!seen.has(key)) seen.set(key, f); }
  return [...seen.values()];
};
for (const [width, height] of sizes) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  await context.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
  const page = await context.newPage();
  if (rootFont) await page.addInitScript((size) => { const put = () => { const s = document.createElement("style"); s.textContent = `:root{font-size:${size}px !important}`; document.head.append(s); }; document.head ? put() : addEventListener("DOMContentLoaded", put); }, rootFont);
  for (const path of ["/?scene=glacier#about", "/publications/?scene=glacier", "/nothing-here"]) {
    await page.goto(`${base}${path}`); await page.waitForFunction(() => document.querySelector("main h1, main h2, main p")); await page.waitForTimeout(900);
    if (await page.locator(".awards-toggle").count()) { await page.locator(".awards-toggle").click(); await page.waitForTimeout(700); }
    if (width <= 640 && await page.locator(".header-toggle button").count()) { await page.locator(".header-toggle button").click(); await page.waitForTimeout(500); }
    const found = await page.evaluate(look);
    if (found.length) { bad += found.length; console.log(`✗ ${width}x${height} ${path}`); for (const f of found.slice(0, 14)) console.log(`     ${String(f.cut).padStart(5)} px  “${f.text}”  by ${f.by}`); if (found.length > 14) console.log(`     … ${found.length - 14} more`); }
    else console.log(`✓ ${width}x${height} ${path}`);
    if (shots) await page.screenshot({ path: `${shots}/${width}x${height}${path.replace(/\W+/g, "-")}.jpg`, type: "jpeg", quality: 80 });
  }
  await context.close();
}
console.log(bad ? `${bad} cut` : "nothing cut");
await browser.close();
