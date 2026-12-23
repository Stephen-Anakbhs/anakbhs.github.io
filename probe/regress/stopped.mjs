// Which part of the page complains when it is reloaded: node stopped.mjs <base> [engine] [rounds] [--wrap]
import { createRequire } from "node:module";
const playwright = createRequire(import.meta.url)("playwright");
const wrap = process.argv.includes("--wrap");
const [base, engine = "webkit", rounds = "6"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const browser = await playwright[engine].launch();
const seen = new Map(); const count = (what) => seen.set(what, (seen.get(what) ?? 0) + 1);
for (const viewport of [{ width: 320, height: 740 }, { width: 844, height: 390 }]) {
  const context = await browser.newContext({ viewport, isMobile: engine !== "firefox", hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await context.route(/stats\.renjun\.one|renjun-stats/, (r) => r.abort());
  if (wrap) await context.addInitScript(() => {
    const tell = (what) => console.error(`WRAP ${what}`);
    const trace = () => (new Error().stack ?? "").split("\n").slice(2, 7).join(" < ").replace(/http:\/\/127\.0\.0\.1:\d+/g, "");
    const watch = (name, object, key) => { const real = object?.[key]; if (typeof real !== "function") return; object[key] = function (...args) { const where = trace(); let answer; try { answer = real.apply(this, args); } catch (error) { if (/stopped/i.test(error?.message)) tell(`${name} threw ${error.message}: ${where}`); throw error; }
      if (typeof answer?.then === "function") answer.then(() => {}, (error) => { if (/stopped/i.test(error?.message)) tell(`${name}(${String(args[0]?.url ?? args[0]).slice(0, 90)}) ${error.name}: ${error.message}: ${where}`); }); return answer; }; };
    watch("fetch", window, "fetch"); watch("caches.open", window.CacheStorage?.prototype, "open"); for (const key of ["match", "put", "delete", "keys"]) watch(`cache.${key}`, window.Cache?.prototype, key);
    for (const key of ["arrayBuffer", "blob", "text", "json"]) { watch(`response.${key}`, Response.prototype, key); watch(`blob.${key}`, Blob.prototype, key); }
    watch("digest", window.SubtleCrypto?.prototype, "digest"); watch("decode", HTMLImageElement.prototype, "decode"); watch("play", HTMLMediaElement.prototype, "play"); watch("read", window.ReadableStreamDefaultReader?.prototype, "read"); watch("createImageBitmap", window, "createImageBitmap");
    const report = window.reportError; window.reportError = function (error) { tell(`reportError ${error?.name}: ${error?.message}: ${trace()}`); return report.call(window, error); };
    addEventListener("unhandledrejection", (event) => tell(`unhandled ${event.reason?.name}: ${event.reason?.message}: ${event.reason?.stack}`));
    for (const type of ["pagehide", "beforeunload", "unload"]) addEventListener(type, () => tell(`${type} at ${Math.round(performance.now())}`));
  });
  page.on("pageerror", (e) => { count(`pageerror ${e.name}: ${e.message.replace(/https?:\S+/, "…").slice(0, 120)}`); if (/stopped/.test(e.message)) console.log(`   ${e.name}: ${e.message} | ${(e.stack ?? "").split("\n").slice(0, 4).join(" < ")}`); });
  page.on("console", (m) => { if (m.type() === "error" && (/WRAP|stopped/.test(m.text()))) console.log(`   console: ${m.text().slice(0, 600)}`); });
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  for (let i = 0; i < Number(rounds); i += 1) {
    await page.waitForTimeout(300 + i * 400);
    await page.reload({ waitUntil: "domcontentloaded" });
  }
  await page.waitForTimeout(1500);
  await context.close();
}
console.log(`${base}: ${[...seen].map(([what, n]) => `${n}× ${what}`).join(" | ") || "nothing"}`);
await browser.close();
