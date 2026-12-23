import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { site } from "../../content/site";
import { Boundary } from "../ui/Boundary";
import { GlassSurface } from "../ui/GlassSurface";
import { LiquidNavigation } from "./LiquidNavigation";
import { GlassScrollbar } from "./GlassScrollbar";
import { SceneBackdrop } from "./SceneBackdrop";
import { SceneButton } from "./SceneButton";
import { useScene } from "../../content/scenes";
import { getView, onViewChange, pageTop } from "../../lib/siteView";
import "../../styles/site-background.css";
import "../../styles/readability.css";
import "../../styles/scene.css";

export function SiteShell({ children }: PropsWithChildren) {
  const [tone, setTone] = useState<"light" | "dark">("dark");
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const pendingSection = useRef<string | null>(null);
  const refreshScrollState = useRef<() => void>(() => {});
  const [menuOpen, setMenuOpen] = useState(() => window.matchMedia("(min-width: 641px)").matches);
  const menuButton = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const darkScene = useScene().mode === "dark";

  const selectSection = (id: string) => {
    pendingSection.current = id;
    setActiveSection(id);
    refreshScrollState.current();
  };
  // The homepage cover (useCoverSheet) takes over section links and plays its transition before
  // the page moves; it reports the choice here so the navigation reflects it at once, as
  // synchronously as a click handled by the link itself would.
  const selectRef = useRef(selectSection);
  selectRef.current = selectSection;
  useEffect(() => {
    const onSelect = (event: Event) => flushSync(() => selectRef.current((event as CustomEvent<string>).detail));
    document.addEventListener("rg-section-select", onSelect);
    return () => document.removeEventListener("rg-section-select", onSelect);
  }, []);

  useEffect(() => {
    if (location.pathname !== "/") pendingSection.current = null;
    refreshScrollState.current();
  }, [location.key]);
  // Back or Forward while the page was still on its way there: it goes elsewhere now.
  useEffect(() => {
    const onPop = () => {
      pendingSection.current = null;
      refreshScrollState.current();
      if (window.matchMedia("(max-width: 640px)").matches) setMenuOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    let frame = 0;
    let measureLayout = true;
    let sections: { id: string; top: number }[] = [];
    const updateTone = () => {
      const y = window.scrollY;
      if (measureLayout) {
        sections = Array.from(document.querySelectorAll<HTMLElement>("main [data-nav-section]"), (section) => ({
          id: section.dataset.navSection || "home", top: section.getBoundingClientRect().top + y,
        }));
        measureLayout = false;
      }
      const cover = location.pathname === "/" && getView() === "cover";
      setScrolled(!cover && y - pageTop() > 96);
      setTone(cover ? "dark" : "light");
      const pending = pendingSection.current;
      if (pending) {
        // A click selects its destination immediately; sections crossed by the
        // smooth scroll must not pull the lens away from that destination.
        const target = location.pathname === "/" && pending !== "home" ? document.getElementById(pending) : null;
        if (pending === "home") {
          if (cover) pendingSection.current = null;
        } else if (target && !cover) {
          const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
          const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          const targetY = Math.max(0, Math.min(maxY, target.getBoundingClientRect().top + y - margin));
          if (Math.abs(y - targetY) <= 2) pendingSection.current = null;
        }
        setActiveSection(pending);
      } else if (location.pathname === "/") {
        const marker = Math.min(window.innerHeight * 0.3, 220);
        let current = cover ? "home" : sections[0]?.id ?? "about";
        if (!cover) sections.forEach((section) => {
          if (section.top <= y + marker) current = section.id;
        });
        setActiveSection(current);
      } else {
        setActiveSection(location.pathname.replace(/\/+$/, "") === "/publications" ? "publications" : "");
      }
      frame = 0;
    };
    const scheduleUpdate = () => {
      if (!frame) frame = requestAnimationFrame(updateTone);
    };
    const scheduleMeasure = () => { measureLayout = true; scheduleUpdate(); };
    const releaseSelection = () => {
      if (!pendingSection.current) return;
      pendingSection.current = null;
      scheduleUpdate();
    };
    const interruptScroll = () => {
      if (!pendingSection.current) return;
      releaseSelection();
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
    };
    // What the cover has kept for itself (useCoverSheet) moves nothing here.
    const onWheel = (event: WheelEvent) => { if (!event.defaultPrevented) interruptScroll(); };
    const onPress = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".site-header")) return;
      interruptScroll();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.defaultPrevented) return;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) interruptScroll();
    };
    refreshScrollState.current = scheduleUpdate;
    scheduleUpdate();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("scrollend", releaseSelection);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onPress, { passive: true });
    window.addEventListener("pointerdown", onPress, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", scheduleMeasure);
    const stopView = onViewChange(scheduleMeasure);
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      stopView();
      refreshScrollState.current = () => {};
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("scrollend", releaseSelection);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onPress);
      window.removeEventListener("pointerdown", onPress);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", scheduleMeasure);
      observer.disconnect();
    };
  }, [location.pathname]);

  useEffect(() => {
    const compact = window.matchMedia("(max-width: 640px)");
    const update = () => setMenuOpen(!compact.matches);
    compact.addEventListener("change", update);
    return () => compact.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(max-width: 640px)").matches) setMenuOpen(false);
  }, [location.key]);

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content" data-liquid-ignore="">Skip to content</a>
      <Boundary><SceneBackdrop /></Boundary>
      <Boundary onBreak={() => document.documentElement.removeAttribute("data-overlayscrollbars-initialize")}>
        <GlassScrollbar tone={darkScene ? "light" : "dark"} />
      </Boundary>
      <header className={`site-header${scrolled ? " is-scrolled" : ""}`} data-tone={darkScene ? "dark" : tone} data-menu-open={menuOpen} data-liquid-ignore="" aria-label="Primary navigation"
        onKeyDown={(event) => {
          if (event.key === "Escape" && menuOpen) {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}>
        <Boundary><SceneButton tone={darkScene ? "dark" : tone} /></Boundary>
        {location.pathname !== "/" && (
          <Link className="brand" to="/#home" aria-label={`${site.name} home`}>
            {site.shortName}
          </Link>
        )}
        <div id="site-navigation" className="nav-reveal" inert={!menuOpen} aria-hidden={!menuOpen}>
          <GlassSurface material="navigation" className="header-navigation" tone={darkScene ? "dark" : tone} data-open={menuOpen}>
            <Boundary instead={<nav className="nav-links" aria-label="Sections">
              {site.nav.map(({ id, href, label }) => (
                <Link key={id} to={href} className={activeSection === id ? "active" : undefined} onClick={() => selectSection(id)}><span className="nav-label">{label}</span></Link>
              ))}
            </nav>}>
              <LiquidNavigation tone={darkScene ? "dark" : tone} activeSection={activeSection} onSelect={selectSection} open={menuOpen} />
            </Boundary>
          </GlassSurface>
        </div>
        <GlassSurface material="navigation" glassType="toggle" className="header-toggle" tone={darkScene ? "dark" : tone}>
          <button ref={menuButton} className="glass-action glass-icon" type="button" aria-controls="site-navigation"
            aria-expanded={menuOpen} aria-label={menuOpen ? "Collapse menu" : "Expand menu"}
            title={menuOpen ? "Collapse menu" : "Expand menu"} onClick={() => setMenuOpen((open) => !open)}>
            <span className="menu-glyph" data-open={menuOpen} aria-hidden="true">
              <Menu className="menu-glyph-open" size={22} strokeWidth={1.7} />
              <X className="menu-glyph-close" size={22} strokeWidth={1.7} />
            </span>
          </button>
        </GlassSurface>
      </header>

      {children}

      <footer className="site-footer">
        <span>Renjun Gao &copy; {new Date().getFullYear()}. All rights reserved.</span>
      </footer>
      {/* The veil of an open dialog as the page draws it; shown on iOS only (glass-dialog.css). */}
      <div className="page-veil" aria-hidden="true" data-liquid-ignore="" />
    </div>
  );
}
