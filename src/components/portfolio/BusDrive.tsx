import { useEffect, useId, useRef, useState } from "react";
import { cockpit, type Cockpit } from "virtual:bus-drive";
import { deliver, goOn, quick, type Wanted } from "../../lib/delivery";
import { ASKED_FOR, filmIsShort } from "../../lib/pictures";
import { reducedMotion } from "../../lib/reducedMotion";
import { fault } from "../../lib/trouble";
import { noteUse } from "../../lib/visits";
import { Picture } from "../ui/Picture";

const AFTER = 700; // ms: by then the sheet stands
const FILM_FIRST = 10_000; // ms
const ROUNDS = 5; // in which a file may be tried for: then there is a button (a page from before an update would go on for ever)

/** The sheet's film goes first: nothing of this is asked for while that is short of its next seconds. On a line that is not a quick one, what is asked for
 * here would come before the rest of the film, and that would stand still: there it waits until the film plays and is here, or the visitor has gone past it.
 * To one who wants no motion it does not play. */
async function filmFirst(place: Element, until: number, closed: () => boolean) {
  const sheet = place.closest(".project-detail")!, film = sheet.querySelector<HTMLElement>(".transparent-video"), video = film?.querySelector("video");
  const passed = () => film!.getBoundingClientRect().bottom <= sheet.getBoundingClientRect().top;
  const comes = () => film && !quick() && !reducedMotion() && !passed() && performance.now() < until && (film.dataset.playing !== "true" || video?.networkState === 2); // 2: NETWORK_LOADING
  while (!closed() && (filmIsShort() || comes())) await new Promise((go) => { window.setTimeout(go, 200); });
  if (closed()) throw new Error("the sheet has been closed");
}

/** One of the files, or a failure once it has been tried for long enough. */
async function got(file: Wanted) {
  const it = await deliver({ ...file, low: true }, () => {}, async () => false, ROUNDS);
  if (!it) throw new Error(`${file.path}: not to be had`);
  return it.blob;
}

let script: Promise<Cockpit> | undefined;
/** The cockpit's script (src/drive), three.js with it: a file of its own, so that nobody waits for it who does not open the
 * bus. The program runs out of memory, where an address of the site means nothing, and so does this (index.html, data-app). */
const load = () => script ??= (async () => {
  if ("here" in cockpit) return cockpit.here();
  const address = URL.createObjectURL(await got(cockpit));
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
  const [attempt, setAttempt] = useState(1);
  const [failed, setFailed] = useState(0); // the last attempt in vain
  // The still is drawn from the same scene, and high enough for the view at this width (glass-dialog.css).
  const [shape] = useState(() => (matchMedia("(max-width: 712px)").matches ? "narrow" : matchMedia("(max-width: 932px)").matches ? "medium" : "wide"));
  // It comes after what is nearer. To a visitor who saves data that would be never.
  const [later] = useState(() => ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? ASKED_FOR - 9 : 1.5));

  useEffect(() => {
    let leave: (() => void) | undefined, left = false;
    const element = place.current!, until = performance.now() + FILM_FIRST;
    const still = () => filmFirst(element, until, () => left);
    const timer = window.setTimeout(() => {
      // What an earlier opening has asked for in vain is tried for at once, not when its turn would come.
      still().then(goOn).then(load).then(({ openCockpit }) => {
        if (!left) leave = openCockpit(element, { bring: (file) => still().then(() => got({ ...file, yields: filmIsShort })), used: (stick) => noteUse(names[stick], "project:lego-bus") });
      }).catch((error: unknown) => { if (left) return; fault(error); setFailed(attempt); });
    }, attempt > 1 ? 0 : AFTER);
    return () => { left = true; window.clearTimeout(timer); leave?.(); };
  }, [attempt]);

  return (
    <section className="bus-drive" aria-labelledby={id} tabIndex={-1}>
      <h3 id={id}>{title}</h3>
      <p>{text}</p>
      <div className="bus-drive-place" ref={place}>
        <Picture className="bus-drive-still" files={[`/media/derived/bus-drive.${shape}.webp`]} later={later} alt="" />
        <div className="bus-drive-wait" role="status">
          {failed === attempt ? <button type="button" onClick={() => setAttempt(attempt + 1)}>Try again</button> : <span>Loading the bus…</span>}
        </div>
      </div>
    </section>
  );
}
