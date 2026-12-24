// Films that play through. A browser starts a film as soon as it holds a moment of it and stammers whenever the
// line is slower than the film for a while; it reckons with an even film, and these need a third of their bytes in
// the first few seconds. So a film waits, its picture showing, until what is here and what is still arriving will
// carry it to its end, and when it runs dry after all it rests once instead of stammering. A server that fails, falls
// silent or is much the slower one is exchanged for the other, and a line too slow for it gets a lighter version, at once if
// that has shown before; either way the film goes on from where it was. What the visitor is looking at gets the line: of several
// films the nearest comes first, those of one row share it, and one that is left behind stops arriving while something else is
// short of it. While nothing is, films that the visitor may come to arrive ahead of that, one after the other. Used by the cover
// (cover/start.ts) and the project films (TransparentVideo.tsx).
import { films as listed } from "virtual:site-media";
import { aside, better, count, heardFrom, here, inVain, note, pace, pause, quicker, there, WAITS, weigh, type Server, type Wanted } from "./delivery";

/** The cover's film: as it is, and for slow lines. */
export const COVER_FILM = ["/media/hero-background-1080p.mp4", "/media/hero-background-light.mp4"];

type Film = Wanted & { /** Seconds. */ length: number; /** Kilobytes that must be here by each second. */ needs: number[] };

const LEAD = 0.7; // seconds of film to hold ahead of the picture at all times
const CAUTION = 0.8; // the part of the measured rate to count on
const TOO_LONG = 3.5; // seconds of waiting that call for the other server or a lighter version
const JUDGE = 2000; // ms after which a line can be judged: a distant server takes a while to get going, unless it already has
const DOUBT = 1000; // ms after which the other server is looked at, whether or not anything has come from this one
const PATIENCE = 10_000; // ms of waiting after which a good part of the film will do, and three times that for any
const PART = 8; // seconds of film in a row that make a good part
const SILENT = 4500; // ms without a byte while one is needed; twice that after one change of server, four times after more
const UNANSWERED = 3000; // ms without the first byte on an idle line
const GIVEN_UP = 1500; // ms without a byte on a connection that something else has been waiting on in vain
const UNANSWERED_BUSY = 9000; // the same while its server is sending other files: they may be before it
const PLENTY = 3_000_000; // bytes ahead of the picture with which the line is free for others
const NO_HURRY = 3; // seconds of film ahead of the picture with which a player may begin to take its time
const AT_ONCE = 2_000_000; // bytes, or all there is, that are there within a second of a file the browser has kept
const LOOK = 120; // ms
const NEARER = 50; // px that make a film the nearer one: those of one row arrive together

const agent = navigator.userAgent;
/** Safari, and every other browser on an iPhone or iPad. */
const apple = /AppleWebKit/.test(agent) && !/Chrom(e|ium)\/|Android/.test(agent);
/** Apple's player starts a film when it will play through, by itself; WeChat wants to be asked at once. */
const byItself = apple || /MicroMessenger/i.test(agent);
/** Whether to ask the browser to tell of each frame of a playing film (requestVideoFrameCallback). Not Apple's: as long as
 * it is asked, it hands WebGL the frame it last told of, unseen, and should the process that keeps the frames be gone by
 * then (the first a phone ends when memory runs out), the page waits for that frame and never moves again. Not asked, it
 * looks for the frame first, and finds nothing. (WebKit 625, in December 2026; seen in Safari 27.2.) */
export const tellsFrames = !apple && "requestVideoFrameCallback" in HTMLVideoElement.prototype;
/** Whether that process is gone, though the page has not been told yet: to be asked before WebGL is handed a film. Only
 * Safari is (its lens may have asked for the frames of the cover's film by itself, with WebGPU); elsewhere the page would
 * wait for the answer each time, and for nothing. */
export const drawingGone = (gl: WebGLRenderingContext) => apple && (gl.getError(), gl.isContextLost());
/** The frame a film is at, where nobody tells: all of them have thirty a second. A quarter late, when it is surely there. */
export const frameAt = (seconds: number) => Math.floor(seconds * 30 - 0.25);
/** Firefox calls everything off as soon as the visitor turns the page anew or goes on, and says that it has failed. The other
 * server, asked for it at that moment, goes on sending it when the page is gone, and keeps the next one's tab turning. */
const orphans = /Firefox\//.test(agent);
/** Chromium tells what has arrived as a share of the file drawn out over its length, the others in real seconds. */
const byShare = /Chrom(e|ium)\//.test(agent);
/** And should the source be taken from a film and given back, it goes on from where it was; the others begin at the first byte. */
const keepsWhatCame = byShare;

export const canPlay = () => Boolean(document.createElement("video").canPlayType('video/mp4; codecs="avc1.640028"'));

/** The same film as the browser can show it by itself, clear where it is clear (components/ui/TransparentVideo.tsx), if
 * there is one. Whether it does is seen from its first frame: every browser says that it can. */
export function clearFilm(path: string) {
  const clear = path.replace(/\.mp4$/, ".webm");
  return clear in listed && document.createElement("video").canPlayType('video/webm; codecs="vp9"') ? clear : undefined;
}

/** Whether films move within the page here. An app on an iPhone may show pages in a browser of its own that knows films only
 * as a player over the whole screen: play() is refused there or, once the visitor has touched the page, takes the screen. */
export function playsInPage() {
  const video: HTMLVideoElement & { webkitSupportsPresentationMode?(mode: string): boolean } = document.createElement("video");
  video.setAttribute("playsinline", "");
  return video.webkitSupportsPresentationMode?.("inline") ?? true;
}

export const filmAt = (path: string): Film => {
  const { v, b, s, kb } = listed[path];
  return { path, version: v, bytes: b, length: s, needs: kb };
};

type Need = {
  /** How far it is from the middle of the screen, in px. */
  away: () => number;
  /** Whether the visitor is looking at it, or nearly, and it is short of what comes next. */
  needy: () => boolean;
  /** Counts what has come of it by now (delivery.ts). */
  count?: () => void;
  /** Whether it is arriving ahead of the visitor. */
  early?: () => boolean;
};
/** Whether this visit has found its line too slow for a film as it is, and who may need the line. Kept on the window: the
 * cover's script and the program each have a copy of this file. */
const visit = window as Window & { rgSlowLine?: boolean; rgLine?: Set<Need> };
const line = (visit.rgLine ??= new Set());
/** A film left behind stops arriving while `needy` says that something else is short of the line. */
export const makeWay = (needy: () => boolean) => { line.add({ away: () => Infinity, needy }); };
export const lineIsSlow = () => { visit.rgSlowLine = true; };

/** The version to begin with, before anything is known of the line but what the browser says or this visit has found. Of the
 * second server the browser knows nothing: it goes by what has come from this one. Of a good line that it has not measured
 * yet, Chromium says 1.6 megabits, give or take a tenth. */
export function firstFilm(paths: string[]) {
  const line = (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection;
  return visit.rgSlowLine || line?.saveData || (!better() && (line?.downlink ?? 10) < 1.4) ? paths[paths.length - 1] : paths[0];
}

/** The bytes that must be here for the picture at this second. */
function needed({ needs, bytes }: Film, second: number) {
  const at = Math.min(Math.max(second, 0), needs.length - 1), low = Math.floor(at);
  return Math.min(bytes, (needs[low] + ((needs[low + 1] ?? needs[low]) - needs[low]) * (at - low)) * 1000);
}

/** Whether films may arrive ahead of the visitor: not on a phone, where that may be paid for, nor with Apple's player, which
 * fetches a film when it is asked to play. */
export function mayComeEarly() {
  const line = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection;
  return !apple && matchMedia("(hover: hover) and (pointer: fine)").matches && !line?.saveData && line?.type !== "cellular";
}

type Options = {
  /** Whether it should be playing now. */
  wanted: () => boolean;
  /** Whether it should be on its way: playing now, or soon. */
  near: () => boolean;
  /** Whether it may arrive although it is not near, as long as nothing else needs the line. */
  ahead?: () => boolean;
  /** How far it is from the middle of the screen, in px. */
  away: () => number;
  /** Whether it should keep to its first frame for now, enough of it or not. Not asked where the browser starts it. */
  hold?: () => boolean;
  /** There is enough of it: play(). Called again and again until it does play. */
  play: () => void;
  /** The source is about to be exchanged, and with it the picture on the screen. */
  leave?: () => void;
  /** This browser cannot read the film, wherever it comes from. */
  broken: () => void;
  /** There is another way to show it: `broken` is called, too, when what the servers have to say is that it is not there. */
  replaceable?: boolean;
};

/** How much of each file has come, by the way it was asked for and its address: from which second of the film on, and up to
 * which byte. Browsers that keep it have that much at once when they are asked for the file again, and that says nothing of
 * the line. */
const came = new Map<string, [from: number, bytes: number]>();

/** The addresses of the films that have come whole, on this visit or an earlier one: Chromium has kept them. (WebKit keeps no
 * films, and Firefox has none left once it has been closed.) */
const KEPT = "rg-films";
function whole(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEPT) ?? "[]");
    return Array.isArray(list) && keepsWhatCame ? list : [];
  } catch { return []; }
}
function remember(address: string, is: boolean) {
  const known = whole();
  if (!keepsWhatCame || known.includes(address) === is) return;
  try { localStorage.setItem(KEPT, JSON.stringify([...known.filter((one) => one !== address), ...(is ? [address] : [])].slice(-20))); } catch { /* no memory */ }
}

/** `paths`: the film and lighter and lighter versions of it, for slow lines (the last may be the film itself). */
export function runFilm(video: HTMLVideoElement, paths: string[], { wanted, near, ahead, away, hold, play, leave, broken, replaceable }: Options) {
  let film = filmAt(firstFilm(paths));
  let which = better(); // the server it comes from
  let driven: Server | undefined; // the one it has been driven to by the failures of the other
  let open = false, closed = false, moving = false, asked = false;
  let openedAt = 0, heldAt = 0, grewAt = 0; // when the source was set, when it began to wait, when a byte last came
  let got = 0; // bytes from the picture's place onward, counted from the start of the file
  let goal = film.bytes; // up to where they are needed: what lies behind may be here already, from the round before
  let base = 0, from = 0; // the same when the source was set, and the place it was set for
  let address = "", kept = 0; // of the source, and what the browser has of it from an earlier time
  let began = 0; // when the first byte came since then
  let counted = 0; // up to where its bytes have been counted
  let anew = false; // it has been asked for once more, and nothing has come yet
  let way = false; // on which of the browser's connections to the second server it is asked for
  let most = 0; // the most there has been of it, this time round
  let chosen = false; // which version suits this server's pace
  let place = 0; // seconds
  let samples: [at: number, got: number][] = [];
  let timer = 0, grace = 0;
  let moves = 0, spoiled = 0, unread = 0;
  let soon = 0; // it is about to see whether it can set off
  let calm = 0; // looks in a row at which nothing needed the line
  let stuck = false, seen = -1, seenAt = 0; // playing, but its picture does not move; where it was, and since when
  let short = false; // it had little to spare when last looked at: it took whatever the line gave
  let told = false; // that all of it has come

  let looked = performance.now();
  /** A page that stood still (a phone put away, a tab asleep, a long piece of work) has not seen what came: that time does not count. */
  const awake = () => {
    const now = performance.now(), gap = now - looked;
    looked = now;
    if (gap > 1000) [openedAt, grewAt, heldAt] = [openedAt, grewAt, heldAt].map((at) => at && Math.min(now, at + gap));
  };
  const measure = () => {
    const now = performance.now();
    const { buffered, duration } = video;
    if (video.readyState) place = video.currentTime;
    if (place < from - 1) base = from = most = kept = 0; // round again, from the beginning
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
    const first = have > got && !began;
    if (have > got) { grewAt = now; began ||= now; anew = false; }
    got = have;
    // What it has kept is there at once. If not, it has not, and all of this comes over the line.
    if (have < Math.min(kept, base + AT_ONCE) && began && now - began > 1000 && video.networkState === video.NETWORK_LOADING) {
      kept = 0;
      counted = base;
      samples = [];
      remember(plain(film), false);
    }
    if (!told && !from && have > film.bytes * 0.999) { told = true; remember(plain(film), true); }
    const known = Math.max(have, kept);
    if (known > counted) count(known - counted, which, way);
    counted = known;
    came.set(address, [from, known]);
    samples.push([now, known]);
    while (now - samples[0][0] > 3000) samples.shift();
    if (have - base > 400_000 && have > most) { most = have; moves = unread = 0; } // what was here before is no progress
    if (first) note(which, now);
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
      if (!file.transferSize || file.responseEnd <= from || /\.(mp4|webm)\b/.test(file.name)) continue;
      bytes += file.transferSize * Math.min(1, (file.responseEnd - from) / (file.responseEnd - file.responseStart || 1));
    }
    return (bytes / (to - from)) * 1000;
  };
  /** With so many bytes arriving a second: the seconds the film has to wait to play through, and how many it plays
   * in a row if it does not wait. The same for another version, with what there is of that. */
  const outlook = (speed: number, one = film, have = got, end = goal) => {
    let wait = 0, lasts = Infinity;
    for (let second = place; ; second = Math.min(one.length, Math.floor(second) + 1)) {
      const short = Math.min(needed(one, second + LEAD), end) - have - speed * (second - place);
      if (short > 0) {
        wait = Math.max(wait, speed ? short / speed : Infinity);
        lasts = Math.min(lasts, second - place);
      }
      if (!(second < one.length)) return { wait, lasts };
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

  /** Whether it is about to set off, or on its way and would not play through on a third of the line. */
  const needy = () => {
    if (closed || moving) return false;
    if (!open) return true;
    if (video.networkState === video.NETWORK_IDLE) return false;
    if (measure() - Math.max(grewAt, heardAt()) > 2000) return false; // nothing comes: it is not the film that fills the line
    return got < goal * 0.999 && got - needed(film, place) < PLENTY && outlook(rate() / 3).wait > 0;
  };
  const me: Need = {
    away, needy: () => near() && needy(), count: () => { if (open && !moving) measure(); },
    early: () => open && !near() && video.networkState !== video.NETWORK_IDLE && performance.now() - grewAt < SILENT,
  };
  line.add(me);
  /** When something last came on the connection it is asked for on, whatever it was. */
  const heardAt = () => heardFrom(which, way);
  const plain = (one: Film) => (which ? there : here)(one);
  const addressOf = (one: Film) => `${which && way ? "use-credentials" : "anonymous"} ${plain(one)}`;
  /** What the browser has of a version from an earlier time, in bytes. */
  const heldOf = (one: Film) => {
    if (whole().includes(plain(one))) return one.bytes;
    const past = keepsWhatCame ? came.get(addressOf(one)) : undefined;
    return past && past[0] <= place ? past[1] : 0;
  };
  /** The seconds that a version asked for now would have to wait, with so many bytes a second. */
  const waitFor = (one: Film, speed: number) => outlook(speed, one, Math.max(place > 0.1 ? needed(one, place) : 0, heldOf(one)), one.bytes).wait;
  /** The best of these versions that will soon play through; if none will, the one that waits the least. */
  const fitting = (versions: string[], speed: number) => {
    const films = versions.map(filmAt), waits = films.map((one) => waitFor(one, speed)), first = waits.findIndex((wait) => wait < TOO_LONG);
    return films[first < 0 ? waits.lastIndexOf(Math.min(...waits)) : first];
  };
  /** Bytes a second to count on from this server, as far as its pace has shown (`since` then): films that need the line as much get
   * as much of it. */
  const share = (server: Server, since?: number) => (pace(server, since) * CAUTION)
    / (1 + Array.from(line).filter((one) => one !== me && one.count && one.away() < away() + NEARER && one.needy()).length);
  /** Whether that connection has been given up for the other one. */
  const givenUp = () => which > 0 && way !== aside();
  /** Whether that would do for it to play through soon, whatever has come of itself: it has only just been asked for, or waits for its turn. */
  const inTurn = (since?: number) => { const speed = share(which, since); return speed > 0 && outlook(speed).wait < TOO_LONG; };
  /** Whether anything else needs the line; anything nearer to the visitor than `than`, if that is given. */
  const rivals = (than = Infinity) => Array.from(line).some((one) => one !== me && (than === Infinity || one.away() < than) && one.needy());
  const later = () => rivals(away() - NEARER);

  const halt = () => { window.clearInterval(timer); window.clearTimeout(grace); timer = grace = 0; };
  const load = () => {
    if (open) measure(); // before the source is another one
    const choose = !chosen && place < 0.1, server = driven ?? better(), speed = choose ? share(server) : 0;
    leave?.();
    open = chosen = true;
    asked = told = short = false;
    openedAt = grewAt = performance.now();
    heldAt ||= openedAt;
    which = server;
    way = aside();
    if (choose) {
      const itself = filmAt(paths[0]), best = speed ? fitting(paths, speed) : heldOf(itself) === itself.bytes ? itself : film;
      if (best.path !== film.path) most = 0;
      film = best;
    }
    from = place;
    got = base = place > 0.1 ? needed(film, place) : 0;
    video.crossOrigin = which && way ? "use-credentials" : "anonymous";
    address = addressOf(film);
    kept = heldOf(film);
    counted = Math.max(base, kept);
    began = 0;
    samples = [[openedAt, counted]];
    if (!byItself) video.removeAttribute("autoplay");
    video.preload = "auto";
    video.src = (which ? there : here)(film);
    if (place > 0.1) video.currentTime = place; // before there is anything: it starts from there
    look();
  };
  /** Sets it on its way, if that is where it should be and no nearer film needs the line. */
  const begin = () => { if (!closed && !moving && !open && near() && !later()) load(); };
  /** The films a turn of the page brings near learn of it one by one, in any order: which is nearest shows a moment later. */
  const setOff = () => {
    if (line.size < 2) begin();
    else soon ||= window.setTimeout(() => { soon = 0; begin(); });
  };
  /** Its source is taken away until it is needed. */
  const drop = () => {
    leave?.();
    halt();
    open = asked = chosen = false;
    video.removeAttribute("src");
    video.load();
  };
  /** Left behind, it leaves the line to what the visitor is looking at, unless most of it is here and would have to come again. */
  const part = () => {
    if (closed || moving || !open || video.networkState !== video.NETWORK_LOADING || !rivals()) return;
    measure();
    if (short && began) note(which, began);
    if (got > goal * (keepsWhatCame ? 0.95 : 0.5)) return;
    // Come back to, it is the light version, if the visitor would have to wait for this one.
    const speed = rate();
    if (speed && needed(film, place + LEAD) - (keepsWhatCame ? got : 0) > 2 * speed) { film = filmAt(paths[paths.length - 1]); most = 0; }
    drop();
  };
  /** Nobody is near, and nothing has needed the line for a while: it comes all the same, when the one before it is here. */
  const early = () => {
    if (closed || moving) return;
    if (open) {
      if (ahead && video.networkState === video.NETWORK_LOADING && performance.now() - Math.max(grewAt, heardAt()) > 2 * SILENT) {
        if (which) inVain(way);
        driven = givenUp() ? undefined : (1 - which) as Server;
        drop();
      }
    } else if (!ahead?.() || rivals()) calm = 0;
    else if (++calm > 2 && !Array.from(line).some((one) => one.early?.())) load();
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
      driven = (1 - which) as Server;
      open = false;
      begin();
    });
  };

  /** Whether nothing comes any more. As long as its server is sending other files, it may be their turn: the second server sends one film
   * after the other over a connection, and the wait for the last of them is long. */
  const silent = (now: number) => {
    if (givenUp() && now - grewAt > GIVEN_UP) return true;
    const patience = SILENT * 2 ** Math.min(moves, 2);
    // It may have stopped long before the film ran dry. On a slow line the other server is no better: then patience is.
    if (grewAt > openedAt) return now - grewAt > (now - heardAt() > patience ? patience : 2 * patience) && now - heldAt > 1000;
    const { origin } = new URL(video.src);
    const others = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name }) => name.startsWith(origin));
    return now - Math.max(openedAt, heardAt(), ...others.map(({ responseEnd }) => responseEnd)) > UNANSWERED || now - openedAt > UNANSWERED_BUSY;
  };
  const look = () => {
    if (closed || moving || !open) return;
    awake();
    if (!wanted()) { rest(); return; }
    const now = measure();
    if (!video.paused && video.readyState >= 3 && !stuck) { halt(); heldAt = 0; return; }
    if (!video.paused && !timer && !byItself) { dry(); return; } // it was playing: it rests, unless it goes on in a moment
    heldAt ||= now;
    timer ||= window.setInterval(look, LOOK);
    if (video.error) return;
    if (byItself && later()) return; // Apple's player fetches most of a film once it is asked to play
    const ready = enough(now);
    if (ready && (byItself || !hold?.())) { asked = true; play(); }
    if (byItself ? video.readyState >= 3 && !stuck : ready) return;
    if (silent(now) && video.networkState === video.NETWORK_LOADING) {
      if (which) inVain(way);
      // If its server is there, it is this request that is lost; if the connection has been given up, the other one may do.
      if (anew || (now - heardAt() > UNANSWERED && !givenUp())) move(); else { anew = true; driven = undefined; load(); }
      return;
    }
    const speed = Math.max(rate(), rate(700)) * CAUTION, { wait } = outlook(speed);
    if (wait < TOO_LONG) return;
    // Driven here by the other one, but too slow here, it takes another look at the two.
    const lighter = paths.slice(paths.indexOf(film.path) + 1).filter((path) => path !== film.path), known = driven === undefined ? quicker() : moves > 2 ? driven : quicker(openedAt), judged = (ms: number) => now - openedAt > ms && now - samples[0][0] > ms / 2;
    if (known === undefined) {
      if (judged(DOUBT)) void weigh(film, which);
    } else if (known !== which) {
      driven = undefined;
      chosen = false;
      if (place < 0.1) film = filmAt(firstFilm(paths)); // what the browser said of the line was said of the other server
      most = 0;
      load();
    } else if (lighter.length && grewAt > openedAt && now - grewAt < DOUBT && judged(pace(which) && !inTurn() ? DOUBT : JUDGE) && !inTurn(openedAt)) { // slow, not silent
      const next = fitting(lighter, speed);
      if (waitFor(next, speed) >= wait) return; // most of what this one needs is here
      remember(plain(film), false); // it would be here
      film = next;
      most = 0;
      lineIsSlow();
      load();
    }
  };
  /** It has run dry: one rest. */
  const takeRest = () => {
    if (closed || moving || !open || !wanted() || video.paused || timer) return;
    heldAt = performance.now();
    samples = []; // the line as it is now
    if (!byItself) { asked = false; video.pause(); }
    look();
  };
  /** It says that it has run dry; a moment later it may be going again. */
  const dry = () => {
    if (!grace && !timer) grace = window.setTimeout(() => { grace = 0; if (video.readyState < 3) takeRest(); }, 300);
  };
  // Not every browser says so (Firefox): the picture just stays where it is.
  const pulse = window.setInterval(() => {
    awake();
    const now = performance.now();
    if (near()) begin(); else { part(); early(); }
    if (grewAt > openedAt) {
      if (video.networkState !== video.NETWORK_LOADING) grewAt = now; // it asks for nothing: that is no silence
      else if (open && !moving) {
        measure();
        const before = short;
        short = got < Math.min(needed(film, place + NO_HURRY), goal * 0.999);
        if (short || before) note(which, began);
      }
    }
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
        const there = ok && headers.get("content-type")?.startsWith("video/");
        if ((there || replaceable) && ++unread > 2 && !closed && !video.readyState) broken();
      }).catch(() => {});
    }
    move();
  };

  /** Bytes have come, though what there is of the film may not show it yet. */
  const grew = () => { grewAt = performance.now(); look(); };

  const events = { waiting: dry, stalled: dry, pause: look, error: failed, progress: grew, suspend: look, loadeddata: look, canplay: look, canplaythrough: look };
  for (const [name, listener] of Object.entries(events)) video.addEventListener(name, listener);

  const close = () => {
    closed = true;
    line.delete(me);
    halt();
    window.clearInterval(pulse);
    window.removeEventListener("pagehide", leaving);
    for (const [name, listener] of Object.entries(events)) video.removeEventListener(name, listener);
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
  const leaving = ({ persisted }: PageTransitionEvent) => { if (!persisted) close(); };
  if (orphans) window.addEventListener("pagehide", leaving);

  return {
    /** Arrives, plays, waits or rests, whichever is right: to be called when `near` or `wanted` may have changed. */
    sync() {
      if (closed) return;
      if (!wanted()) { rest(); if (near()) setOff(); else part(); return; }
      if (moving) return;
      if (!timer) heldAt = grewAt = performance.now(); // it was resting or running: whatever it waits for begins now
      if (open) look(); else setOff();
    },
    /** Whether it is the film that is waiting, not the browser that does not play it. With seconds of film ahead of a
     * picture that stands still, it is the browser. */
    waiting: () => moving || !asked || (video.networkState === video.NETWORK_LOADING
      && (video.readyState < 4 || (stuck && video.currentTime > 0.1 && got < Math.min(needed(film, place + 2), goal * 0.999)))),
    /** Whether it needs the line to itself. */
    hungry: () => wanted() && needy(),
    /** What has come of it so far, in bytes, and how long ago the last of it came, in ms. */
    arrived: (): [bytes: number, ago: number] => [got, performance.now() - grewAt],
    close,
  };
}
