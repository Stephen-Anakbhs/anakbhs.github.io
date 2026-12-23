// The build's half of the site's media (the page's half: src/lib/pictures.ts, src/lib/film.ts, src/lib/delivery.ts).
//   - Every picture, film and font gets a version from its contents, so the page can keep it for good and can tell
//     a whole file from a cut-off or outdated one ("virtual:site-media"). Of a film the page also learns how much
//     of it has to be there by which second.
//   - The small icons travel inside the page's script.
//   - index.html carries the page's styles, the cover's player (src/cover/start.ts) and the whole page as plain
//     text (plain-page.ts) itself, and knows where the second server is.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BlobSource, EncodedPacketSink, Input, MP4, WEBM } from "mediabunny";
import { build, type Plugin } from "vite";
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

export function siteMedia(): Plugin[] {
  let root = process.cwd();
  let serving = false;
  const read = (path: string) => readFileSync(join(root, "public", path));
  const stamp = (path: string): [string, number] => {
    const bytes = read(path);
    return [createHash("sha256").update(bytes).digest("hex").slice(0, 10), bytes.length];
  };
  const listed = () => JSON.parse(readFileSync(join(root, LIST), "utf8")) as Record<string, Listed>;
  const filesIn = (folder: string, type: RegExp) => {
    const directory = join(root, "public", folder);
    return existsSync(directory) ? readdirSync(directory).filter((name) => type.test(name)).map((name) => `/${folder}/${name}`) : [];
  };

  const lists: Plugin = {
    name: "site-media",
    configResolved(config) { root = config.root; serving = config.command === "serve"; },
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

  /** The cover's player as a plain script for the page itself. */
  const coverScript = async () => {
    const result = await build({
      root, configFile: false, logLevel: "warn", publicDir: false, plugins: [lists],
      build: { write: false, rollupOptions: { input: join(root, COVER), output: { format: "iife" } } },
    });
    const output = (Array.isArray(result) ? result[0] : result) as { output: { type: string; code?: string }[] };
    const code = output.output.find((file) => file.type === "chunk")?.code;
    if (!code) throw new Error("the cover's player came out empty");
    return code.trim().replaceAll("</script", "<\\/script");
  };

  const page: Plugin = {
    name: "site-page",
    transformIndexHtml: {
      order: "post",
      async handler(html, { bundle }) {
        // The words come from the program's own content, so that the two cannot disagree.
        const { title, prefix, words: [word] } = site.hero;
        const whole = html
          .replace("%PLAIN_PAGE%", plainPage)
          .replaceAll("%MEDIA_BACKUP%", () => BACKUP)
          .replaceAll("%COVER_STAND_IN%", () => listed()[POSTER]?.mini ?? "").replaceAll("%COVER_POSTER_VERSION%", () => stamp(POSTER)[0])
          .replaceAll("%COVER_TITLE%", () => title).replaceAll("%COVER_PREFIX%", () => prefix).replaceAll("%COVER_WORD%", () => word);
        if (serving || !bundle) return whole.replace("<script data-cover></script>", () => `<script type="module" src="${COVER}"></script>`);
        const player = await coverScript();
        return whole
          .replace("<script data-cover></script>", () => `<script>${player}</script>`)
          // The styles come with the page: one request less before anything can be drawn, and one less that can fail.
          .replace(/<link rel="stylesheet"[^>]*href="\/(assets\/[^"]+\.css)"[^>]*>/g, (link, name: string) => {
            const sheet = bundle[name];
            return sheet?.type === "asset" ? `<style>${String(sheet.source)}</style>` : link;
          })
          // Should the program itself not arrive, index.html asks the second server for it.
          .replace(/<script type="module" crossorigin src="(\/assets\/[^"]+)">/, `<script type="module" crossorigin src="$1" data-app onerror="window.rgBoot?rgBoot():rgFailed=1">`);
      },
    },
  };

  return [lists, page];
}
