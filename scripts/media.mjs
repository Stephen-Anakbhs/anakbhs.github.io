// Prepares the site's pictures (src/lib/pictures.ts). Run it after adding or replacing one:
//
//   npm install --no-save sharp && node scripts/media.mjs
//
// For every picture the page shows it writes
//   - a smaller AVIF of the same pixels beside it, where that saves anything (same name, .avif);
//   - for an animated figure, its first frame as a picture of its own (<name>.still.webp and .avif), shown until
//     the megabytes of the animation are all here;
//   - a stand-in small enough to travel inside the page's own script, so there is never an empty box: logos stay
//     readable, photos and wallpapers are a blur of themselves;
// and records them, with each picture's size, in src/content/media.json. The build adds every file's version
// (scripts/site-media.ts). Files that have not changed since the last run are not encoded again.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { default: sharp } = await import("sharp").catch(() => {
  console.error("This script needs sharp, which the site itself does not: npm install --no-save sharp");
  process.exit(1);
});
sharp.cache(false);

const listFile = "src/content/media.json";
const force = process.argv.includes("--force");
const from = (path) => join("public", path);
const previous = existsSync(listFile) ? JSON.parse(readFileSync(listFile, "utf8")) : {};
const list = {};

const avifOf = (path) => path.replace(/\.(webp|png|jpe?g)$/, ".avif");
const digest = (...parts) => parts.reduce((hash, part) => hash.update(part), createHash("sha256")).digest("hex").slice(0, 12);
const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;

// Photographs hide compression better than figures full of thin lines and small type.
const FIGURE = { quality: 76, effort: 8, chromaSubsampling: "4:4:4" };
const PHOTO = { quality: 68, effort: 8, chromaSubsampling: "4:4:4" };
// A wallpaper keeps a quarter of the color samples, all that its WebP original has: with every one of them it looks the
// same and takes up twice the graphics memory (15.6 MB each instead of 7.8).
const WALL = { quality: 72, effort: 7, chromaSubsampling: "4:2:0" };
const GRAINY_WALL = { ...WALL, quality: 62 }; // water, rock, stars, film grain: a third smaller and nothing to see
const BLUR = { width: 36, quality: 60, soft: 1 }; // softened first: enlarged tenfold, the blocks of a small file are what one sees
const LOGO = { width: 136, quality: 35 }; // the logo box is 136 x 88: near enough the real thing

/** `source`: a sharper original of the same framing to encode from; `mini`: the stand-in to make, if any. */
async function picture(path, { encode = PHOTO, source, mini } = {}) {
  const bytes = readFileSync(from(path));
  const { width, height } = await sharp(bytes).metadata();
  const entry = { w: width, h: height };
  if (encode) {
    entry.from = digest(bytes, source ? readFileSync(from(source)) : "", JSON.stringify(encode));
    const target = from(avifOf(path));
    if (!force && previous[path]?.from === entry.from && (!previous[path].avif || existsSync(target))) {
      if (previous[path].avif) entry.avif = 1;
    } else {
      const input = source ? sharp(from(source)).resize(width, height, { fit: "fill", kernel: "lanczos3" }) : sharp(bytes);
      const out = await input.avif(encode).toBuffer();
      if (out.length < bytes.length * 0.88) { writeFileSync(target, out); entry.avif = 1; }
      console.log(`${path}  ${kb(bytes.length)} -> ${entry.avif ? kb(out.length) : `kept (${kb(out.length)})`}`);
    }
  }
  if (mini) {
    // A logo is fitted into its box by height as well.
    const across = mini === LOGO ? Math.min(mini.width, (88 * width) / height) : mini.width;
    let drawn = sharp(bytes).resize(Math.round(Math.min(across, width)), null, { kernel: "lanczos3" });
    if (mini.soft) drawn = sharp(await drawn.png().toBuffer()).blur(mini.soft);
    const small = await drawn.webp({ quality: mini.quality, alphaQuality: 40, effort: 6, smartSubsample: true }).toBuffer();
    entry.mini = `data:image/webp;base64,${small.toString("base64")}`;
  }
  list[path] = entry;
}

/** An animated figure: the thumbnail, its first frame (cut from the larger version), and the version of the viewer. */
async function animation(name) {
  const thumb = `/media/derived/${name}.thumb.webp`, full = `/media/derived/${name}.full.webp`, still = `/media/derived/${name}.still.webp`;
  const first = sharp(from(full), { page: 0, pages: 1 });
  const { width } = await first.metadata();
  if (force || !existsSync(from(still))) {
    writeFileSync(from(still), await first.resize(Math.min(720, width), null, { kernel: "lanczos3" })
      .webp({ quality: 88, effort: 6, alphaQuality: 100, smartSubsample: true }).toBuffer());
  }
  await picture(still, { encode: FIGURE, mini: BLUR });
  for (const path of [thumb, full]) {
    const size = await sharp(from(path), { page: 0, pages: 1 }).metadata();
    list[path] = { w: size.width, h: size.height, animated: 1, ...(existsSync(from(avifOf(path))) ? { avif: 1 } : {}), ...(path === thumb ? { still } : {}) };
  }
}

async function figure(name, original) {
  const large = `/media/derived/${name}.thumb-880.webp`, small = `/media/derived/${name}.thumb-640.webp`;
  await picture(large, { encode: FIGURE, mini: BLUR });
  if (existsSync(from(small))) await picture(small, { encode: FIGURE, source: large });
  await picture(`/media/derived/${name}.full.webp`, { encode: FIGURE, source: original });
}

// ---------- Publications ----------
for (const name of ["pub-brick-but-agile-anim", "pub-high-order-tog-reconstruction", "pub-lagrange-rotation", "pub-shape-transformation-sequence"]) await animation(name);
for (const [name, original] of [
  ["pub-gesturefuse-transparent", "/media/pub-gesturefuse-transparent.webp"], ["pub-marscanon-transparent", "/media/pub-marscanon-transparent.webp"],
  ["pub-rsc-gesturenet-transparent", "/media/pub-rsc-gesturenet-transparent.webp"], ["pub-two-lower-bounds", "/media/pub-two-lower-bounds.png"],
  ["pub-shell-bdf2", "/media/pub-shell-bdf2.png"], ["pub-leapfrog-reconstruction", "/media/pub-leapfrog-reconstruction.png"],
  ["lc4dvit", "/media/lc4dvit.png"], ["pub-mvt-transparent", "/media/pub-mvt-transparent.webp"],
]) await figure(name, original);

// ---------- Projects ----------
for (const [name, encode] of [["hero-bus", PHOTO], ["project-hand", FIGURE]]) {
  await picture(`/media/derived/${name}.thumb-960.webp`, { encode, mini: BLUR });
  await picture(`/media/derived/${name}.thumb-640.webp`, { encode, source: `/media/derived/${name}.thumb-960.webp` });
}
await picture("/media/derived/lego-bus-collage.full.webp", { encode: PHOTO, mini: BLUR });
await picture("/media/derived/pub-brick-but-agile.full.webp", { encode: FIGURE, mini: BLUR });
await picture("/media/wheel-film-poster.webp", { encode: PHOTO, mini: BLUR });
await picture("/media/hand-film-poster.webp", { encode: PHOTO, mini: BLUR });
await picture("/media/bus-film-poster.webp", { encode: PHOTO, mini: BLUR });
// The bus to be driven before it is there, in the three shapes it has (scripts/bus-stills.mjs).
for (const shape of ["wide", "medium", "narrow"]) await picture(`/media/derived/bus-drive.${shape}.webp`, { encode: PHOTO, mini: BLUR });

// ---------- Logos ----------
// The lab's mark is one large picture inside an SVG: cut to the logo box at two and three times its size.
for (const [size, width, height] of [["logo-2x", 272, 176], ["logo-3x", 408, 264]]) {
  const file = from(`/media/derived/psi-lab.${size}.webp`);
  if (force || !existsSync(file)) await sharp(from("/media/logos/psi-lab.svg"), { limitInputPixels: false })
    .resize(width, height, { fit: "inside", kernel: "lanczos3" }).webp({ lossless: true, effort: 6 }).toFile(file);
}
for (const name of ["psi-lab", "tsinghua-air-transparent-hq", "must-highres", "heroes-club-cutout", "fullbrick-transparent"]) {
  await picture(`/media/derived/${name}.logo-3x.webp`, { encode: FIGURE, mini: LOGO });
  await picture(`/media/derived/${name}.logo-2x.webp`, { encode: FIGURE });
}
await picture("/media/logos/bba-hand.webp", { encode: FIGURE, mini: { width: 48, quality: 45 } });

// ---------- People and prizes ----------
await picture("/media/profile-lego-exhibition.jpg", { encode: PHOTO, mini: BLUR });
for (const name of ["president-gold-medal-1", "president-gold-medal-2", "president-gold-medal-3", "first-class-honor-cord-1", "first-class-honor-cord-2",
  "first-class-honor-cord-3", "first-class-honor-cord-4", "institutional-scholarships-1", "institutional-scholarships-2", "institutional-scholarships-3",
  "prcv-outstanding-paper", "afol-best-technic-1", "afol-best-technic-2", "iet-prize-1", "iet-prize-2", "iet-prize-3", "cumcm-second-prize", "hku-best-presentation"]) {
  await picture(`/media/honors/${name}.thumb.webp`, { encode: PHOTO, source: `/media/honors/${name}.full.webp`, mini: BLUR });
  await picture(`/media/honors/${name}.full.webp`, { encode: PHOTO });
}

// ---------- The cover and the wallpapers ----------
// The poster is asked for by the page's markup before any script runs, in the one format every browser reads.
await picture("/media/hero-video-poster.webp", { encode: null, mini: { width: 48, quality: 60, soft: 1 } });
const scenes = [...readFileSync("src/content/scenes.ts", "utf8").matchAll(/"(\/media\/[^"]+\.webp)"/g)].map((match) => match[1]);
const grainy = /marble|aurora|ember|lagoon|ridge|dawn|nebula/;
for (const path of new Set(scenes)) await picture(path, { encode: grainy.test(path) ? GRAINY_WALL : WALL, mini: { width: 48, quality: 60, soft: 1 } });

const sorted = Object.fromEntries(Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(listFile, `${JSON.stringify(sorted, null, 1)}\n`);
const sum = (value) => Object.entries(sorted).reduce((total, [path, entry]) => total + value(path, entry), 0);
console.log(`${Object.keys(sorted).length} pictures; stand-ins ${kb(sum((path, entry) => entry.mini?.length ?? 0))}; without animations, viewer copies and wallpapers ${
  kb(sum((path, entry) => entry.animated || /full|scenes|cold-stone|640|logo-2x/.test(path) ? 0 : statSync(from(entry.avif ? avifOf(path) : path)).size))}`);
