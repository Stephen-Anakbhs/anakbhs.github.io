// Films that play through. A browser starts a film as soon as it holds a moment of it and stammers whenever the
// line is slower than the film for a while; it reckons with an even film, and these need a third of their bytes in
// the first few seconds. So a film waits, its picture showing, until what is here and what is still arriving will
// carry it to its end, and when it runs dry after all it rests once instead of stammering. A line too slow for it
// gets the light version, and a server that fails or falls silent is exchanged for the other one; either way the
// film goes on from where it was. Used by the cover (cover/start.ts) and the project films (TransparentVideo.tsx).
import { films } from "virtual:site-media";
import { better, here, pause, there, WAITS, type Wanted } from "./delivery";

/** The cover's film: as it is, and for slow lines. */
export const COVER_FILM = ["/media/hero-background-1080p.mp4", "/media/hero-background-light.mp4"];

type Film = Wanted & { /** Seconds. */ length: number; /** Kilobytes that must be here by each second. */ needs: number[] };

const LEAD = 0.7; // seconds of film to hold ahead of the picture at all times
const CAUTION = 0.8; // the part of the measured rate to count on
const TOO_LONG = 3.5; // seconds of waiting that call for the light version
const JUDGE = 2000; // ms after which a line can be judged: a distant server takes a while to get going
const PATIENCE = 10_000; // ms of waiting after which a good part of the film will do, and three times that for any
const PART = 8; // seconds of film in a row that make a good part
const SILENT = 4500; // ms without a byte while one is needed; twice that after one change of server, four times after more
const UNANSWERED = 3000; // ms without the first byte on an idle line
const UNANSWERED_BUSY = 9000; // the same while other files are arriving
const PLENTY = 3_000_000; // bytes ahead of the picture with which the line is free for others
const LOOK = 120; // ms

const agent = navigator.userAgent;
/** Apple's player starts a film when it will play through, by itself; WeChat wants to be asked at once. */
const byItself = (/AppleWebKit/.test(agent) && !/Chrom(e|ium)\/|Android/.test(agent)) || /MicroMessenger/i.test(agent);
/** Chromium tells what has arrived as a share of the file drawn out over its length, the others in real seconds. */
const byShare = /Chrom(e|ium)\//.test(agent);

export const canPlay = () => Boolean(document.createElement("video").canPlayType('video/mp4; codecs="avc1.640028"'));

/** Whether films move within the page here. An app on an iPhone may show pages in a browser of its own that knows films only
 * as a player over the whole screen: play() is refused there or, once the visitor has touched the page, takes the screen. */
export function playsInPage() {
  const video: HTMLVideoElement & { webkitSupportsPresentationMode?(mode: string): boolean } = document.createElement("video");
  video.setAttribute("playsinline", "");
  return video.webkitSupportsPresentationMode?.("inline") ?? true;
}

export const filmAt = (path: string): Film => {
  const { v, b, s, kb } = films[path];
  return { path, version: v, bytes: b, length: s, needs: kb };
};

/** Whether this visit has found its line too slow for a film as it is. Kept on the window: the cover's script and
 * the program each have a copy of this file. */
const visit = window as Window & { rgSlowLine?: boolean };
export const lineIsSlow = () => { visit.rgSlowLine = true; };

/** The version to begin with, before anything is known of the line but what the browser says or this visit has found. */
export function firstFilm(paths: string[]) {
  const line = (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection;
  return visit.rgSlowLine || line?.saveData || (line?.downlink ?? 10) < 1.5 ? paths[paths.length - 1] : paths[0];
}

/** The bytes that must be here for the picture at this second. */
function needed({ needs, bytes }: Film, second: number) {
  const at = Math.min(Math.max(second, 0), needs.length - 1), low = Math.floor(at);
  return Math.min(bytes, (needs[low] + ((needs[low + 1] ?? needs[low]) - needs[low]) * (at - low)) * 1000);
}

type Options = {
  /** Whether it should be playing now. */
  wanted: () => boolean;
  /** Whether it should keep to its first frame for now, enough of it or not. Not asked where the browser starts it. */
  hold?: () => boolean;
  /** There is enough of it: play(). Called again and again until it does play. */
  play: () => void;
  /** The source is about to be exchanged, and with it the picture on the screen. */
  leave?: () => void;
  /** This browser cannot read the film, wherever it comes from. */
  broken: () => void;
};

/** `paths`: the film and, last, the version for slow lines (it may be the same file). */
export function runFilm(video: HTMLVideoElement, paths: string[], { wanted, hold, play, leave, broken }: Options) {
  let film = filmAt(firstFilm(paths));
  let which = better(); // 0: this server, 1: the second one
  let open = false, closed = false, moving = false, asked = false;
  let openedAt = 0, heldAt = 0, grewAt = 0; // when the source was set, when it began to wait, when a byte last came
  let got = 0; // bytes from the picture's place onward, counted from the start of the file
  let goal = film.bytes; // up to where they are needed: what lies behind may be here already, from the round before
  let base = 0, from = 0; // the same when the source was set, and the place it was set for
  let place = 0; // seconds
  let samples: [at: number, got: number][] = [];
  let timer = 0, grace = 0;
  let moves = 0, spoiled = 0, unread = 0;
  let stuck = false, seen = -1, seenAt = 0; // playing, but its picture does not move; where it was, and since when

  const measure = () => {
    const now = performance.now();
    const { buffered, duration } = video;
    if (video.readyState) place = video.currentTime;
    if (place < from - 1) base = from = 0; // round again, from the beginning
    let have = base;
    goal = film.bytes;
    if (duration > 0) {
      const at = byShare ? (needed(film, place) / film.bytes) * duration : place;
      const bytes = (time: number) => (byShare ? (time / duration) * film.bytes : needed(film, time));
      for (let i = 0; i < buffered.length; i++) {
        if (buffered.start(i) <= at + 0.3) have = Math.max(base, bytes(buffered.end(i)));
        else if (buffered.end(i) > duration - 0.5) goal = bytes(buffered.start(i));
      }
    }
    if (have > got) grewAt = now;
    got = have;
    samples.push([now, have]);
    while (now - samples[0][0] > 3000) samples.shift();
    if (have - base > 400_000) moves = unread = 0;
    return now;
  };
  /** Bytes a second on this line in the last `span` ms, the page's other files counted in: they are soon done, or give
   * way (pictures.ts), and leave it to the film. */
  const rate = (span = 3000) => {
    const [to, after] = samples[samples.length - 1];
    const [from, before] = samples.find(([at]) => to - at <= span)!;
    if (to - from < 200) return 0;
    let bytes = Math.max(0, after - before);
    for (const file of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) {
      if (!file.transferSize || file.responseEnd <= from || file.name.includes(".mp4")) continue;
      bytes += file.transferSize * Math.min(1, (file.responseEnd - from) / (file.responseEnd - file.responseStart || 1));
    }
    return (bytes / (to - from)) * 1000;
  };
  /** With so many bytes arriving a second: the seconds the film has to wait to play through, and how many it plays
   * in a row if it does not wait. */
  const outlook = (speed: number) => {
    let wait = 0, lasts = Infinity;
    for (let second = place; ; second = Math.min(film.length, Math.floor(second) + 1)) {
      const short = Math.min(needed(film, second + LEAD), goal) - got - speed * (second - place);
      if (short > 0) {
        wait = Math.max(wait, speed ? short / speed : Infinity);
        lasts = Math.min(lasts, second - place);
      }
      if (second >= film.length) return { wait, lasts };
    }
  };
  const enough = (now: number) => {
    if (byItself || got >= goal * 0.999) return true;
    // The browser fetches no more ahead; some, saving data, not even the beginning before they are asked to play.
    if (video.networkState === video.NETWORK_IDLE && (video.readyState >= 2 || now - openedAt > 800)) return true;
    if (video.readyState < 3) return false;
    const { wait, lasts } = outlook(rate() * CAUTION), waited = now - heldAt;
    return !wait || (waited > PATIENCE && lasts > PART) || waited > 3 * PATIENCE;
  };

  const halt = () => { window.clearInterval(timer); window.clearTimeout(grace); timer = grace = 0; };
  const load = () => {
    leave?.();
    open = true;
    asked = false;
    openedAt = grewAt = performance.now();
    heldAt ||= openedAt;
    from = place;
    got = base = place > 0.1 ? needed(film, place) : 0;
    samples = [[openedAt, base]];
    if (!byItself) video.removeAttribute("autoplay");
    video.preload = "auto";
    video.src = (which ? there : here)(film);
    if (place > 0.1) video.currentTime = place; // before there is anything: it starts from there
    look();
  };
  /** The other server; once both have been asked, after a while. */
  const move = () => {
    if (moving || closed) return;
    moving = true;
    halt();
    moves += 1;
    const ms = moves % 2 ? 0 : WAITS[Math.min(moves / 2, WAITS.length - 1)];
    void (ms ? pause(ms) : Promise.resolve()).then(() => {
      moving = false;
      if (closed) return;
      which = 1 - which;
      if (wanted()) load(); else open = false;
    });
  };

  /** Whether nothing comes any more. Before the first byte the line may be busy with other files from the same server. */
  const silent = (now: number) => {
    // It may have stopped long before the film ran dry. On a slow line the other server is no better: then patience is.
    if (grewAt > openedAt) return now - grewAt > SILENT * 2 ** Math.min(moves, 2) && now - heldAt > 1000;
    const { origin } = new URL(video.src);
    const others = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name }) => name.startsWith(origin));
    return now - Math.max(openedAt, ...others.map(({ responseEnd }) => responseEnd)) > UNANSWERED || now - openedAt > UNANSWERED_BUSY;
  };
  const look = () => {
    if (closed || moving || !open) return;
    if (!wanted()) { rest(); return; }
    const now = measure();
    if (!video.paused && video.readyState >= 3 && !stuck) { halt(); heldAt = 0; return; }
    timer ||= window.setInterval(look, LOOK);
    if (video.error) return;
    const ready = enough(now);
    if (ready && (byItself || !hold?.())) { asked = true; play(); }
    if (byItself ? video.readyState >= 3 && !stuck : ready) return;
    if (silent(now) && video.networkState === video.NETWORK_LOADING) { move(); return; }
    const light = paths[paths.length - 1];
    if (film.path !== light && grewAt > openedAt && now - openedAt > JUDGE && now - samples[0][0] > 1000 && outlook(Math.max(rate(), rate(700)) * CAUTION).wait > TOO_LONG) {
      film = filmAt(light);
      lineIsSlow();
      load();
    }
  };
  /** It has run dry: one rest. */
  const takeRest = () => {
    if (closed || moving || !open || !wanted() || video.paused || timer) return;
    heldAt = performance.now();
    samples = [];
    if (!byItself) { asked = false; video.pause(); }
    look();
  };
  /** It says that it has run dry; a moment later it may be going again. */
  const dry = () => {
    if (!grace && !timer) grace = window.setTimeout(() => { grace = 0; if (video.readyState < 3) takeRest(); }, 300);
  };
  // Not every browser says so (Firefox): the picture just stays where it is.
  const pulse = window.setInterval(() => {
    const now = performance.now();
    if (grewAt > openedAt && video.networkState !== video.NETWORK_LOADING) grewAt = now; // it asks for nothing: that is no silence
    if (video.paused || video.currentTime !== seen) { stuck = false; seen = video.currentTime; seenAt = now; }
    else if (now - seenAt > 1000 && !stuck) {
      stuck = true;
      // Apple's player can stand still with all it needs (back from the home screen): set on its place anew, it goes on.
      if (byItself && video.readyState >= 3) video.currentTime = seen;
      takeRest();
    }
  }, 500);
  const rest = () => {
    halt();
    asked = false;
    if (!video.paused) video.pause();
  };
  const failed = () => {
    if (closed || moving || !open || !video.error) return;
    if (video.error.code === MediaError.MEDIA_ERR_DECODE && ++spoiled > 3) { broken(); return; }
    if (video.error.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
      // Most say this of a server that does not answer, too. If the file is there each time, it is the browser.
      void fetch(video.src, { method: "HEAD", cache: "no-store" }).then(({ ok, headers }) => {
        if (ok && headers.get("content-type")?.startsWith("video/") && ++unread > 2 && !closed && !video.readyState) broken();
      }).catch(() => {});
    }
    move();
  };

  /** Bytes have come, though what there is of the film may not show it yet. */
  const grew = () => { grewAt = performance.now(); look(); };

  const events = { waiting: dry, stalled: dry, pause: look, error: failed, progress: grew, suspend: look, loadeddata: look, canplay: look, canplaythrough: look };
  for (const [name, listener] of Object.entries(events)) video.addEventListener(name, listener);

  return {
    /** Fetches the beginning. */
    open() { if (!closed && !moving && !open) load(); },
    /** Plays, waits or rests, whichever is right: to be called when `wanted` may have changed. */
    sync() {
      if (closed) return;
      if (!wanted()) { rest(); return; }
      if (moving) return;
      if (!timer) heldAt = grewAt = performance.now(); // it was resting or running: whatever it waits for begins now
      if (open) look(); else load();
    },
    /** Whether it would play at once. */
    ready: () => open && !moving && enough(performance.now()),
    /** Whether it is the film that is waiting, not the browser that does not play it. With seconds of film ahead of a
     * picture that stands still, it is the browser. */
    waiting: () => moving || !asked || (video.networkState === video.NETWORK_LOADING
      && (video.readyState < 4 || (stuck && video.currentTime > 0.1 && got < Math.min(needed(film, place + 2), goal * 0.999)))),
    /** Whether it needs the line to itself. */
    hungry() {
      if (closed || moving || !open || !wanted() || video.networkState !== video.NETWORK_LOADING) return false;
      if (measure() - grewAt > 2000) return false; // nothing comes: it is not the film that fills the line
      return got < goal * 0.999 && got - needed(film, place) < PLENTY && outlook(rate() / 3).wait > 0;
    },
    /** What has come of it so far, in bytes, and how long ago the last of it came, in ms. */
    arrived: (): [bytes: number, ago: number] => [got, performance.now() - grewAt],
    close() {
      closed = true;
      halt();
      window.clearInterval(pulse);
      for (const [name, listener] of Object.entries(events)) video.removeEventListener(name, listener);
      video.pause();
      video.removeAttribute("src");
      video.load();
    },
  };
}
