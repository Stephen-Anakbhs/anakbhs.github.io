/** Puts the cockpit into `place`, over the still picture there. `bring` fetches one of the site's files, `used` is told which
 * stick a visitor has moved, once each. Returns the way to take all of it away again. */
export function openCockpit(place: HTMLElement, links: {
  bring: (file: { path: string; version: string; bytes: number }) => Promise<Blob>;
  used: (stick: "steering" | "drive") => void;
}): () => void;
