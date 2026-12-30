// The bus one can drive, in its project's sheet (components/portfolio/BusDrive.tsx): the whole assembly in 3D under the
// layout of the phone screen that drives the real one. It is a script of its own, fetched when that sheet is open; the
// build (scripts/site-media.ts) puts it together with everything it needs, its styles as well.
//
// The model, its mechanisms and its controls are those of the design portfolio (portfolio.renjun.one, studies/bus and
// studies/lab in its sources): scene.js, mesh.js, soup.js, rig.js, parts.js, signs.js, sign-swap.js, the three with the
// mathematics and unpack.js are that code with other imports, so that a change there can be taken over. The files of the
// bus are in public/media/bus.
import { files } from "virtual:bus-files";
import css from "./cockpit.css?inline";
import { driveControls } from "./controls.js";
import routes from "./records/routes.json";
import { openScene } from "./scene.js";

const icon = (...paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
const down = icon("m6 9 6 6 6-6"), up = icon("m18 15-6-6-6 6"), left = icon("m15 18-6-6 6-6"), right = icon("m9 18 6-6-6-6");
const start = icon("M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z", "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0");
const plus = icon("M5 12h14", "M12 5v14"), minus = icon("M5 12h14"), home = icon("M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5");
const expand = icon("m15 15 6 6", "m15 9 6-6", "M21 16v5h-5", "M21 8V3h-5", "M3 16v5h5", "m3 21 6-6", "M3 8V3h5", "M9 9 3 3");
const shrink = icon("m15 15 6 6m-6-6v4.8m0-4.8h4.8", "M9 19.8V15m0 0H4.2M9 15l-6 6", "M15 4.2V9m0 0h4.8M15 9l6-6", "M9 4.2V9m0 0H4.2M9 9 3 3");

const systems = [["all", "Whole bus"], ["doors", "Doors"], ["steering", "Steering"], ["kneeling", "Kneeling"], ["drive", "Rear drive"]];
const bodies = [["solid", "Solid"], ["roof", "Roof off"], ["clear", "See-through"], ["off", "Mechanism only"]];
const switches = (name, key, items) => `<div class="drive-switch" role="group" aria-label="${name}">${items.map(([value, label], n) =>
  `<button type="button" data-${key}="${value}" aria-pressed="${!n}">${label}</button>`).join("")}</div>`;
/** One round button of the phone screen. Pale opens and lowers, steel closes and raises. */
const press = (act, label, name) => `<button type="button" class="drive-press" data-act="${act}" aria-label="${name}"><i class="${act.endsWith("1") ? "drive-pearl" : "drive-steel"}" aria-hidden="true"></i><span>${label}</span></button>`;
const presses = (title, name, ...two) => `<div role="group" aria-label="${name}"><b>${title}</b>${two.join("")}</div>`;
const round = (act, name, ...icons) => `<button type="button" data-do="${act}" title="${name}" aria-label="${name}">${icons.join("")}</button>`;

const markup = `
<div class="drive-screen">
  <div class="drive-mat">
    <div class="drive-stage" tabindex="0" role="group" aria-label="The 51A bus in 3D, with working steering, doors, kneeling, and rear drive. Arrow keys turn the view, plus and minus zoom, Home resets it."></div>
    <p class="drive-hint">Drag to look<span>, WASD to drive</span></p>
    <button class="drive-start" type="button" data-do="start">${start}<span>Start the bus</span></button>
    <p class="drive-failure" role="status"></p>
    <div class="drive-lens" role="group" aria-label="Camera controls">${round("plus", "Zoom in", plus)}${round("minus", "Zoom out", minus)}${round("home", "Reset camera", home)}${round("expand", "Enlarge view", expand, shrink)}</div>
  </div>
  <div class="drive-top">${switches("Mechanism", "system", systems)}${switches("Body", "body", bodies)}</div>
  <div class="drive-panel">
    <div class="drive-stick-box drive-steer">
      <div class="drive-stick drive-across" data-stick="steering" data-home role="slider" tabindex="0" aria-label="Steering" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">${left}<i aria-hidden="true"></i>${right}</div>
      <b>Steer</b>
    </div>
    <div class="drive-middle">
      <div class="drive-signs" data-signs role="group" aria-label="Destination sign">
        <button type="button" data-turn="-1" title="Previous sign" aria-label="Previous sign">${left}</button>
        <button type="button" class="drive-sign-now" data-sign-list aria-expanded="false"><span>Change sign</span><i aria-hidden="true"></i>${down}</button>
        <button type="button" data-turn="1" title="Next sign" aria-label="Next sign">${right}</button>
        <div class="drive-sign-list" role="group" aria-label="Signs I drew for the bus" hidden>${routes.map(([id, no, name, zh], n) =>
          `<button type="button" data-route="${id}" aria-pressed="${!n}" aria-label="${no} to ${name}, ${zh}" title="${no} to ${name}" style="--n:${n}"><i aria-hidden="true"></i></button>`).join("")}</div>
      </div>
      <div class="drive-presses">${presses("Front door", "Front door", press("front:1", "Open", "Open the front door"), press("front:0", "Close", "Close the front door"))
        }${presses("Middle &amp; rear", "Middle and rear doors", press("back:1", "Open", "Open the middle and rear doors"), press("back:0", "Close", "Close the middle and rear doors"))
        }${presses("Kneel", "Kneeling", press("kneel:1", "Lower", "Lower the door side"), press("kneel:0", "Raise", "Raise the door side"))}</div>
    </div>
    <div class="drive-stick-box drive-forth">
      <div class="drive-stick drive-upright" data-stick="drive" data-home role="slider" tabindex="0" aria-orientation="vertical" aria-label="Drive forward or backward" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">${up}<i aria-hidden="true"></i>${down}</div>
      <b>Drive</b>
    </div>
  </div>
</div>
<figcaption data-system-note></figcaption>`;

const blobs = new Map(); // what has come stays for the next time the sheet is opened

/** Whether the line is one that should not carry a model unasked. A long round trip alone (a VPN) reads as 3g and still does. */
function slowLine() {
  const net = navigator.connection;
  return Boolean(net) && (net.saveData || /2g/.test(net.effectiveType || "") || (net.downlink ?? 10) < 0.7);
}
// Chrome on Windows draws well enough without a graphics card. The plain software renderers elsewhere take half a second for
// the whole bus: there the picture stays until the visitor asks. Without WebGL 2 nothing can be drawn at all.
let drawn;
function drawnBy() {
  if (!drawn) {
    const gl = document.createElement("canvas").getContext("webgl2"), info = gl?.getExtension("WEBGL_debug_renderer_info");
    if (!gl) return "nothing"; // it may be able to the next time
    drawn = /swiftshader|llvmpipe|softpipe/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) ? "processor" : "chip";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return drawn;
}

/** Puts the cockpit into `place`, over the still picture there. `bring` fetches one of the site's files, `used` is told what a
 * visitor has done that is no click. Returns the way to take all of it away again. */
export function openCockpit(place, { bring, used }) {
  const over = new AbortController(), { signal } = over;
  const el = Object.assign(document.createElement("figure"), { className: "drive", innerHTML: markup });
  el.dataset.trackItem = "project:lego-bus"; // for the visit log, also in the large view
  el.dataset.state = "idle";
  const $ = (selector) => el.querySelector(selector);
  const mat = $(".drive-mat"), stage = $(".drive-stage"), starter = $(".drive-start"), signs = $("[data-signs]");
  const large = () => el.classList.contains("drive-large"), low = () => el.hasAttribute("data-low");
  // Where the controls stand over the floor the bus is moved up a little; where they come below, down from under the switches.
  const lift = () => (low() ? 0.13 : el.dataset.size === "wide" ? 0.14 : -0.2), margin = () => (low() ? 1.16 : el.dataset.size === "wide" ? 1.04 : 1);
  place.append(Object.assign(document.createElement("style"), { textContent: css }), el);
  place.dataset.there = "";

  const file = (name) => {
    if (!blobs.has(name)) {
      const [version, bytes] = files[name], blob = bring({ path: `/media/bus/${name}`, version, bytes });
      blobs.set(name, blob);
      blob.catch(() => blobs.delete(name));
    }
    return blobs.get(name);
  };
  const picture = async (name) => {
    const image = new Image(), src = URL.createObjectURL(await file(name));
    try {
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error(`${name}: no picture`)); image.src = src; });
      return image;
    } finally { URL.revokeObjectURL(src); }
  };

  let ready = null, pending = false, seen = 0, settle = 0;
  const inView = () => el.dataset.state !== "unavailable" && (large() || seen >= 0.4);
  const knows = () => { el.dataset.knows = ""; }; // how to look and to drive: the hint goes
  const controls = driveControls(el, { picture, start: () => void open(), inView, used: (stick) => { knows(); used(stick); }, signal });

  let fronts = "";
  void file("signs/fronts.webp").then((blob) => { if (!signal.aborted) signs.style.setProperty("--fronts", `url("${fronts = URL.createObjectURL(blob)}")`); }, () => {});

  const refresh = () => {
    const on = !document.hidden && (seen > 0 || large());
    if (!on) controls.pause();
    ready?.active(on);
  };
  const say = (state, words, failure = "") => {
    el.dataset.state = state;
    if (words) starter.querySelector("span").textContent = words;
    $(".drive-failure").textContent = failure;
  };
  async function open() {
    if (ready || pending || signal.aborted || el.dataset.state === "unavailable") return;
    pending = true;
    say("pending", "Loading the bus…");
    try {
      ready = await openScene({ on: { mat, stage, large, margin, home, lost }, lift, signs, file, controls, signal });
      say("ready");
      place.dataset.ready = "";
      refresh();
    } catch (error) {
      if (signal.aborted) return;
      console.warn("The bus could not be drawn.", error);
      say("idle", "Try again");
    } finally { pending = false; }
  }
  const home = () => { controls.p.view += 1; controls.p.wake?.(); };
  /** The browser has taken the drawing away (the graphics driver has begun anew, or the memory is short): the picture is back.
   * While the bus is still being put together, open() sees to that. */
  const lost = () => { if (!ready) return; ready.destroy(); ready = null; delete place.dataset.ready; larger(false); say("idle", "Start the bus"); };

  // ---------- The large view: a dialog over the sheet ----------
  let shell, slot;
  function larger(on) {
    if (on === large()) return;
    const button = $('[data-do="expand"]'), label = on ? "Close enlarged view" : "Enlarge view";
    button.title = label;
    button.setAttribute("aria-label", label);
    if (on) {
      place.style.height = `${place.offsetHeight}px`; // the sheet stays scrolled as it is
      slot = document.createComment("the cockpit's place");
      el.replaceWith(slot);
      shell = Object.assign(document.createElement("dialog"), { className: "drive-shell" });
      shell.setAttribute("aria-label", "Drive the bus");
      shell.dataset.liquidIgnore = "";
      el.classList.add("drive-large");
      shell.append(el);
      document.body.append(shell);
      shell.addEventListener("cancel", (event) => { event.preventDefault(); larger(false); });
      shell.addEventListener("close", () => larger(false));
      shell.showModal();
      sizes.observe(shell);
    } else {
      const was = shell;
      el.classList.remove("drive-large");
      slot.replaceWith(el);
      shell = slot = undefined;
      place.style.height = "";
      sizes.unobserve(was);
      if (was.open) was.close();
      was.remove();
    }
    if (signal.aborted) return;
    fit();
    refresh();
    button.focus({ preventScroll: true });
  }

  function fit() {
    // Where the controls stand in the picture and that is a low one, they have to be smaller. Side by side they need 480px.
    // Enlarged it is the window that counts: one that is too low for the controls below the picture scrolls.
    const { clientWidth: width } = el, { offsetWidth: wide, offsetHeight: high } = shell ?? el;
    const flat = large() ? high < 520 && wide > high && wide >= 480 : width > 820 && mat.clientHeight < 430;
    el.toggleAttribute("data-low", flat);
    el.dataset.size = flat || width > 820 ? "wide" : width > 664 ? "medium" : "narrow";
    el.toggleAttribute("data-tight", width < (flat ? 620 : 330));
    shell?.toggleAttribute("data-scrolls", shell.scrollHeight > shell.clientHeight + 1);
    controls.fit();
    controls.p.wake?.();
  }
  fit();
  const sizes = new ResizeObserver(fit);
  sizes.observe(el);

  stage.addEventListener("pointermove", (event) => { if (event.buttons && ready) knows(); });
  // A ring shows where the keyboard is. Safari draws one as well around what a script has given the focus after a tap.
  el.addEventListener("pointerdown", () => el.toggleAttribute("data-tapped", true), true);
  el.addEventListener("keydown", ({ key }) => { if (/^(Tab|Arrow|Enter$|Escape$| $)/.test(key)) el.removeAttribute("data-tapped"); }, true);
  el.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) { if (stage.contains(event.target) && !ready) void open(); return; }
    if (el.dataset.size !== "wide") knows(); // there the hint lies over the picture
    const act = button.dataset.do;
    if (act === "expand") larger(!large());
    else if (act === "start") void open();
    else if (act === "home") home();
    else if (act) ready?.control(act);
    else controls.click(button);
  });

  // The files come at once: the sheet is open. The bus is put together when the visitor stops at it, not while they scroll past.
  const by = drawnBy(), unasked = () => !slowLine() && by === "chip";
  if (by === "nothing") {
    say("unavailable", "", "This browser can’t show the 3D bus.");
    stage.removeAttribute("tabindex");
    stage.setAttribute("role", "img");
    stage.setAttribute("aria-label", "The 51A bus");
  } else if (unasked()) for (const name of ["bus.bin", "bus-seen.bin", "prints.webp"]) file(name).catch(() => {});
  const look = new IntersectionObserver((looks) => {
    seen = looks[looks.length - 1].intersectionRatio;
    window.clearTimeout(settle);
    if (seen >= 0.4 && !ready && !pending && unasked()) settle = window.setTimeout(() => { if (el.dataset.state === "idle") void open(); }, 450);
    refresh();
  }, { threshold: [0, 0.01, 0.4] });
  look.observe(mat);
  document.addEventListener("visibilitychange", refresh, { signal });

  return () => {
    over.abort();
    larger(false);
    look.disconnect();
    sizes.disconnect();
    window.clearTimeout(settle);
    ready?.destroy();
    ready = null;
    if (fronts) URL.revokeObjectURL(fronts);
    delete place.dataset.ready;
    delete place.dataset.there;
    place.querySelectorAll(":scope > .drive, :scope > style").forEach((part) => part.remove());
  };
}
