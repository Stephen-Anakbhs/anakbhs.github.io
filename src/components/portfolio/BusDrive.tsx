import { useEffect, useId, useRef, useState } from "react";
import { cockpit, type Cockpit } from "virtual:bus-drive";
import { deliver, quick } from "../../lib/delivery";
import { ASKED_FOR, filmIsShort, screensAway } from "../../lib/pictures";
import { fault } from "../../lib/trouble";
import { noteUse } from "../../lib/visits";
import { Picture } from "../ui/Picture";

const AFTER = 700; // ms: by then the sheet stands
const FILM_FIRST = 10_000; // ms
const ROUNDS = 5; // in which a file of the bus may be tried for: then there is a button (a page from before an update would go on for ever)

/** The sheet's film goes first: nothing of this is asked for while that is short of its next seconds. On a line that is not a quick one, what is asked for
 * here would come before the rest of the film, and that would stand still: there it waits until the film plays and is here, or the visitor has gone past it. */
async function filmFirst(place: Element, until: number, closed: () => boolean) {
  const film = place.closest(".project-detail")?.querySelector<HTMLElement>(".transparent-video"), video = film?.querySelector("video");
  const comes = () => film && !quick() && !screensAway(film) && performance.now() < until && (film.dataset.playing !== "true" || video?.networkState === 2); // 2: NETWORK_LOADING
  while (!closed() && (filmIsShort() || comes())) await new Promise((go) => { window.setTimeout(go, 200); });
  if (closed()) throw new Error("the sheet has been closed");
}

let script: Promise<Cockpit> | undefined;
/** The cockpit's script (src/drive), three.js with it: a file of its own, so that nobody waits for it who does not open the
 * bus. The program runs out of memory, where an address of the site means nothing, and so does this (index.html, data-app). */
const load = () => script ??= (async () => {
  if ("here" in cockpit) return cockpit.here();
  const { blob } = await deliver({ ...cockpit, low: true });
  const address = URL.createObjectURL(blob);
  try {
    return await import(/* @vite-ignore */ address) as Cockpit;
  } catch { // scripts from memory are forbidden here
    return await import(/* @vite-ignore */ new URL(cockpit.path, location.href).href) as Cockpit;
  } finally { URL.revokeObjectURL(address); }
})().catch((error: unknown) => { script = undefined; throw error; });

const names = { steering: "Steering stick", drive: "Drive stick" };

/** The bus to be driven, as on its page in the design portfolio. What it needs is fetched once the sheet stands, and lets the
 * sheet's film go first. Until it is here, and wherever it cannot be, there is a picture of it. */
export function BusDrive({ title, text }: { title: string; text: string }) {
  const place = useRef<HTMLDivElement>(null);
  const id = useId();
  const [failed, setFailed] = useState(false);
  // The still is drawn from the same scene, and high enough for the view at this width (glass-dialog.css).
  const [shape] = useState(() => (matchMedia("(max-width: 712px)").matches ? "narrow" : matchMedia("(max-width: 932px)").matches ? "medium" : "wide"));
  // It comes after what is nearer. To a visitor who saves data that would be never.
  const [later] = useState(() => ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? ASKED_FOR - 9 : 1.5));

  useEffect(() => {
    let leave: (() => void) | undefined, left = false;
    const element = place.current!, until = performance.now() + FILM_FIRST;
    const still = () => filmFirst(element, until, () => left);
    const bring = async (file: { path: string; version: string; bytes: number }) => {
      await still();
      const got = await deliver({ ...file, yields: filmIsShort, low: true }, () => {}, async () => false, ROUNDS);
      if (!got) throw new Error(`${file.path}: not to be had`);
      return got.blob;
    };
    const timer = window.setTimeout(() => {
      still().then(load).then(({ openCockpit }) => {
        if (!left) leave = openCockpit(element, { bring, used: (stick) => noteUse(names[stick], "project:lego-bus") });
      }).catch((error: unknown) => { if (left) return; fault(error); setFailed(true); });
    }, AFTER);
    return () => { left = true; window.clearTimeout(timer); leave?.(); };
  }, []);

  return (
    <section className="bus-drive" aria-labelledby={id} tabIndex={-1}>
      <h3 id={id}>{title}</h3>
      <p>{text}</p>
      <div className="bus-drive-place" ref={place}>
        <Picture className="bus-drive-still" files={[`/media/derived/bus-drive.${shape}.webp`]} later={later} alt="" />
        <span className="bus-drive-wait" role="status">{failed ? "The 3D bus can’t run in this browser." : "Loading the bus…"}</span>
      </div>
    </section>
  );
}
