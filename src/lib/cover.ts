// The cover's film as the program sees it: cover/start.ts runs it, inside index.html, from before the program is here.
// While it is new on the screen, whatever keeps the graphics process busy stops it, so the page's start takes turns
// with it: the film's first frame, the page itself, the film's movement, the navigation's lens (LiquidNavigation.tsx).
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

/** Calls `work` once the page draws at an even pace and is `ready`, after a second at the latest, and says whether a
 * frame had to wait long for it: on such a machine more of the same would stop the film. Returns a way to stop it. */
export function whenEven(work: (slow: boolean) => void, ready = () => true) {
  const from = performance.now();
  let last = from, longest = 0, even = 0;
  const look = (now: number) => {
    longest = Math.max(longest, now - last);
    even = now - last < 40 ? even + 1 : 0;
    last = now;
    if ((even >= 4 && ready()) || now - from > 1000) work(longest > 200); else frame = requestAnimationFrame(look);
  };
  let frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}