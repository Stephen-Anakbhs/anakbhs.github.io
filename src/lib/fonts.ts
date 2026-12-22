// The two web fonts (index.html). The page never waits for them: text shows in the system's font until they are
// here, and whatever measures or photographs text looks again when one arrives. A font the line has lost is
// fetched by hand, as the pictures are (delivery.ts).
import { fonts as listed } from "virtual:site-media";
import { deliver } from "./delivery";

const LONGEST = 2500; // ms before the page's measurements go ahead with what there is
const LOST = 6000; // ms after which a font that is still on its way counts as lost
const paths: Record<string, string> = { Inter: "/fonts/inter-latin.woff2", Raleway: "/fonts/raleway-latin.woff2" };

const listeners = new Set<() => void>();
const fonts = typeof document === "undefined" ? undefined : document.fonts;

/** Calls `work` once the fonts the page has asked for are here, or after a moment without them, and again for
 * every font that arrives later. Returns a way to stop that. */
export function fontsReady(work: () => void) {
  let first = -Infinity;
  const run = () => {
    // The browser announces the fonts it has just finished twice.
    if (performance.now() - first < 60) return;
    if (first === -Infinity) first = performance.now();
    window.clearTimeout(timer);
    work();
  };
  const timer = window.setTimeout(run, LONGEST);
  let stopped = false;
  listeners.add(run);
  void fonts?.ready.then(() => { if (!stopped) run(); });
  return () => { stopped = true; window.clearTimeout(timer); listeners.delete(run); };
}

const fetched = new Set<string>();
async function fetchFont(face: FontFace) {
  const family = face.family.replace(/["']/g, "");
  const path = paths[family];
  if (!path || fetched.has(family)) return;
  fetched.add(family);
  const [version, bytes] = listed[path] ?? ["", 0];
  const { blob } = await deliver({ path, version, bytes });
  if (face.status === "loaded") return;
  // Fonts added by a script come after those of the style sheet, so this one is the one used.
  const font = new FontFace(family, await blob.arrayBuffer(), { weight: "100 900", style: "normal", unicodeRange: face.unicodeRange });
  await font.load();
  fonts?.add(font);
  listeners.forEach((listener) => listener());
}

if (fonts?.addEventListener) {
  fonts.addEventListener("loadingdone", () => listeners.forEach((listener) => listener()));
  const look = (lost: (face: FontFace) => boolean) => fonts.forEach((face) => { if (lost(face)) void fetchFont(face).catch(() => undefined); });
  fonts.addEventListener("loadingerror", () => look((face) => face.status === "error"));
  // A request that hangs reports nothing at all.
  fonts.addEventListener("loading", () => window.setTimeout(() => look((face) => face.status === "loading" || face.status === "error"), LOST));
  window.setTimeout(() => look((face) => face.status === "loading" || face.status === "error"), LOST);
}
