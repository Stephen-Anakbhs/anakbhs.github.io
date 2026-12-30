// The build's half of the site's media (the page's half: src/lib/pictures.ts, src/lib/film.ts, src/lib/delivery.ts).
//   - Every picture, film and font gets a version from its contents, so the page can keep it for good and can tell
//     a whole file from a cut-off or outdated one ("virtual:site-media"). Of a film the page also learns how much
//     of it has to be there by which second.
//   - The small icons travel inside the page's script.
//   - The bus to be driven (src/drive) becomes a script of its own ("virtual:bus-drive"), which alone is told of the
//     bus's files ("virtual:bus-files").
//   - index.html carries the page's styles, the cover's player (src/cover/start.ts) and the whole page as plain
//     text (plain-page.ts) itself, and knows where the second server is and what of the program there has to be.
//     All of it that comes after the script that fetches the program is also a file of its own (assets/rest-….txt),
//     should the page's connection die before it is here.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { BlobSource, EncodedPacketSink, Input, MP4, WEBM } from "mediabunny";
import { build, type BuildEnvironmentOptions, type Plugin } from "vite";
import { site } from "../src/content/site";
// @ts-expect-error -- a plain script, also run by hand
import { coarse } from "./film-chunks.mjs";
import { plainPage } from "./plain-page";

/** A second server with the same files (cloudflare/media-backup): /<version>/<path>, or /a/<path> for the build's own files. */
export const BACKUP = process.env.MEDIA_BACKUP || "https://renjun-media.pages.dev";

const MODULE = "virtual:site-media";
const LIST = "src/content/media.json";
const COVER = "/src/cover/inline.ts";
const POSTER = "/media/hero-video-poster.webp";
const DRIVE = "virtual:bus-drive", BUS = "virtual:bus-files", COCKPIT = "/src/drive/cockpit.js";
/** The last thing in the page: opens a template around the frame that follows, where scripts inside the page may run. */
const PUT_AWAY = `<script>window.rgProgram&&document.write("<template>")</script>`;

type Listed = { w: number; h: number; from?: string; avif?: 1; mini?: string; still?: string; animated?: 1 };

const avifOf = (path: string) => path.replace(/\.(webp|png|jpe?g)$/, ".avif");

/** The kilobytes of the file that must have arrived for the picture of each second (0, 1, 2 …) to be there. */
async function needs(bytes: Buffer) {
  const input = new Input({ formats: [MP4, WEBM], source: new BlobSource(new Blob([new Uint8Array(bytes)])) });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("no picture in this film");
  const packets: { time: number; size: number }[] = [];
  for await (const { timestamp, byteLength, sideData } of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
    packets.push({ time: timestamp, size: byteLength + (sideData.alphaByteLength ?? 0) });
  }
  const length = await track.computeDuration();
  input.dispose();
  const head = bytes.length - packets.reduce((sum, { size }) => sum + size, 0);
  const kb = Array.from({ length: Math.ceil(length) + 1 }, (_, second) => {
    let sum = head, last = head;
    for (const { time, size } of packets) { sum += size; if (time <= second + 1e-6) last = sum; }
    return Math.ceil(last / 1000);
  });
  return { s: Math.round(length * 1000) / 1000, kb };
}

/** index.html without its comments and indentation: they are for whoever reads the source. */
const bare = (html: string) => html.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, "")
  .replace(/(<script(?: data-app[^>]*)?>)([\s\S]*?)(<\/script>)/g, (_, open: string, code: string, close: string) =>
    open + code.replace(/(^|\s)\/\/ .*$/gm, "").replace(/\s*\/\*\*? [\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "\n") + close);

export function siteMedia(): Plugin[] {
  let root = process.cwd();
  let serving = false;
  let target: BuildEnvironmentOptions["target"];
  const read = (path: string) => readFileSync(join(root, "public", path));
  const stamp = (path: string): [string, number] => {
    const bytes = read(path);
    return [createHash("sha256").update(bytes).digest("hex").slice(0, 10), bytes.length];
  };
  const listed = () => JSON.parse(readFileSync(join(root, LIST), "utf8")) as Record<string, Listed>;
  // In an order of our own: Windows and Linux each have another, and the two servers' files, built on one of each, would get other names.
  const filesIn = (folder: string, type: RegExp) => {
    const directory = join(root, "public", folder);
    return existsSync(directory) ? readdirSync(directory).filter((name) => type.test(name)).sort().map((name) => `/${folder}/${name}`) : [];
  };

  const lists: Plugin = {
    name: "site-media",
    configResolved(config) { root = config.root; serving = config.command === "serve"; target = config.build.target; },
    resolveId: (id) => (id === MODULE ? `\0${MODULE}` : undefined),
    async load(id) {
      if (id !== `\0${MODULE}`) return;
      this.addWatchFile(join(root, LIST));
      const pictures = Object.fromEntries(Object.entries(listed()).map(([path, { w, h, avif, mini, still, animated }]) => {
        const [v, b] = stamp(path);
        const [av, ab] = avif ? stamp(avifOf(path)) : [];
        return [path, { w, h, v, b, av, ab, mini, still, animated }];
      }));
      const films = Object.fromEntries(await Promise.all(filesIn("media", /\.(mp4|webm)$/).map(async (path) => {
        const [v, b] = stamp(path);
        try {
          if (path.endsWith(".mp4") && coarse(read(path))) this.warn(`${path} starts late on iPhones and in Safari: node scripts/film-chunks.mjs public${path}`);
        } catch (error) { this.warn(`${path}: ${(error as Error).message}`); }
        return [path, { v, b, ...await needs(read(path)) }] as const;
      })));
      const fonts = Object.fromEntries(filesIn("fonts", /\.woff2$/).map((path) => [path, stamp(path)]));
      const icons = Object.fromEntries(filesIn("media/icons", /\.svg$/).map((path) =>
        [path, `data:image/svg+xml,${encodeURIComponent(readFileSync(join(root, "public", path), "utf8").trim())}`]));
      return Object.entries({ backup: BACKUP, pictures, films, fonts, icons }).map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`).join("\n");
    },
  };

  /** The cover's player as a plain script for the page itself. Of the films it is told of its own only. */
  const coverScript = async () => {
    const own: Plugin = { name: "cover-films", enforce: "post", transform: (code, id) => (id !== `\0${MODULE}` ? undefined : code.replace(/^export const films = (.*);$/m, (_, all: string) =>
      `export const films = ${JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(all)).filter(([path]) => path.startsWith("/media/hero-"))))};`)) };
    const result = await build({
      root, configFile: false, logLevel: "warn", publicDir: false, plugins: [lists, own],
      build: { write: false, rollupOptions: { input: join(root, COVER), output: { format: "iife" } } },
    });
    const output = (Array.isArray(result) ? result[0] : result) as { output: { type: string; code?: string }[] };
    const code = output.output.find((file) => file.type === "chunk")?.code;
    if (!code) throw new Error("the cover's player came out empty");
    return code.trim().replaceAll("</script", "<\\/script");
  };

  /** Version and size of each file of the bus. */
  const busFiles: Plugin = {
    name: "bus-files",
    resolveId: (id) => (id === BUS ? `\0${BUS}` : undefined),
    load: (id) => (id !== `\0${BUS}` ? undefined : `export const files = ${JSON.stringify(Object.fromEntries(
      [...filesIn("media/bus", /\.(bin|webp)$/), ...filesIn("media/bus/signs", /\.webp$/)].map((path) => [path.slice("/media/bus/".length), stamp(path)])))};`),
  };

  /** The cockpit with all it needs, three.js above all, in one file. The page fetches it by hand (portfolio/BusDrive.tsx). */
  const busDrive: Plugin = {
    name: "bus-drive",
    resolveId: (id) => (id === DRIVE ? `\0${DRIVE}` : undefined),
    async load(id) {
      if (id !== `\0${DRIVE}`) return;
      if (serving) return `export const cockpit = { here: () => import("${COCKPIT}") };`;
      const result = await build({
        root, configFile: false, logLevel: "warn", publicDir: false, plugins: [busFiles],
        build: { write: false, target, rollupOptions: { input: join(root, COCKPIT), preserveEntrySignatures: "strict", output: { format: "es" } } },
      });
      const { output } = (Array.isArray(result) ? result[0] : result) as { output: { type: string; code?: string }[] };
      if (output.length !== 1 || !output[0].code) throw new Error("the cockpit of the bus has to be one script");
      const code = Buffer.from(output[0].code), check = createHash("sha256").update(code).digest("hex").slice(0, 10), name = `assets/drive-${check}.js`;
      this.emitFile({ type: "asset", fileName: name, source: code });
      // (gzip leaves some 27% of it. To the byte, that would depend on the system as well.)
      return `export const cockpit = ${JSON.stringify({ path: `/${name}`, version: "", check, bytes: code.length, packed: Math.round(code.length * 0.27) })};`;
    },
  };

  let program = { name: "", bytes: 0 };
  const page: Plugin = {
    name: "site-page",
    // The finished files: only now is every address in them.
    writeBundle({ dir }) {
      if (!program.name) return;
      // A wrong size would have every visitor's copy taken for a cut-off one.
      if (statSync(join(dir!, program.name)).size !== program.bytes) this.error(`${program.name} is not the ${program.bytes} bytes index.html expects`);
      const file = join(dir!, "index.html"), html = readFileSync(file, "utf8");
      const rest = html.slice(html.indexOf("</script>", html.indexOf("<script data-app")) + 9, html.indexOf(PUT_AWAY)).trim();
      if (rest.split("</head>").length !== 2 || !rest.endsWith("</script>")) this.error("index.html cannot be taken apart after the script that fetches the program (data-app)");
      const path = `assets/rest-${createHash("sha256").update(rest).digest("hex").slice(0, 10)}.txt`;
      writeFileSync(join(dir!, path), rest);
      writeFileSync(file, html.replace("%REST%", `/${path}`).replace("%REST_LENGTH%", String(rest.length)));
    },
    transformIndexHtml: {
      order: "post",
      async handler(html, { bundle }) {
        // The words come from the program's own content, so that the two cannot disagree.
        const { title, prefix, words: [word] } = site.hero;
        const inPlace = serving || !bundle; // the program is a plain script tag then
        const whole = (inPlace ? html.replace(/<script data-app[\s\S]*?<\/script>/, "") : bare(html))
          .replace("%PLAIN_PAGE%", plainPage)
          .replaceAll("%MEDIA_BACKUP%", () => BACKUP).replaceAll("%FONT_VERSION%", () => stamp("/fonts/inter-latin.woff2")[0])
          .replaceAll("%COVER_STAND_IN%", () => listed()[POSTER]?.mini ?? "").replaceAll("%COVER_POSTER_VERSION%", () => stamp(POSTER)[0])
          .replaceAll("%COVER_LIGHT%", () => `/media/hero-background-light.mp4?v=${stamp("/media/hero-background-light.mp4")[0]}`)
          .replaceAll("%COVER_LIGHT_THERE%", () => `${BACKUP}/${stamp("/media/hero-background-light.mp4")[0]}/media/hero-background-light.mp4`)
          .replaceAll("%COVER_TITLE%", () => title).replaceAll("%COVER_PREFIX%", () => prefix).replaceAll("%COVER_WORD%", () => word);
        const cover = /<script data-cover>(.*?)<\/script>/;
        if (inPlace) return whole.replace(cover, () => `<script type="module" src="${COVER}"></script>`);
        const player = await coverScript();
        const [tag = "", path = ""] = /<script type="module" crossorigin src="(\/assets\/[^"]+)"><\/script>\s*/.exec(whole) ?? [];
        const chunk = bundle[path.slice(1)];
        if (chunk?.type !== "chunk") throw new Error("the program's script tag is not where it was");
        const code = Buffer.from(chunk.code);
        program = { name: chunk.fileName, bytes: code.length };
        return whole
          .replace(cover, (_, first: string) => `<script>${first}\n${player}</script>`)
          // The styles come with the page: one request less before anything can be drawn, and one less that can fail.
          .replace(/<link rel="stylesheet"[^>]*href="\/(assets\/[^"]+\.css)"[^>]*>/g, (link, name: string) => {
            const sheet = bundle[name];
            return sheet?.type === "asset" ? `<style>${String(sheet.source)}</style>` : link;
          })
          // The page fetches the program itself (data-app in index.html). Where scripts inside the page are forbidden, by an
          // extension or a company's network, a frame at its end does (lib/boot.ts); it is put away where they are not. A
          // script tag in its place would be looked ahead for: Firefox fetches those, put away or not, and waits for them.
          .replace(tag, "")
          .replaceAll("%PROGRAM%", path).replace("%PROGRAM_BYTES%", String(code.length)).replace("%PROGRAM_PACKED%", String(gzipSync(code).length))
          .replace("</body>", () => `${PUT_AWAY}<iframe hidden srcdoc="<script type=module src=${path}></script>"></iframe></template>\n</body>`);
      },
    },
  };

  return [lists, busFiles, busDrive, page];
}
