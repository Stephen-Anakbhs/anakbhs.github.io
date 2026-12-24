// The cover's film as the program sees it: cover/start.ts runs it, inside index.html, from before the program is here.
// It moves as soon as there is enough of it. Whatever keeps the graphics process busy stops it for a moment, so the page's start
// takes turns: the film's first frame, the page itself, and last the navigation's lens (LiquidNavigation.tsx).
import { startCover, type Cover } from "../cover/start";
import { onViewChange } from "./siteView";
import { fault, report } from "./trouble";

const page = window as Window & { rgCover?: Cover };
/** Where scripts inside the page are forbidden (by an extension, by a company's network) the program starts the film. */
function late(): Cover {
  try { startCover(); } catch (error) { fault(error); }
  const nothing = () => {};
  return page.rgCover ?? { fallback: null, showing: false, due: () => false, settle: nothing, onChange: () => nothing, prepare: nothing, again: nothing, measure: nothing, hungry: () => false, arrived: () => undefined };
}
export const cover = page.rgCover ?? late();

let told: string | null = null;
const tellFallback = () => {
  if (cover.fallback && cover.fallback !== told) report("the cover's film", `not played by the browser: ${told = cover.fallback}`);
};
cover.onChange(tellFallback);
tellFallback();

/** Calls `work` in `pause` ms; while the film's first frame is still to be decoded, `pause` ms after that, and in
 * `latest` ms at the latest. Returns a way to stop it. */
export function afterFirstFrame(work: () => void, pause: number, latest: number) {
  let due = cover.due();
  const begin = () => { stop(); work(); };
  let timer = window.setTimeout(begin, due ? latest : pause);
  const look = () => {
    if (!due || cover.due()) return;
    due = false;
    window.clearTimeout(timer);
    timer = window.setTimeout(begin, pause);
  };
  const stops = [cover.onChange(look), onViewChange(look)];
  const stop = () => { window.clearTimeout(timer); stops.forEach((end) => end()); };
  return stop;
}

/** Calls `work` once the page has drawn at an even pace for a moment, after a second at the latest. Returns a way to stop it. */
export function whenEven(work: () => void) {
  const from = performance.now();
  let last = from, even = 0;
  const look = (now: number) => {
    even = now - last < 40 ? even + now - last : 0;
    last = now;
    if (even > 60 || now - from > 1000) work(); else frame = requestAnimationFrame(look);
  };
  let frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}