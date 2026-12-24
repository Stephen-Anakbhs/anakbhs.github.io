// Does any reading panel touch the window's edge? Every width from 320 to 1400, in every scene and look:
//   node panel_margins.mjs <base> [engine] [least px] [--shots dir]
import { createRequire } from "node:module";
const playwright = createRequire(import.meta.url)("./playwright.cjs");
const argv = process.argv.slice(2), at = argv.indexOf("--shots"), shots = at < 0 ? "" : argv.splice(at, 2)[1];
const [base, engine = "chromium", least = "8"] = argv;
const browser = await playwright[engine].launch(engine === "chromium" ? { args: ["--host-resolver-rules=MAP stats.renjun.one 127.0.0.1:9, MAP renjun-stats.pages.dev 127.0.0.1:9"] } : {});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
await page.goto(`${base}/?scene=glacier&look=sheets#about`, { waitUntil: "load" });
await page.waitForFunction(() => window.rgApp || document.querySelector(".section-body"), null, { timeout: 20_000 }); await page.waitForTimeout(1500);
let worst = [Infinity], looked = 0; const near = [];
const scenes = ["glacier", "dawn", "nebula"]; // light, light, dark: the rule is the same for all, the look decides
for (const look of ["sheets", "vibrancy", "calm", "none"]) for (const scene of look === "sheets" ? scenes : ["glacier"]) {
  await page.evaluate(([look, scene]) => { document.documentElement.dataset.look = look; document.documentElement.dataset.scene = scene; }, [look, scene]);
  for (let width = 320; width <= 1400; width += 20) for (const wide of width === 320 ? [220, 260, 289, 300, 320] : [width, ...(width === 640 || width === 920 ? [width + 1] : [])]) {
    await page.setViewportSize({ width: wide, height: 900 }); await page.waitForTimeout(16);
    const found = await page.evaluate(() => {
      const right = document.documentElement.clientWidth, out = [];
      for (const body of document.querySelectorAll(".section-body")) {
        const box = body.getBoundingClientRect(), style = getComputedStyle(body, "::before");
        if (style.content === "none" || style.content === "normal" || !box.width) continue;
        const outer = body.clientLeft; // left and right are measured from inside the border
        out.push([body.closest("section[id]")?.id ?? "?", box.left + outer + parseFloat(style.left), right - (box.right - outer - parseFloat(style.right))]);
        const picture = body.querySelector(":scope > .sheet-picture"); if (picture && getComputedStyle(picture).display !== "none") { const r = picture.getBoundingClientRect(); out.push([`${body.closest("section[id]")?.id} picture`, r.left, right - r.right]); }
      }
      // whatever else is drawn as a pane of its own
      for (const pane of document.querySelectorAll("main .glass-surface, main .liquid-surface, main .honor-card, main .about-portrait")) { const r = pane.getBoundingClientRect(); if (r.width > 1 && !pane.closest("[hidden], [inert]")) out.push([pane.className.toString().slice(0, 30), r.left, right - r.right]); }
      return { out, across: document.documentElement.scrollWidth - right };
    });
    for (const [what, left, rightGap] of found.out) { looked += 1; const gap = Math.min(left, rightGap); if (gap < worst[0]) worst = [gap, what, wide, look, scene]; if (gap < Number(least)) near.push([Math.round(gap * 10) / 10, what, wide, look, scene]); }
    if (found.across > 0) near.push([`${found.across} px wider than the window`, "", wide, look, scene]);
    if (shots && look === "sheets" && scene === "glacier" && [340, 640, 760, 900, 1000, 1200].includes(wide)) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${engine}-${wide}.png` }); }
  }
}
console.log(`${engine}: ${looked} panels looked at, least ${JSON.stringify(worst)}; ${near.length} too close ${JSON.stringify(near.slice(0, 12))}`);
await browser.close(); process.exit(near.length ? 1 : 0);
