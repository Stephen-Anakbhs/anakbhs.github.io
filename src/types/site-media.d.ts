// Written by the build (scripts/site-media.ts).
declare module "virtual:site-media" {
  export type PictureEntry = {
    /** Size in pixels. */
    w: number;
    h: number;
    /** Version and bytes of the file itself, and of the AVIF beside it. */
    v: string;
    b: number;
    av?: string;
    ab?: number;
    /** A stand-in as a data: address. */
    mini?: string;
    /** An animated figure, and its first frame as a picture of its own. */
    animated?: 1;
    still?: string;
  };
  export const pictures: Record<string, PictureEntry>;
  /** Version, bytes, length in seconds, and the kilobytes that must be here by each second. */
  export type FilmEntry = { v: string; b: number; s: number; kb: number[] };
  export const films: Record<string, FilmEntry>;
  /** Version and bytes. */
  export const fonts: Record<string, [version: string, bytes: number]>;
  /** The small icons as data: addresses. */
  export const icons: Record<string, string>;
  /** The second server. */
  export const backup: string;
}

/** The script of the bus to be driven (src/drive), a file of the build by itself. */
declare module "virtual:bus-drive" {
  export type Cockpit = typeof import("../drive/cockpit.js");
  /** Where it is; while the site is being worked on, the way to its sources. */
  export const cockpit: { path: string; version: ""; check: string; bytes: number; packed: number } | { here: () => Promise<Cockpit> };
}
