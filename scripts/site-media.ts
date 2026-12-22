// The build's half of the site's media (the page's half: src/lib/pictures.ts, src/lib/delivery.ts).
//   - Every picture, film and font gets a version from its contents, so the page can keep it for good and can tell
//     a whole file from a cut-off or outdated one ("virtual:site-media").
//   - The small icons travel inside the page's script.
//   - index.html carries the page's styles itself and knows where the second server is.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

/** A second server with the same files (cloudflare/media-backup): /<version>/<path>, or /a/<path> for the build's own files. */
export const BACKUP = "https://renjun-media.pages.dev";

const MODULE = "virtual:site-media";
const LIST = "src/content/media.json";

type Listed = { w: number; h: number; from?: string; avif?: 1; mini?: string; still?: string; animated?: 1 };

const avifOf = (path: string) => path.replace(/\.(webp|png|jpe?g)$/, ".avif");

export function siteMedia(): Plugin {
  let root = process.cwd();
  const stamp = (path: string): [string, number] => {
    const bytes = readFileSync(join(root, "public", path));
    return [createHash("sha256").update(bytes).digest("hex").slice(0, 10), bytes.length];
  };
  const listed = () => JSON.parse(readFileSync(join(root, LIST), "utf8")) as Record<string, Listed>;
  const filesIn = (folder: string, type: RegExp) => {
    const directory = join(root, "public", folder);
    return existsSync(directory) ? readdirSync(directory).filter((name) => type.test(name)).map((name) => `/${folder}/${name}`) : [];
  };

  return {
    name: "site-media",
    configResolved(config) { root = config.root; },
    resolveId: (id) => (id === MODULE ? `\0${MODULE}` : undefined),
    load(id) {
      if (id !== `\0${MODULE}`) return;
      this.addWatchFile(join(root, LIST));
      const pictures = Object.fromEntries(Object.entries(listed()).map(([path, { w, h, avif, mini, still, animated }]) => {
        const [v, b] = stamp(path);
        const [av, ab] = avif ? stamp(avifOf(path)) : [];
        return [path, { w, h, v, b, av, ab, mini, still, animated }];
      }));
      const files = Object.fromEntries([...filesIn("media", /\.mp4$/), ...filesIn("fonts", /\.woff2$/)].map((path) => [path, stamp(path)]));
      const icons = Object.fromEntries(filesIn("media/icons", /\.svg$/).map((path) =>
        [path, `data:image/svg+xml,${encodeURIComponent(readFileSync(join(root, "public", path), "utf8").trim())}`]));
      return Object.entries({ backup: BACKUP, pictures, files, icons }).map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`).join("\n");
    },
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        const film = "/media/hero-background-1080p.mp4", light = "/media/hero-background-light.mp4", poster = "/media/hero-video-poster.webp";
        let page = html
          .replaceAll("%MEDIA_BACKUP%", BACKUP)
          .replaceAll("%POSTER_MINI%", listed()[poster]?.mini ?? "")
          .replaceAll("%FILM_VERSION%", stamp(film)[0])
          .replaceAll("%FILM_LIGHT_VERSION%", existsSync(join(root, "public", light)) ? stamp(light)[0] : "");
        if (!bundle) return page;
        // The styles come with the page: one request less before anything can be drawn, and one less that can fail.
        page = page.replace(/<link rel="stylesheet"[^>]*href="\/(assets\/[^"]+\.css)"[^>]*>/g, (link, name: string) => {
          const sheet = bundle[name];
          return sheet?.type === "asset" ? `<style>${String(sheet.source)}</style>` : link;
        });
        // Should the program itself not arrive, index.html asks the second server for it.
        return page.replace(/<script type="module" crossorigin src="(\/assets\/[^"]+)">/, `<script type="module" crossorigin src="$1" data-app onerror="rgBoot()">`);
      },
    },
  };
}
