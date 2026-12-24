// The homepage is two pages in one document: the cover (the hero, a fixed layer over the whole screen)
// and the content (everything else, which starts at the top of the document). html[data-view] says which
// one is showing. Only a finished transition changes it, so the page can never rest half way between the
// two. Both stay in one document so the navigation and wallpaper persist across the transition and the
// content is already laid out when the cover lifts. The first value is set by a script in index.html,
// before the first paint.

export type SiteView = "cover" | "content";

const root = document.documentElement;
const EVENT = "rg-view-change", SET_OUT = "rg-set-out";
let lifting = 0;

export const isCoverHash = (hash: string) => hash === "" || hash === "#" || hash === "#home";
export const viewFor = (pathname: string, hash: string): SiteView => (pathname === "/" && isCoverHash(hash) ? "cover" : "content");
export const getView = (): SiteView => (root.dataset.view === "cover" ? "cover" : "content");

root.dataset.view ??= viewFor(location.pathname, location.hash); // where scripts inside the page are forbidden

export function setView(view: SiteView) {
  if (root.dataset.bound) reach(view === "cover" ? 0 : 700); // a moment longer: until the page knows what is on the screen now
  if (root.dataset.view === view) return;
  root.dataset.view = view;
  document.dispatchEvent(new CustomEvent(EVENT, { detail: view }));
}

export function onViewChange(listener: () => void) {
  document.addEventListener(EVENT, listener);
  return () => document.removeEventListener(EVENT, listener);
}

/** The cover lifts, and the page is about to show this section: what the visitor will see there can be fetched meanwhile. */
export function setOut(section: string) {
  root.dataset.bound = section;
  reach(3000); // should it not come to that
  document.dispatchEvent(new CustomEvent(SET_OUT));
}
function reach(ms: number) {
  window.clearTimeout(lifting);
  if (ms) lifting = window.setTimeout(reach, ms, 0); else delete root.dataset.bound;
}

/** That section, until it shows. */
export const boundFor = () => root.dataset.bound;

export function onSetOut(listener: () => void) {
  document.addEventListener(SET_OUT, listener);
  return () => document.removeEventListener(SET_OUT, listener);
}

/** Where the top of the page rests: 0, except on iOS (see --runway in global.css). */
export const pageTop = () => parseFloat(getComputedStyle(root).getPropertyValue("--runway")) || 0;
/** How far the document runs on past where its end rests: 0, except on iOS (see --tail in global.css). */
export const pageTail = () => parseFloat(getComputedStyle(root).getPropertyValue("--tail")) || 0;

/** Whether the visitor has drawn the page larger with two fingers: one finger (or the trackpad) then moves about in it. Told by the
 * width: of the scale Safari may go on telling what it was in the middle of the gesture (seen on iOS 18 and 27, either way). */
export const enlarged = () => {
  const view = window.visualViewport;
  return view ? root.clientWidth >= 1.05 * view.width : false;
};

/** On iOS the document may overshoot its resting top or end like a rubber band; it comes back once let go. */
export function keepPageAtRest() {
  if (!pageTop()) return;
  let timer = 0;
  let check = 0;
  let tries = 0;
  let touching = false;
  // Where the page belongs instead, or null while it rests between its two ends or holds still under a dialog.
  const restingY = () => {
    if (root.classList.contains("glass-dialog-open")) return null;
    const top = pageTop();
    if (window.scrollY < top - 1) return top;
    const end = root.scrollHeight - window.innerHeight - pageTail();
    return end > top && window.scrollY > end + 1 ? end : null;
  };
  const settle = () => {
    const y = touching ? null : restingY();
    if (y === null || tries >= 3) return;
    tries += 1;
    window.scrollTo({ top: y, behavior: "smooth" });
    // At the end of a page Safari brings its toolbar back and can drop this scroll (iOS 26.2): look again.
    window.clearTimeout(check);
    check = window.setTimeout(later, 700);
  };
  const later = () => {
    window.clearTimeout(timer);
    if (restingY() === null) tries = 0;
    else timer = window.setTimeout(settle, 120);
  };
  window.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", later, { passive: true });
  window.addEventListener("touchstart", () => { touching = true; tries = 0; }, { passive: true });
  const release = (event: TouchEvent) => { if (event.touches.length) return; touching = false; later(); }; // the last finger
  window.addEventListener("touchend", release, { passive: true });
  window.addEventListener("touchcancel", release, { passive: true });
}
