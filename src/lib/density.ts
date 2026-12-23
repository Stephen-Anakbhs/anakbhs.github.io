// How many of the screen's pixels make up a point changes while the page is open: another zoom, or the window taken to
// another monitor. The window can measure the same afterwards, and then the browser announces no resize.
const listeners = new Set<() => void>();
let density = 0;
let question: MediaQueryList | undefined;

function look() {
  const now = window.devicePixelRatio || 1;
  if (now === density) return;
  density = now;
  question?.removeEventListener("change", look);
  question = window.matchMedia(`(resolution: ${now}dppx), (-webkit-device-pixel-ratio: ${now})`);
  question.addEventListener("change", look);
  listeners.forEach((listener) => listener());
}

/** Calls `listener` after every such change. Returns a way to stop that. */
export function onDensityChange(listener: () => void) {
  if (!question) {
    look();
    window.addEventListener("resize", look, { passive: true });
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
