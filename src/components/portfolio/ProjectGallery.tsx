import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUpRight, X } from "lucide-react";
import type { ShowcaseItem } from "../../content/site";
import { GlassSurface } from "../ui/GlassSurface";
import { boxOf, closeMotion, currentTransform, flip, keepFocus, openMotion, reducedMotion, shrink, useMorphDialog, veils, type Box } from "../ui/glassMorph";
import { fullGlass } from "../ui/glassQuality";
import { lensMap } from "../ui/lensMap";
import { preparePreview } from "../ui/ImageLightbox";
import { InlineText } from "../ui/InlineText";
import { Picture } from "../ui/Picture";
import { TransparentVideo } from "../ui/TransparentVideo";
import { pictureOf } from "../../lib/pictures";
import { BusDrive } from "./BusDrive";
import "../../styles/glass-dialog.css";

type Selection = { project: ShowcaseItem; origin: HTMLElement | null };

// Projects: three large cards. Portfolio: four smaller cards in the Honors grid, same card and detail sheet.
const variants = {
  projects: {
    grid: "showcase-grid", label: "Selected projects", open: "Open project", close: "Close project", track: "project",
  },
  portfolio: {
    grid: "portfolio-grid", label: "Portfolio", open: "Open", close: "Close", track: "portfolio",
  },
};
type Variant = (typeof variants)[keyof typeof variants];
const detailOf = (item: ShowcaseItem) => item.detailFile ?? item.detailImage;

/** A video on YouTube. Some countries and networks do not let it through: a still of the project is then in its place, and
 * not the browser's error page. */
function EmbeddedVideo({ address, project }: { address: string; project: ShowcaseItem }) {
  const [unreachable, setUnreachable] = useState(false);
  useEffect(() => {
    let open = true;
    // Neither the frame nor its events tell whether the player has come. The same question without the page itself does.
    fetch(address, { method: "HEAD", mode: "no-cors", credentials: "omit" }).catch(() => { if (open) setUnreachable(true); });
    return () => { open = false; };
  }, [address]);
  return (
    <div className="video-frame" data-unreachable={unreachable ? "" : undefined}>
      <Picture files={project.imageFiles ?? [project.image]} later={-2} alt="" />
      <iframe src={address} title={`${project.title} video`} loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
      {unreachable && <p>YouTube can’t be reached from this network.</p>}
    </div>
  );
}

// Memoised so opening or closing the dialog does not re-render every glass card.
// The whole card opens the project; the button inside is what keyboards and screen readers reach.
const ProjectCard = memo(function ProjectCard({ item, variant, paused, onOpen }: { item: ShowcaseItem; variant: Variant; paused: boolean; onOpen: (item: ShowcaseItem, origin: HTMLElement | null) => void }) {
  const prepare = () => { if (!item.film) preparePreview(detailOf(item)); };
  return (
    <article className="showcase-card" data-track-item={`${variant.track}:${item.id}`} onClick={(event) => onOpen(item, event.currentTarget)}>
      <GlassSurface material="media" className="showcase-media" padding="0px">
        <button
          className="showcase-image"
          type="button"
          onPointerEnter={prepare}
          onFocus={prepare}
          onPointerDown={prepare}
          aria-label={`${variant.open}: ${item.title}`}
          aria-haspopup="dialog"
          data-fit={item.imageFit || "cover"}
        >
          {item.film
            ? <TransparentVideo className="showcase-film" files={[item.film.card, item.film.light]} poster={item.film.poster} alt={item.title} active={!paused} ahead />
            : <Picture files={item.imageFiles ?? [item.image]} alt={item.title} />}
        </button>
      </GlassSurface>
      <div className="showcase-caption">
        <span className="showcase-title">{item.title}</span>
        <ArrowUpRight className="showcase-arrow" size={20} aria-hidden="true" />
        <span className="showcase-summary">{item.summary}</span>
        {item.portfolio && <a className="text-link showcase-portfolio" href={item.portfolio} target="_blank" rel="noopener"
          aria-label={`Explore project: ${item.title}`} onClick={(event) => event.stopPropagation()}>
          Explore project <ArrowUpRight size={16} aria-hidden="true" />
        </a>}
      </div>
    </article>
  );
});

export function ProjectGallery({ items, kind = "projects" }: { items: ShowcaseItem[]; kind?: keyof typeof variants }) {
  const variant = variants[kind];
  const [selection, setSelection] = useState<Selection | null>(null);
  const openProject = useCallback((project: ShowcaseItem, origin: HTMLElement | null) => setSelection({ project, origin }), []);
  const { dialogRef, state, show, run, close, handleClose } = useMorphDialog(() => setSelection(null));
  const veilRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const mapRef = useRef<SVGFEImageElement>(null);
  const filterId = `project-lens-${useId().replace(/:/g, "")}`;
  const project = selection?.project;

  const sourceBox = (origin: HTMLElement | null | undefined): Box | null => {
    if (!origin?.isConnected) return null;
    const box = boxOf(origin);
    return box.width > 0 && box.y + box.height > 0 && box.y < innerHeight ? box : null;
  };

  useLayoutEffect(() => {
    if (!selection) return;
    let cancelled = false;
    let mapTimer: number | undefined;
    const cleanup = () => { cancelled = true; clearTimeout(mapTimer); };
    show(selection.origin);
    const sheet = sheetRef.current!;
    const target = boxOf(sheet);
    if (fullGlass) mapTimer = window.setTimeout(() => {
      mapRef.current?.setAttribute("width", String(target.width));
      mapRef.current?.setAttribute("height", String(target.height));
      mapRef.current?.setAttribute("href", lensMap(target.width, target.height, 28, 24));
    });
    const dialog = dialogRef.current!;
    if (reducedMotion()) { dialog.dataset.settled = ""; return cleanup; }
    const { easing, duration } = openMotion;
    const from = sourceBox(selection.origin) ?? shrink(target);
    void run([
      ...veils(veilRef.current!).map(veil => veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" })),
      sheet.animate([{ transform: flip(from, target) }, { transform: "none" }], { duration, easing }),
      contentRef.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: duration * 0.4, easing: "ease-out", fill: "backwards" }),
    ]).then(completed => { if (completed && !cancelled && !state.current.closing) dialog.dataset.settled = ""; });
    return cleanup;
  }, [selection]);

  // When another app is opened, an iPhone takes pictures of the page for its app switcher, upright and on its side. A sheet near its
  // end is moved for that in the page but not on the screen (WebKit tells its scroll view nothing meanwhile), and afterwards a
  // finger meets what stands elsewhere, until the sheet is scrolled: it is put back where it was.
  useEffect(() => {
    const sheet = contentRef.current;
    if (!project || !sheet || !CSS.supports("-webkit-touch-callout", "none")) return;
    let now = 0, kept = 0;
    const moved = () => { if (!document.hidden) now = sheet.scrollTop; };
    const away = () => {
      if (document.hidden) { kept = now; return; }
      sheet.scrollTop = kept - 1; // where it already is, it would not be told anything
      sheet.scrollTop = kept;
    };
    sheet.addEventListener("scroll", moved, { passive: true });
    document.addEventListener("visibilitychange", away);
    return () => { sheet.removeEventListener("scroll", moved); document.removeEventListener("visibilitychange", away); };
  }, [project]);

  const requestClose = () => {
    const sheet = sheetRef.current;
    const dialog = dialogRef.current;
    if (!sheet || !dialog) { void close(); return; }
    delete dialog.dataset.settled;
    void close(() => {
      const home = boxOf(sheet);
      const { easing, duration } = closeMotion;
      const to = sourceBox(state.current.origin) ?? shrink(home);
      const transform = currentTransform(sheet);
      return [
        ...veils(veilRef.current!).map(veil => veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration * 0.8, easing: "ease-in", fill: "forwards" })),
        sheet.animate([{ transform }, { transform: flip(to, home) }], { duration, easing, fill: "forwards" }),
        contentRef.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" }),
      ];
    });
  };

  /** Down to the bus that can be driven, the keyboard with it: with its heading where the sheet is high enough for both. On a small
   * phone, where little is missing for the bus and its controls, the levers are to be seen and the switches at the top are not. */
  const goToDrive = () => {
    const sheet = contentRef.current!, part = sheet.querySelector<HTMLElement>(".bus-drive")!, screen = part.querySelector<HTMLElement>(".drive-screen");
    const fits = part.offsetHeight + 40 < sheet.clientHeight, over = screen ? screen.offsetHeight + 10 - sheet.clientHeight : 0, low = over > 0 && over < 100;
    (fits ? part : low ? screen! : part.querySelector(".bus-drive-place")!).scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: fits || low ? "end" : "start" });
    part.focus({ preventScroll: true });
  };

  return (
    <>
      <div className={variant.grid} aria-label={variant.label}>
        {items.map((item) => <ProjectCard key={item.id} item={item} variant={variant} paused={Boolean(item.film && selection)} onOpen={openProject} />)}
      </div>
      <dialog className="glass-dialog project-dialog" ref={dialogRef} data-liquid-ignore=""
        aria-labelledby={project ? `${variant.track}-${project.id}-title` : undefined}
        onClose={handleClose}
        onCancel={(event) => { event.preventDefault(); requestClose(); }}>
        {project && <>
          <div className="glass-veil" ref={veilRef} onClick={requestClose} />
          <div className="glass-sheet project-sheet" ref={sheetRef}
            style={fullGlass ? { "--sheet-lens": `url(#${filterId})` } as CSSProperties : undefined}>
            {fullGlass && <svg className="glass-defs" aria-hidden="true" focusable="false">
              <filter id={filterId} colorInterpolationFilters="sRGB">
                <feImage ref={mapRef} x={0} y={0} width={1} height={1} preserveAspectRatio="none" result="map" />
                <feDisplacementMap in="SourceGraphic" in2="map" scale={48} xChannelSelector="R" yChannelSelector="B" />
              </filter>
            </svg>}
            <span className="glass-sheet-optics" aria-hidden="true" />
            <span className="glass-sheet-tint" aria-hidden="true" />
            <article className="project-detail" ref={contentRef}>
              {project.film
                ? <div className="project-detail-media" data-kind="film">
                    {/* Phones already hold the card's file, sharp enough at their width. */}
                    <TransparentVideo className="project-film" files={[...(matchMedia("(max-width: 640px)").matches ? [] : [project.film.detail]), project.film.card, project.film.light]}
                      poster={project.film.poster} alt={project.title} />
                  </div>
                : <div className="project-detail-media" data-kind="image">
                    <Picture className="project-detail-image" files={[detailOf(project)]} later={-2} width={pictureOf(detailOf(project))?.w}
                      height={pictureOf(detailOf(project))?.h} alt={project.title} />
                  </div>}
              <header className="project-detail-heading" data-link={project.portfolio ? "" : undefined}>
                <h2 id={`${variant.track}-${project.id}-title`}>{project.title}</h2>
                {project.drive && <button className="project-portfolio project-drive" type="button" onClick={goToDrive}>
                  Drive it in 3D <ArrowDown size={18} aria-hidden="true" />
                </button>}
                {/* No noreferrer: the portfolio's own visit log then names this site as the source. */}
                {project.portfolio && <a className="project-portfolio" href={project.portfolio} target="_blank" rel="noopener">
                  Explore project <ArrowUpRight size={18} aria-hidden="true" />
                </a>}
                <button className="glass-close project-close" type="button" onClick={requestClose} onMouseDown={keepFocus} aria-label={variant.close} title={variant.close} autoFocus>
                  <X size={22} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </header>
              {project.points
                ? <>
                    <p className="project-detail-lead">{project.body ?? project.summary}</p>
                    <ul className="project-detail-points">
                      {project.points.map((point, index) => <li key={index}><InlineText parts={point} /></li>)}
                    </ul>
                  </>
                : <p>{project.body}</p>}
              {project.video && <EmbeddedVideo address={project.video} project={project} />}
              {project.href && <a className="text-link" href={project.href} target="_blank" rel="noopener noreferrer">
                Watch on YouTube <ArrowUpRight size={17} aria-hidden="true" />
              </a>}
              {project.drive && <BusDrive {...project.drive} />}
            </article>
          </div>
        </>}
      </dialog>
    </>
  );
}
