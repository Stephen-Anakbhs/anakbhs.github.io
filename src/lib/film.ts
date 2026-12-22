// Films that play through. A browser starts a film as soon as it holds a moment of it and stammers whenever the
// line is slower than the film for a while; it reckons with an even film, and these need a third of their bytes in
// the first few seconds. So a film waits, its picture showing, until what is here and what is still arriving will
// carry it to its end, and when it runs dry after all it rests once instead of stammering. A line too slow for it
// gets the light version, and a server that fails or falls silent is exchanged for the other one; either way the
// film goes on from where it was. Used by the cover (cover/start.ts) and the project films (TransparentVideo.tsx).
import { films } from "virtual:site-media";
import { here, pause, there, WAITS, type Wanted } from "./delivery";

/** The cover's film: as it is, and for slow lines. */
export const COVER_FILM = ["/media/hero-background-1080p.mp4", "/media/hero-background-light.mp4"];

type Film = Wanted & { /** Seconds. */ length: number; /** Kilobytes that must be here by each second. */ needs: number[] };

const LEAD = 0.7; // seconds of film to hold ahead of the picture at all times
const CAUTION = 0.8; // the part of the measured rate to count on
const TOO_LONG = 6; // seconds of waiting that call for the light version
const JUDGE = 2500; // ms of arriving after which a line can be judged
const PATIENCE = 10_000; // ms of waiting after which the film starts with what there is
const SILENT = 4500; // ms without a byte while one is needed
const PLENTY = 3_000_000; // bytes ahead of the picture with which the line is free for others
const LOOK = 120; // ms

const agent = navigator.userAgent;
/** Apple's player starts a film when it will play through, by itself; WeChat wants to be asked at once. */
const byItself = (/AppleWebKit/.test(agent) && !/Chrom(e|ium)\/|Android/.test(agent)) || /MicroMessenger/i.test(agent);
/** Chromium tells what has arrived as a share of the file drawn out over its length, the others in real seconds. */
const byShare = /Chrom(e|ium)\//.test(agent);

export const canPlay = () => Boolean(document.createElement("video").canPlayType('video/mp4; codecs="avc1.640028"'));

export const filmAt = (path: string): Film => {
  const { v, b, s, kb } = films[path];
  return { path, version: v, bytes: b, length: s, needs: kb };
};

/** The version for this line, before anything is known of it but what the browser says. */
export function firstFilm(paths: string[]) {
  const line = (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection;
  return line?.saveData || (line?.downlink ?? 10) < 1.5 ? paths[paths.length - 1] : paths[0];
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
  let which = 0; // 0: this server, 1: the second one
  let open = false, closed = false, moving = false, asked = false;
  let openedAt = 0, heldAt = 0, grewAt = 0; // when the source was set, when it began to wait, when a byte last came
  let got = 0; // bytes from the picture's place onward, counted from the start of the file
  let place = 0; // seconds
  let samples: [at: number, got: number][] = [];
  let timer = 0, grace = 0;
  let moves = 0, spoiled = 0;

  const measure = () => {
    const now = performance.now();
    const { buffered, duration } = video;
    if (video.readyState) place = video.currentTime;
    let have = 0;
    if (duration > 0) {
      const at = byShare ? (needed(film, place) / film.bytes) * duration : place;
      for (let i = 0; i < buffered.length; i++) {
        if (buffered.start(i) <= at + 0.3) have = byShare ? (buffered.end(i) / duration) * film.bytes : needed(film, buffered.end(i));
      }
    }
    if (have > got) grewAt = now;
    got = have;
    samples.push([now, have]);
    while (now - samples[0][0] > 3000) samples.shift();
    if (have > 400_000) moves = 0;
    return now;
  };
  /** Bytes a second. */
  const rate = () => {
    const [from, before] = samples[0], [to, after] = samples[samples.length - 1];
    return to - from > 200 ? (Math.max(0, after - before) / (to - from)) * 1000 : 0;
  };
  /** Seconds the film has to wait to play through, with so many bytes arriving a second. */
  const wait = (speed: number) => {
    let longest = 0;
    for (let second = place; ; second = Math.min(film.length, Math.floor(second) + 1)) {
      const short = needed(film, second + LEAD) - got - speed * (second - place);
      if (short > 0) longest = Math.max(longest, speed ? short / speed : Infinity);
      if (second >= film.length) return longest;
    }
  };
  const enough = (now: number) => {
    if (byItself || got >= film.bytes * 0.999) return true;
    if (video.readyState >= 2 && video.networkState === video.NETWORK_IDLE) return true; // the browser fetches no more ahead
    return video.readyState >= 3 && (now - heldAt > PATIENCE || !wait(rate() * CAUTION));
  };

  const halt = () => { window.clearInterval(timer); window.clearTimeout(grace); timer = grace = 0; };
  const load = () => {
    leave?.();
    open = true;
    asked = false;
    openedAt = grewAt = performance.now();
    heldAt ||= openedAt;
    got = 0;
    samples = [[openedAt, 0]];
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

  const look = () => {
    if (closed || moving || !open) return;
    if (!wanted()) { rest(); return; }
    const now = measure();
    if (!video.paused && video.readyState >= 3) { halt(); heldAt = 0; return; }
    timer ||= window.setInterval(look, LOOK);
    if (video.error) return;
    const ready = enough(now);
    if (ready && (byItself || !hold?.())) { asked = true; play(); }
    if (now - grewAt > SILENT && video.networkState === video.NETWORK_LOADING && (byItself ? video.readyState < 3 : !ready)) { move(); return; }
    const light = paths[paths.length - 1];
    if (!ready && film.path !== light && got && now - openedAt > JUDGE && now - samples[0][0] > 1500 && wait(rate()) > TOO_LONG) {
      film = filmAt(light);
      load();
    }
  };
  /** It has run dry. A moment later it may be going again; if not, one rest. */
  const dry = () => {
    if (closed || moving || !open || !wanted() || grace || timer) return;
    grace = window.setTimeout(() => {
      grace = 0;
      if (closed || moving || !wanted() || video.paused || video.readyState >= 3) return;
      heldAt = grewAt = performance.now();
      samples = [];
      if (!byItself) { asked = false; video.pause(); }
      look();
    }, 300);
  };
  const rest = () => {
    halt();
    asked = false;
    if (!video.paused) video.pause();
  };
  const failed = () => {
    if (closed || moving || !open || !video.error) return;
    if (video.error.code === MediaError.MEDIA_ERR_DECODE && ++spoiled > 3) { broken(); return; }
    move();
  };

  const events = { waiting: dry, stalled: dry, pause: look, error: failed, progress: look, suspend: look, loadeddata: look, canplay: look, canplaythrough: look };
  for (const [name, listener] of Object.entries(events)) video.addEventListener(name, listener);

  return {
    /** Fetches the beginning. */
    open() { if (!closed && !moving && !open) load(); },
    /** Plays, waits or rests, whichever is right: to be called when `wanted` may have changed. */
    sync() {
      if (closed || moving) return;
      if (!wanted()) { rest(); return; }
      if (!timer) heldAt = grewAt = performance.now(); // it was resting or running: whatever it waits for begins now
      if (open) look(); else load();
    },
    /** Whether it is the film that is waiting, not the browser that does not play it. */
    waiting: () => moving || !asked || (video.networkState === video.NETWORK_LOADING && video.readyState < 4),
    /** Whether it needs the line to itself. */
    hungry() {
      if (closed || moving || !open || !wanted() || video.networkState !== video.NETWORK_LOADING) return false;
      measure();
      return got < film.bytes * 0.999 && got - needed(film, place) < PLENTY && wait(rate() / 3) > 0;
    },
    close() {
      closed = true;
      halt();
      for (const [name, listener] of Object.entries(events)) video.removeEventListener(name, listener);
      video.pause();
      video.removeAttribute("src");
      video.load();
    },
  };
}
