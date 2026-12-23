// A page opened at a section, or brought to one from the cover, may still be taking shape: its fonts arrive after the
// text has been set in others, lines break elsewhere, and what lies below them moves. A browser keeps its place only
// roughly then, Safari not at all. So the page goes back to its section each time that has moved, until the visitor does
// anything or something else moves the page.
import { pageTail, pageTop } from "./siteView";

const INPUTS = ["touchstart", "pointerdown", "keydown", "wheel", "gesturestart"];
let leave = () => {};

/** The page has other places to go: nothing holds it to a section any more. */
export const leaveSection = () => leave();

/** To be called once the page has been put at the section. */
export function stayAt(section: Element) {
  leave();
  const place = () => section.getBoundingClientRect().top + window.scrollY; // in the document
  const end = () => document.documentElement.scrollHeight - window.innerHeight - pageTail(); // where the page's end rests
  let at = 0, y = 0;
  const arrive = () => {
    // Past its end the page would only come back from there, a moment later (keepPageAtRest).
    if (pageTail() && window.scrollY > end() + 1) window.scrollTo({ top: Math.max(pageTop(), end()), behavior: "instant" });
    at = place();
    y = window.scrollY;
  };
  arrive();
  const look = () => {
    if (!section.isConnected) return leave();
    const now = place();
    if (Math.abs(now - at) >= 1) {
      section.scrollIntoView({ block: "start", behavior: "instant" });
      arrive();
    } else if (Math.abs(window.scrollY - y) > 2) {
      // Thrown to its very top by an iPhone that has just loaded it, the page is about to come back (App.tsx).
      if (window.scrollY < pageTop() / 2 && y > pageTop() * 2) return;
      // The page has become shorter than that, and is on its way to where its end rests now.
      if (y > end() && window.scrollY < y && window.scrollY >= end() - 2) y = window.scrollY;
      else leave();
    }
  };
  const onInput = (event: Event) => { if (!event.defaultPrevented) leave(); }; // not the wheel that lifted the cover
  const sizes = new ResizeObserver(look);
  for (const part of document.querySelectorAll("main section")) sizes.observe(part);
  window.addEventListener("scroll", look, { passive: true });
  for (const type of INPUTS) window.addEventListener(type, onInput, { passive: true });
  leave = () => {
    leave = () => {};
    sizes.disconnect();
    window.removeEventListener("scroll", look);
    for (const type of INPUTS) window.removeEventListener(type, onInput);
  };
}
