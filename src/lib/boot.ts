// Runs before anything else of the program (main.tsx imports it first). index.html may have asked two servers for
// the program; the copy that comes second stops here.
const page = window as Window & { rgApp?: true };
if (page.rgApp) throw new Error("This page has its program already.");
page.rgApp = true;
document.getElementById("boot-note")?.remove();

export {};
