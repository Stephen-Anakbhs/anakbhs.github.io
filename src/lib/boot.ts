// Runs before anything else of the program (main.tsx imports it first). index.html may have started it twice; the copy
// that comes second stops here.
import { backup } from "virtual:site-media";
import { report } from "./trouble";

const page = window as Window & { rgApp?: true; /** Set by index.html. */ rgServer?: 0 | 1; rgPace?: (number | undefined)[]; rgWhole?: true };
if (location.href === "about:srcdoc") { // the frame at the end of index.html, where scripts inside the page are forbidden: it goes into the page from there
  parent.document.head.append(Object.assign(parent.document.createElement("script"), { type: "module", src: import.meta.url }));
  frameElement!.remove();
  throw new Error("The page has its program now.");
}
if (page.rgApp || document.querySelector(".plain-page")) throw new Error("This page has its program already, or its text instead."); // known to index.html
page.rgApp = true;
performance.mark("rg-program"); // when it began to run, for the visit log: the page's own load event no longer waits for it
document.getElementById("boot-note")?.parentElement!.remove();
if (page.rgServer || import.meta.url.startsWith(backup)) {
  report("the page's program", `came from the second server${page.rgPace?.length ? `; KB a second here and there: ${[0, 1].map((server) => page.rgPace![server] ?? "?").join(", ")}` : ""}`);
}
if (page.rgWhole) report("the page", "its connection died half way; the rest came over another one");

export {};
