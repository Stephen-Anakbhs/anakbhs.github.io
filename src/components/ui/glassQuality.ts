// One decision for how much optical work this device should do.
// "full": Chromium desktop with room to spare, where SVG refraction actually renders.
// "lite": phones, WebKit/Firefox (no SVG refraction over backdrops anyway), low-memory or
// few-core devices and data-saver connections. Lite keeps the glass look (blur, tint,
// rims, morphs) and drops per-pixel refraction and hover swell.
//
// Two things those hints cannot tell are found out here:
// - softwareRendering: the browser draws without a graphics card (graphics acceleration switched off,
//   a remote desktop, a virtual machine). Every filter and canvas is then drawn by the processor, so the
//   page is lite, and the shader lens and the sheets' live blur stand down too (html[data-glass-render]).
// - a graphics card that cannot keep up with the refraction pass: the page starts full, and if scrolling
//   keeps missing frames the pass is dropped, for this visit and the following week (watchScrolling).
export type GlassQuality = "full" | "lite";

type DeviceHints = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
  userAgentData?: { brands?: { brand: string }[] };
};

const SLOW_KEY = "rg-glass-slow"; // when (ms since 1970) the refraction pass was last found too slow here
const SLOW_FOR = 7 * 24 * 3600 * 1000;
const forced = typeof window === "undefined" ? null : new URLSearchParams(location.search).get("glass");

// WebGL refuses a context with failIfMajorPerformanceCaveat when it would be drawn in software; the
// renderer's name is the second witness.
function drawsInSoftware(): boolean {
  if (typeof document === "undefined" || matchMedia("(pointer: coarse)").matches) return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null;
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

export const softwareRendering = forced === "full" ? false : drawsInSoftware();

function foundSlow(): boolean {
  try {
    const at = Number(localStorage.getItem(SLOW_KEY));
    return at > 0 && Date.now() - at < SLOW_FOR;
  } catch {
    return false;
  }
}

function detect(): GlassQuality {
  if (typeof window === "undefined") return "lite";
  const hints = navigator as DeviceHints;
  if (forced === "full" || forced === "lite") return forced;
  const chromium = hints.userAgentData?.brands?.some(({ brand }) => brand === "Chromium") ?? false;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const lowMemory = (hints.deviceMemory ?? 8) < 4;
  const fewCores = (navigator.hardwareConcurrency ?? 8) < 4;
  const slowNetwork = hints.connection?.saveData === true || /(^|-)2g$/.test(hints.connection?.effectiveType ?? "");
  return chromium && !coarse && !lowMemory && !fewCores && !slowNetwork && !softwareRendering && !foundSlow() ? "full" : "lite";
}

export const glassQuality: GlassQuality = detect();
export const fullGlass = glassQuality === "full";

// While the reader scrolls the content, the frames are counted, 180 at a time (three seconds at 60 Hz).
// A frame is late when it took over 28 ms (a 60 Hz screen missing a frame, a 120 Hz one missing three);
// a gap over 100 ms is a single event (a picture being decoded, a tab switch) and says nothing about the
// pace. When more than a quarter of the frames are late in two counts running, the refraction pass is
// what this device cannot afford: the stylesheet drops it at once, and the next visits start lite. One
// bad count alone is the page's pictures arriving. A forced quality (?glass=) is left alone.
function watchScrolling() {
  const root = document.documentElement;
  const started = performance.now();
  let frames = 0, late = 0, strikes = 0, last = 0, lastScroll = 0, frame = 0;
  const stop = () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  const step = (now: number) => {
    frame = 0;
    if (now - lastScroll > 160) { last = 0; return; }
    const gap = last ? now - last : 0;
    last = now;
    if (gap > 0 && gap <= 100) {
      frames += 1;
      if (gap > 28) late += 1;
    }
    if (frames >= 180) {
      strikes = late / frames > 0.25 ? strikes + 1 : 0;
      frames = late = 0;
      if (strikes >= 2) {
        stop();
        root.dataset.glassQuality = "lite";
        try { localStorage.setItem(SLOW_KEY, String(Date.now())); } catch { /* private mode: this visit only */ }
        return;
      }
    }
    frame = requestAnimationFrame(step);
  };
  function onScroll() {
    // The cover's own animation and the first seconds of loading are not scrolling pace.
    if (root.dataset.view === "cover" || document.hidden || performance.now() - started < 3000) return;
    lastScroll = performance.now();
    if (!frame) frame = requestAnimationFrame(step);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
}

if (typeof document !== "undefined") {
  document.documentElement.dataset.glassQuality = glassQuality;
  if (softwareRendering) document.documentElement.dataset.glassRender = "software";
  if (fullGlass && !forced) watchScrolling();
}
