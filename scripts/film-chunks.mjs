// Gathers the pictures of a film into chunks of half a second. Nothing is encoded anew: only the film's table of
// contents changes. ffmpeg makes chunks of up to a megabyte, and Apple's player counts what has arrived in whole
// chunks, so that on a slow line it sits on seconds of film without playing them. Run it after adding or replacing a
// film (the build says so if it was forgotten):
//
//   node scripts/film-chunks.mjs public/media/<film>.mp4 …
//
// The film must have one track and its table of contents in front (ffmpeg -an -movflags +faststart).
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SECONDS = 0.5;
const NESTED = ["moov", "trak", "mdia", "minf", "stbl"];

function boxes(data) {
  const found = [];
  for (let at = 0; at < data.length;) {
    const size = data.readUInt32BE(at);
    if (size < 8 || at + size > data.length) throw new Error("a box of a kind this script does not know");
    found.push({ kind: data.toString("latin1", at + 4, at + 8), body: data.subarray(at + 8, at + size) });
    at += size;
  }
  return found;
}
const box = (kind, body) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(kind, 4, "latin1");
  return Buffer.concat([head, body]);
};
const table = (...rows) => {
  const body = Buffer.alloc(4 + 4 * rows.flat().length + 4);
  body.writeUInt32BE(rows.length, 4);
  rows.flat().forEach((value, i) => body.writeUInt32BE(value, 8 + 4 * i));
  return body;
};
const words = (data, at, count) => Array.from({ length: count }, (_, i) => data.readUInt32BE(at + 4 * i));

/** Where every picture lies in the file, how large it is, and how many of them a chunk may hold. */
function contents(data) {
  const inside = (body, ...path) => path.reduce((within, kind) => {
    const one = boxes(within).find((candidate) => candidate.kind === kind);
    if (!one) throw new Error(`no "${kind}" in it: not a film this script knows (ffmpeg -c:v libx264 -an -movflags +faststart)`);
    return one.body;
  }, body);
  const moov = inside(data, "moov");
  if (boxes(moov).filter(({ kind }) => kind === "trak").length !== 1) throw new Error("more than one track: export the film without sound");
  const mdhd = inside(moov, "trak", "mdia", "mdhd"), stbl = inside(moov, "trak", "mdia", "minf", "stbl");
  const [stsz, stco, stsc, stts] = ["stsz", "stco", "stsc", "stts"].map((kind) => inside(stbl, kind));
  const count = stsz.readUInt32BE(8), each = stsz.readUInt32BE(4);
  const sizes = each ? Array(count).fill(each) : words(stsz, 12, count);
  const starts = words(stco, 8, stco.readUInt32BE(4));
  const runs = Array.from({ length: stsc.readUInt32BE(4) }, (_, i) => words(stsc, 8 + 12 * i, 3));
  if (runs.some(([, , description]) => description !== 1)) throw new Error("joined from films of different kinds: encode it in one piece");
  const places = [];
  runs.forEach(([first, amount], i) => {
    for (let chunk = first; chunk < (runs[i + 1]?.[0] ?? starts.length + 1); chunk += 1) {
      for (let at = starts[chunk - 1], k = 0; k < amount; k += 1) { places.push(at); at += sizes[places.length - 1]; }
    }
  });
  if (places.length !== count || places.some((at, i) => i && at !== places[i - 1] + sizes[i - 1])) throw new Error("the pictures do not lie one after the other");
  return { places, sizes, most: runs.reduce((largest, [, amount]) => Math.max(largest, amount), 0), wanted: Math.max(1, Math.round((SECONDS * mdhd.readUInt32BE(mdhd[0] ? 20 : 12)) / stts.readUInt32BE(12))) };
}

/** Whether the film still lies in the large chunks ffmpeg makes. */
export function coarse(data) {
  const { most, wanted } = contents(data);
  return most > wanted;
}

export function regathered(data) {
  const { places, sizes, wanted } = contents(data);
  const full = Math.floor(places.length / wanted), rest = places.length % wanted, chunks = full + (rest ? 1 : 0);
  const stsc = table(...(full ? [[1, wanted, 1]] : []), ...(rest ? [[chunks, rest, 1]] : []));
  // The table of contents grows, and all that follows it moves by as much.
  const rebuilt = (kind, body, moved) => box(kind, NESTED.includes(kind) ? Buffer.concat(boxes(body).map((one) => rebuilt(one.kind, one.body, moved)))
    : kind === "stco" ? table(...Array.from({ length: chunks }, (_, i) => [places[i * wanted] + moved])) : kind === "stsc" ? stsc : body);
  const all = boxes(data), moov = all.find(({ kind }) => kind === "moov").body;
  if (all.findIndex(({ kind }) => kind === "moov") > all.findIndex(({ kind }) => kind === "mdat")) throw new Error("its table of contents is at the end: ffmpeg -c copy -movflags +faststart");
  const moved = rebuilt("moov", moov, 0).length - moov.length - 8;
  const film = Buffer.concat(all.map(({ kind, body }) => (kind === "moov" ? rebuilt(kind, body, moved) : box(kind, body))));
  places.forEach((at, i) => { if (Buffer.compare(film.subarray(at + moved, at + moved + sizes[i]), data.subarray(at, at + sizes[i]))) throw new Error(`picture ${i} would be lost`); });
  return film;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const path of process.argv.slice(2)) {
    try {
      const data = readFileSync(path);
      if (!coarse(data)) { console.log(`${path}: nothing to do`); continue; }
      const film = regathered(data);
      writeFileSync(path, film);
      console.log(`${path}: chunks of half a second, ${film.length - data.length} bytes more`);
    } catch (error) {
      console.error(`${path}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
