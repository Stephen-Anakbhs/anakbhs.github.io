import { useCallback, useEffect, useRef } from "react";
import { reducedMotion } from "../../lib/reducedMotion";
import { fault } from "../../lib/trouble";

// Shared motion for glass sheets that grow out of the element that opened them.
// Everything animates transform/opacity through Web Animations with a sampled
// spring easing, so the compositor runs it even while the main thread is busy.
export type Box = { x: number; y: number; width: number; height: number };

export const boxOf = (element: Element): Box => {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
};

export { reducedMotion };

/** The box drawn in by 4% on each side: where a sheet starts when its card is off screen. */
export const shrink = (box: Box): Box => ({ x: box.x + box.width * 0.04, y: box.y + box.height * 0.04, width: box.width * 0.92, height: box.height * 0.92 });

// A browser that does not know linear() (Safari before 17.2: an iPhone 8 or X for good) refuses the whole animation.
const sampled = typeof CSS !== "undefined" && CSS.supports("animation-timing-function", "linear(0, 1)");

/** Samples a damped spring (unit mass) into a CSS linear() easing and its settle time. */
export function springTiming(stiffness: number, damping: number) {
  const omega = Math.sqrt(stiffness);
  const zeta = damping / (2 * omega);
  const settle = Math.min(1.2, 7 / (zeta * omega));
  const damped = omega * Math.sqrt(Math.max(1e-6, 1 - zeta * zeta));
  const points: string[] = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = (settle * i) / steps;
    const decay = Math.exp(-zeta * omega * t);
    const value = zeta < 1
      ? 1 - decay * (Math.cos(damped * t) + ((zeta * omega) / damped) * Math.sin(damped * t))
      : 1 - decay * (1 + omega * t);
    points.push(`${i === steps ? 1 : value.toFixed(4)} ${((100 * i) / steps).toFixed(1)}%`);
  }
  return { easing: sampled ? `linear(${points.join(", ")})` : zeta < 0.9 ? "cubic-bezier(0.25, 1.15, 0.35, 1)" : "cubic-bezier(0.2, 0.8, 0.25, 1)", duration: Math.round(settle * 1000) };
}

// Open springs past its target a little; close lands firmly (Liquid DOM's menu morph).
export const openMotion = springTiming(240, 24);
export const closeMotion = springTiming(380, 38);

/** Transform that makes an element laid out at `to` (transform-origin 0 0) appear at `from`. */
export const flip = (from: Box, to: Box) =>
  `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width}, ${from.height / to.height})`;

/** Where an image of the given size sits inside `frame` with object-fit: contain. */
export function containBox(frame: Box, width: number, height: number): Box {
  const scale = Math.min(frame.width / width, frame.height / height);
  const w = width * scale;
  const h = height * scale;
  return { x: frame.x + (frame.width - w) / 2, y: frame.y + (frame.height - h) / 2, width: w, height: h };
}

/** Starts transform keyframes from the element's current (possibly mid-animation) transform. */
export const currentTransform = (element: Element) => getComputedStyle(element).transform;

/** A dialog's veil and, where the page draws one too (iOS, glass-dialog.css), the page's: they fade together. */
export function veils(own: HTMLElement): HTMLElement[] {
  const page = document.querySelector<HTMLElement>(".page-veil");
  return page && getComputedStyle(page).display !== "none" ? [own, page] : [own];
}

// The longest takes a good second. A browser that never says that they are over must not leave the page behind a dialog.
const finished = (animations: Animation[]) => Promise.race([
  Promise.all(animations.map(a => a.finished.catch(() => undefined))),
  new Promise(resolve => { window.setTimeout(resolve, 2500); }),
]);

const openDialogs = new Map<HTMLDialogElement, () => void>(); // with what closes each at once
/** Closes whatever is open over the page, without a transition: the page itself is about to move on (Back, say). */
export const closeDialogs = () => { for (const closeNow of [...openDialogs.values()]) closeNow(); };
// Whether the last input was a keyboard: focus that a pointer brought about, by opening a dialog or closing one,
// gets no ring (WebKit shows one for scripted focus), a keyboard user keeps theirs.
let keyboardInput = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (event) => { if (!event.metaKey && !event.ctrlKey && !event.altKey) keyboardInput = true; }, true);
  window.addEventListener("pointerdown", () => { keyboardInput = false; }, true);
}
const withoutRing = (element: HTMLElement) => {
  if (keyboardInput) return;
  element.dataset.quietFocus = "";
  const left = () => {
    if (document.activeElement === element) return; // only the window was: the focus is back here afterwards
    delete element.dataset.quietFocus;
    element.removeEventListener("blur", left);
  };
  element.addEventListener("blur", left);
};
const releaseScrollLock = (dialog: HTMLDialogElement) => {
  if (!openDialogs.delete(dialog)) return;
  document.documentElement.classList.toggle("glass-dialog-open", openDialogs.size > 0);
};

/** For a close button that is there only while it has the focus ring (an iPhone gives it one as the dialog opens): the
 * press would take the ring away, the button with it, and the click would land on nothing. */
export const keepFocus = (event: { preventDefault(): void }) => event.preventDefault();

/**
 * Lifecycle of a modal glass dialog: open as a modal, hide the source element while
 * the sheet stands in for it, animate out, then reveal the source, close, and return
 * focus (not every browser restores it for modal dialogs).
 */
export function useMorphDialog(onClosed: () => void) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusFrame = useRef(0);
  const state = useRef<{ origin?: HTMLElement | null; returnFocus?: HTMLElement | null; closing: boolean; running: Animation[] }>({ closing: false, running: [] });
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;

  // By the time a page has made way for another, its dialog is no longer in dialogRef.
  const closeNow = useCallback((dialog: HTMLDialogElement) => {
    const current = state.current;
    current.running.forEach(animation => animation.cancel());
    current.returnFocus = null;
    if (current.origin) current.origin.style.visibility = "";
    releaseScrollLock(dialog);
    dialog.close();
  }, []);

  const show = useCallback((origin: HTMLElement | null | undefined) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    cancelAnimationFrame(focusFrame.current);
    const current = state.current;
    current.running.forEach(animation => animation.cancel());
    current.running = [];
    if (current.origin && current.origin !== origin) current.origin.style.visibility = "";
    if (!dialog.open) {
      current.returnFocus = origin?.matches("button, a[href], [tabindex]") ? origin
        : origin?.querySelector<HTMLElement>("button, a[href], [tabindex]")
          ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    }
    delete dialog.dataset.settled;
    openDialogs.set(dialog, () => closeNow(dialog));
    document.documentElement.classList.add("glass-dialog-open");
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch (error) {
        releaseScrollLock(dialog);
        throw error;
      }
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && dialog.contains(focused)) withoutRing(focused);
    }
    current.origin = origin;
    current.closing = false;
    if (origin) origin.style.visibility = "hidden";
  }, []);

  const run = useCallback((animations: Animation[]) => {
    const current = state.current;
    current.running = animations;
    return finished(animations).then(() =>
      state.current === current && current.running === animations && Boolean(dialogRef.current?.open));
  }, []);

  const close = useCallback(async (animateOut?: () => Animation[]) => {
    const dialog = dialogRef.current;
    const current = state.current;
    if (!dialog?.open || current.closing) return;
    current.closing = true;
    if (animateOut && !reducedMotion()) {
      let animations: Animation[] = [];
      try { animations = animateOut(); } catch (error) { fault(error); } // closed without them
      current.running.forEach(a => a.cancel());
      if (!await run(animations)) return;
    }
    if (state.current !== current || !current.closing) return;
    if (current.origin) current.origin.style.visibility = "";
    releaseScrollLock(dialog);
    dialog.close();
  }, [run]);

  const handleClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) return;
    if (dialog) {
      releaseScrollLock(dialog);
      delete dialog.dataset.settled;
    }
    const current = state.current;
    current.running.forEach(a => a.cancel());
    if (current.origin) current.origin.style.visibility = "";
    const target = current.returnFocus;
    state.current = { closing: false, running: [] };
    onClosedRef.current();
    // Native dialog focus cleanup and React's close update must finish first. The glass around the source comes back by a
    // transition, hidden still in its first frame, and what is hidden takes no focus: then it is offered again.
    cancelAnimationFrame(focusFrame.current);
    const left = document.activeElement;
    const giveBack = (tries: number) => {
      focusFrame.current = requestAnimationFrame(() => {
        if (!target?.isConnected || dialogRef.current?.open) return;
        const now = document.activeElement;
        if (now && now !== left && now !== document.body && !dialog?.contains(now)) return; // the visitor has moved on
        withoutRing(target);
        target.focus({ preventScroll: true });
        if (document.activeElement === target) return;
        delete target.dataset.quietFocus;
        if (tries) giveBack(tries - 1);
      });
    };
    giveBack(4);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      cancelAnimationFrame(focusFrame.current);
      state.current.running.forEach(animation => animation.cancel());
      if (state.current.origin) state.current.origin.style.visibility = "";
      state.current = { ...state.current, closing: false, running: [] };
      if (dialog) releaseScrollLock(dialog);
    };
  }, []);

  return { dialogRef, state, show, run, close, handleClose };
}
