// The page while the browser translates it: every text node is replaced by <font><font>…</font></font>, as Google's
// translator does in Chrome, and so is whatever React adds afterward.  node translated.mjs <base> [engine] [shots] [--mobile]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2), mobile = argv.includes("--mobile");
const [base, engine = "chromium", shots = ""] = argv.filter((a) => !a.startsWith("--"));
if (shots) mkdirSync(shots, { recursive: true });
const browser = await playwright[engine].launch({ args: engine === "chromium" ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu", "--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9"] : [] });
const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
await page.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
const errors = []; page.on("pageerror", (e) => { if (!/due to access control checks\.$|^Context is stopped$/.test(e.message)) errors.push(e.message.slice(0, 200)); });
page.on("console", (m) => { if (m.type() === "error" && !/ERR_|stats|Failed to load/.test(m.text())) errors.push("console: " + m.text().slice(0, 200)); });
const wait = (ms) => page.waitForTimeout(ms);
const translate = () => page.evaluate(() => {
  const skip = (node) => { const e = node.parentElement; return !e || e.closest("script, style, noscript, textarea, font, [translate='no'], .notranslate, svg title"); };
  const turn = (node) => {
    if (!node.data.trim() || !node.isConnected || skip(node)) return;
    const outer = document.createElement("font"), inner = document.createElement("font");
    outer.style.verticalAlign = inner.style.verticalAlign = "inherit"; inner.textContent = "译" + node.data; outer.append(inner); node.replaceWith(outer);
  };
  const all = (root) => { const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode); nodes.forEach(turn); };
  all(document.body); document.documentElement.classList.add("translated-ltr"); document.documentElement.lang = "zh-CN";
  new MutationObserver((list) => { for (const change of list) for (const node of change.addedNodes) { if (node.nodeType === 3) turn(node); else if (node.nodeType === 1 && !node.closest("font")) all(node); } }).observe(document.body, { childList: true, subtree: true });
});
const state = () => page.evaluate(() => ({ view: document.documentElement.dataset.view, root: document.querySelector("#root")?.childElementCount, plain: Boolean(document.querySelector("body > div > .plain-page")), sections: document.querySelectorAll("main section").length, h: document.querySelectorAll("main h2").length, trouble: document.querySelector("[data-trouble], .part-missing")?.textContent ?? null }));
const step = async (name, act) => { page.setDefaultTimeout(6000); const before = errors.length; try { await act(); } catch (e) { errors.push(`step failed: ${String(e).slice(0, 160)}`); } const now = await state(); console.log(`${errors.length === before && now.root ? "✓" : "✗"} ${name}  ${JSON.stringify(now)}${errors.length > before ? "\n     " + errors.slice(before).join("\n     ") : ""}`); if (shots) await page.screenshot({ path: `${shots}/${name.replace(/\W+/g, "-")}.png` }); };
await page.goto(`${base}/?scene=stone`); await page.waitForFunction(() => window.rgApp || document.querySelector("main h2")); await wait(3500);
await step("translated on the cover", async () => { await translate(); await wait(4500); });
await step("lifted", async () => { await page.evaluate(() => { location.hash = "#about"; }); await wait(2500); });
await step("three backgrounds", async () => { for (let i = 0; i < 3; i++) { await page.locator(".scene-control button").click(); await wait(1800); } });
const controls = () => page.evaluate(() => ({ icons: document.querySelectorAll(".icon-control").length, about: Boolean(document.querySelector("#about h2, #about .about-body")) }));
await step("every icon hovered", async () => { const before = await controls(); await page.evaluate(() => { location.hash = "#about"; }); await wait(1200); const n = await page.locator(".social-row .icon-control").count(); for (let i = 0; i < n; i++) { const one = page.locator(".social-row .icon-control").nth(i); await one.scrollIntoViewIfNeeded(); await one.hover(); await wait(250); } await page.locator(".scene-control").hover(); await wait(400); const after = await controls(); if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`something went: ${JSON.stringify(before)} → ${JSON.stringify(after)}`); });
await step("every control with the keyboard", async () => { const before = await controls(); await page.evaluate(() => document.querySelector(".scene-control button").focus()); for (let i = 0; i < 16; i++) { await page.keyboard.press(engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab"); await wait(120); } const after = await controls(); if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`something went: ${JSON.stringify(before)} → ${JSON.stringify(after)}`); });
await step("all awards shown and hidden", async () => { await page.locator(".awards-toggle").scrollIntoViewIfNeeded(); for (let i = 0; i < 4; i++) { await page.locator(".awards-toggle").click(); await wait(700); } });
await step("dots under every honor", async () => { const n = await page.locator(".honor-dots button").count(); for (let i = 0; i < n; i++) await page.evaluate((i) => document.querySelectorAll(".honor-dots button")[i].click(), i); await wait(600); });
await step("projects, first card opened and closed", async () => { await page.evaluate(() => { location.hash = "#projects"; }); await wait(2500); await page.locator(".showcase-card button").first().click(); await wait(1500); if (shots) await page.screenshot({ path: `${shots}/project-open.png` }); await page.keyboard.press("Escape"); await wait(1200); });
await step("every other card", async () => { const n = await page.locator(".showcase-card button").count(); for (let i = 1; i < n; i++) { await page.locator(".showcase-card button").nth(i).click(); await wait(1100); await page.keyboard.press("Escape"); await wait(900); } });
await step("a figure enlarged", async () => { await page.locator(".publication-thumbnail").nth(1).scrollIntoViewIfNeeded(); await wait(900); await page.locator(".publication-thumbnail").nth(1).click(); await wait(1500); await page.keyboard.press("Escape"); await wait(900); });
await step("an honor's photos", async () => { await page.locator(".honor-card .honor-thumbnail").first().scrollIntoViewIfNeeded(); await wait(700); await page.locator(".honor-card .honor-thumbnail").first().click(); await wait(1200); for (let i = 0; i < 3; i++) { await page.keyboard.press("ArrowRight"); await wait(800); } if (shots) await page.screenshot({ path: `${shots}/honor-open.png` }); await page.keyboard.press("Escape"); await wait(900); });
await step("all publications", async () => { await page.locator("a[href='/publications'], a[href='/publications/']").first().click(); await wait(2500); });
await step("Back", async () => { await page.goBack(); await wait(2500); });
await step("menu", async () => { if (await page.locator(".header-toggle").isVisible()) { await page.locator(".header-toggle").click(); await wait(900); await page.locator(".header-toggle").click(); await wait(900); } });
await step("back to the cover", async () => { await page.evaluate(() => { location.hash = "#home"; }); await wait(3000); });
await step("lifted again", async () => { await page.evaluate(() => { location.hash = "#publications"; }); await wait(2500); });
console.log(errors.length ? `${errors.length} errors` : "no errors");
await browser.close();
