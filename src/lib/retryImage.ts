import type { SyntheticEvent } from "react";

// A figure of a few megabytes cut off by a dropped connection would otherwise stay broken: one more try,
// a moment later. Setting src again also re-chooses among a <picture>'s sources.
export function retryOnce(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  if (image.dataset.retried !== undefined || !navigator.onLine) return;
  image.dataset.retried = "";
  window.setTimeout(() => {
    const src = image.getAttribute("src");
    if (src && image.isConnected) image.src = src;
  }, 2000);
}

// The wallpaper and the cover's poster each fill the window: where one fails to arrive, the browser draws
// its broken-picture mark in the window's corner and leaves it there. Such a picture is hidden while it is
// missing (data-missing; the page's own color shows instead) and asked for again: after 1.5, 4, 10 and 20
// seconds, and whenever the connection or the tab comes back. Use as onError, with `arrived` as onLoad.
const waits = [1500, 4000, 10000, 20000];
const missing = new Set<HTMLImageElement>();
let watching = false;

function askAgain(image: HTMLImageElement) {
  if (!image.isConnected) { missing.delete(image); return; }
  const src = image.getAttribute("src");
  if (src && navigator.onLine) image.src = src;
}

export function keepTrying(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  image.dataset.missing = "";
  missing.add(image);
  if (!watching) {
    watching = true;
    const all = () => missing.forEach(askAgain);
    window.addEventListener("online", all);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) all(); });
  }
  const tried = Number(image.dataset.tries ?? 0);
  if (tried >= waits.length) return;
  image.dataset.tries = String(tried + 1);
  window.setTimeout(() => { if (missing.has(image)) askAgain(image); }, waits[tried]);
}

export function arrived(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  missing.delete(image);
  delete image.dataset.missing;
  delete image.dataset.tries;
}
