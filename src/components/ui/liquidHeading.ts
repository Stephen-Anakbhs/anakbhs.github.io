import { useLayoutEffect, type RefObject } from "react";
import { fullGlass } from "./glassQuality";
import { onSceneGlass, type Scene } from "../../content/scenes";

// Glass lettering, modelled on clear tinted glass rather than a bevel. Each heading is
// filled with the wallpaper that sits behind it (aligned to the fixed backdrop), so the
// glyphs are see-through. The filter refracts that background along the rounded stroke
// edges (the edge is defined by bending, not by light/dark bevel lines), filters it
// through red multiplicatively so it stays red and transparent over the light stone,
// deepens the red slightly where the glass is thickest, and adds an even hairline rim
// with a faint specular glint. No shadow, no offset highlights.
const FILTER_ID = "liquid-heading";

type Optics = { id: string; blur: number; refraction: number };
const opticsFor: Optics[] = [
  { id: FILTER_ID, blur: 3.4, refraction: 36 },
  { id: `${FILTER_ID}-compact`, blur: 2.6, refraction: 26 },
];
const RELIEF = 1.2; // how high the strokes stand for the light that glints on them

const filterMarkup = opticsFor.map(({ id, blur, refraction }) => `
<filter id="${id}" x="-6%" y="-25%" width="112%" height="150%" color-interpolation-filters="sRGB">
  <feComponentTransfer in="SourceAlpha" result="mask"><feFuncA type="linear" slope="4" /></feComponentTransfer>
  <feGaussianBlur in="mask" stdDeviation="${blur}" result="soft" />
  <feConvolveMatrix in="soft" order="3 1" kernelMatrix="1 0 -1" bias="0.5" edgeMode="duplicate" result="slopeX" />
  <feConvolveMatrix in="soft" order="1 3" kernelMatrix="1 0 -1" bias="0.5" edgeMode="duplicate" result="slopeY" />
  <feColorMatrix in="slopeX" type="matrix" values="0 0 0 1 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1" result="mapX" />
  <feColorMatrix in="slopeY" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 1 0  0 0 0 0 1" result="mapY" />
  <feComposite in="mapX" in2="mapY" operator="arithmetic" k2="1" k3="1" result="map" />
  <feDisplacementMap in="SourceGraphic" in2="map" scale="${refraction}" xChannelSelector="R" yChannelSelector="B" result="bent" />
  <feComponentTransfer in="bent" result="clear">
    <feFuncR type="linear" slope="1.04" /><feFuncG type="linear" slope="0.5" /><feFuncB type="linear" slope="0.49" />
  </feComponentTransfer>
  <feComponentTransfer in="bent" result="thick">
    <feFuncR type="linear" slope="0.88" /><feFuncG type="linear" slope="0.22" /><feFuncB type="linear" slope="0.22" />
  </feComponentTransfer>
  <feComponentTransfer in="soft" result="thin"><feFuncA type="table" tableValues="0.9 0.6 0.25 0.05 0 0" /></feComponentTransfer>
  <feComposite in="thick" in2="thin" operator="in" result="edgeGlass" />
  <feMerge result="glass"><feMergeNode in="clear" /><feMergeNode in="edgeGlass" /></feMerge>
  <feComposite in="glass" in2="mask" operator="in" result="body" />
  <feMorphology in="mask" operator="erode" radius="0.8" result="inner" />
  <feComposite in="mask" in2="inner" operator="out" result="ring" />
  <feGaussianBlur in="ring" stdDeviation="0.3" result="ringSoft" />
  <feFlood flood-color="#ffffff" flood-opacity="0.58" />
  <feComposite in2="ringSoft" operator="in" result="rim" />
  <feSpecularLighting in="soft" surfaceScale="${RELIEF}" specularConstant="1" specularExponent="70" lighting-color="#fff" result="specular">
    <feDistantLight azimuth="235" elevation="30" />
  </feSpecularLighting>
  <feComposite in="specular" in2="mask" operator="in" result="glintRaw" />
  <feComponentTransfer in="glintRaw" result="glint"><feFuncA type="linear" slope="0.6" /></feComponentTransfer>
  <feMerge><feMergeNode in="body" /><feMergeNode in="rim" /><feMergeNode in="glint" /></feMerge>
</filter>`).join("");

function installFilter() {
  if (typeof document === "undefined" || document.getElementById(FILTER_ID)) return;
  const holder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  holder.setAttribute("aria-hidden", "true");
  holder.setAttribute("focusable", "false");
  holder.setAttribute("width", "0");
  holder.setAttribute("height", "0");
  holder.style.position = "absolute";
  holder.innerHTML = filterMarkup;
  document.body.append(holder);
  fitPixels();
}

// The filter reads an edge's slope from one pixel of the screen to the next. Its numbers are for screens with two to a
// point; with one, the same edge is twice as steep, and the picture would be bent clean out of the letters (Chrome
// leaves holes in them there). A zoomed page and a window moved to another screen change the pixels too.
function fitPixels() {
  const share = Math.min(1, (window.devicePixelRatio || 1) / 2);
  for (const { id, refraction } of opticsFor) {
    const filter = document.getElementById(id);
    filter?.querySelector("feDisplacementMap")?.setAttribute("scale", (refraction * share).toFixed(2));
    filter?.querySelector("feSpecularLighting")?.setAttribute("surfaceScale", (RELIEF * share).toFixed(2));
  }
  window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", fitPixels, { once: true });
}
installFilter();

// Clear glass and its thicker edges as per-channel transfer functions of the backdrop: over a light
// wallpaper the tint multiplies it (stained glass); over a dark one it is added, so the letters glow.
function tintGlass(scene: Scene) {
  if (typeof document === "undefined") return;
  const hex = scene.glass.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const peak = Math.max(...rgb, 0.01);
  const funcs = (result: string, value: (channel: number, index: number) => [number, number]) => {
    document.querySelectorAll(`feComponentTransfer[result="${result}"]`).forEach((transfer) => {
      transfer.querySelectorAll("feFuncR, feFuncG, feFuncB").forEach((func, index) => {
        const [slope, intercept] = value(rgb[index], index);
        func.setAttribute("slope", slope.toFixed(3));
        func.setAttribute("intercept", intercept.toFixed(3));
      });
    });
  };
  if (scene.mode === "light") {
    const clarity = scene.clarity ?? 0.2;
    funcs("clear", (c) => [clarity + (1.04 - clarity) * (c / peak), 0]);
    funcs("thick", (c) => [clarity * 0.3 + 0.8 * (c / peak), 0]);
  } else {
    funcs("clear", (c) => [0.3, 0.78 * c]);
    funcs("thick", (c) => [0.22, 0.98 * c]);
  }
}
onSceneGlass(tintGlass);

// Every scene wallpaper is 2560x1520, object-fit: cover over the fixed viewport layer.
const wallpaper = { width: 2560, height: 1520 };
const visible = new Set<HTMLElement>();
let observer: IntersectionObserver | undefined;
let frame = 0;

// Reads every rect before writing, so one frame costs one layout at most.
function align(headings: Iterable<HTMLElement>) {
  const backdrop = document.querySelector(".site-backdrop")?.getBoundingClientRect();
  if (!backdrop) return;
  const scale = Math.max(backdrop.width / wallpaper.width, backdrop.height / wallpaper.height);
  const width = wallpaper.width * scale;
  const height = wallpaper.height * scale;
  const left = backdrop.left + (backdrop.width - width) / 2;
  const top = backdrop.top + (backdrop.height - height) / 2;
  const rects = [...headings].map(heading => [heading, heading.getBoundingClientRect()] as const);
  const size = `${width.toFixed(1)}px ${height.toFixed(1)}px`;
  for (const [heading, rect] of rects) {
    heading.style.setProperty("--wall-size", size);
    heading.style.setProperty("--wall-position", `${(left - rect.left).toFixed(1)}px ${(top - rect.top).toFixed(1)}px`);
  }
}
let coming = 0; // a page on its way in from beneath the cover
const scheduleAlign = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (!coming) align(visible); }); };
/** Lines every heading up where it stands now. */
export function alignHeadings() { align(document.querySelectorAll<HTMLElement>(".section-heading :is(h1, h2)")); }
/** What comes in from beneath the cover is scaled on its way, and so is the wallpaper: nothing measured then would still
 *  be right once they are there, so nothing is. */
export function holdHeadings(arrivals: Animation[]) {
  coming += 1;
  void Promise.allSettled(arrivals.map(({ finished }) => finished)).then(() => { coming -= 1; scheduleAlign(); });
}
let settle = 0;
// Lite devices realign once scrolling settles instead of repainting every frame.
const onScroll = fullGlass ? scheduleAlign : () => { clearTimeout(settle); settle = window.setTimeout(scheduleAlign, 120); };

export function useLiquidHeading(heading: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = heading.current;
    if (!element) return;
    align([element]);
    if (!observer) {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target as HTMLElement);
          else visible.delete(entry.target as HTMLElement);
        }
        scheduleAlign();
      }, { rootMargin: "200px 0px" });
      addEventListener("scroll", onScroll, { passive: true });
      addEventListener("resize", scheduleAlign);
      new ResizeObserver(onScroll).observe(document.body); // a scene with wider gaps, the awards unfolded: they move all the same
    }
    observer.observe(element);
    return () => {
      observer?.unobserve(element);
      visible.delete(element);
    };
  }, [heading]);
}
