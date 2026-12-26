// Films that play through. A browser starts a film as soon as it holds a moment of it and stammers whenever the
// line is slower than the film for a while; it reckons with an even film, and these need a third of their bytes in
// the first few seconds. So a film waits, its picture showing, until what is here and what is still arriving will
// carry it to its end, and when it runs dry after all it rests once instead of stammering. A server that fails, falls
// silent or is much the slower one is exchanged for the other, and a line too slow for it gets a lighter version, at once if
// that has shown before; either way the film goes on from where it was. What the visitor is looking at gets the line: of several
// films the nearest comes first, those of one row share it, and one that is left behind stops arriving while something else is
// short of it. While nothing is, films that the visitor may come to arrive ahead of that, one after the other. In Chromium the films of
// a row set off together: the beginning of each comes first, then the rest. Those beginnings come while the visitor is still on the cover, as
// soon as that has its own: on the browser's other connection, for what the cover's player has asked for fills the first one. Used by the
// cover (cover/start.ts) and the project films (TransparentVideo.tsx).
import { films as listed } from "virtual:site-media";
import { aside, better, brought, busyWith, calledOff, compared, count, door, draining, goRound, heardFrom, here, inVain, lately, note, pace, pause, proves, quicker, sendsAtOnce, show, shown, SOON_GONE, there, WAITS, weigh, type Server, type Wanted } from "./delivery";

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
const FAIR = 3_200_000; // that a second look (looksFirst) has to show of such a line: on one of 2 MB a second it still says 2.8
const USUAL = 1_400_000; // the same, for a film by itself
const FIRST = 400_000; // bytes of such a film that are asked for at first, unless the line is a quick one
const QUICK = 4_000_000; // of a line on which it does not matter what is asked for in vain
const SLOW = 1_500_000; // and of one that the cover's film as it is would keep busy for ten seconds
const LOST = 1000; // ms in which nothing has come of a row any more
const SOON = 1.5; // seconds of waiting that call for a lighter version of a film by itself: its picture shows, and nobody is ahead of it
const TOGETHER = 2; // and of the films of a row, unless the line is a quick one: at their size a lighter version looks nearly the same
const AHEAD = 6_000_000; // bytes that Chromium lets a server send ahead of what has been read, for each file; the others, all of it
const STONES = 2; // each but the first costs the way to the server and back
const BLOCK = 1024; // bytes: Chromium's cache joins the pieces of a file where they end on whole ones of these
const TOO_MUCH = 1.5; // seconds for which what has been called off may keep the others waiting
const APART = 60; // ms between two of a row that ask for the rest
const ANEW = 1000; // ms within which a row that has gone is the same one when it comes again
const TURNS = 0.7; // seconds from the visitor's setting out to the page's having turned
const A_LOT = 1_500_000; // bytes that no line brings in one rush, unless it is a quick one
const AT_FIRST = 1_200_000; // bytes of a whole row that are asked for before anything has come, if the line has not shown its pace just now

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
  /** Whether its page is about to go: what is still to come of it does not count. */
  leaves?: () => boolean;
  /** Whether it is needed and has not begun to play; whether it is still to come, needed or not. */
  waits?: () => boolean;
  due?: () => boolean;
  /** What is still to come from this server of a film that plays, in bytes; and whether its player will ask for more, though it may rest for now. */
  left?: (server: Server) => number;
  /** The same, should it be left now: only as far as its player has asked. On the connection that is asked by now (`same`), or on another one. */
  owes?: (server: Server, same: boolean) => number;
  fills?: (server: Server) => boolean;
  /** Others of its row have begun to come ahead of the visitor, or take the other connection: it does so with them. (Not if its player has
   * asked for it: a proxy may have taken in megabytes of that by now, and hands them on even if they are called off.) */
  join?: () => void;
  /** Something nearer begins: it makes way, if it has been left behind. */
  part?: () => void;
};
/** Whether this visit has found its line too slow for a film as it is, and who may need the line. Kept on the window: the
 * cover's script and the program each have a copy of this file. */
const visit = window as Window & { rgSlowLine?: boolean; /** The server whose line has shown to do for the films as they are (looksFirst). */ rgGood?: Server; rgLine?: Set<Need>; /** Whether it is a long way to the server (index.html). */ rgFar?: boolean;
  /** The first piece of the cover's film, asked for by the page itself (index.html). */ rgLook?: { address: string; bytes: number; answer: Promise<Response>; stop: AbortController } };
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
const savesData = () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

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
  /** Whether it will be near in a moment: its beginning is fetched, but its player gets nothing yet. */
  soon?: () => boolean;
  /** How much of it may arrive although it is not near, as long as nothing else needs the line: all (2), as much as it takes to set off (1). */
  ahead?: () => number;
  /** Whether the visitor is about to leave it: nothing more is asked for that would only come in vain. */
  leaving?: () => boolean;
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

/** How much of each file has come, by its address: from which second of the film on, and up to which byte. Chromium has that much
 * at once when it is asked for the file again, on whichever of its connections, and that says nothing of the line. */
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
/** Those of them that have shown to be there on this visit: a browser clears its cache without a word. Three cards whose films were gone asked the second server for
 * all of them at once; it sent 25 KB a second by then, and they moved after 6 to 8 seconds, not after one (12-27). */
const seenHere = new Set<string>();
function remember(address: string, is: boolean) {
  if (is) seenHere.add(address); else seenHere.delete(address);
  const known = whole();
  if (!keepsWhatCame || known.includes(address) === is) return;
  try { localStorage.setItem(KEPT, JSON.stringify([...known.filter((one) => one !== address), ...(is ? [address] : [])].slice(-20))); } catch { /* no memory */ }
}

/** Where the cover's film as it is has last played from, on this visit or an earlier one, and what had come of it: that much is there at once. And the same of
 * its light version. */
const LAST = "rg-cover", LIGHT = "rg-cover-light";
const [lastTime, lastLight] = [LAST, LIGHT].map((key) => {
  try {
    const [address, bytes] = (localStorage.getItem(key) ?? "").split(" ");
    if (!keepsWhatCame || !(Number(bytes) > 0)) return "";
    came.set(address, [0, Number(bytes)]);
    return address;
  } catch { return ""; }
});
/** All that earlier visits have left. It is there in a moment, and says nothing of the line: neither that it is a quick one nor, as nothing else comes meanwhile, that
 * it is a slow one. (Three megabytes of the cover's light film out of the cache made 2 MB a second of a line of 300 KB. The page then chose this site, for films that
 * the second server would have sent ten times as fast: on a third visit they took nine seconds, 12-25.) */
const former = new Set([lastTime, lastLight, ...whole()]);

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
  /** Whether its stones would keep it waiting for longer than they are worth. */
  bare: boolean;
  /** The bytes of it that are here, those that are on their way, and those that it takes to set off. */
  here: number; coming: number; until: number;
  /** Fetches on, up to there, but no more than `most` bytes at a time: before what the players have asked for, or behind that. And lays the
   * stones, if there is a `gap`. */
  on: (before: boolean, most: number, gap: number) => void;
  /** The pace at which the last of it came, as the browser saw it, however busy the page was; and the same with the way there and back counted in: the
   * line is no slower than that, even if it all came in one rush. */
  pace: () => number; least: () => number;
  /** What has come of it is the beginning of the light version, and that was in the browser's cache. */
  old: boolean;
  /** It is this version from now on; the same one: it is asked for once more. */
  become: (film: Film) => void;
  /** Its player will ask for that many bytes at a time, or as few as so many stones allow. */
  lay: (gap: number) => void;
  /** Sets off, with enough of it to play through or without, after so many others of its row. */
  go: (enough: boolean, others: number, since?: number) => void;
};
let goesOn = keepsWhatCame && !byItself; // as far as is known
/** Firefox does not go on from what a fetch has left, and a film that its player has asked for comes to its end, wanted or not: twelve megabytes of the
 * cover's kept a line of 1 MB a second busy for as many seconds, and pictures and films alike waited behind them (12-24). So where the line may be a slow one,
 * the beginning of a light version is fetched there, too, only to see which version is the right one; then the player asks for that. */
const looksFirst = /Firefox\//.test(agent);

/** The bytes that must be here for a film to play through if nothing comes for `delay` seconds, and `speed` a second from then on. */
function opening(film: Film, speed: number, delay: number) {
  let bytes = 0;
  for (let second = 0; second < film.length; second += 0.25) bytes = Math.max(bytes, needed(film, second + LEAD) - speed * Math.max(0, second - delay));
  return bytes;
}
/** What the browser has to say of each time that a file has been asked for; and whether it had that already. */
const timesOf = (address: string) => performance.getEntriesByName(new URL(address, document.baseURI).href) as PerformanceResourceTiming[];
const wasHere = ({ transferSize, encodedBodySize }: PerformanceResourceTiming) => transferSize < encodedBodySize;
const searches = new Map<string, Promise<void>>();
/** Looks for a film that an earlier visit has left whole, once: a kilobyte from either end. What is there comes in a moment and without the line; else one of them is asked for in vain.
 * (Two at a time would be in each other's way: the second one goes past the cache.) */
const lookFor = (one: Film, address: string) => { if (!searches.has(address)) searches.set(address, search(one, address)); return searches.get(address); };
async function search({ bytes }: Film, address: string) {
  if (!whole().includes(address)) return;
  const stop = new AbortController(), timer = window.setTimeout(() => stop.abort(), 500);
  try {
    for (const from of [0, blocks(bytes - BLOCK)]) {
      const asked = performance.now();
      await (await fetch(address, { headers: { Range: `bytes=${from}-${from + BLOCK - 1}` }, cache: "force-cache", signal: stop.signal })).arrayBuffer();
      const [time] = timesOf(address).filter(({ startTime }) => startTime >= asked);
      if (!time) return;
      if (!wasHere(time)) return remember(address, false);
    }
    seenHere.add(address);
  } catch { /* nobody there */ } finally { window.clearTimeout(timer); }
}
/** So many bytes, as far as they fill whole blocks: a piece may have been cut off anywhere. */
const blocks = (bytes: number) => bytes - (bytes % BLOCK);
const orders = (list: number[]): number[][] => (list.length < 2 || list.length > 4 ? [list]
  : list.flatMap((one) => orders(list.filter((other) => other !== one)).map((rest) => [one, ...rest])));
/** What comes until so many bytes are here, while the browser's other connection has some to bring as well: that takes half of the line. */
const takes = (bytes: number, beside: number) => bytes + Math.min(bytes, beside);
/** How much of each it takes for all of them to set off, and in which order they had best ask for the rest: it comes in that order, behind
 * so many bytes of others and beside so many on the other connection, or at once in so many parts, if this is a server that does so. What is here
 * of them (`has`), or on its way, has been paid for: as the pace is seen better, another order would do with a little less altogether, but have to
 * begin with another film (3 of 6 visits at 650 KB a second fetched 350 to 740 KB more of the bus than it took). */
function plan(films: Film[], has: number[], speed: number, behind: number, beside: number, atOnce: number) {
  let best = { order: films.map((_, i) => i), parts: [] as number[], sum: Infinity };
  for (const order of atOnce ? [best.order] : orders(best.order)) {
    const parts: number[] = [];
    let queue = behind, sum = 0;
    for (const i of order) {
      parts[i] = atOnce ? opening(films[i], speed / atOnce, ANSWERS) : opening(films[i], queue < beside ? speed / 2 : speed, takes(queue, beside) / speed + ANSWERS);
      queue += films[i].bytes - parts[i];
      sum += Math.max(parts[i] - has[i], parts[i] / 1000);
    }
    if (sum < best.sum) best = { order, parts, sum };
  }
  return best;
}
let due = 0; // since when the visitor has been waiting for them, whichever server they come from
/** Looks after those that come from this server, ten times a second. */
function rowFrom(server: Server) {
  const films = new Set<Opening>();
  let timer = 0, since = 0, leftAt = 0; // when the first of them came, and when the last one went
  let marks: [at: number, bytes: number][] = [], flowing = 0, speed = 0, best = 0; // how the line has been at work, since when, and its pace
  let settled = false; // which version suits it
  let seen = 0, sum = 0, grewAt = 0; // what there was of all of them a moment ago, what there is, and since when
  let wait = 0, paced = 0; // seconds until they set off, and the pace as far as there is anything to go by
  let looks = 0; // bytes: up to where the first of them is looked at a second time
  const tend = () => {
    const all = Array.from(films), now = performance.now();
    // An earlier visit that was soon over has left that much without this one knowing. There in a moment, it made any line a quick one: a second visit asked for the
    // first 939 KB of the cover's film as it is, and with 560 KB a second its picture stood still for two seconds, with 300 for more than three (12-25).
    if (all.length === 1 && !settled && all[0].old) {
      const [one] = all;
      flowing = 0;
      marks = [];
      one.old = false;
      if (!visit.rgSlowLine && !savesData()) one.become(one.versions[0]); // whatever the browser says of the line: on one of 5 MB a second it said now and then that it was slow
    }
    const here = all.reduce((total, one) => total + one.here, 0);
    if (!all.length) { window.clearInterval(timer); timer = flowing = speed = best = paced = wait = sum = looks = 0; marks = []; leftAt = now; return; }
    const bytes = brought(server), alone = all.length < 2, single = alone || looksFirst; // its first piece is to show the pace
    if (all.some(({ near }) => near)) due ||= now;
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
    const told = single ? all[0].pace() : 0; // a page that is starting is busy, and sees late what has come
    const [drains, drain, first] = draining(server), known = Math.max(pace(server), drains, shown(server)), rising = now - flowing < 2000 && over(400) > 1.3 * over(1000);
    if (drains) best = Math.max(best, known); // and when that is over, the line is not a slow one all of a sudden
    if (now - (flowing || now) < 700 || drains) speed = known;
    else if (bytes > marks[0][1]) {
      // Between two pieces there is a pause; that is not the line.
      best = Math.max(best * 0.75 ** ((now - (marks[marks.length - 2]?.[0] ?? now)) / 1000), over(1000));
      speed = Math.max(best, over(400), told, rising ? known : 0);
      if (!rising) show(server, speed, true);
    }
    // A film by itself shows it with its first piece. (Should the line have been getting going then, it was quicker at the end of it. But a page that
    // was busy meanwhile sees all of it come within a moment: 20 MB a second, on a line of 2.)
    const said = speed || (single && flowing && !all[0].coming ? Math.max(told, told && now - marks[0][0] < 150 ? 0 : over(200)) : 0);
    const judged = single && all[0].here < FIRST ? Math.min(said, QUICK - 1) : said; // so little may have come in one rush: it does not make a quick line
    // That is the beginning of its light version, which will do if the line is a slow one. Should the browser have it already, it tells nothing.
    // (On a line that the browser calls a quick one, too. Two in three say 10 megabits, the most that Chromium ever says, and it may be the visitor's to somewhere
    // else: with 560 KB a second from here the cover's film as it is was looked at for .7 s and more before the light one was asked for. And where the line is as good as that,
    // the light look costs nothing that shows, 12-27.)
    if (single && !judged && !settled && !flowing && !all[0].here && !all[0].coming) {
      const [one] = all, [whole, light] = one.versions;
      if (one.film === whole) { one.become(light); if (one.here) one.become(whole); }
    }
    // What a player has asked for in Firefox comes to its end, so the film as it is takes more to go by there. The first piece may have come in
    // one rush (208 KB at 3.5 to 25 MB a second, on lines of 2 and 3): unless it shows a slow line, there is a second and larger one.
    const [head] = all, shows = looksFirst ? pace(server) : 0, open = looksFirst && !shows && !settled && judged > SLOW;
    if (open && !looks && head.here && !head.coming) looks = head.here + FIRST;
    const looking = open && (!head.here || head.coming > 0 || head.here < 0.95 * looks);
    if (judged && !speed && !looksFirst) show(server, judged);
    // A film that the visitor is leaving, or will have left by the time these are to play, brings only what its player has asked for.
    const counted = (judged || GOOD) * CAUTION, others = Array.from(line), nobody = !all.some(({ near }) => near), total = (list: number[]) => list.reduce((sum, one) => sum + one, 0);
    const staying = others.map((one) => (nobody || one.leaves?.() ? 0 : one.left?.(server) ?? 0)).filter(Boolean), behind = total(staying);
    const going = others.map((one) => (nobody || one.leaves?.() ? one.owes?.(server, true) ?? 0 : 0)).filter(Boolean), before = total(going);
    const beside = total(others.map((one) => one.owes?.(server, false) ?? 0)) + (first ? 0 : drain * drains), atOnce = sendsAtOnce(server) || looksFirst ? all.length + staying.length + going.length : 0;
    const reckon = (versions: Film[]) => {
      // Of another version there is nothing yet, and what has been asked for of this one comes before it, wanted or not.
      const lacks = (parts: number[]) => parts.reduce((total, part, i) => total + (versions[i] === all[i].film ? Math.max(0, part - all[i].here) : all[i].coming + part), 0);
      const has = versions.map((one, i) => (one === all[i].film ? all[i].here + all[i].coming : 0));
      let { order, parts } = plan(versions, has, counted, behind, beside, atOnce);
      if (beside) ({ order, parts } = plan(versions, has, counted, behind, Math.max(0, beside - lacks(parts)), atOnce)); // as much of that comes while these do
      const short = lacks(parts);
      return { versions, order, parts, wait: (atOnce ? (short * atOnce) / all.length : before + behind + takes(short, beside)) / counted + (first ? drain : 0) };
    };
    let next = reckon(all.map(({ film }) => film));
    // Which version it is to be: the better one if they soon set off with it, as soon as the pace is known; after that only the lighter one.
    if (judged && !rising && !looking) {
      const [whole, light] = [0, 1].map((which) => reckon(all.map(({ versions }) => versions[which])));
      const asIs = settled || (!single && all.some(({ here }) => here)) ? next : whole;
      const waited = alone || !due ? 0 : (now - due) / 1000;
      // (Of a line that has only shown its pace with a few small pieces, each may have come in one rush: 3.6 MB a second on one of 2.)
      const poor = looksFirst ? (shows ? shows < GOOD : judged < FAIR) : judged < (alone ? SLOW : pace(server) ? GOOD : QUICK), saves = asIs.wait - light.wait;
      const limit = alone ? SOON : judged < QUICK ? TOGETHER : TOO_LONG;
      next = (saves > 0.5 && waited + asIs.wait > limit) || (poor && saves > (single ? -0.5 : 0)) ? light : asIs;
      if (next === light && flowing && (single || judged < SLOW)) lineIsSlow();
      else if (looksFirst && next === whole) visit.rgGood = server;
      all.forEach((one, i) => { if (one.film !== next.versions[i]) one.become(next.versions[i]); });
      settled = true;
    }
    // Whatever the line was like before: nothing comes, or will not for a while.
    wait = !flowing && (drains ? first && drain > SOON_GONE : now - since > DOUBT) ? Infinity : judged && !rising ? next.wait : 0;
    all.forEach((one, i) => { one.until = !looksFirst || (!settled && !i && (alone || !grewAt || now - grewAt < LOST)) ? Math.max(0.98 * next.parts[i], 0.95 * looks) : 0; });
    if (here !== sum || !grewAt) { sum = here; grewAt = now; }
    // Long enough. (But while nothing comes at all, the players would only ask in vain, and for megabytes.)
    const late = all.filter((one) => one.here < (one.here ? 0.9 : 1) * one.until), tired = !drains && now - (flowing || since) > PATIENCE && now - grewAt < LOST;
    paced = judged || (alone ? USUAL : flowing && over(1000));
    // How much its player may ask for at a time: a film by itself, the cover's above all, is soon left again.
    const gap = paced && !(alone && all[0].bare) && (!rising || (alone && all[0].here > FIRST)) && !atOnce && (alone ? paced <= QUICK : paced < GOOD) ? Math.max(500_000, (alone ? 0.7 : 1.5) * paced) : 0;
    // The beginning of this one is here, while others are still coming.
    if (settled && gap) all.forEach((one) => { if (!one.coming && !late.includes(one)) one.lay(gap); });
    if ((late.length || all.some(({ coming }) => coming)) && !tired) { // what has been asked for comes before anything else, wanted or not
      late.forEach((one) => {
        // What is still to come of a film that plays comes first. And little is asked for at a time: it may be of the wrong version, or on a
        // connection that is about to be given up.
        // (By itself, on a line that may be a quick one: all at once. Each piece costs the way there and back.)
        const most = alone && !one.here && paced < QUICK ? (paced >= GOOD ? Infinity : FIRST)
          : Math.max(600_000, alone ? paced : flowing || lately(server) ? 1.5 * paced : Math.min(paced, AT_FIRST)) / (alone ? 1 : Math.max(2, late.length));
        one.on(!behind && !before && one.near, most, settled ? gap : 0);
      });
      if (late.length === all.length || now - grewAt < LOST || (drains && first)) return;
      late.forEach((one) => one.become(one.film)); // its request is lost, and the others have waited long enough
    }
    if (looksFirst && !settled) all.forEach((one) => { if (one.film !== one.versions[1]) one.become(one.versions[1]); }); // it has not shown at all
    // In this order, and not in the same moment: the server sends first what it has at hand first.
    next.order.map((i) => all[i]).filter((one) => tired || !late.includes(one)).forEach((one, n) => {
      films.delete(one);
      if (gap && !one.coming) one.lay(gap);
      window.setTimeout(() => one.go(!looksFirst && !late.includes(one), n), APART * n);
    });
    if (!films.size) tend();
  };
  return {
    films, tend,
    wait: () => wait,
    pace: () => paced,
    left: () => (films.size ? Infinity : leftAt),
    join(one: Opening) {
      const now = performance.now();
      if (!films.size) {
        since = now;
        if (now - leftAt > ANEW) settled = false; // or they begin once more, on another connection: which version suits this server is known
        if (rows.every((row) => now - row.left() > ANEW)) due = 0;
      }
      films.add(one);
      grewAt = 0;
      if (!timer) { timer = window.setInterval(tend, 100); window.setTimeout(tend); }
    },
  };
}
const rows = [rowFrom(0), rowFrom(1)];

/** `paths`: the film and lighter and lighter versions of it, for slow lines (the last may be the film itself). */
export function runFilm(video: HTMLVideoElement, paths: string[], { wanted, near, soon, ahead, away, leaving, hold, play, leave, broken, replaceable }: Options) {
  let film = filmAt(firstFilm(paths));
  let which = better(); // the server it comes from
  let driven: Server | undefined; // the one it has been driven to by the failures of the other
  let open = false, closed = false, moving = false, asked = false;
  let openedAt = 0, heldAt = 0, grewAt = 0; // when the source was set, when it began to wait, when a byte last came
  let got = 0; // bytes from the picture's place onward, counted from the start of the file
  let goal = film.bytes; // up to where they are needed: what lies behind may be here already, from the round before
  let base = 0, from = 0; // the same when the source was set, and the place it was set for
  let address = "", kept = 0; // of the source, and what the browser has of it from an earlier time
  let began = 0, online = 0; // when the first byte came since then, and the first that no earlier visit has left
  let counted = 0; // up to where its bytes have been counted
  let noted = "", much = 0; // the address left for the next visit, and what had come of it (LAST)
  let anew = false; // it has been asked for once more, and nothing has come yet
  let flown = 0, flownAt = 0; // up to where it has come over the line, and when that was (flowed)
  let way = false, road = ""; // on which of the browser's connections to the second server it is asked for, and that one with its port
  let most = 0; // the most there has been of it, this time round
  let chosen = false; // which version suits this server's pace
  let place = 0; // seconds
  let samples: [at: number, got: number][] = [];
  let timer = 0, grace = 0;
  let moves = 0, spoiled = 0, unread = 0;
  let sets = 0; // it is about to see whether it can set off
  let calm = 0; // looks in a row at which nothing needed the line
  let stuck = false, seen = -1, seenAt = 0; // playing, but its picture does not move; where it was, and since when
  let short = false; // it had little to spare when last looked at: it took whatever the line gave
  let told = false; // that all of it has come
  let beginning = false, stop: AbortController | undefined; // its beginning is being fetched (row), and the request for that
  let opened = 0, due = 0; // bytes: what there is of it, and what there will be when that has come
  let sure = false, earlier = false; // it was enough for it to play through; and that is what an earlier visit has left
  let held: [enough: boolean, others: number] | undefined; // the same, while it is here and waits for the visitor, and how many go before it
  let laid: number[] = []; // where its player stops asking, and asks anew (lay)
  let stones: AbortController | undefined, paved = false; // the requests that see to that, and whether they have been made
  let misses = 0; // requests for it that have failed
  let read = 0, least = 0; // the last piece whose pace has been read, and what that says of the line at the very least
  let recalled = false; // it has been asked for once from where it played last time (load)
  let searching = Boolean(ahead); // whether what earlier visits have left of it is still there is being looked at

  let looked = performance.now();
  /** A page that stood still (a phone put away, a tab asleep, a long piece of work) has not seen what came: that time does not count. */
  const awake = () => {
    const now = performance.now(), gap = now - looked;
    looked = now;
    if (gap > 1000) [openedAt, grewAt, heldAt] = [openedAt, grewAt, heldAt].map((at) => at && Math.min(now, at + gap));
  };
  /** Up to where it is here from an earlier visit. */
  const past = () => (former.has(address) ? kept : 0);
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
    const first = have > Math.max(got, past()) && !online;
    if (have > got) { grewAt = now; began ||= now; anew = false; }
    if (first) online = now;
    got = have;
    // What it has kept is there at once. If not, it has not, and all of this comes over the line.
    // (Chromium tells of whole blocks only, 32 KB each: what goes beyond the last of them shows as soon as more has come.)
    if (have + 70_000 < Math.min(kept, base + AT_ONCE) && began && now - began > 1000 && video.networkState === video.NETWORK_LOADING) {
      kept = 0;
      counted = base;
      samples = [];
      remember(address, false);
      if (sure) { goesOn &&= earlier || former.has(address); sure = false; } // (what an earlier visit has left may have been thrown away since)
    }
    // (Not the cover's light one, where the line would have done for the other: the next visit would show it again, if the browser says then that the line is slow.)
    if (!told && !from && have > film.bytes * 0.999) { told = true; if (ahead || film.path === itself.path || shown(which) < GOOD) remember(address, true); }
    const known = Math.max(have, kept);
    if (known > counted) count(known - counted, which, way, known > flown || video.readyState < 3);
    counted = known;
    came.set(address, [from, known]);
    samples.push([now, known]);
    while (now - samples[0][0] > 3000) samples.shift();
    if (goesOn && !beginning) { // a quick line has brought all of it before that makes a spell (delivery.ts)
      const [at, had] = samples.find(([at]) => now - at < 800)!, speed = ((known - had) / Math.max(now - at, 100)) * 1000;
      if (known - had > A_LOT && speed > shown(which)) show(which, speed);
    }
    if (have - base > 400_000 && have > most) { most = have; moves = unread = 0; } // what was here before is no progress
    if (first) note(which, now);
    [flown, flownAt] = [flowed(now), now];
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
  /** Whether its player says that it has enough for now. Chromium's stops reading then, and what the server has been allowed to send comes all the same. */
  const rests = () => byShare && open && !moving && !beginning && began > 0 && !video.error && video.networkState === video.NETWORK_IDLE;
  /** Up to where it has come over the line by now, as far as that can be told. (Where the pace has not shown, the line was a quick one.) */
  const flowed = (now = performance.now()) => {
    const speed = pace(which);
    return Math.max(got, rests() ? Math.min(film.bytes, got + AHEAD, speed ? flown + (speed * (now - flownAt)) / 1000 : Infinity) : flown);
  };
  /** What is still to come of what its player has asked for, in bytes: as far as the next stone, if there are any. */
  const pending = () => {
    if (!open || moving || beginning || !(loading() || rests())) return 0;
    const speed = Math.max(rate(), rate(700)), stone = laid.find((at) => at > got + 0.3 * speed); // so close to one, it has asked for what lies behind that
    return Math.max(0, Math.min(film.bytes, stone ?? Infinity, byShare ? got + AHEAD : Infinity) - flowed());
  };
  /** Whether its player is about to get to the next stone: then it asks for as much again. */
  const asksSoon = () => {
    const rest = pending();
    return laid.length > 0 && rest > 0 && flowed() + rest < 0.98 * film.bytes && rest < TURNS * Math.max(rate(), rate(700), pace(which));
  };
  const starts = () => !closed && !moving && !searching && place < 0.1 && video.paused;
  /** (The cover's.) Its beginning is here, and its player about to ask for the rest: only its stones are still to come. */
  const setsOff = () => !ahead && beginning && !rows.some(({ films }) => films.has(mine));
  /** Whether it is about to set off, or on its way and would not play through on a third of the line. */
  const needy = () => {
    if (closed || moving) return false;
    if (!open) return true;
    if (video.networkState === video.NETWORK_IDLE) return false;
    if (measure() - Math.max(grewAt, heardAt()) > 2000 || (setsOff() && !visit.rgSlowLine)) return false; // nothing comes: it is not the film that fills the line
    // On a slow line, whatever is asked for before the cover's player has asked for the rest also comes before that: over HTTP/2 a server sends one file after the
    // other. It could spare the pictures two thirds of the line, but not a second and a half in front of its next bytes. And until its first piece has shown the
    // line, any may be a slow one: the background, asked for 40 ms before that, made the first visit on one of 560 KB a second wait for a second longer (12-27).
    if (!ahead && place < 0.1 && (visit.rgSlowLine ? beginning || !began : beginning && !setsOff())) return true;
    // The cover's has only just got its beginning, and with that the line has shown its pace. Whatever comes beside it takes the other connection, if there is
    // one, and with that no more than half of the line.
    const has = Math.max(got, kept), known = !ahead && !beginning && lately(which) ? Math.max(pace(which), shown(which)) : 0;
    return has < goal * 0.999 && has - needed(film, place) < PLENTY && outlook(known > SLOW ? Math.max(rate(), known) / (goesOn ? 2 : 3) : rate() / 3, film, has).wait > 0;
  };
  const comes = () => near() || (goesOn && Boolean(soon?.()));
  /** Whether it may come ahead of the visitor; only its beginning: once it is known which server is the better one. (The second one has outrun this site then.) */
  const mayCome = () => { const much = ahead?.() ?? 0, known = pace(better()); return much > 1 || (much > 0 && goesOn && ((!known && !(former.size > 1 && visit.rgSlowLine)) || known > QUICK || better() > 0 || compared())); };
  const me: Need = {
    away, leaves: leaving, needy: () => comes() && !leaving?.() && needy(), count: () => { if (open && !moving) measure(); },
    arriving: () => open && !moving && loading() && performance.now() - grewAt < DOUBT,
    waits: () => starts() && comes() && needy(),
    due: () => !open && starts(),
    early: () => open && !near() && !beginning && video.networkState !== video.NETWORK_IDLE && performance.now() - grewAt < SILENT,
    left: (server) => (!open || moving || which !== server || givenUp() ? 0 : beginning ? (setsOff() ? film.bytes - opened : 0) : loading() ? Math.max(0, film.bytes - flowed()) : pending()),
    owes: (server, same) => (which === server && same === !givenUp() ? pending() : 0),
    fills: (server) => open && !moving && (!beginning || setsOff()) && which === server && !givenUp() && got < film.bytes * 0.999,
    join() {
      if (starts() && (beginning ? givenUp() && stop && (opened <= kept || performance.now() - grewAt > DOUBT) : !open && !comes() && mayCome() && !rivals())) load();
    },
    part: () => { if (!comes()) part(); },
  };
  line.add(me);
  /** When something last came on the connection it is asked for on, whatever it was. */
  const heardAt = () => heardFrom(which, way);
  const addressOf = (one: Film) => (which ? there : here)(one);
  /** What the browser has of a version from an earlier time, in bytes. (Of a project film only what has been seen to be there still: as whole, its player gets it at once,
   * whatever the line is like.) */
  const heldOf = (one: Film, at = addressOf(one)) => {
    if (whole().includes(at) && (!ahead || seenHere.has(at))) return one.bytes;
    const past = keepsWhatCame ? came.get(at) : undefined;
    return past && past[0] <= place ? past[1] : 0;
  };
  /** (Not the cover's.) A version that is here whole, and the server that has brought it: it plays at once, whichever is the better one by now. Asked of that one, on a line of
   * 560 KB a second, films that had come from the other one the time before took four to eight seconds (12-25). The light one, too, if the film as it is is not here:
   * what the line seems to give by then may only be what the cover's player has read out of the cache. What the second server has sent is good for a year; of what has come from this site the browser asks whether it still is, and on a
   * connection that is busy the answer is long in coming. */
  const atHand = (): [Film, Server] | undefined => {
    if (!ahead || place > 0.1) return undefined;
    const servers: Server[] = !better() || (brought(0) > 0 && busyWith(0, false)[1] < SOON_GONE && !clogged(0)) ? [1, 0] : [1];
    return [itself, lightest].flatMap((one) => servers.map((server): [Film, Server] => [one, server])).find(([one, server]) => seenHere.has((server ? there : here)(one)));
  };
  /** The seconds that a version asked for now would have to wait, with so many bytes a second. */
  const waitFor = (one: Film, speed: number) => outlook(speed, one, Math.max(place > 0.1 ? needed(one, place) : 0, heldOf(one)), one.bytes).wait;
  /** The best of these versions that will soon play through; if none will, the one that waits the least. */
  const fitting = (versions: string[], speed: number, limit = TOO_LONG) => {
    const films = versions.map(filmAt), waits = films.map((one) => waitFor(one, speed)), first = waits.findIndex((wait) => wait < limit);
    return films[first < 0 ? waits.lastIndexOf(Math.min(...waits)) : first];
  };
  /** Bytes a second to count on from this server, as far as its pace has shown (`since` then): the films beside it that need the line
   * get as much of it, and so do those that play already and are still arriving. */
  const share = (server: Server, since?: number) => (Math.max(pace(server, since), since === undefined ? shown(server) : 0) * CAUTION)
    / (1 + Array.from(line).filter((one) => one !== me && !one.leaves?.() && one.away() < away() + NEARER && (one.arriving?.() || (one.count && one.needy()))).length);
  /** Whether others are about to set off beside it. */
  const inRow = () => rows[which].films.size > 0 || Array.from(line).some((one) => one !== me && Math.abs(one.away() - away()) < NEARER && one.waits?.());
  /** Whether its line may be a slow one, on which one file comes after the other: then what suits it is to be found out before all of it is
   * asked for. */
  const unsure = () => pace(which) < GOOD && !sendsAtOnce(which);
  /** Whether another film is still coming on it. */
  const busy = () => Array.from(line).some((one) => one !== me && (one.left?.(which) ?? 0) > 0);
  /** Whether that connection has been given up for another one. */
  const givenUp = () => which > 0 && road !== door();
  /** Whether that would do for it to play through soon, whatever has come of itself: it has only just been asked for, or waits for its turn. */
  const inTurn = (since?: number) => { const speed = share(which, since); return speed > 0 && outlook(speed).wait < TOO_LONG; };
  /** Whether anything else needs the line; anything nearer to the visitor than `than`, if that is given. */
  const rivals = (than = Infinity) => Array.from(line).some((one) => one !== me && (than === Infinity || one.away() < than) && one.needy());
  const later = () => rivals(away() - NEARER);
  /** Whether the line is a slow one, this film of no use before the visitor comes back to it (the cover's), and another still to be asked for. */
  const awaited = () => !ahead && (laid.length > 0 || (looksFirst && Boolean(visit.rgSlowLine))) && Array.from(line).some((one) => one !== me && one.due?.());

  const halt = () => { window.clearInterval(timer); window.clearTimeout(grace); timer = grace = 0; };
  /** Its source is about to be taken away. What the server has sent of it by then comes all the same. */
  const callOff = () => {
    const bytes = pending();
    if (bytes && calledOff(which, way, bytes, Math.max(rate(), rate(700))) > TOO_MUCH) goRound(which, way);
    laid = [];
  };
  /** Whether others have only gone round it: its own connection is there, and nothing else is to come on that. */
  const undisturbed = () => way !== aside() && performance.now() - heardAt() < LOST && busyWith(which, way)[1] < SOON_GONE && !Array.from(line).some((one) => one !== me && (one.owes?.(which, false) ?? 0) > 0);
  /** All that is counted from the moment at which it is asked for. `on`: it goes on from the same address as before, whatever others take by now. */
  const start = (on = false) => {
    const stays = on && (addressOf(film) !== address || undisturbed());
    openedAt = grewAt = flownAt = performance.now();
    if (!stays) [way, road, address] = [aside(), door(), addressOf(film)];
    got = base = place > 0.1 ? needed(film, place) : 0;
    kept = heldOf(film, address);
    counted = Math.max(base, kept);
    began = online = opened = flown = 0;
    paved = false;
    samples = [[openedAt, counted]];
  };
  const ask = () => {
    video.crossOrigin = which && way ? "use-credentials" : "anonymous";
    if (!byItself) video.removeAttribute("autoplay");
    video.preload = "auto";
    video.src = address;
    if (place > 0.1) video.currentTime = place; // before there is anything: it starts from there
  };
  /** `next`: it is this version from now on. */
  const load = (next?: Film) => {
    if (open) measure(); // before the source is another one
    callOff();
    halfway();
    if (next) { film = next; most = 0; }
    const choose = !chosen && place < 0.1;
    // The cover's film on a later visit: its beginning is here, and the line has done for it. Its player gets it at once, from where it came last time. Whatever is
    // looked at before that costs the way to the server and back, a third of a second or more through a proxy (12-24). Once: should the browser have thrown it away
    // meanwhile, and that server be the slow one by now, it went back there each time that the other one had shown to be the better, and never moved (12-27).
    const again = choose && !ahead && !recalled && !moves && driven === undefined && firstFilm(paths) === paths[0] ? ([0, 1] as Server[]).find((one) => (one ? there : here)(filmAt(paths[0])) === lastTime) : undefined;
    recalled ||= again !== undefined;
    const found = choose && driven === undefined ? atHand() : undefined;
    const server = again ?? found?.[1] ?? driven ?? better(), speed = choose ? share(server) : 0;
    leave?.();
    if (comes()) line.forEach((one) => { if (one !== me && one.away() > away() + NEARER) one.part?.(); });
    open = chosen = true;
    asked = told = short = sure = false;
    which = server;
    // (looksFirst) What is known of the line, or, while another film keeps it busy and it has not shown its pace, what is to be feared.
    const poor = looksFirst && !sendsAtOnce(which) && (visit.rgSlowLine || (pace(which) ? pace(which) < GOOD : visit.rgGood !== which && busy()));
    if (choose) {
      // A project film whose player gets its source at once (Safari's) has nobody ahead of it, and if it changes to the light version, all that has come of it is
      // lost: on a line of 650 KB a second most of them did, two seconds after they had begun as they are (iPhone SE, 12-25).
      const limit = ahead && !goesOn && !looksFirst ? SOON : TOO_LONG;
      const best = found?.[0] ?? (again !== undefined ? itself : poor && heldOf(itself) < itself.bytes ? lightest : speed ? fitting(paths, speed, limit) : heldOf(itself) === itself.bytes ? itself : filmAt(firstFilm(paths)));
      if (best.path !== film.path) most = 0;
      film = best;
    }
    from = place;
    start();
    heldAt ||= openedAt;
    // (The cover's too, though it costs the way to the server and back once more. What a player asks for has no end, and through a proxy it comes even after it
    // has been called off: with 650 KB a second, and a visitor who goes on at once, films of the row had not moved after half a minute. Tried 12-24.)
    const light = !ahead && past() > 0 && film.path === lightest.path && film.path !== itself.path && !whole().includes(address); // from an earlier visit: it tells nothing
    if (again === undefined && place < 0.1 && (kept < film.bytes || light) && (goesOn ? !near() || inRow() || unsure() : looksFirst && !poor && !pace(which) && visit.rgGood !== which && !sendsAtOnce(which))) {
      if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
      beginning = true;
      got = opened = blocks(kept);
      mine.old = light;
      rows[which].join(mine);
      line.forEach((one) => { if (one !== me && one.away() < away() + NEARER) one.join?.(); });
    } else {
      sure = earlier = again !== undefined || found !== undefined;
      unasked();
      ask();
    }
    look();
  };
  /** What the page has asked for by itself is no good: another version, or another server. */
  const unasked = () => { if (!ahead) { visit.rgLook?.stop.abort(); visit.rgLook = undefined; } };
  const cut = () => {
    if (stop) calledOff(which, way, due - opened, rows[which].pace());
    stop?.abort();
    stones?.abort();
    stop = stones = undefined;
  };
  /** Its beginning is no longer fetched. */
  const halfway = () => { rows.forEach(({ films }) => films.delete(mine)); cut(); beginning = false; held = undefined; };
  const itself = filmAt(paths[0]), lightest = filmAt(paths[paths.length - 1]);
  const mine: Opening = {
    versions: [itself, lightest],
    get film() { return film.path === itself.path ? itself : film.path === lightest.path ? lightest : film; },
    get near() { return comes(); },
    bare: Boolean(visit.rgFar) && !ahead,
    get here() { return opened; },
    get coming() { return stop ? Math.max(1, due - opened) : 0; },
    until: 0,
    on(before, most, gap) {
      if (stop || opened >= mine.until || leaving?.()) return;
      const early = !opened && visit.rgLook?.address === address ? visit.rgLook : undefined, looks = keepsWhatCame && !opened && film.path === lightest.path && film.path !== itself.path;
      if (early) visit.rgLook = undefined; else unasked();
      const own = stop = early?.stop ?? new AbortController();
      // A little more than it takes: the pace of the line is never quite the same.
      due = early?.bytes ?? Math.min(film.bytes, Math.ceil(Math.min(Math.max(mine.until * 1.06, opened + 100_000), opened + most) / BLOCK) * BLOCK);
      void (early?.answer ?? fetch(address, {
        headers: { Range: `bytes=${opened}-${due - 1}` }, credentials: which && way ? "include" : "same-origin", priority: before ? "auto" : "low", signal: own.signal,
        // The piece that is to show the line has to come over it. Out of the cache, where the visits before have left it, it made any line a quick one: on one of
        // 560 KB a second the film as it is set off at once, and after two seconds stood still for more than two (each third or fourth visit, 12-25). Whatever the
        // browser says of the line: that may be the visitor's to somewhere else, and with 10 megabits said it stood still just the same (12-27).
        cache: !opened && !ahead && film.path === itself.path ? "reload" : "default",
      })).then(async ({ status, body }) => {
        const reader = status === 206 ? body?.getReader() : undefined;
        if (!reader) { misses = 2; throw new Error(`${address}: ${status}`); }
        for (let part = await reader.read(); !part.done; part = await reader.read()) {
          if (stop !== own) return;
          opened += part.value.byteLength;
          measure();
        }
        if (stop === own) { stop = undefined; mine.old = looks && timesOf(address).slice(-1).some(wasHere); rows[which].tend(); }
      }).catch(() => {
        if (stop !== own) return;
        if (++misses < 2) mine.become(mine.film); else { halfway(); start(); ask(); } // the browser may do better
      });
      if (gap && opened) mine.lay(gap);
    },
    pace() {
      const now = performance.now(), all = mine.versions.flatMap((one) => timesOf(addressOf(one)).filter((time) => looksFirst || !wasHere(time)));
      const last = all.filter((one) => one.encodedBodySize > 100 * BLOCK && now - one.responseEnd < 4000).sort((a, b) => a.responseEnd - b.responseEnd).pop(); // no stone, and nothing old
      if (!last?.responseStart) return 0;
      const bytes = last.encodedBodySize, lasts = last.responseEnd - last.responseStart || 1, speed = (bytes / lasts) * 1000;
      if (last.transferSize > bytes && last.responseEnd !== read) { // not out of the cache, and not seen yet
        read = last.responseEnd;
        least = (bytes / (last.responseEnd - last.requestStart)) * 1000;
        proves(which, least);
        if (bytes > FIRST && !looksFirst) show(which, speed); // so much says more of the line than the small piece before it
      }
      if (!looksFirst) return speed;
      // Firefox is sent everything at once, and its first piece comes with the program: that has had its part of the line as well (or 1.8 MB a second on one of 12).
      const { origin } = new URL(last.name), others = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name, transferSize }) => transferSize && name !== last.name && name.startsWith(`${origin}/`));
      const beside = others.reduce((sum, one) => sum + (one.encodedBodySize * Math.max(0, Math.min(one.responseEnd, last.responseEnd) - Math.max(one.responseStart, last.responseStart))) / (one.responseEnd - one.responseStart || 1), 0);
      return ((bytes + beside) / lasts) * 1000;
    },
    least: () => least,
    old: false,
    become(version) {
      cut();
      film = version;
      mine.old = false;
      most = 0;
      laid = [];
      start();
      got = opened = blocks(kept);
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
        asked.push(fetch(address, { headers: { Range: `bytes=${from}-${from + BLOCK - 1}` }, credentials: which && way ? "include" : "same-origin", signal: own.signal })
          .then((stone) => (stone.status === 206 ? stone.arrayBuffer() : Promise.reject(own.abort()))).then(() => { if (stones === own) { laid.push(from); count(BLOCK, which, way); } }).catch(() => {}));
      }
      void Promise.all(asked).then(() => { if (stones === own) stones = undefined; });
    },
    go(enough, others, since = performance.now()) {
      held = undefined;
      if (!beginning || rows.some(({ films }) => films.has(mine))) return; // or it has begun once more
      if (givenUp() && !enough && keepsWhatCame) { load(); return; }
      // The visitor is not there yet, or about to go: its player would ask for all the rest.
      if (leaving?.() || (!near() && (soon?.() || (ahead?.() ?? 0) < 2))) { held = [enough, others]; return; }
      // Its player would overtake the stones that are still to come, and go past the cache as long as that is busy with a request called off just now.
      if (stop || stones) {
        // They come one after the other, and behind other files of this server; without them it would ask for megabytes.
        const now = performance.now(), patient = !stop && now - Math.max(since, heardAt()) < LOST && now - since < 3000;
        if (!patient) cut();
        window.setTimeout(() => mine.go(enough, others, since), patient ? 20 : 120);
        return;
      }
      halfway();
      start(keepsWhatCame); // what is here of it is no good at another port
      sure = enough;
      earlier = false;
      ask();
      look();
    },
  };
  /** The visitor may be there by now: it goes on, and those of its row in the same order as before. */
  const release = () => { if (held?.[1]) window.setTimeout(mine.go, APART * held[1], ...held); else if (held) mine.go(...held); };
  /** Whether what the players of others have asked for from this server, those no further away than that, would keep it waiting. */
  const clogged = (server: Server, than = Infinity) => !sendsAtOnce(server) && Array.from(line).reduce((total, one) => total + (one === me || one.away() > than ? 0 : one.left?.(server) ?? 0), 0)
    > SOON_GONE * Math.max(pace(server), shown(server));
  /** Sets it on its way, if that is where it should be and no nearer film needs the line. */
  const begin = () => {
    if (closed || moving || open || searching || !comes() || later() || leaving?.()) return;
    if (!near()) {
      // The page is only just turning, and the film that is going still comes: whatever is asked for behind that waits for all of it.
      const server = driven ?? better(), late = clogged(server);
      if (!compared() && !server && (late || Math.max(pace(server), shown(server)) < GOOD || !lately(server))) void weigh(film, server); // by the time it has turned, this is known
      if (late && !atHand() && !goRound(server, aside())) return;
    }
    load();
  };
  /** The films a turn of the page brings near learn of it one by one, in any order: which is nearest shows a moment later. */
  const setOff = () => {
    if (line.size < 2) begin();
    else sets ||= window.setTimeout(() => { sets = 0; begin(); });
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
    if (closed || moving || !open || !(beginning || loading() || pending() > SOON_GONE * pace(which)) || !(rivals() || awaited())) return;
    measure();
    if (short && online) note(which, online);
    if (got > goal * (keepsWhatCame ? 0.95 : 0.5)) {
      if (looksFirst && !givenUp() && goal - got > TOO_MUCH * (pace(which) || rate())) goRound(which, way);
      return;
    }
    // Come back to, it is the light version, if the visitor would have to wait for this one.
    const speed = rate(), light = speed && needed(film, place + LEAD) - (keepsWhatCame ? got : 0) > 2 * speed;
    drop();
    if (light) { film = lightest; most = 0; }
  };
  /** Nobody is near, and nothing has needed the line for a while: it comes all the same, when the one before it is here. */
  const early = () => {
    if (closed || moving || searching) return;
    if (open) {
      if (ahead && loading() && performance.now() - Math.max(grewAt, heardAt()) > 2 * SILENT) {
        if (which) inVain(road);
        driven = givenUp() ? undefined : (1 - which) as Server;
        drop();
      }
    } else if (!mayCome() || rivals()) calm = 0;
    else if (++calm > (ahead!() > 1 ? 2 : 0) && !Array.from(line).some((one) => one.early?.())) { // a beginning is soon here
      // Behind all that the cover's player has asked for it would come too late: the visitor may leave that at any moment.
      const server = driven ?? better(), known = Math.max(pace(server), shown(server));
      if ((!known && !server) || !clogged(server, -Infinity) || ((server || compared()) && goRound(server, aside()))) load();
    }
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
    const { origin } = new URL(address, document.baseURI);
    const others = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name }) => name.startsWith(origin));
    return now - Math.max(openedAt, heardAt(), ...others.map(({ responseEnd }) => responseEnd)) > UNANSWERED || now - openedAt > UNANSWERED_BUSY;
  };
  /** What an earlier visit is to have left of it has not shown: nothing is to be expected there. (Another tab may have written of another one since.) */
  const forget = () => {
    kept = 0;
    remember(address, false);
    came.delete(address);
    try { if (localStorage.getItem(LAST)?.startsWith(`${address} `)) localStorage.removeItem(LAST); } catch { /* no memory */ }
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
      if (which) inVain(road);
      // If its server is there, it is this request that is lost; if the connection has been given up, the other one may do.
      if (anew || (now - heardAt() > UNANSWERED && !givenUp())) move(); else { anew = true; driven = undefined; load(); }
      return;
    }
    if (sure && earlier && !got && now - openedAt > DOUBT && samples.length > 6) { forget(); chosen = false; load(); return; }
    const speed = Math.max(rate(), rate(700)) * CAUTION, wait = beginning ? rows[which].wait() : outlook(speed).wait;
    if (wait < TOO_LONG || (sure && now - openedAt < JUDGE)) return; // or it is about to set off
    // Driven here by the other one, but too slow here, it takes another look at the two.
    const lighter = paths.slice(paths.indexOf(film.path) + 1).filter((path) => path !== film.path), known = driven === undefined ? quicker() : moves > 2 ? driven : quicker(openedAt), judged = (ms: number) => now - openedAt > ms && now - samples[0][0] > ms / 2;
    if (known === undefined) {
      if (judged(DOUBT)) void weigh(film, which);
    } else if (known !== which) {
      remember(address, false); // it would be here
      driven = undefined;
      chosen = false;
      load(place < 0.1 ? filmAt(firstFilm(paths)) : film); // what the browser said of the line was said of the other server
    } else if (!beginning && lighter.length && grewAt > openedAt && now - grewAt < DOUBT && judged(pace(which) && !inTurn() ? DOUBT : JUDGE) && !inTurn(openedAt)) { // slow, not silent
      const next = fitting(lighter, speed);
      if (waitFor(next, speed) >= wait) return; // most of what this one needs is here
      remember(address, false); // it would be here
      lineIsSlow();
      load(next);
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
    release();
    if (comes()) begin(); else { part(); early(); }
    if (grewAt > openedAt) {
      if (open && !moving) measure();
      if (!loading()) grewAt = now; // it asks for nothing: that is no silence
      else if (open && !moving) {
        const before = short;
        short = got < Math.min(keepsWhatCame || looksFirst ? Infinity : needed(film, place + NO_HURRY), goal * 0.999); // Chromium's says so when it takes its time: it is not loading then; and Firefox's takes none
        if ((short || before) && (online || !began)) note(which, online);
      }
    }
    // It plays and has some to spare, and the line is not one of the quickest: a look at the other server, for the films that come after it. If all that it has
    // played was here from an earlier visit, nothing has shown of either: first the second one, then, if need be, this one.
    const unseen = began > 0 && !online;
    if (!video.paused && got > needed(film, place + NO_HURRY) && which === better() && (unseen || (pace(which) && pace(which) < QUICK)) && !compared() && !leaving?.()) void weigh(film, unseen ? 0 : which, true);
    // The next visit begins with the cover's film where it plays now, if that is the film as it is. Of the light one it is to know how much is here.
    const light = film.path !== paths[0];
    if (keepsWhatCame && paths === COVER_FILM && open && !video.paused && from < 0.1 && (light || video.currentTime > 2) && (address !== noted || got > much + (light ? 300_000 : 1_000_000))) {
      [noted, much] = [address, got];
      try { localStorage.setItem(light ? LIGHT : LAST, `${address} ${got}`); if (light) localStorage.removeItem(LAST); } catch { /* no memory */ }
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

  if (ahead) void Promise.all([itself, lightest].flatMap((one) => [here(one), there(one)].map((address) => lookFor(one, address)))).then(() => { searching = false; if (comes()) setOff(); });

  const events = { waiting: dry, stalled: dry, pause: look, error: failed, progress: grew, suspend: look, loadeddata: look, canplay: look, canplaythrough: look };
  for (const [name, listener] of Object.entries(events)) video.addEventListener(name, listener);

  const close = () => {
    closed = true;
    line.delete(me);
    halt();
    halfway();
    window.clearInterval(pulse);
    window.removeEventListener("pagehide", gone);
    for (const [name, listener] of Object.entries(events)) video.removeEventListener(name, listener);
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
  const gone = ({ persisted }: PageTransitionEvent) => { if (!persisted) close(); };
  if (orphans) window.addEventListener("pagehide", gone);

  return {
    /** Arrives, plays, waits or rests, whichever is right: to be called when `near` or `wanted` may have changed. */
    sync() {
      if (closed) return;
      if (open && !moving && leaving?.() && asksSoon()) { measure(); drop(); return; } // for nobody
      release();
      if (!wanted()) { rest(); if (comes()) setOff(); else part(); return; }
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
