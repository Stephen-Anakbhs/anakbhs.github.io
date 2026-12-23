import { useSyncExternalStore } from "react";
import { getScene, onSceneGlass, type Scene } from "../content/scenes";
import { inLookEditor } from "./lookEditor";
import { pictureAt } from "./pictures";
import SheetPictureWorker from "./sheetPictureWorker?worker&inline";
import { onSiteLook, SHEET_SATURATION, sheetBlurOf } from "./siteLook";

// What a reading sheet shows of the wallpaper behind it (readability.css, the "sheets" look).
//
// A sheet is frosted with backdrop-filter, which the browser works out again on every frame that scrolls.
// Without graphics acceleration that is most of the cost of a frame, though the answer never changes: the
// wallpaper is fixed to the window and nothing else lies behind a sheet. So each wallpaper is filtered once,
// in a worker, by the same blur and saturation; every sheet then shows that picture, fixed to the window like
// the wallpaper itself and cut to the sheet's shape (components/ui/SectionBody.tsx). Fill, border, highlight
// and shadow stay with the sheet. Until a picture is ready, and wherever one cannot be made, the browser goes
// on filtering live, and the page looks the same either way.
//
// Safari (and every browser on an iPhone) always composites on the graphics chip and keeps the live filter.

export type SheetPicture = {
  key: number;
  url: string;
  /** Fading in over the picture before it, in step with the wallpaper (SceneBackdrop). */
  entering: boolean;
};
type Made = { url: string; scene: string; blur: number; scale: number };

const WALLPAPER = { width: 2560, height: 1520 }; // every scene's (scenes.ts)
const CROSSFADE = 760; // ms: scene-in (scene.css) and a little
const KEPT = 4; // finished pictures kept: the two of a crossfade, the scene to come, one to go back to
const LIVE: SheetPicture[] = [];

/** Whether this browser gets pictures at all; what it lacks for them otherwise shows when the first is made. */
export const sheetPictures = typeof window !== "undefined" && typeof Worker !== "undefined" && !inLookEditor
  && !navigator.vendor.startsWith("Apple");
let able = sheetPictures;
let shown: SheetPicture[] = LIVE; // lowest first; none = the browser filters live
let current: Made | null = null; // the top one of `shown`
let made: Made[] = []; // most recently used last
let making = false;
let frosted = false; // whether the page had sheets when it was last looked at
let changedAt = -Infinity; // when the scene last changed
let fadeTimer = 0, resizeTimer = 0;
let shownKey = 0;

const listeners = new Set<() => void>();

/** CSS px per wallpaper pixel: the wallpaper covers the window. */
function coverScale() {
  const box = document.querySelector<HTMLElement>(".site-backdrop");
  return Math.max((box?.offsetWidth || window.innerWidth) / WALLPAPER.width, (box?.offsetHeight || window.innerHeight) / WALLPAPER.height);
}

/** A picture made for a slightly different window still fits: its blur is off by the same small share. */
const fits = (picture: Made, scene: string, blur: number, scale: number) => picture.scene === scene && picture.blur === blur
  && (blur === 0 || Math.abs(picture.scale / scale - 1) < 0.12);

function show(next: Made | null, fade: boolean) {
  window.clearTimeout(fadeTimer);
  const top = shown[shown.length - 1];
  if (!next) { current = null; if (!top) return; shown = LIVE; }
  else {
    // One that is still fading in goes on doing so under the next.
    if (!fade && current === next && top) shown = [{ ...top, entering: false }];
    else { shownKey += 1; shown = [...(fade ? shown.slice(-3) : []), { key: shownKey, url: next.url, entering: fade }]; }
    current = next;
    made = [...made.filter((picture) => picture !== next), next];
    if (fade) fadeTimer = window.setTimeout(() => { if (current === next) show(next, false); }, CROSSFADE);
  }
  listeners.forEach((listener) => listener());
}

/** The picture the page should be showing now, made if need be. */
function update() {
  if (!able || !listeners.size) return;
  const scene = getScene();
  const blur = sheetBlurOf(scene.id);
  const live = frosted && !shown.length; // the browser is filtering at this moment
  frosted = blur !== null;
  if (blur === null) { show(null, false); return; }
  const scale = coverScale();
  if (current && fits(current, scene.id, blur, scale)) return;
  const sinceChange = performance.now() - changedAt;
  const ready = made.find((picture) => fits(picture, scene.id, blur, scale));
  if (ready) {
    const sameScene = current?.scene === scene.id;
    // The scene has just changed: fade in with the wallpaper, over the picture before it. Already fading without it, or
    // nothing to fade in over but the live filter, which would stop at once: come in afterward.
    if (sameScene || sinceChange >= CROSSFADE) show(ready, false);
    else if (sinceChange < 34 && !live) show(ready, true);
    else { show(null, false); window.setTimeout(update, CROSSFADE - sinceChange + 20); }
    return;
  }
  // The same sheet in a resized window keeps its picture until the new one is there; any other stops here.
  if (current && (current.scene !== scene.id || current.blur !== blur)) show(null, false);
  if (pictureAt(scene.image)) void make(scene, blur, scale);
}

async function make(scene: Scene, blur: number, scale: number) {
  if (!able || making) return; // one at a time; update() comes back for what the page needs by then
  making = true;
  let done = false;
  try {
    // Not while the page is busy opening or answering a click.
    await new Promise<void>((resolve) => {
      if ("requestIdleCallback" in window) window.requestIdleCallback(() => resolve(), { timeout: 1200 });
      else setTimeout(resolve, 200);
    });
    const picture = await filter(pictureAt(scene.image)!, blur / scale);
    if (picture) {
      const url = URL.createObjectURL(picture);
      const image = new Image();
      image.src = url;
      await image.decode().catch((error: unknown) => { URL.revokeObjectURL(url); throw error; });
      made.push({ url, scene: scene.id, blur, scale });
      while (made.length > KEPT) { // the oldest that is not on the page
        const oldest = made.findIndex(({ url }) => !shown.some((picture) => picture.url === url));
        if (oldest < 0) break;
        URL.revokeObjectURL(made.splice(oldest, 1)[0].url);
      }
      done = true;
    }
  } catch { /* the live filter stays; the next scene, size or wallpaper to arrive asks again */ }
  making = false;
  if (done || scene.id !== getScene().id) update();
}

/** The browser cannot read this picture any more: it filters live again. */
export function sheetPictureLost(url: string) {
  made = made.filter((picture) => picture.url !== url);
  if (shown.some((picture) => picture.url === url)) show(null, false);
}

function filter(src: string, blur: number) {
  return new Promise<Blob | null>((resolve) => {
    const worker = new SheetPictureWorker(); // part of this script: one file less that can be missing
    const finish = (picture: Blob | null) => { worker.terminate(); resolve(picture); };
    worker.onmessage = ({ data }) => {
      if (data.unsupported) able = false;
      finish(data.picture ?? null);
    };
    worker.onerror = () => finish(null);
    worker.postMessage({ src: new URL(src, location.href).href, blur: Number(blur.toFixed(2)), saturate: SHEET_SATURATION });
  });
}

/** The scene's wallpaper is on the page (or, fetched ahead of a click, about to be). */
export function wallpaperArrived(scene: Scene) {
  if (!able || !pictureAt(scene.image)) return;
  if (scene.id === getScene().id) { update(); return; }
  const blur = sheetBlurOf(scene.id);
  if (blur === null || !listeners.size) return;
  const scale = coverScale();
  if (!made.some((picture) => fits(picture, scene.id, blur, scale))) void make(scene, blur, scale);
}

if (sheetPictures) {
  let scene = getScene().id;
  onSceneGlass((next) => {
    if (next.id !== scene) { scene = next.id; changedAt = performance.now(); }
  });
  onSiteLook(update); // after every change of scene or look
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(update, 400);
  }, { passive: true });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) queueMicrotask(update);
  return () => { listeners.delete(listener); };
}
export const useSheetPictures = () => useSyncExternalStore(subscribe, () => shown, () => LIVE);
