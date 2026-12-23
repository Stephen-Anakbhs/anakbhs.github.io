// How many frames a second the three project films get where the browser will not play them and they are drawn by hand, and
// what the page's own pace is meanwhile: by_hand_rate.mjs <dist> <chromium|webkit|firefox> [--port N]
import { createRequire } from "node:module";
const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
import { serve } from "./faults.mjs";
const args = process.argv.slice(2), [dist, engine = "chromium"] = args, port = Number(args[args.indexOf("--port") + 1]) || 4920;
const net = await serve({ dist, main: port, backup: port + 1 });
const browser = await { chromium, firefox, webkit }[engine].launch(engine === "chromium" ? { args: process.platform === "win32" ? ["--enable-gpu", "--ignore-gpu-blocklist", "--force_low_power_gpu"] : [] } : {});
let bad = 0;
for (const [name, options] of [["computer", { viewport: { width: 1280, height: 800 } }], ["phone", { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const own = await browser.newContext(options), page = await own.newPage();
  await own.route(/stats\.renjun\.one|renjun-stats\.pages\.dev/, (route) => route.abort());
  page.on("pageerror", (error) => console.log("ERROR", error.message.slice(0, 200)));
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException("saving power", "NotAllowedError")); };
    window.drawn = new Map(); window.took = [];
    for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
      if (!proto) continue;
      const was = proto.texImage2D;
      proto.texImage2D = function (...given) {
        const source = given.find((one) => typeof VideoFrame !== "undefined" && one instanceof VideoFrame), from = performance.now();
        const answer = was.apply(this, given);
        if (source && this.canvas?.classList?.contains("transparent-video-canvas")) { const list = window.drawn.get(this.canvas) ?? []; list.push([from, source.timestamp]); window.drawn.set(this.canvas, list); window.took.push(performance.now() - from); }
        return answer;
      };
    }
  });
  await page.goto(`http://127.0.0.1:${port}/?scene=glacier#projects`);
  await page.waitForFunction(() => document.querySelectorAll('.transparent-video[data-playing="true"]').length > 0, null, { timeout: 30_000 }).catch(() => console.log("none plays"));
  await page.waitForTimeout(3000);
  const now = await page.evaluate(async () => {
    window.drawn = new Map(); window.took = [];
    let frames = 0, on = true; const tick = () => { frames += 1; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const from = performance.now(); await new Promise((done) => setTimeout(done, 5000)); on = false;
    const seconds = (performance.now() - from) / 1000, took = window.took.sort((a, b) => a - b);
    return { decoder: typeof VideoDecoder !== "undefined", pace: +(frames / seconds).toFixed(1), films: [...window.drawn].map(([canvas, list]) => { const gaps = list.slice(1).map(([at], i) => at - list[i][0]).sort((a, b) => a - b); return { perSecond: +(list.length / seconds).toFixed(1), longestGap: Math.round(gaps.at(-1) ?? 0), filmTime: +((list.at(-1)[1] - list[0][1]) / 1e6).toFixed(1), left: Math.round(canvas.getBoundingClientRect().left), top: Math.round(canvas.getBoundingClientRect().top) }; }), draw: { middle: +(took[took.length >> 1] ?? 0).toFixed(2), slowest: +(took.at(-1) ?? 0).toFixed(2) } };
  });
  console.log(engine, name, JSON.stringify(now));
  if (now.decoder && !now.films.some((film) => film.perSecond > 15)) bad += 1;
  await own.close();
}
await browser.close();
void net;
process.exit(bad ? 1 : 0);
