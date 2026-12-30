// Getting a file here, whatever the line does. One request in a hundred from some places never gets an answer,
// others are cut off half way; a browser leaves such a picture broken for good. So files are fetched by hand:
// this site is asked first and the second server (scripts/site-media.ts) as soon as this one fails or falls
// silent; from then on whichever of the two has been delivering is asked first; a large file goes on from where it
// was cut off; and a file nobody could deliver is asked for again after a while and whenever the connection or the
// tab comes back, for as long as the page is open.
//
// To some visitors one of the two is a hundred times as slow as the other, without ever falling silent. index.html finds
// that out with the program; where it could not, a film that comes too slowly does (weigh).
//
// What a server has been asked for comes, wanted or not: over HTTP/2 a browser allows it to send megabytes ahead of what the page
// has read (Chromium 6 of them for each file, Firefox and Safari more), and a proxy on the way takes them all in. A film called off
// after its first moment kept everything else waiting for six megabytes: nine seconds on a line of 650 KB a second (12-24). So
// nothing large is asked for whole here, but piece by piece.
//
// A connection can die without anyone being told: whatever is asked for on it from then on is never answered, and it
// takes a browser half a minute or more to see that. Browsers keep requests with and without credentials on connections
// of their own, so a second try goes the other way (there are no cookies on either server); and once the second server
// has been asked in vain, everything goes that way from then on. (Firefox and Safari, seen on iOS 15 and 18, put both kinds
// on the connection they have, dead or not: there, the other way is another port of that server.) Both may have died at once: so whoever
// comes back to a way that has been given up finds another port there.
import { backup } from "virtual:site-media";
import { report } from "./trouble";

/** `version` is the beginning of its SHA-256, `bytes` the size of the whole file ("" and 0: not known). `spoiled`: so many
 * copies of it have turned out to be no good; the next one is asked of the other server. `yields`: whether something else is
 * short of the line just now; the file stops arriving then, and goes on from there when that is over. `low`: it is not to keep anything else back.
 * `check`: the beginning of its SHA-256, where that is not the version in its address. `packed`: so many bytes of it are on the way, for the servers
 * compress it; a piece of it would come as it is, so it is asked for whole. */
export type Wanted = { path: string; version: string; bytes: number; spoiled?: number; yields?: () => boolean; low?: boolean; check?: string; packed?: number };
export type Delivered = { blob: Blob; /** The file this page was built with, to the byte. */ exact: boolean };
/** This site, or the second one. */
export type Server = 0 | 1;

export const here = ({ path, version }: Wanted) => (version ? `${path}?v=${version}` : path);
const byPort = !/Chrome\//.test(navigator.userAgent), apple = byPort && !/Firefox\//.test(navigator.userAgent);
export const there = ({ path, version }: Wanted, way = aside()) => `${backup}${doors[way ? 1 : 0]}/${version || "a"}${path}`;

const ANSWER = 2500; // ms without a first byte before the other server is asked as well, on an idle line
const ANSWER_BUSY = 8000; // the same while other files are arriving: the line is merely full
const OVERTAKEN = 1000; // the same once later requests have had their answers: this one is lost
const SILENCE = 4000; // ms without a further byte before the other server is asked as well
const GIVE_UP = 20_000; // ms of silence after which a request is dropped
export const WAITS = [0, 1500, 4000, 10_000, 20_000, 30_000, 60_000]; // ms before each new round; the last one repeats
const RESUME_FROM = 200_000; // bytes worth going on from
const NEARLY_ALL = 300_000; // bytes: a file that is short of no more does not stop for another one
const AS_LONG = 1500; // ms without a byte on the other connection after which it may have died with this one
const LARGE = 100_000; // bytes still to come of a file that takes whatever the line gives
const PIECE_LASTS = 1.5; // seconds: it is asked for in pieces that take so long,
const PIECE = 1_000_000; // or of so many bytes where the pace of the line is not known yet
const CALM = 1200; // ms for which nothing else has needed the line, before a file that stopped for it goes on

const types: Record<string, string> = { avif: "image/avif", webp: "image/webp", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", woff2: "font/woff2", js: "text/javascript", mp4: "video/mp4", webm: "video/webm" };
const typeOf = (path: string) => types[path.slice(path.lastIndexOf(".") + 1)] ?? "";

let lastByte = -Infinity; // when anything at all last arrived
const servers = [
  { address: (file: Wanted) => here(file), answers: [] as number[] },
  { address: (file: Wanted, way?: boolean) => there(file, way), answers: [] as number[] },
] as const; // answers: when the last requests it has answered were made
let misses = 0; // files in a row that the one to begin with has left to the other one

/** What this visit knows of the two. On the window: the cover's script and the program each have a copy of this file.
 * index.html tells which has brought the program, or will have it here sooner, and the pace of those it has asked, in KB a
 * second; nothing where scripts inside the page are forbidden. */
const visit = window as Window & { rgServer?: Server; rgPace?: (number | undefined)[]; rgBetter?: Server; rgWeighed?: number; rgBytes?: [number, number]; rgHeard?: number[]; rgLine?: Set<{ count?: () => void; fills?: (server: Server) => boolean }>; rgNarrow?: boolean; rgAside?: boolean; rgDoors?: string[]; rgVain?: number; rgTurned?: number; rgNotes?: [Note[], Note[]]; rgDrains?: [until: number, speed: number][]; rgShown?: [at: number, speed: number][]; rgQuick?: number[]; rgWorse?: Server; rgSlowLine?: boolean };
/** How many bytes have come from each, and when the last of them came: from this site, from the second server, and from there on the
 * browser's other connection to it. The program's (index.html) are among them; of a film (film.ts) as many as were there when it last counted. */
const fetched = (visit.rgBytes ??= [0, 0]), last = (visit.rgHeard ??= [0, 0, 0]);
const road = (server: Server, way: boolean) => (server && way ? 2 : server);
export function count(bytes: number, server: Server, way: boolean, news = true) {
  fetched[server] += bytes;
  if (news) last[road(server, way)] = performance.now(); // not what had come before, and is only read now
}
const countFilms = () => visit.rgLine?.forEach(({ count }) => count?.());
/** How many bytes have come from this one by now, whatever they belong to. */
export const brought = (server: Server) => { countFilms(); return fetched[server]; };
/** When the last byte of anything came from this one, on this connection. */
export const heardFrom = (server: Server, way: boolean) => { countFilms(); return last[road(server, way)]; };

type Note = [at: number, bytes: number, since: number];
const notes = (visit.rgNotes ??= [[], []]);
const SPELL = 1400; // ms in a row that tell the pace of a line
const BREAK = 600; // ms without anything large, after which it may have been idle
const LATELY = 3000; // ms
const FADES = 0.75; // of what a spell has shown, this much still counts a second later: a line that began with a rush may have calmed down
/** Something large is taking all that the line gives, from this one, and has been `since` then: what has come of everything by
 * now. To be called every half a second at least. */
export function note(server: Server, since: number) {
  const now = performance.now(), [last] = notes[server];
  if (last && now - last[0] < 400) return;
  notes[server].unshift([now, brought(server), since]);
  notes[server].length = Math.min(notes[server].length, 20);
}
/** Bytes a second that this one can send, as far as that has shown (note): in its best spell of late, or in the best `since` then. 0: not
 * known. */
export function pace(server: Server, since = 0) {
  const seen = notes[server].filter(([at]) => at >= since);
  const spells = seen.map(([to, after], i) => {
    let first = i;
    while (to - seen[first][0] < SPELL && seen[first + 1]) first += 1;
    const [from, before] = seen[first], speed = (after - before) / (to - from);
    // The line was busy all that time: with something large, or, between two of them, with as much as otherwise.
    const busy = seen.slice(i, first).every(([at, bytes, since], n) => {
      const [then, had] = seen[i + n + 1];
      return at - then < SPELL && (since - then < BREAK || bytes - had > 0.8 * speed * (at - then));
    });
    return [to, busy && to - from >= SPELL ? speed * 1000 : 0];
  }).filter(([, speed]) => speed);
  return Math.max(0, ...spells.map(([to, speed]) => speed * FADES ** ((spells[0][0] - to) / 1000)));
}
/** The pace that a piece of a film from this one has shown, or a comparison: it says something of the line for a while longer, and less and less, then
 * nothing: a line does not become a slow one by not being asked for anything. `measured`: over a good while. */
export const show = (server: Server, speed: number, measured = false) => {
  (visit.rgShown ??= [])[server] = [performance.now(), speed];
  if (measured && speed < QUICK && visit.rgQuick) visit.rgQuick[server] = 0;
};
/** The pace of such a piece with the way there and back counted in: not even what comes in one rush makes that seem quicker than the line is. So this may
 * prove that it is a quick one, until it shows otherwise. */
export const proves = (server: Server, speed: number) => { if (speed > QUICK) (visit.rgQuick ??= [])[server] = performance.now(); };
export const shown = (server: Server) => {
  const now = performance.now(), [at, speed] = visit.rgShown?.[server] ?? [0, 0], proven = visit.rgQuick?.[server];
  return Math.max(now - at < LATELY ? speed * FADES ** ((now - at) / 1000) : 0, proven && now - proven < HOLDS && !pace(server) ? QUICK : 0);
};
/** Whether what is known of its pace is no older than a moment: any earlier, and the line may be another one by now. */
export const lately = (server: Server) => performance.now() - Math.max(notes[server][0]?.[0] ?? -Infinity, visit.rgShown?.[server]?.[0] ?? -Infinity) < LATELY;

/** Whether the second server is asked with credentials for the time being: on the browser's other connection to it. */
export const aside = () => Boolean(visit.rgAside);
/** Whether the player of a film has a connection to this one filled: over HTTP/2 whatever is asked for on it then waits for megabytes. Then the
 * other files take the other one, if there are two (Firefox has only one to this site, and Safari keeps to one). Not on a slow line: there they would
 * take half of it from a film that needs more than that, and it is asked for little by little anyway. */
const filled = (server: Server) => !(server ? apple : byPort) && !visit.rgNarrow && !visit.rgSlowLine && !(server && draining(server)[0]) && !sendsAtOnce(server) && Array.from(visit.rgLine ?? []).some(({ fills }) => fills?.(server));
/** The port of that server for either way, and those that nobody has asked yet. */
const doors = (visit.rgDoors ??= ["", byPort ? ":8443" : "", ":2053", ":2083", ":2087", ":2096"]);
/** The way that is taken to it for the time being, and the port there. */
export const door = (way = aside()) => `${way ? 1 : 0}${doors[way ? 1 : 0]}`;
const anotherPort = (way: boolean) => { if (doors[2]) [doors[way ? 1 : 0]] = doors.splice(2, 1); };
/** Something asked for on this one (door) does not come. If nothing else does either, everything takes the other from now on; at another port, if
 * that one has been silent for a while: the line itself may have been another one since. That one gets as much time; and what was asked for on
 * one that has been given up by now says nothing of it. (Else a few pictures sent everything to and fro four times a second, for five seconds.) */
export function inVain(asked: string) {
  const now = performance.now(), way = aside(), other = heardFrom(1, !way);
  if (asked !== door() || now - Math.max(heardFrom(1, way), visit.rgTurned ?? 0) < ANSWER) return;
  visit.rgAside = !way;
  visit.rgTurned = now;
  visit.rgVain = (visit.rgVain ?? 0) + 1;
  if (other && now - other > AS_LONG) anotherPort(!way);
  anotherPort(way);
}
/** Whether another connection may bring the second server back: it has been there on this visit, and has not been changed too often. */
const mendable = () => fetched[1] > 0 && (visit.rgVain ?? 0) < 4;
/** How long this connection is still busy with what has been called off, and how fast. */
export const busyWith = (server: Server, way: boolean): [speed: number, seconds: number] => {
  const [until, speed] = visit.rgDrains?.[road(server, way)] ?? [0, 0], left = until - performance.now();
  return left > 0 ? [speed, Math.max(0, left - 300) / 2000] : [0, 0];
};
/** So many bytes that have been called off are still to come from this server on this connection, wanted or not; `speed`: how fast, where the
 * pace of the line has not shown yet. Says for how many seconds, with what else is still to come like that. */
export function calledOff(server: Server, way: boolean, bytes: number, speed: number) {
  const known = Math.max(pace(server), speed), lasts = known ? bytes / known : 0; // either may have seen too little of the line, neither too much
  if (sendsAtOnce(server) || lasts < 0.2) return 0;
  const seconds = busyWith(server, way)[1] + lasts;
  (visit.rgDrains ??= [])[road(server, way)] = [performance.now() + 2000 * seconds + 300, known]; // twice as long: something else takes half of the line
  return seconds;
}
export const SOON_GONE = 0.5; // seconds for which others may be before a film
/** That takes a while: everything else had better take another way, the other connection, or, should it be this site's, the second server,
 * if that has shown to be there, and not to be much the slower one. Says whether there is one. */
export function goRound(server: Server, way: boolean) {
  if (server) {
    if (aside() !== way) return true;
    const [, seconds] = busyWith(1, !way); // that one may be no better: then there is a third
    if (seconds > SOON_GONE && doors[2]) anotherPort(!way);
    else if (seconds > SOON_GONE && seconds > busyWith(1, way)[1]) return false;
    visit.rgAside = !way;
    return true;
  }
  if (!fetched[1] || visit.rgWorse === 1) return false;
  if (better() === 0) visit.rgBetter = 1;
  return true;
}
/** Whether that is still going on: then the line only seems to be slow. The bytes a second to count on meanwhile, or 0; for how many
 * seconds more; and whether that is before whatever is asked for now, not beside it. */
export function draining(server: Server): [speed: number, seconds: number, before: boolean] {
  const before = busyWith(server, aside());
  return before[0] || !server ? [...before, true] : [...busyWith(server, !aside()), false];
}
const HOLDS = 30_000; // ms for which it holds which of them is the quicker

/** Whether several films come from this one at once, as far as it has shown by now: to Chromium they do over HTTP/3, and over HTTP/1.1,
 * where each has a connection of its own. Over HTTP/2 they come one after the other, and the same is to be expected before it has shown. */
export function sendsAtOnce(server: Server) {
  const { origin } = new URL(server ? backup : "/", document.baseURI);
  const answers = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name, nextHopProtocol }) => nextHopProtocol && name.startsWith(`${origin}/`));
  return /^h3|^http\/1/.test(answers[answers.length - 1]?.nextHopProtocol ?? "");
}

/** The server to begin with. */
export const better = (): Server => visit.rgBetter ?? visit.rgServer ?? 0;
const QUICK = 4_000_000; // bytes a second of a line on which it does not matter what is asked for in vain
/** Whether the line to that one is such a line; undefined: it has not shown yet. */
export const quick = () => { const speed = pace(better()); return speed ? speed >= QUICK : undefined; };

/** The quicker one, if both have lately been asked for the same file side by side, and not before `since`. */
export function quicker(since = -Infinity): Server | undefined {
  const raced = visit.rgServer !== undefined && visit.rgPace?.[1 - visit.rgServer] !== undefined;
  const at = visit.rgWeighed ?? (raced ? 0 : -Infinity);
  return at >= since && performance.now() - at < HOLDS ? better() : undefined;
}

const BLOCK = 32_000; // bytes: a browser may tell of what has come of a film in pieces of this size
const ENOUGH = 400_000; // bytes that show which is the quicker
const SLOW = 1_500_000; // bytes a second of a line that films should be lighter for
const GOOD = 2_500_000; // and of one that does for all of them
const MOST = 4_000_000; // that so small a piece can tell of: it may have come in one rush
const FAR = 100; // ms to the first byte: from there on a new connection takes its time to open up
let weighing = false;
/** Finds out which is the quicker, with a piece of a file that comes too slowly from this one. Whatever comes from either of them
 * meanwhile counts: on a line that is slow by itself the two share it, and one that is busy with other files lets this one wait. Or, `ahead`
 * of any need, while nothing is short of the line: then the pace that this one has shown counts, and if that will do there is no change. One
 * whose connection is still busy with what has been called off is the slower one, unless the other is a good deal slower still.
 * A new connection brings little at first and twice as much with every round trip: from far away, the quickest line looks like a slow one. As long as that
 * goes on, so does this, and then it looks `again`, still knowing which was the better one before. If nothing has shown of this one either, `ahead` of any need,
 * because all that has been played was here from an earlier visit, then it is looked at next; unless the second server was the better one before, and will do. */
export async function weigh(file: Wanted, from: Server, ahead = false, again?: Server) {
  if (weighing) return;
  weighing = true;
  const other = (1 - from) as Server, address = servers[other].address(file), way = aside(), road = door(), stop = new AbortController();
  let end = window.setTimeout(() => stop.abort(), 1500); // the time it has for its first byte
  const asked = performance.now(), had = brought(from), was = again ?? better();
  let began = 0, got = 0, before = [had, brought(other)];
  const known = before[1] > 0; // something has come from the other one by now: there is a connection to it
  const parts: [at: number, bytes: number][] = [];
  /** Whether less than that share of it has come in the first half of the time. */
  const opens = (now: number, share: number) => again === undefined && began - asked > FAR && parts.reduce((sum, [at, bytes]) => sum + (at - began < (now - began) / 2 ? bytes : 0), 0) < share * got;
  const close = () => { const now = performance.now(); if (now - began < 1500 && opens(now, 0.45)) end = window.setTimeout(close, 100); else stop.abort(); };
  try {
    const { ok, headers, body } = await fetch(address, { headers: { Range: `bytes=0-${ENOUGH - 1}` }, signal: stop.signal, cache: "no-store", credentials: other && way ? "include" : "omit" });
    const reader = ok && !headers.get("content-type")?.startsWith("text/html") ? body?.getReader() : undefined;
    for (let part = await reader?.read(); part?.value && got < ENOUGH; part = await reader!.read()) {
      count(part.value.byteLength, other, way);
      if (began) { got += part.value.byteLength; parts.push([performance.now(), part.value.byteLength]); continue; }
      began = performance.now();
      before = [brought(from), brought(other)];
      window.clearTimeout(end);
      end = window.setTimeout(close, 800);
    }
  } catch { /* it does not answer, or its time is up */ }
  window.clearTimeout(end);
  stop.abort();
  const lost = from ? !ahead && mendable() && brought(from) === had : known && !began; // nothing has come from the second server
  if (lost) inVain(road);
  weighing = false;
  const told = (performance.getEntriesByName(new URL(address, document.baseURI).href) as PerformanceResourceTiming[]).pop();
  const now = performance.now(), ms = now - began, quick = ms < 300 || (again !== undefined && (told?.encodedBodySize ?? 0) >= ENOUGH); // then there is little to count, but the browser has a clock of its own
  if (told?.responseStart) proves(other, (told.encodedBodySize / (told.responseEnd - told.requestStart)) * 1000);
  const theirs = !quick ? (brought(other) - before[1]) / ms : told?.responseStart ? told.encodedBodySize / (told.responseEnd - told.responseStart || 1) : ENOUGH / (now - asked);
  // It is its connection: the next look tells, on another one. (But if this site has just brought all of its piece and is good for every film, that settles it. It takes
  // less than a quarter of a second then, and of a second server that sends 25 KB a second nothing comes in most of them: the same 400 KB were fetched four or five
  // times, and the cover's film stood there for a second and a half longer, 12-27.)
  if (mendable() && ((from && lost) || way !== aside() || (visit.rgTurned ?? 0) > asked) && !(from && (told?.encodedBodySize ?? got) >= ENOUGH / 2 && 1000 * theirs > GOOD)) return;
  const ours = ahead ? (pace(from) || shown(from)) / 1000 : quick ? (brought(from) - had) / (now - asked) : (brought(from) - before[0] + BLOCK) / ms;
  const [, drain, first] = draining(from), wins = theirs > (first && drain > SOON_GONE ? 0.7 : 1.5) * ours;
  const blind = ahead && !ours;
  if ((!wins || blind) && opens(now, 0.35)) return void weigh(file, from, ahead, was);
  if (blind && theirs && !(was && 1000 * theirs > GOOD)) { show(other, Math.min(MOST, 1000 * theirs)); return void weigh(file, other, true, was); }
  if (wins && !(ahead && 1000 * ours > GOOD)) visit.rgBetter = other;
  else if (better() === was) visit.rgBetter = from; // or something else has decided meanwhile
  // For the next visit: index.html asks the second server first then, for three days. Only if that one is three times as quick as this site has been on this visit at its
  // best: just now there may be nothing to come from here, and so small a piece may have come in one rush. (Of two that were alike the second one was remembered on
  // each first visit, 12-25.) And not if both are slow: what the browser has kept from this site would have to come again from there, for next to nothing (.4 to 1 s
  // became 2.5 with 560 KB a second from either). This site is asked first again once it has shown to be clearly the quicker one. After a look that brought nothing
  // it stays as it is.
  const [here, there] = other ? [ours, theirs] : [theirs, ours], best = Math.max(pace(0), shown(0)) / 1000;
  try { if (better()) { if ((best || !other) && Math.min(MOST / 1000, there) > Math.max(SLOW / 1000, 3 * best, 3 * here)) localStorage.setItem("rg-second-first", `${Date.now()}`); } else if (began && here > 1.5 * there) localStorage.removeItem("rg-second-first"); } catch { /* no memory */ }
  visit.rgWorse = theirs < 0.5 * ours ? other : ours < 0.5 * theirs ? from : undefined; // (either may be: sent round by the second server, which had just lost, three films came at 25 KB a second, 12-27)
  if (1000 * (visit.rgBetter === other ? theirs : from ? ours : 0) > SLOW) visit.rgSlowLine = false;
  visit.rgWeighed = now;
  if (theirs) show(other, Math.min(MOST, 1000 * theirs));
}
/** Whether they have been compared on this visit. */
export const compared = () => visit.rgWeighed !== undefined || quicker() !== undefined;

const sleepers = new Set<() => void>(); // those who wait for the line

/** Resolves after `ms`, or at once when the connection or the tab comes back, or another file that had failed has come. */
export function pause(ms: number) {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(done, navigator.onLine ? ms : Math.max(ms, 15_000));
    const seen = () => { if (!document.hidden) done(); };
    sleepers.add(done);
    function done() {
      sleepers.delete(done);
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

/** Those who wait go on now. */
export const goOn = () => Array.from(sleepers).forEach((wake) => wake());

type Held = { parts: BlobPart[]; size: number; /** Whole, but not the expected file: how often by now. */ odd?: number };
type Rest = (held: Held | null) => void;
const nothing: Held = { parts: [], size: 0 };

/** The whole of the file from one address, going on from `held`, `piece` after piece if it is a large one. What had arrived before a
 * failure goes to `rest`; null says that what was held belongs to no file this server knows. */
async function take(url: string, file: Wanted, held: Held, how: RequestInit, heard: (bytes?: number) => void, rest: Rest, piece: () => number): Promise<Held> {
  let { parts, size } = held.size >= RESUME_FROM && held.size < file.bytes ? held : nothing;
  parts = [...parts];
  try {
    for (;;) {
      const from = size, most = piece(), last = file.bytes - from > 1.5 * most ? from + most - 1 : undefined;
      const response = await fetch(url, { ...how, ...(from || last ? { headers: { Range: `bytes=${from}-${last ?? ""}` } } : {}) });
      heard();
      const total = Number(/\/(\d+)$/.exec(response.headers.get("content-range") ?? "")?.[1]) || file.bytes;
      if (response.status === 416 || (response.status === 206 && total !== file.bytes)) {
        if (from) { [parts, size] = [[], 0]; rest(null); throw new Error(`${url}: another version`); }
        void response.body?.cancel().catch(() => {});
        piece = () => Infinity; // the site has been updated: all of what there is now
        continue;
      }
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      if (response.headers.get("content-type")?.startsWith("text/html")) throw new Error(`${url}: a web page instead`); // of whoever sits on the line
      if (response.status !== 206) [parts, size] = [[], 0]; // it is all of it
      if (response.body) {
        const reader = response.body.getReader();
        for (let next = await reader.read(); !next.done; next = await reader.read()) {
          heard(next.value.byteLength);
          parts.push(next.value);
          size += next.value.byteLength;
        }
      } else {
        const blob = await response.blob();
        parts.push(blob);
        size += blob.size;
      }
      if (response.status !== 206 || size === from || size >= total) return { parts, size };
    }
  } catch (error) {
    if (size) rest({ parts, size });
    throw error;
  }
}

/** Whether this is, to the byte, the file the page was built with. */
async function genuine({ version, check = version, bytes }: Wanted, { parts, size }: Held) {
  if (bytes && size !== bytes) return false;
  if (!check || !crypto.subtle) return true;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await new Blob(parts).arrayBuffer()));
  return Array.from(digest.subarray(0, 5), (byte) => byte.toString(16).padStart(2, "0")).join("") === check;
}

/** Whether a file that is not the expected one is at least a whole one: each kind says how long it is, or how it ends.
 * The kind is told by its first bytes, for there are lines that hand out pictures in another format than was asked for. */
async function whole(file: Blob) {
  const word = async (at: number, littleEndian = false) => new DataView(await file.slice(at, at + 4).arrayBuffer()).getUint32(0, littleEndian);
  try {
    const begins = await word(0);
    if (begins === 0x52494646) return await word(4, true) + 8 <= file.size; // RIFF: WebP
    if (begins === 0x774f4632) return await word(8) <= file.size; // wOF2
    if (begins === 0x89504e47) return await word(file.size - 8) === 0x49454e44; // PNG, IEND
    if (await word(4) === 0x66747970) { // ftyp: AVIF
      let at = 0;
      for (let length = 8; at < file.size && length > 7; at += length) length = await word(at);
      return at <= file.size;
    }
    if (begins >>> 8 === 0xffd8ff) { // JPEG
      const bytes = new Uint8Array(await file.arrayBuffer());
      let at = bytes.length - 1;
      while (at > 0 && !(bytes[at - 1] === 0xff && (bytes[at] === 0xd9 || bytes[at] === 0xda))) at -= 1;
      return bytes[at] === 0xd9; // the last thing in it is the end of a picture, not the beginning of one
    }
    return file.type === "image/svg+xml" && /<\/svg>\s*$/.test(await file.slice(-200).text());
  } catch { return false; }
}

let altered = false; // some file came more than once, whole, and was never the expected one
const gaveWay = new Error("it has given way to another file");

const running = new Set<() => void>(); // the rounds under way
// A page that is being left asks for nothing more. (Firefox has called its requests off by then, each of them has gone to the
// other server instead, and those would go on when the page is gone.)
window.addEventListener("pagehide", ({ persisted }) => { if (!persisted) running.forEach((end) => end()); });

/** One round: one server, the other once that one fails, falls silent or is found to be much the slower, and each once more
 * should both have fallen silent. The first to finish wins. It fails with whatever whole file there was, if it was only not the right one: once
 * it has come a second time, or at once where that has happened before. */
function round(file: Wanted, holding: () => Held, tries: number, rest: Rest, waiting?: () => void) {
  return new Promise<Held>((resolve, reject) => {
    const first = better(), order = (file.spoiled ?? 0) % 2 ? [1 - first, first] : [first, 1 - first];
    let before = [brought(0), brought(1)]; // when the second of them was asked
    const since = (server: Server) => brought(server) - before[server];
    const requests: { stop: () => void }[] = [];
    const began = performance.now();
    let open = 0, over = false;
    let odd: Held | undefined;
    const end = () => { over = true; running.delete(end); requests.forEach(({ stop }) => stop()); };
    running.add(end);
    const ask = (turn: number, most: number) => {
      if (over || turn !== requests.length || turn > most) return;
      if (turn === 1) before = [brought(0), brought(1)];
      open += 1;
      const which = order[turn % 2] as Server, server = servers[which], apart = filled(which), way = aside() !== (which > 0 && apart), asker = door(way), held = holding();
      const controller = new AbortController();
      const asked = performance.now();
      let last = asked, looked = asked, answered = 0, got = held.size >= RESUME_FROM ? held.size : 0;
      let begun = false; // the piece that it is at
      const piece = () => { begun = false; return file.packed ? Infinity : Math.round(pace(which) ? Math.max(PIECE / 3, PIECE_LASTS * pace(which)) : PIECE); };
      const watch = window.setInterval(() => {
        if (file.bytes - got > NEARLY_ALL && file.yields?.()) { end(); reject(gaveWay); return; }
        const now = performance.now();
        if (now - looked > 1000) last = Math.min(now, last + now - looked); // a page that stood still (asleep, busy) has not seen what came
        looked = now;
        const silent = now - last;
        const lost = !answered && silent > OVERTAKEN && server.answers.filter((at) => at > asked).length > 1;
        const patience = begun ? SILENCE : now - lastByte < 1000 ? ANSWER_BUSY : ANSWER;
        if (lost || silent > patience) {
          if (which) inVain(asker);
          if (apart) visit.rgNarrow = true; // there may be only one that works
          waiting?.();
          ask(turn + 1, 3);
          if (which && asker !== door()) ask(turn + 2, 3); // it was the connection
        }
        else if (!turn && now - asked > 1000 && quicker() === 1 - which) ask(1, 1);
        if (silent > GIVE_UP) controller.abort();
      }, 250);
      requests.push({ stop: () => { window.clearInterval(watch); controller.abort(); } });
      const heard = (bytes = 0) => {
        got += bytes;
        begun = true;
        count(file.packed ? bytes * file.packed / file.bytes : bytes, which, way);
        last = lastByte = performance.now();
        if (!answered) { answered = last; server.answers.push(asked); if (server.answers.length > 20) server.answers.shift(); }
        if (file.bytes - got > LARGE) note(which, answered);
      };
      const again = tries + (turn >> 1);
      take(server.address(file, way), file, held, { signal: controller.signal, priority: file.low ? "low" : "auto", cache: again || file.spoiled || held.size ? "reload" : "default", credentials: which ? (way ? "include" : "omit") : (again % 2 > 0) !== apart ? "omit" : "same-origin" }, heard, rest, piece).then(async (got) => {
        if (!await genuine(file, got)) {
          // Cut short without a word: it is gone on with. Of full length, but put together with what was held: neither half is
          // worth keeping.
          const joined = held.size > 0 && got.parts[0] === held.parts[0];
          if (joined || !await whole(new Blob(got.parts, { type: typeOf(file.path) }))) {
            rest(joined && got.size >= file.bytes ? null : got);
            throw new Error(`${file.path}: not a whole file`);
          }
          throw odd = { ...got, odd: (odd?.odd ?? 0) + 1 };
        }
        if (over) return;
        end();
        // One that has brought more in this time has only been busy with that. And one that has brought nothing has lost its connection.
        const cut = first > 0 && mendable() && (!since(first) || (visit.rgTurned ?? 0) > began);
        if (which === first || cut || since(first) > since(which)) misses = 0; else if (order[0] === first && ++misses > 1) { visit.rgBetter = which; visit.rgWeighed = performance.now(); misses = 0; }
        resolve(got);
      }).catch((reason: unknown) => {
        window.clearInterval(watch);
        open -= 1;
        if (over) return;
        const enough = odd && (altered || odd.odd! > 1);
        if (!turn && !enough) ask(1, 1);
        if (!open || enough) { end(); reject(odd ?? reason); }
        else if (turn) window.setTimeout(ask, WAITS[1], turn + 1, 3); // those still open have fallen silent
      });
    };
    ask(0, 0);
  });
}

/** Resolves with the file, however long that takes; `waiting` is called when it takes longer than it should. After two
 * rounds in vain, and after each further one, `otherwise` may have another way to it: then there is nothing to deliver
 * (null). It is not asked once some of the file has come this way: it would get no more of it, and not see that.
 * With a number of `rounds` it gives up after so many (undefined). */
export function deliver(file: Wanted, waiting?: () => void): Promise<Delivered>;
export function deliver(file: Wanted, waiting: () => void, otherwise: () => Promise<boolean>, rounds: number): Promise<Delivered | null | undefined>;
export async function deliver(file: Wanted, waiting?: () => void, otherwise?: () => Promise<boolean>, rounds = Infinity) {
  let held = nothing;
  let came = false; // some of it
  let odd = 0; // whole files that were not this one
  const type = typeOf(file.path);
  let asked = performance.now();
  const took = (tries: number) => `${Math.round((performance.now() - asked) / 1000)} s, ${tries} round${tries > 1 ? "s" : ""}`;
  for (let tries = 0; tries < rounds; tries++) {
    if (tries === 3) report(file.path, `not here yet: ${took(tries)}`);
    if (tries > 1 && !came && await otherwise?.()) {
      report(file.path, `only the browser itself could fetch it: ${took(tries)}`);
      return null;
    }
    if (tries) {
      waiting?.();
      await pause(WAITS[Math.min(tries, WAITS.length - 1)]);
    }
    try {
      const got = await round(file, () => held, tries, (part) => {
        if (part?.size) came = true;
        if (!part) held = nothing; else if (part.size > held.size && part.size < file.bytes) held = part;
      }, waiting);
      if (tries || performance.now() - asked > 20_000) report(file.path, `slow to arrive: ${took(tries + 1)}`);
      if (tries) goOn(); // the line is there again
      return { blob: new Blob(got.parts, { type }), exact: file.bytes > 0 };
    } catch (reason) {
      if (reason === gaveWay) {
        const stopped = performance.now();
        for (let calm = stopped; performance.now() - calm < CALM; await new Promise((go) => { window.setTimeout(go, 300); })) if (file.yields!()) calm = performance.now();
        asked += performance.now() - stopped; // it was not the line that was slow
        tries -= 1;
        continue;
      }
      const other = reason as Held;
      if (!(reason instanceof Error) && other?.size) {
        // The site has been updated since this page was opened, or the line alters its files: after another look, what
        // there is will do.
        came = true;
        held = nothing;
        if ((odd += other.odd ?? 1) > 1 || altered) { altered = true; return { blob: new Blob(other.parts, { type }), exact: false }; }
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
