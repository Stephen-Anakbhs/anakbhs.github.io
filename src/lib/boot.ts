// Runs before anything else of the program (main.tsx imports it first). index.html may have asked two servers for
// the program; the copy that comes second stops here.
import { backup } from "virtual:site-media";
import { beginWithSecond } from "./delivery";
import { report } from "./trouble";

const page = window as Window & { rgApp?: true };
if (page.rgApp || document.querySelector(".plain-page")) throw new Error("This page has its program already, or its text instead."); // known to index.html
page.rgApp = true;
document.getElementById("boot-note")?.parentElement!.remove();
if (import.meta.url.startsWith(backup)) {
  beginWithSecond();
  report("the page's program", "came from the second server");
}

export {};
