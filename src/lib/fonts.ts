// The two web fonts. The page never waits for them: text shows in the system's font until they are here, and whatever
// measures or photographs text looks again when one arrives. They are fetched by hand, as the pictures are
// (delivery.ts): the browser's tab goes on turning for as long as a font it fetches by itself hangs. index.html puts away
// the style sheet that would have it do so, and has the text font on its way before the program is here.
import { fonts as listed } from "virtual:site-media";
import { deliver } from "./delivery";

const LONGEST = 2500; // ms before the page's measurements go ahead with what there is
const LATE = 3000; // ms after which the text font is not left to index.html any more

const listeners = new Set<() => void>();
const asked = new Map<string, Promise<void>>();
let here = 0; // how many have arrived

/** Calls `work` once the fonts the page has asked for are here, or after a moment without them, and again for
 * every font that arrives later. Returns a way to stop that. */
export function fontsReady(work: () => void) {
  let seen = -1, stopped = false;
  const run = () => {
    if (stopped || here === seen) return;
    seen = here;
    window.clearTimeout(timer);
    work();
  };
  const timer = window.setTimeout(run, LONGEST);
  listeners.add(run);
  void Promise.all(asked.values()).then(run);
  return () => { stopped = true; window.clearTimeout(timer); listeners.delete(run); };
}

async function fetchFont(family: string) {
  const path = `/fonts/${family.toLowerCase()}-latin.woff2`, [version, bytes] = listed[path];
  const early = family === "Inter" && (window as Window & { rgFont?: Promise<void> }).rgFont;
  const came = early && await Promise.race([early.then(() => true, () => false), new Promise<false>((late) => { window.setTimeout(late, LATE, false); })]);
  if (!came) {
    const { blob } = await deliver({ path, version, bytes });
    const rules = Array.from(document.querySelector<HTMLStyleElement>("#fonts")?.sheet?.cssRules ?? []) as CSSFontFaceRule[];
    const unicodeRange = rules.find((rule) => rule.cssText.includes(family))?.style.getPropertyValue("unicode-range") || "U+0-10FFFF";
    document.fonts.add(await new FontFace(family, await blob.arrayBuffer(), { weight: "100 900", unicodeRange }).load());
  }
  here += 1;
  document.fonts.dispatchEvent(new Event("loadingdone")); // what the browser tells of its own (liquidGL.js listens)
  listeners.forEach((listener) => listener());
}

/** Has this font arrive, once. */
export function bringFont(family: string) {
  if (!asked.has(family)) asked.set(family, fetchFont(family).catch(() => { /* this browser does not take it */ }));
}

if (typeof document !== "undefined") {
  document.getElementById("fonts")?.setAttribute("media", "not all"); // where index.html could not
  if (!/Mac OS X|iPhone|iPad/.test(navigator.userAgent)) bringFont("Inter"); // Apple's systems have a text font of their own
}
