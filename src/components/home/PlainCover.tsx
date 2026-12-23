import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { site } from "../../content/site";
import { getView, pageTop, setView, viewFor } from "../../lib/siteView";
import "../../styles/hero-video.css";

/** The cover should its living half (Hero.tsx) break: the same words standing still over the same film, and any scroll,
 * link or key leads to the content at once. */
export function PlainCover() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [hero] = useState(() => document.getElementById("home")!);

  useLayoutEffect(() => {
    hero.querySelectorAll("[data-early]").forEach((words) => words.remove());
    hero.hidden = false;
    hero.dataset.scrolls = ""; // here the page scrolls by itself
    hero.style.touchAction = "auto";
    return () => { hero.hidden = true; delete hero.dataset.scrolls; hero.style.touchAction = ""; };
  }, [hero]);
  useLayoutEffect(() => {
    const view = viewFor(pathname, hash);
    if (view === getView()) return;
    setView(view);
    if (view === "content") document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start", behavior: "instant" });
    else window.scrollTo({ top: pageTop(), behavior: "instant" });
  }, [pathname, hash]);
  useEffect(() => {
    const leave = () => {
      const here = viewFor(window.location.pathname, window.location.hash) === "cover"; // the address goes ahead of the page
      if (here && getView() === "cover" && window.scrollY > pageTop() + 20) navigate("/#about");
    };
    window.addEventListener("scroll", leave, { passive: true });
    return () => window.removeEventListener("scroll", leave);
  }, [navigate]);

  return createPortal(
    <>
      <div className="hero-content">
        <h1>{site.hero.title}</h1>
        <p className="hero-specialty"><span className="typewriter-line"><span>{site.hero.prefix} <strong>{site.hero.words[0]}</strong></span></span></p>
      </div>
      <a className="scroll-cue" href="#about" aria-label="Scroll to about" onClick={(event) => { event.preventDefault(); navigate("/#about"); }}>
        <ChevronDown size={42} strokeWidth={2.2} />
      </a>
    </>,
    hero,
  );
}
