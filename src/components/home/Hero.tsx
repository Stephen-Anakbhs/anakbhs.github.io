import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { site } from "../../content/site";
import { cover } from "../../lib/cover";
import { GlassTextLayer, useGlassText } from "../hero/GlassText";
import { TypewriterLine } from "../hero/TypewriterLine";
import { useCoverSheet } from "./useCoverSheet";
import AnimatedHeroFallback from "./AnimatedHeroFallback";
import "../../styles/hero-video.css";
import "../../styles/cover-sheet.css";
import "../../styles/hero-glass.css";

/** The program's half of the cover. The section itself, its poster and its film are in the page before the program
 * is (index.html, cover/start.ts) and stay there; this fills in the living words and the glass that lifts it. */
export function Hero() {
  const heroRef = useRef(document.getElementById("home"));
  const sheetRef = useRef<HTMLCanvasElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const specialtyRef = useRef<HTMLParagraphElement>(null);
  useGlassText(titleRef);
  useGlassText(specialtyRef);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const fallback = useSyncExternalStore(cover.onChange, () => cover.fallback);

  useLayoutEffect(() => {
    const hero = heroRef.current!;
    hero.querySelectorAll("[data-early]").forEach((words) => words.remove());
    hero.hidden = false;
    return () => { hero.hidden = true; };
  }, []);
  useCoverSheet(heroRef, sheetRef, hash, (href, landed) =>
    navigate(href, { replace: href === location.pathname + location.hash, state: landed ? { landed } : undefined }));

  return createPortal(
    <>
      {fallback && <AnimatedHeroFallback />}
      <canvas ref={sheetRef} className="cover-sheet" aria-hidden="true" data-liquid-ignore="" />
      <div className="hero-content">
        <h1 ref={titleRef}>{site.hero.title}<GlassTextLayer /></h1>
        <p ref={specialtyRef} className="hero-specialty">
          <TypewriterLine prefix={site.hero.prefix} words={site.hero.words} />
          <GlassTextLayer />
        </p>
      </div>
      <div className="hero-grab" aria-hidden="true" />
      <a className="scroll-cue" href="#about" aria-label="Scroll to about">
        <ChevronDown size={42} strokeWidth={2.2} />
      </a>
    </>,
    heroRef.current!,
  );
}
