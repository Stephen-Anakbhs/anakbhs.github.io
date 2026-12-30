import { useEffect, useId, useRef, useState } from "react";
import { cockpit, type Cockpit } from "virtual:bus-drive";
import { deliver } from "../../lib/delivery";
import { filmIsShort } from "../../lib/pictures";
import { fault } from "../../lib/trouble";
import { noteUse } from "../../lib/visits";
import { Picture } from "../ui/Picture";

const AFTER = 700; // ms: by then the sheet stands

let script: Promise<Cockpit> | undefined;
/** The cockpit's script (src/drive), three.js with it: a file of its own, so that nobody waits for it who does not open the
 * bus. The program runs out of memory, where an address of the site means nothing, and so does this (index.html, data-app). */
const load = () => script ??= (async () => {
  if ("here" in cockpit) return cockpit.here();
  const { blob } = await deliver({ ...cockpit, yields: filmIsShort, low: true });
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
  // The still is drawn from the same scene, in the shape it has at this width (glass-dialog.css).
  const [shape] = useState(() => (matchMedia("(max-width: 712px)").matches ? "narrow" : matchMedia("(max-width: 932px)").matches ? "medium" : "wide"));

  useEffect(() => {
    let leave: (() => void) | undefined, left = false;
    const timer = window.setTimeout(() => {
      load().then(({ openCockpit }) => {
        if (left) return;
        leave = openCockpit(place.current!, {
          bring: (file) => deliver({ ...file, yields: filmIsShort, low: true }).then(({ blob }) => blob),
          used: (stick) => noteUse(names[stick], "project:lego-bus"),
        });
      }).catch((error: unknown) => { fault(error); if (!left) setFailed(true); });
    }, AFTER);
    return () => { left = true; window.clearTimeout(timer); leave?.(); };
  }, []);

  return (
    <section className="bus-drive" aria-labelledby={id} tabIndex={-1}>
      <h3 id={id}>{title}</h3>
      <p>{text}</p>
      <div className="bus-drive-place" ref={place}>
        <Picture className="bus-drive-still" files={[`/media/derived/bus-drive.${shape}.webp`]} later={1.5} alt="" />
        <span className="bus-drive-wait" role="status">{failed ? "The 3D bus can’t run in this browser." : "Loading the bus…"}</span>
      </div>
    </section>
  );
}
