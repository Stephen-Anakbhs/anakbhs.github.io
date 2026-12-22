// Getting a file here, whatever the line does. One request in a hundred from some places never gets an answer,
// others are cut off half way; a browser leaves such a picture broken for good. So files are fetched by hand:
// this site is asked first and the second server (scripts/site-media.ts) as soon as this one fails or falls
// silent; a large file goes on from where it was cut off; and a file nobody could deliver is asked for again
// after a while and whenever the connection or the tab comes back, for as long as the page is open.
import { backup } from "virtual:site-media";

/** `version` comes from the contents, `bytes` is the size of the whole file (0: not known). */
export type Wanted = { path: string; version: string; bytes: number };
export type Delivered = { blob: Blob; /** The file this page was built with, to the byte. */ exact: boolean };

export const here = ({ path, version }: Wanted) => (version ? `${path}?v=${version}` : path);
export const there = ({ path, version }: Wanted) => `${backup}/${version || "a"}${path}`;

const ANSWER = 2500; // ms without a first byte before the second server is asked as well, on an idle line
const ANSWER_BUSY = 8000; // the same while other files are arriving: the line is merely full
const SILENCE = 4000; // ms without a further byte before the second server is asked as well
const GIVE_UP = 20_000; // ms of silence after which a request is dropped
export const WAITS = [0, 1500, 4000, 10_000, 20_000, 30_000, 60_000]; // ms before each new round; the last one repeats
const RESUME_FROM = 200_000; // bytes worth going on from

const types: Record<string, string> = { avif: "image/avif", webp: "image/webp", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", woff2: "font/woff2", js: "text/javascript", mp4: "video/mp4" };
const typeOf = (path: string) => types[path.slice(path.lastIndexOf(".") + 1)] ?? "";

let lastByte = -Infinity; // when anything at all last arrived

/** Resolves after `ms`, or at once when the connection or the tab comes back. */
export function pause(ms: number) {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(done, navigator.onLine ? ms : Math.max(ms, 15_000));
    const seen = () => { if (!document.hidden) done(); };
    function done() {
      window.clearTimeout(timer);
      window.removeEventListener("online", done);
      window.removeEventListener("pageshow", done);
      document.removeEventListener("visibilitychange", seen);
      resolve();
    }
    window.addEventListener("online", done);
    window.addEventListener("pageshow", done);
    document.addEventListener("visibilitychange", seen);
  });
}

type Held = { parts: BlobPart[]; size: number };
type Rest = (held: Held | null) => void;
const nothing: Held = { parts: [], size: 0 };

/** The whole of the file from one address, going on from `held`. What had arrived before a failure goes to
 * `rest`; null says that what was held belongs to no file this server knows. */
async function take(url: string, file: Wanted, held: Held, fresh: boolean, signal: AbortSignal, heard: () => void, rest: Rest): Promise<Held> {
  const from = held.size >= RESUME_FROM && held.size < file.bytes ? held.size : 0;
  const response = await fetch(url, { signal, cache: fresh ? "reload" : "default", credentials: "omit", ...(from ? { headers: { Range: `bytes=${from}-` } } : {}) });
  heard();
  let got: Held = nothing;
  if (from && (response.status === 206 || response.status === 416)) {
    const total = Number(/\/(\d+)$/.exec(response.headers.get("content-range") ?? "")?.[1]);
    if (response.status === 416 || (total && total !== file.bytes)) { rest(null); throw new Error(`${url}: another version`); }
    got = held;
  }
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  if (!response.body) {
    const blob = await response.blob();
    return { parts: [...got.parts, blob], size: got.size + blob.size };
  }
  const reader = response.body.getReader();
  const parts = [...got.parts];
  let size = got.size;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { parts, size };
      heard();
      parts.push(value);
      size += value.byteLength;
    }
  } catch (error) {
    rest({ parts, size });
    throw error;
  }
}

/** One round: this site, and the second server once this one fails or falls silent. The first to finish wins. */
function round(file: Wanted, held: Held, fresh: boolean, rest: Rest) {
  return new Promise<Held>((resolve, reject) => {
    const requests: { stop: () => void }[] = [];
    let open = 0, over = false;
    const end = () => { over = true; requests.forEach(({ stop }) => stop()); };
    const ask = (which: number) => {
      if (over || which !== requests.length || which > 1) return;
      open += 1;
      const controller = new AbortController();
      let last = performance.now(), answered = false;
      const watch = window.setInterval(() => {
        const now = performance.now(), silent = now - last;
        if (silent > (answered ? SILENCE : now - lastByte < 1000 ? ANSWER_BUSY : ANSWER)) ask(which + 1);
        if (silent > GIVE_UP) controller.abort();
      }, 250);
      requests.push({ stop: () => { window.clearInterval(watch); controller.abort(); } });
      const heard = () => { answered = true; last = lastByte = performance.now(); };
      take(which ? there(file) : here(file), file, held, fresh, controller.signal, heard, rest).then((got) => {
        if (over) return;
        if (file.bytes && got.size !== file.bytes) throw got; // whole, but not the file this page was built with
        end();
        resolve(got);
      }).catch((reason: unknown) => {
        window.clearInterval(watch);
        open -= 1;
        if (over) return;
        ask(which + 1);
        if (!open) { end(); reject(reason); }
      });
    };
    ask(0);
  });
}

/** Resolves with the file, however long that takes; waiting is called when it has to be asked for again later. */
export async function deliver(file: Wanted, waiting?: () => void): Promise<Delivered> {
  let held = nothing;
  let odd = 0; // rounds that ended with a whole file of another size
  const type = typeOf(file.path);
  for (let tries = 0; ; tries++) {
    if (tries) {
      waiting?.();
      await pause(WAITS[Math.min(tries, WAITS.length - 1)]);
    }
    try {
      const got = await round(file, held, tries > 0, (part) => { if (!part) held = nothing; else if (part.size > held.size && part.size < file.bytes) held = part; });
      return { blob: new Blob(got.parts, { type }), exact: file.bytes > 0 };
    } catch (reason) {
      const other = reason as Held;
      if (!(reason instanceof Error) && other?.size) {
        // The site has been updated since this page was opened: after another look, what there is will do.
        held = nothing;
        if (++odd >= 3) return { blob: new Blob(other.parts, { type }), exact: false };
      }
    }
  }
}

// ---------- What has been fetched once stays in the browser ----------
// The host lets a file be kept for ten minutes only. Kept here under its version, it is asked for once.
const STORE = "rg-media-1";
const LARGEST = 5_500_000; // bytes

const within = <T>(promise: Promise<T>, ms: number) => Promise.race([promise, new Promise<never>((_, reject) => { window.setTimeout(reject, ms, new Error("slow")); })]);

let store: Promise<Cache | null> | undefined;
const openStore = () => store ??= (async () => {
  try { return "caches" in window ? await within(caches.open(STORE), 1500) : null; } catch { return null; }
})();

export async function kept(file: Wanted): Promise<Blob | null> {
  try {
    const box = await openStore();
    const hit = await (box && within(box.match(here(file)), 1500));
    const blob = hit ? await hit.blob() : null;
    return blob && (!file.bytes || blob.size === file.bytes) ? blob : null;
  } catch { return null; }
}

export async function keep(file: Wanted, blob: Blob) {
  if (blob.size > LARGEST) return;
  try {
    const box = await openStore();
    await box?.put(here(file), new Response(blob, { headers: { "Content-Type": blob.type } }));
  } catch { /* no room, or a private window: it is fetched again next time */ }
}

export async function forget(file: Wanted) {
  try { await (await openStore())?.delete(here(file)); } catch { /* it stays */ }
}

/** Drops the versions this build no longer uses. */
export async function tidy(current: Set<string>) {
  try {
    const box = await openStore();
    if (!box) return;
    for (const request of await box.keys()) {
      const { pathname, search } = new URL(request.url);
      if (!current.has(pathname + search)) await box.delete(request);
    }
  } catch { /* next time */ }
}
