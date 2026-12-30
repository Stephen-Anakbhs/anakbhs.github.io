// Every picture of the site comes through here (components/ui/Picture.tsx shows them). A picture has a stand-in
// inside the page's script, is fetched by hand from two servers until it is here (delivery.ts), is looked at
// before it is shown, and stays in the browser for the next visit. So a frame is never empty, the browser never
// draws its broken-picture mark, and a picture seen once does not depend on the line again.
//
// All of them are fetched soon after the page has opened, nearest the screen first, not as they scroll into
// view: by the time the visitor gets there they are there. Only the animated figures, megabytes each, wait
// until they are close, one after the other, and a film that is short of its next seconds goes before them all: those
// already under way stop for it, and go on from there. What has been asked for by then comes all the same (delivery.ts): on a line that has
// shown to be a slow one neither they nor the next background are asked for on the way past, only once the page has come to rest.
import { pictures, type PictureEntry } from "virtual:site-media";
import { cover } from "./cover";
import { deliver, forget, here, keep, kept, pause, quick, tidy, WAITS, type Wanted } from "./delivery";
import { makeWay } from "./film";
import { getView, onViewChange } from "./siteView";
import { fault } from "./trouble";

/** The distance of a picture the visitor has just asked for: it waits for nothing. */
export const ASKED_FOR = -2;
/** The distance of one that may be asked for next: it waits until nothing else is on its way and the page is at rest, and keeps nothing waiting. */
export const AHEAD = Infinity;
const LIGHT_AT_ONCE = 7;
const LIGHT_BESIDE_FILM = 2; // once a film has had the line to itself for so long:
const FILM_ALONE = 6000; // ms
const HEAVY_AT_ONCE = 3; // on the screen, and on a line that has shown to be quick; one otherwise
const HEAVY_WITHIN = 2; // screens
const HEAVY_AFTER = 700; // ms after the page has turned: by then the films there have said whether they need the line
const STILL = 600; // ms for which the page has been at rest, on a line that has shown not to be quick
const FRUGAL_WITHIN = 1; // screens, where the visitor has asked for less traffic
const CLEAR = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
// Two by two pixels, two of them clear.
const AVIF = "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAXBtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABlAABAAAAAAAAACIAAgAAAAABtgABAAAAAAAAABoAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAr2lwcnAAAACKaXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAcAAAAAA5waXhpAAAAAAEIAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAdaXBtYQAAAAAAAAACAAEDgQIDAAIEhAIFhgAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAARG1kYXQSAAoHOAA20BDQaTIVHEJi5OAAFgAAAJA1jjxwLadgRO7AEgAKBBgAPlUyEBsAAAEQz/uwPQdCtkjjaH0=";

const avifOf = (path: string) => path.replace(/\.(webp|png|jpe?g)$/, ".avif");
const later = (work: () => void) => { if ("requestIdleCallback" in window) window.requestIdleCallback(work, { timeout: 4000 }); else setTimeout(work, 1200); };

/** Whether the browser can draw what lies at this address: `late` if it has not said so after a while (a tab in the
 * background may put it off for as long as it likes), `undecoded` if it takes the file but not the picture in it. */
function looks(url: string, late: boolean, undecoded = late) {
  return new Promise<boolean>((resolve) => {
    const image = new Image();
    const timer = window.setTimeout(resolve, 6000, late);
    const answer = (seen: boolean) => { window.clearTimeout(timer); resolve(seen); };
    image.onload = () => {
      if (!image.naturalWidth) return answer(undecoded); // older Firefox: an SVG that names no size
      // Decoded now, so that it does not hold up the frame it appears in.
      window.setTimeout(answer, 1500, late);
      image.decode?.().then(() => answer(true), () => answer(undecoded));
    };
    image.onerror = () => answer(false);
    image.src = url;
  });
}

const readsAvif = () => new Promise<boolean>((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image.naturalWidth > 0);
  image.onerror = () => resolve(false);
  window.setTimeout(resolve, 6000, false);
  image.src = AVIF;
});
let avif: Promise<boolean> | undefined;
// Apple's engine (on an iPhone: every browser) loses the clear pixels of an animated AVIF (WebKit bug 275906).
const animatedAvif = typeof navigator !== "undefined" && !(/AppleWebKit/i.test(navigator.userAgent) && !/(?:Chrome|Chromium)\/|Android/i.test(navigator.userAgent));

// A search engine keeps a picture by its address, and passes over one that is only in the page's memory.
const searchEngine = typeof navigator !== "undefined" && /(?:google|bing|apple|yandex|duckduck|petal)bot|google-inspectiontool|googleother|baiduspider|sogou[ \w-]*spider|slurp/i.test(navigator.userAgent);

/** What the build knows of a picture; nothing for one that scripts/media.mjs has not seen. */
export const pictureOf = (path: string): PictureEntry | undefined => pictures[path];
/** The stand-in to show meanwhile. */
export const standIn = (path: string) => pictures[path]?.mini ?? CLEAR;

const arrived = new Map<string, string>();
/** Where the picture is, once it is here. A search engine gets its address, whatever the page is doing. */
export const pictureAt = (path: string) => arrived.get(path) ?? (searchEngine && pictures[path] ? path : undefined);
/** Whether it is here or has been asked for: whatever is asked for now comes behind it. */
export const pictureComes = (path: string) => arrived.has(path) || Boolean(errands.get(path)?.begun);

const losses = new Map<string, number>();
/** The browser cannot read a picture any more that was here (it has cleared away what it was kept in): the next one to
 * ask for it has it fetched anew. */
export function lost(path: string, url: string) {
  if (arrived.get(path) !== url) return;
  arrived.delete(path);
  losses.set(path, (losses.get(path) ?? 0) + 1);
}

async function bring(path: string, waiting: () => void, yields?: () => boolean): Promise<string> {
  const entry = pictures[path];
  const original: Wanted = { path, version: entry?.v ?? "", bytes: entry?.b ?? 0 };
  const formats = [original];
  if (entry?.av && (entry.animated ? animatedAvif : await (avif ??= readsAvif()))) formats.unshift({ path: avifOf(path), version: entry.av, bytes: entry.ab ?? 0 });
  const lostBefore = losses.get(path) ?? 0;
  if (lostBefore) { waiting(); await pause(WAITS[Math.min(lostBefore, WAITS.length - 1)]); }
  for (let tries = 2; ; tries++) {
    try {
      for (const file of formats) {
        const before = lostBefore ? null : await kept(file);
        if (before) {
          const url = URL.createObjectURL(before);
          if (await looks(url, true, file === original)) return url;
          URL.revokeObjectURL(url);
          await forget(file);
        }
        // The lighter format may be missing where the other one is not (after an update, behind a filter).
        const got = await deliver({ ...file, yields }, waiting, () => looks(here(file), false), file === original ? Infinity : 2);
        if (got === undefined) continue;
        if (!got) return here(file);
        const { blob, exact } = got;
        const url = URL.createObjectURL(blob);
        if (await looks(url, true, exact && file === original)) {
          if (exact) later(() => void keep(file, blob));
          return url;
        }
        URL.revokeObjectURL(url);
      }
    } catch (error) { fault(error); }
    // Nothing this browser can draw from memory. It may by itself; if not, the stand-in stays until the next try.
    if (await looks(here(original), false)) return here(original);
    waiting();
    await pause(WAITS[Math.min(tries, WAITS.length - 1)]);
  }
}

// ---------- Who goes first ----------
type Place = { /** Screens away from what is on screen; -1: before all others; ASKED_FOR: now. */ distance: () => number; tell: (url: string) => void };
type Errand = { path: string; heavy: boolean; begun: boolean; places: Set<Place> };
const errands = new Map<string, Errand>();
let light = 0, heavy = 0, ahead = 0, timer = 0, due = 0;
let contentShown = getView() === "content", turnedAt = 0, movedAt = -Infinity;
const films = new Set([cover.hungry]);
let takenSince = 0;

/** Lets a film go first for as long as `hungry` says that it needs the line. Returns a way to end that. */
export function giveWay(hungry: () => boolean) {
  films.add(hungry);
  return () => { films.delete(hungry); schedule(); };
}

/** Whether a film is short of its next seconds: other large files wait meanwhile. */
export const filmIsShort = () => Array.from(films).some((hungry) => hungry());
let watching = 0;
/** As soon as none is any more, it goes on. */
const watch = () => { if (filmIsShort()) watching = window.setTimeout(watch, 100); else { watching = 0; schedule(); } };

/** Whether any but the animated ones are on their way. */
export const picturesComing = () => light + ahead > 0;

/** How far an element is from the screen, in screens. */
export function screensAway(element: Element) {
  const { top, bottom } = element.getBoundingClientRect();
  const height = window.innerHeight || 1;
  return top > height ? (top - height) / height : bottom < 0 ? -bottom / height : 0;
}

function schedule(delay = 0) {
  const at = performance.now() + delay;
  if (timer && at >= due) return;
  window.clearTimeout(timer);
  due = at;
  timer = window.setTimeout(next, delay);
}

function next() {
  timer = 0;
  const waiting = Array.from(errands.values()).filter((errand) => !errand.begun && errand.places.size)
    .map((errand) => ({ errand, at: Math.min(...Array.from(errand.places, (place) => place.distance())) })).sort((a, b) => a.at - b.at);
  if (!waiting.length) return;
  const taken = filmIsShort();
  const now = performance.now();
  takenSince = taken ? takenSince || now : 0;
  const most = !taken ? LIGHT_AT_ONCE : now - takenSince > FILM_ALONE ? LIGHT_BESIDE_FILM : 0;
  const onContent = getView() === "content";
  const frugal = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  const wait = Math.max(turnedAt + HEAVY_AFTER, quick() === false ? movedAt + STILL : 0) - now;
  for (const { errand, at } of waiting) {
    if (at <= ASKED_FOR) { run(errand); continue; }
    if (errand.heavy || (frugal && at > FRUGAL_WITHIN)) continue;
    if (at === AHEAD) { if (!taken && !light && !heavy && !ahead && wait <= 0) run(errand, true); continue; }
    // What is on the screen is small and goes even before a film.
    if (light < (onContent && at <= 0 ? LIGHT_AT_ONCE : most)) run(errand);
  }
  if (!taken && !light && wait > 0) schedule(wait);
  else if (contentShown && !taken && !light) {
    const nearest = waiting.find(({ errand, at }) => errand.heavy && !errand.begun && at <= HEAVY_WITHIN);
    if (nearest && heavy < (nearest.at <= 0 && quick() ? HEAVY_AT_ONCE : 1)) run(nearest.errand);
  }
  if (taken) { schedule(400); watching ||= window.setTimeout(watch, 100); }
}

function run(errand: Errand, early = false) {
  errand.begun = true;
  if (early) ahead += 1; else if (errand.heavy) heavy += 1; else light += 1;
  let holding = true;
  // A file that is not to be had for the moment does not keep the others waiting.
  const letGo = () => {
    if (!holding) return;
    holding = false;
    if (early) ahead -= 1; else if (errand.heavy) heavy -= 1; else light -= 1;
    schedule();
  };
  const askedFor = () => Array.from(errand.places).some((place) => place.distance() <= ASKED_FOR);
  void bring(errand.path, letGo, errand.heavy ? () => !askedFor() && filmIsShort() : undefined).then((url) => {
    arrived.set(errand.path, url);
    errands.delete(errand.path);
    letGo();
    errand.places.forEach((place) => { try { place.tell(url); } catch (error) { fault(error); } });
  });
}

/** Asks for a picture on behalf of one place on the page. `tell` receives its address once it is here (at once,
 * if it is already). Returns a way to take the question back. */
export function seek(path: string, distance: () => number, tell: (url: string) => void) {
  const url = pictureAt(path);
  if (url) { tell(url); return () => {}; }
  let errand = errands.get(path);
  if (!errand) errands.set(path, errand = { path, heavy: Boolean(pictures[path]?.animated), begun: false, places: new Set() });
  const place: Place = { distance, tell };
  errand.places.add(place);
  schedule();
  return () => { errand.places.delete(place); };
}

/** The picture before everything else: the visitor has just asked for it, or is about to. */
export const fetchNow = (path: string) => new Promise<string>((resolve) => { seek(path, () => ASKED_FOR, resolve); });

if (typeof window !== "undefined") {
  makeWay(() => getView() === "content" && light + heavy > 0);
  onViewChange(() => {
    turnedAt = performance.now();
    if (getView() === "content") contentShown = true; else takenSince = 0; // the cover's film has the line to itself again
    schedule();
  });
  const moved = () => { movedAt = performance.now(); schedule(150); };
  window.addEventListener("scroll", moved, { passive: true });
  window.addEventListener("resize", moved, { passive: true });
  window.setTimeout(() => later(() => {
    const current = new Set<string>();
    for (const [path, { v, b, av, ab }] of Object.entries(pictures)) {
      current.add(here({ path, version: v, bytes: b }));
      if (av) current.add(here({ path: avifOf(path), version: av, bytes: ab ?? 0 }));
    }
    void tidy(current);
  }), 20_000);
}
