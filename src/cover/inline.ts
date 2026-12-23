// The cover's script as index.html carries it (scripts/site-media.ts). The program finds it at window.rgCover (lib/cover.ts).
import { startCover } from "./start";

Object.assign(window, { rgCover: startCover() });
