// Films that play through. A browser starts a film as soon as it holds a moment of it and stammers whenever the
// line is slower than the film for a while; it reckons with an even film, and these need a third of their bytes in
// the first few seconds. So a film waits, its picture showing, until what is here and what is still arriving will
// carry it to its end, and when it runs dry after all it rests once instead of stammering. A server that fails, falls
// silent or is much the slower one is exchanged for the other, and a line too slow for it gets a lighter version, at once if
// that has shown before; either way the film goes on from where it was. What the visitor is looking at gets the line: of several
// films the nearest comes first, those of one row share it, and one that is left behind stops arriving while something else is
// short of it. While nothing is, films that the visitor may come to arrive ahead of that, one after the other. In Chromium the films of
// a row set off together: the beginning of each comes first, then the rest. Used by the cover (cover/start.ts) and the project films
// (TransparentVideo.tsx).
import { films as listed } from "virtual:site-media";
import { aside, better, brought, calledOff, count, draining, goRound, heardFrom, here, inVain, note, pace, pause, quicker, sendsAtOnce, there, WAITS, weigh, type Server, type Wanted } from "./delivery";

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
const ANSWERS = 0.5; // seconds between asking for the rest of a film and its first byte
const GOOD = 2_500_000; // bytes a second of a line of which nothing is known yet
const USUAL = 1_400_000; // the same, for a film by itself
const FIRST = 400_000; // bytes of such a film that are asked for at first, unless the line is a quick one
const QUICK = 4_000_000; // of a line on which it does not matter what is asked for in vain
const SLOW = 1_500_000; // and of one that the cover's film as it is would keep busy for ten seconds
const LOST = 1000; // ms in which nothing has come of a row any more
const SOON = 1.5; // seconds of waiting that call for a lighter version of a film by itself: its picture shows, and nobody is ahead of it
const AHEAD = 6_000_000; // bytes that Chromium lets a server send ahead of what has been read, for each file; the others, all of it
const STONES = 2; // each but the first costs the way to the server and back
const BLOCK = 1024; // bytes: Chromium's cache joins the pieces of a file where they end on whole ones of these
const TOO_MUCH = 1.5; // seconds for which what has been called off may keep the others waiting
const APART = 60; // ms between two of a row that ask for the rest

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
  /** Whether it is arriving, and whether ahead of the visitor. */
  arriving?: () => boolean;
  early?: () => boolean;
  /** Whether it is needed and has not begun to play; whether it is still to come, needed or not. */
  waits?: () => boolean;
  due?: () => boolean;
  /** What is still to come from this server of a film that plays, in bytes. */
  left?: (server: Server) => number;
  /** Others of its row have begun to come ahead of the visitor, or take the other connection: it does so with them. (Not if its player has
   * asked for it: a proxy may have taken in megabytes of that by now, and hands them on even if they are called off.) */
  join?: () => void;
  /** Something nearer begins: it makes way, if it has been left behind. */
  part?: () => void;
};
/** Whether this visit has found its line too slow for a film as it is, and who may need the line. Kept on the window: the
 * cover's script and the program each have a copy of this file. */
const visit = window as Window & { rgSlowLine?: boolean; rgLine?: Set<Need>; rgShown?: [at: number, speed: number][] };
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

// ---------- The films of a row set off together ----------
// Over one connection the second server sends one film after the other, each to its end (over HTTP/2, which is what most proxies
// speak): the last of a row would stand still until the others are here whole. So only the beginning of each is fetched at first, as
// much of it as will carry it until the rest has its turn. Then they all start and ask for that rest, one after the other. It is the
// program that fetches the beginnings: Chromium goes on from what a fetch has left in its cache (the others do not).
type Opening = {
  /** As it is, the lightest, and the one it is by now. */
  versions: Film[]; film: Film;
  /** Whether the visitor is there, or nearly. */
  near: boolean;
  /** The bytes of it that are here, those that are on their way, and those that it takes to set off. */
  here: number; coming: number; until: number;
  /** Fetches on, up to there, but no more than `most` bytes at a time: before what the players have asked for, or behind that. And lays the
   * stones, if there is a `gap`. */
  on: (before: boolean, most: number, gap: number) => void;
  /** The pace at which the last of it came, as the browser saw it, however busy the page was. */
  pace: () => number;
  /** It is this version from now on; the same one: it is asked for once more. */
  become: (film: Film) => void;
  /** Its player will ask for that many bytes at a time, or as few as so many stones allow. */
  lay: (gap: number) => void;
  /** Sets off, with enough of it to play through or without. */
  go: (enough: boolean, since?: number) => void;
};
let goesOn = keepsWhatCame && !byItself; // as far as is known

/** The bytes that must be here for a film to play through if nothing comes for `delay` seconds, and `speed` a second from then on. */
function opening(film: Film, speed: number, delay: number) {
  let bytes = 0;
  for (let second = 0; second < film.length; second += 0.25) bytes = Math.max(bytes, needed(film, second + LEAD) - speed * Math.max(0, second - delay));
  return bytes;
}
const orders = (list: number[]): number[][] => (list.length < 2 || list.length > 4 ? [list]
  : list.flatMap((one) => orders(list.filter((other) => other !== one)).map((rest) => [one, ...rest])));
/** How much of each it takes for all of them to set off, and in which order they had best ask for the rest: it comes in that order, behind
 * so many bytes of others, or at once in so many parts, if this is a server that does so. */
function plan(films: Film[], speed: number, behind: number, atOnce: number) {
  let best = { order: films.map((_, i) => i), parts: [] as number[], sum: Infinity };
  for (const order of atOnce ? [best.order] : orders(best.order)) {
    const parts: number[] = [];
    let queue = behind, sum = 0;
    for (const i of order) {
      parts[i] = atOnce ? opening(films[i], speed / atOnce, ANSWERS) : opening(films[i], speed, queue / speed + ANSWERS);
      queue += films[i].bytes - parts[i];
      sum += parts[i];
    }
    if (sum < best.sum) best = { order, parts, sum };
  }
  return best;
}
/** The pace at which films have come from this server within the last minute, in bytes a second; 0: none have, or not for long enough. */
const shown = (server: Server) => { const [at, speed] = visit.rgShown?.[server] ?? [-Infinity, 0]; return performance.now() - at < 60_000 ? speed : 0; };
/** Looks after those that come from this server, ten times a second. */
function rowFrom(server: Server) {
  const films = new Set<Opening>();
  let timer = 0, since = 0; // when the first of them came
  let marks: [at: number, bytes: number][] = [], flowing = 0, speed = 0, best = 0; // how the line has been at work, since when, and its pace
  let settled = false; // which version suits it
  let seen = 0, sum = 0, grewAt = 0; // what there was of all of them a moment ago, what there is, and since when
  let wait = 0, paced = 0; // seconds until they set off, and the pace as far as there is anything to go by
  const tend = () => {
    const all = Array.from(films), now = performance.now(), here = all.reduce((total, one) => total + one.here, 0);
    if (!all.length) { window.clearInterval(timer); timer = flowing = speed = best = paced = wait = sum = 0; marks = []; settled = false; return; }
    const bytes = brought(server), alone = all.length < 2;
    if (!flowing && marks.length && here > seen) flowing = marks[0][0]; // what comes of other things before that says nothing: it is not their turn yet
    seen = here;
    if (!flowing) marks = [];
    marks.push([now, bytes]);
    while (marks.length > 1 && now - marks[1][0] >= 1000) marks.shift();
    const over = (ms: number) => { // bytes a second in the last so many ms
      const old = marks.filter(([at]) => now - at >= ms), [at, had] = old[old.length - 1] ?? marks[0];
      return ((bytes - had) / (now - at || 1)) * 1000;
    };
    // A distant server takes a while to get going: until the pace no longer rises, it says nothing against the line.
    const [drains, drain] = draining(server), known = pace(server) || drains || shown(server), rising = now - flowing < 2000 && over(400) > 1.3 * over(1000);
    const told = alone ? all[0].pace() : 0; // a page that is starting is busy, and sees late what has come
    if (now - (flowing || now) < 700 || drains) speed = known;
    else if (bytes > marks[0][1]) {
      // Between two pieces there is a pause; that is not the line.
      best = Math.max(best * 0.75 ** ((now - (marks[marks.length - 2]?.[0] ?? now)) / 1000), over(1000));
      speed = Math.max(best, over(400), told, rising ? known : 0);
      if (!rising) (visit.rgShown ??= [])[server] = [now, speed];
    }
    // A film by itself shows it with its first piece. (Should the line have been getting going then, it was quicker at the end of it.)
    const judged = speed || (alone && flowing && !all[0].coming ? Math.max(told, over(200)) : 0);
    // That is the beginning of its light version, which will do if the line is a slow one. Should the browser have it already, it tells nothing.
    if (alone && !judged && !settled && !flowing && !all[0].here && !all[0].coming) {
      const [one] = all, [whole, light] = one.versions;
      if (one.film === whole) { one.become(light); if (one.here) one.become(whole); }
    }
    const counted = (judged || GOOD) * CAUTION, coming = Array.from(line).map((one) => one.left?.(server) ?? 0).filter(Boolean);
    const behind = coming.reduce((total, left) => total + left, 0), atOnce = sendsAtOnce(server) ? all.length + coming.length : 0;
    const reckon = (versions: Film[]) => {
      const { order, parts } = plan(versions, counted, behind, atOnce);
      // Of another version there is nothing yet, and what has been asked for of this one comes before it, wanted or not.
      const short = parts.reduce((total, part, i) => total + (versions[i] === all[i].film ? Math.max(0, part - all[i].here) : all[i].coming + part), 0);
      return { versions, order, parts, wait: (atOnce ? (short * atOnce) / all.length : behind + short) / counted };
    };
    let next = reckon(all.map(({ film }) => film));
    // Which version it is to be: the better one if they soon set off with it, as soon as the pace is known; after that only the lighter one.
    if (judged && !rising) {
      const [whole, light] = [0, 1].map((which) => reckon(all.map(({ versions }) => versions[which])));
      const asIs = settled || (!alone && all.some(({ here }) => here)) ? next : whole;
      next = (asIs.wait + (judged < GOOD ? drain : 0) > (alone ? SOON : TOO_LONG) && light.wait < asIs.wait - 0.5) || (alone && judged < SLOW && light.wait < asIs.wait + 0.5) ? light : asIs;
      if (next === light && flowing) lineIsSlow();
      all.forEach((one, i) => { if (one.film !== next.versions[i]) one.become(next.versions[i]); });
      settled = true;
    }
    wait = judged && !rising ? next.wait : !flowing && !drains && now - since > DOUBT ? Infinity : 0;
    all.forEach((one, i) => { one.until = 0.98 * next.parts[i]; });
    if (here !== sum || !grewAt) { sum = here; grewAt = now; }
    // Long enough. (But while nothing comes at all, the players would only ask in vain, and for megabytes.)
    const late = all.filter((one) => one.here < one.until), tired = !drains && now - (flowing || since) > PATIENCE && now - grewAt < LOST;
    paced = judged || (alone ? USUAL : flowing && over(1000));
    // How much its player may ask for at a time: a film by itself, the cover's above all, is soon left again.
    const gap = paced && !rising && !atOnce && paced < (alone ? QUICK : GOOD) ? Math.max(500_000, (alone ? 0.7 : 1.5) * paced) : 0;
    // The beginning of this one is here, while others are still coming.
    if (settled && gap) all.forEach((one) => { if (!one.coming && !late.includes(one)) one.lay(gap); });
    if ((late.length || all.some(({ coming }) => coming)) && !tired) { // what has been asked for comes before anything else, wanted or not
      late.forEach((one) => {
        // What is still to come of a film that plays comes first. And little is asked for at a time: it may be of the wrong version, or on a
        // connection that is about to be given up.
        one.on(!behind && one.near, alone && !one.here && paced < QUICK ? FIRST : Math.max(600_000, paced) / (alone ? 1 : Math.max(2, late.length)), settled ? gap : 0);
      });
      if (late.length === all.length || now - grewAt < LOST) return;
      late.forEach((one) => one.become(one.film)); // its request is lost, and the others have waited long enough
    }
    // In this order, and not in the same moment: the server sends first what it has at hand first.
    next.order.map((i) => all[i]).filter((one) => tired || !late.includes(one)).forEach((one, n) => {
      films.delete(one);
      if (gap && !one.coming) one.lay(gap);
      window.setTimeout(() => one.go(!late.includes(one)), APART * n);
    });
    if (!films.size) tend();
  };
  return {
    films, tend,
    wait: () => wait,
    pace: () => paced,
    join(one: Opening) {
      if (!films.size) since = performance.now();
      films.add(one);
      grewAt = 0;
      if (!timer) { timer = window.setInterval(tend, 100); window.setTimeout(tend); }
    },
  };
}
const rows = [rowFrom(0), rowFrom(1)];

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
  let beginning = false, stop: AbortController | undefined; // its beginning is being fetched (row), and the request for that
  let opened = 0, due = 0; // bytes: what there is of it, and what there will be when that has come
  let sure = false; // it was enough for it to play through
  let laid: number[] = []; // where its player stops asking, and asks anew (lay)
  let stones: AbortController | undefined, paved = false; // the requests that see to that, and whether they have been made
  let misses = 0; // requests for it that have failed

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
    let have = Math.max(base, opened);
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
      if (sure) goesOn = sure = false;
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
    if (sure) return true;
    const { wait, lasts } = outlook(rate() * CAUTION), waited = now - heldAt;
    return !wait || (waited > PATIENCE && lasts > PART) || waited > 3 * PATIENCE;
  };

  /** Whether it has been asked for, and has not come yet. */
  const loading = () => (beginning ? Boolean(stop) : video.networkState === video.NETWORK_LOADING);
  const starts = () => !closed && !moving && place < 0.1 && video.paused;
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
    arriving: () => open && !moving && loading() && performance.now() - grewAt < DOUBT,
    waits: () => starts() && near() && needy(),
    due: () => !open && starts(),
    early: () => open && !near() && !beginning && video.networkState !== video.NETWORK_IDLE && performance.now() - grewAt < SILENT,
    left: (server) => (open && !moving && !beginning && which === server && !givenUp() && loading() ? Math.max(0, film.bytes - got) : 0),
    join() {
      if (starts() && (beginning ? givenUp() : !open && !near() && ahead?.() && !rivals())) load();
    },
    part: () => { if (!near()) part(); },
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
  /** Bytes a second to count on from this server, as far as its pace has shown (`since` then): the films beside it that need the line
   * get as much of it, and so do those that play already and are still arriving. */
  const share = (server: Server, since?: number) => (pace(server, since) * CAUTION)
    / (1 + Array.from(line).filter((one) => one !== me && one.away() < away() + NEARER && (one.arriving?.() || (one.count && one.needy()))).length);
  /** Whether others are about to set off beside it. */
  const inRow = () => rows[which].films.size > 0 || Array.from(line).some((one) => one !== me && Math.abs(one.away() - away()) < NEARER && one.waits?.());
  /** Whether its line may be a slow one, on which one file comes after the other: then what suits it is to be found out before all of it is
   * asked for. */
  const unsure = () => pace(which) < GOOD && !sendsAtOnce(which);
  /** Whether that connection has been given up for the other one. */
  const givenUp = () => which > 0 && way !== aside();
  /** Whether that would do for it to play through soon, whatever has come of itself: it has only just been asked for, or waits for its turn. */
  const inTurn = (since?: number) => { const speed = share(which, since); return speed > 0 && outlook(speed).wait < TOO_LONG; };
  /** Whether anything else needs the line; anything nearer to the visitor than `than`, if that is given. */
  const rivals = (than = Infinity) => Array.from(line).some((one) => one !== me && (than === Infinity || one.away() < than) && one.needy());
  const later = () => rivals(away() - NEARER);
  /** Whether the line is a slow one, this film of no use before the visitor comes back to it (the cover's), and another still to be asked for. */
  const awaited = () => !ahead && laid.length > 0 && Array.from(line).some((one) => one !== me && one.due?.());

  const halt = () => { window.clearInterval(timer); window.clearTimeout(grace); timer = grace = 0; };
  /** Its source is about to be taken away. What the server has sent of it by then comes all the same. */
  const callOff = () => {
    if (open && !beginning && loading() && video.hasAttribute("src")) {
      const speed = Math.max(rate(), rate(700)), stone = laid.find((at) => at > got + 0.3 * speed); // so close to one, it has asked for what lies behind that
      if (calledOff(which, Math.min(film.bytes - got, stone ? stone - got : byShare ? AHEAD : Infinity), speed) > TOO_MUCH) goRound(which, way);
    }
    laid = [];
  };
  /** All that is counted from the moment at which it is asked for. */
  const start = () => {
    openedAt = grewAt = performance.now();
    got = base = place > 0.1 ? needed(film, place) : 0;
    address = addressOf(film);
    kept = heldOf(film);
    counted = Math.max(base, kept);
    began = opened = 0;
    paved = false;
    samples = [[openedAt, counted]];
  };
  const ask = () => {
    video.crossOrigin = which && way ? "use-credentials" : "anonymous";
    if (!byItself) video.removeAttribute("autoplay");
    video.preload = "auto";
    video.src = plain(film);
    if (place > 0.1) video.currentTime = place; // before there is anything: it starts from there
  };
  const load = () => {
    if (open) measure(); // before the source is another one
    callOff();
    halfway();
    const choose = !chosen && place < 0.1, server = driven ?? better(), speed = choose ? share(server) : 0;
    leave?.();
    if (near()) line.forEach((one) => { if (one !== me && one.away() > away() + NEARER) one.part?.(); });
    open = chosen = true;
    asked = told = short = sure = false;
    which = server;
    way = aside();
    if (choose) {
      const itself = filmAt(paths[0]), best = speed ? fitting(paths, speed) : heldOf(itself) === itself.bytes ? itself : film;
      if (best.path !== film.path) most = 0;
      film = best;
    }
    from = place;
    start();
    heldAt ||= openedAt;
    if (goesOn && place < 0.1 && kept < film.bytes && (!near() || inRow() || unsure())) {
      if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
      beginning = true;
      got = opened = kept;
      rows[which].join(mine);
      line.forEach((one) => { if (one !== me && one.away() < away() + NEARER) one.join?.(); });
    } else ask();
    look();
  };
  const cut = () => {
    if (stop) calledOff(which, due - opened, rows[which].pace());
    stop?.abort();
    stones?.abort();
    stop = stones = undefined;
  };
  /** Its beginning is no longer fetched. */
  const halfway = () => { rows.forEach(({ films }) => films.delete(mine)); cut(); beginning = false; };
  const itself = filmAt(paths[0]), lightest = filmAt(paths[paths.length - 1]);
  const mine: Opening = {
    versions: [itself, lightest],
    get film() { return film.path === itself.path ? itself : film.path === lightest.path ? lightest : film; },
    get near() { return near(); },
    get here() { return opened; },
    get coming() { return stop ? Math.max(1, due - opened) : 0; },
    until: 0,
    on(before, most, gap) {
      if (stop || opened >= mine.until) return;
      const own = stop = new AbortController(), url = plain(film);
      // A little more than it takes: the pace of the line is never quite the same.
      due = Math.min(film.bytes, Math.ceil(Math.min(Math.max(mine.until * 1.06, opened + 100_000), opened + most) / BLOCK) * BLOCK);
      void fetch(url, {
        headers: { Range: `bytes=${opened}-${due - 1}` }, credentials: which && way ? "include" : "same-origin", priority: before ? "auto" : "low", signal: own.signal,
      }).then(async ({ status, body }) => {
        const reader = status === 206 ? body?.getReader() : undefined;
        if (!reader) { misses = 2; throw new Error(`${url}: ${status}`); }
        for (let part = await reader.read(); !part.done; part = await reader.read()) {
          if (stop !== own) return;
          opened += part.value.byteLength;
          measure();
        }
        if (stop === own) { stop = undefined; rows[which].tend(); }
      }).catch(() => {
        if (stop !== own) return;
        if (++misses < 2) mine.become(mine.film); else { halfway(); start(); ask(); } // the browser may do better
      });
      if (gap && opened) mine.lay(gap);
    },
    pace() {
      const now = performance.now(), all = mine.versions.flatMap((one) => performance.getEntriesByName(new URL(plain(one), document.baseURI).href) as PerformanceResourceTiming[]);
      const last = all.filter((one) => one.encodedBodySize > 100 * BLOCK && now - one.responseEnd < 4000).sort((a, b) => a.responseEnd - b.responseEnd).pop(); // no stone, and nothing old
      return last?.responseStart ? (last.encodedBodySize / (last.responseEnd - last.responseStart || 1)) * 1000 : 0;
    },
    become(version) {
      cut();
      film = version;
      most = 0;
      laid = [];
      start();
      got = opened = kept;
    },
    // Chromium asks for a film from where it is to its end; but what it has in its cache it does not ask for. So a kilobyte here and there is
    // put into it: from one such stone to the next is as far as a request goes, and that is all that comes in vain should it be called off.
    // The cache takes them one after the other: if they are asked for in the same moment as a piece, or while none is coming. But never with the
    // very first one: that would be lost.
    lay(gap) {
      if (paved) return;
      paved = true;
      const own = stones = new AbortController(), asked: Promise<void>[] = [];
      const rest = film.bytes - mine.until, parts = Math.min(STONES + 1, Math.round(rest / gap));
      for (let part = 1; part < parts; part++) {
        const from = Math.ceil((mine.until + (rest * part) / parts) / BLOCK) * BLOCK;
        asked.push(fetch(plain(film), { headers: { Range: `bytes=${from}-${from + BLOCK - 1}` }, credentials: which && way ? "include" : "same-origin", signal: own.signal })
          .then((stone) => (stone.status === 206 ? stone.arrayBuffer() : Promise.reject(own.abort()))).then(() => { if (stones === own) { laid.push(from); count(BLOCK, which, way); } }).catch(() => {}));
      }
      void Promise.all(asked).then(() => { if (stones === own) stones = undefined; });
    },
    go(enough, since = performance.now()) {
      if (!beginning || rows.some(({ films }) => films.has(mine))) return; // or it has begun once more
      if (givenUp()) { load(); return; }
      // Its player would overtake the stones that are still to come, and go past the cache as long as that is busy with a request called off just now.
      if (stop || stones) {
        // They come one after the other, and behind other files of this server; without them it would ask for megabytes.
        const now = performance.now(), patient = !stop && now - Math.max(since, heardAt()) < LOST && now - since < 3000;
        if (!patient) cut();
        window.setTimeout(() => mine.go(enough, since), patient ? 20 : 120);
        return;
      }
      halfway();
      start();
      sure = enough;
      ask();
      look();
    },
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
    callOff();
    halfway();
    open = asked = chosen = false;
    video.removeAttribute("src");
    video.load();
  };
  /** Left behind, it leaves the line to what the visitor is looking at, unless most of it is here and would have to come again. */
  const part = () => {
    if (closed || moving || !open || !(beginning || loading()) || !(rivals() || awaited())) return;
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
      if (ahead && loading() && performance.now() - Math.max(grewAt, heardAt()) > 2 * SILENT) {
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
    halt();
    callOff();
    halfway();
    moving = true;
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
    const { origin } = new URL(plain(film), document.baseURI);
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
    const ready = !beginning && enough(now);
    if (ready && (byItself || !hold?.())) { asked = true; play(); }
    if (byItself ? video.readyState >= 3 && !stuck : ready) return;
    if (silent(now) && loading()) {
      if (which) inVain(way);
      // If its server is there, it is this request that is lost; if the connection has been given up, the other one may do.
      if (anew || (now - heardAt() > UNANSWERED && !givenUp())) move(); else { anew = true; driven = undefined; load(); }
      return;
    }
    const speed = Math.max(rate(), rate(700)) * CAUTION, wait = beginning ? rows[which].wait() : outlook(speed).wait;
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
    } else if (!beginning && lighter.length && grewAt > openedAt && now - grewAt < DOUBT && judged(pace(which) && !inTurn() ? DOUBT : JUDGE) && !inTurn(openedAt)) { // slow, not silent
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
    sure = false;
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
      if (!loading()) grewAt = now; // it asks for nothing: that is no silence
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
    halfway();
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
