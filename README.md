# anakbhs.github.io

Design-forward personal homepage for `renjun.one`.

## Stack

- Vite + React + TypeScript
- React Router for pages
- Markdown blog posts loaded from `src/content/blog`
- Three.js through `@react-three/fiber`
- GitHub Pages build workflow in `.github/workflows/pages.yml`

## Commands

```powershell
npm install
npm run dev
npm run build
npm run typecheck
```

Build output is in `dist/`. The GitHub Pages workflow publishes this directory.
For GitHub Actions deployment, select **GitHub Actions** as the Pages source and
set the custom domain to `renjun.one` in the repository's Pages settings; Actions
deployment does not use `CNAME` to configure the domain. The root `CNAME` and
`public/CNAME` also record the intended domain for branch-based publishing.

`anakbhs.com` and `www.anakbhs.com` are intended to redirect to `renjun.one`.
This requires a redirect service that accepts HTTPS on the old domain; changing
DNS alone does not create an HTTP redirect. Apply the live domain changes when
the site is ready for release.

Unpublished full manuscripts are retained locally in `.private/papers/`.
This directory is ignored by Git and excluded from the production build. Keep
manuscripts out of `public/` until their full text is approved for publication.

## Homepage Media and Publications

The cover (picture, film, name) is in the page's own markup and starts before the program
arrives: `src/cover/start.ts`, which `vite build` writes into `index.html`. Its film is
`COVER_FILM` in `src/lib/film.ts`, with a light version for slow lines; the poster remains
visible when reduced motion is enabled. Films begin when the line can carry them to the end;
of several, the one nearest to the middle of the screen arrives first, and one the visitor has
left stops arriving while something in front of them is short of the line.

A project's card film is four files: `<name>-film-card.mp4`, a clear `.webm` for browsers that
show it, and a `-light` copy of each for slow lines. In Chromium the program fetches the
beginnings of a row's films, as much of each as will carry it to its end on the line as measured,
and then sets them off together. No film is asked for whole before the line is known: behind a
proxy, whatever has been asked for still arrives after it is called off, and everything else waits
for it.

Pictures are named in `src/content/*.ts` as before. After adding or replacing one, run

    npm install --no-save sharp && node scripts/media.mjs

which writes its AVIF, its stand-in and its size (`src/content/media.json`). `Picture` fetches
them (`src/lib/pictures.ts`, `src/lib/delivery.ts`): asked again on a silent or broken
connection, from a second server if the first does not answer, checked against their digest,
and kept in the browser for the next visit. Until a picture is here its stand-in is shown.

After adding or replacing a film (one track, `ffmpeg -an -movflags +faststart`), run

    node scripts/film-chunks.mjs public/media/<film>.mp4

It encodes nothing anew. It lays the pictures out in chunks of half a second, without which an
iPhone on a slow line sits on seconds of film before it plays them. The build warns if this
was forgotten.

The bus that can be driven, below the video in its project's sheet, is `src/drive`: the bus of the design
portfolio (portfolio.renjun.one) with the same model, mechanisms and controls, in a cockpit made for the
sheet. The build puts it into a script of its own (`assets/drive-….js`, three.js with it), which is fetched
with the files in `public/media/bus` once that sheet is open; nobody else pays for it. Until it is there, and
wherever WebGL 2 is not, a picture of it is shown. After a change to what the scene shows, take those
pictures again (`scripts/bus-stills.mjs`).

The second server is a copy of the published files on Cloudflare Pages
(`renjun-media.pages.dev`, `cloudflare/media-backup/`). **After every release** build the same
commit and run `npm run backup`: without it the second server still answers, by fetching the
new files from the site itself, but cannot stand in for a site that is down. The names of the
program's files depend on the line ends of the sources, so the script refuses a checkout with
Windows ones (`.gitattributes` keeps them out).

A release takes the program that was live until then along beside the new one
(`scripts/keep-live-program.mjs`, run by `pages.yml`), for pages opened just before it. A page
older than that loads itself anew.

## When Something Is Missing

The page holds without its program: `scripts/plain-page.ts` writes everything it says into
`index.html` as plain text, for visitors without scripts and wherever the program does not
arrive or cannot run (browsers from before 2021 get it at once). A part that breaks takes only itself away (`src/components/ui/Boundary.tsx`)
and is reported with the visit (`src/lib/trouble.ts`). Printing has a sheet of its own
(`src/styles/print.css`).

The page itself can stop half way, too, when its connection dies. All of it that comes after the
script that fetches the program is therefore also a file (`assets/rest-….txt`, written by
`scripts/site-media.ts`), and a page that has not grown for a second is completed from there
(`data-app` in `index.html`).

Browsers from early 2022 on are supported (`build.target` in `vite.config.ts`). Newer CSS
needs something to fall back on: a value with `var()` in it that a browser does not know takes
the whole declaration with it. The two `@font-face` rules stay in their own `<style>` in
`index.html`; next to other rules they make the text flicker when the window is resized.

Four things browsers would do by themselves and the page does not let them:

- Darken a light background and leave its wallpaper light (Android's dark theme for pages, Dark
  Reader): light scenes are `color-scheme: only light`, and `index.html` carries `darkreader-lock`.
- Play a film over the whole screen, as an app's own browser on an iPhone may: there `play()` is
  never called (`playsInPage` in `src/lib/film.ts`), and the pictures are drawn one by one.
- Lose the section an address names when the fonts arrive after the page has gone there: it is
  held (`src/lib/stayAt.ts`) until the visitor does anything at all.
- Stand still for good, as Safari does when its graphics process goes while a page that asked to
  be told of a film's frames (`requestVideoFrameCallback`) draws them with WebGL: there the page
  goes by the clock (`tellsFrames` and `frameAt` in `src/lib/film.ts`: thirty frames a second).

## Authors

Each author has a full `name`, with optional `equalContribution` and `corresponding`
flags rendered as superscript `*` and dagger markers. Submitted papers are labeled separately
from published work in their venue text.

## Glass and Runtime Checks

Shared glass presets and adjustable properties are documented in
[docs/glass-interface.md](docs/glass-interface.md). All page-level glass uses
`GlassSurface`; the retained upstream library is patched locally under `vendor`.

`npm run check:ui` walks the running local site in Playwright's own Chromium, WebKit and
Firefox; the other `scripts/verify-*.mjs` check one part each. See the interface document
for URL arguments, fixture behavior and output locations.

Measured before/after results, reference-source notes and verification limits
are recorded in [docs/runtime-performance.md](docs/runtime-performance.md).
