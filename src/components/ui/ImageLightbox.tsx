import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { ASKED_FOR, fetchNow, lost, pictureAt, seek, standIn } from "../../lib/pictures";
import { apart } from "./Boundary";
import { boxOf, closeMotion, containBox, currentTransform, flip, keepFocus, openMotion, reducedMotion, shrink, useMorphDialog, veils, type Box } from "./glassMorph";
import { fullGlass } from "./glassQuality";
import { lensMap } from "./lensMap";
import "../../styles/glass-dialog.css";

export type PreviewImage = {
  /** The large picture's file. */
  src: string;
  /** What the page shows of it at the moment: the sheet grows out of that, and the large picture comes in over it. */
  thumbnail?: string;
  natural: { width: number; height: number };
  alt: string;
  origin?: HTMLElement | null;
  /** Several photos of one item: dots under the figure (and the arrow keys) switch between them. */
  slides?: PreviewSlide[];
  slide?: number;
  onSlide?: (index: number) => void;
};

/** `src` and `thumbnail` name files. */
export type PreviewSlide = { src: string; thumbnail: string; natural: { width: number; height: number }; alt?: string; caption?: string };

const prepared = new Map<string, HTMLImageElement>(); // the last few, held so that they stay decoded
const HELD = 8;

/** Fetches a large picture ahead of the click that is about to ask for it: the viewer then opens sharp. */
export function preparePreview(path: string) {
  if (prepared.has(path)) return;
  if (prepared.size === HELD) prepared.delete(prepared.keys().next().value!);
  const picture = new Image();
  prepared.set(path, picture);
  void fetchNow(path).then((url) => { picture.src = url; return picture.decode(); }).catch(() => undefined);
}

const background = (address: string | undefined) => (address ? `url(${JSON.stringify(address)})` : "none");

type Layout = { sheet: Box; card: Box; caption: Box; close: Box; radius: number };

// Final geometry, computed once per open (and on resize); the morph only uses transforms.
function finalLayout(natural: { width: number; height: number }, caption: HTMLElement, closeSize: number): Layout {
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;
  const compact = viewportWidth < 640 || viewportHeight < 480;
  const margin = compact ? 12 : 36;
  const pad = compact ? 10 : 16;
  const gap = compact ? 10 : 14;
  const radius = compact ? 24 : 32;
  const maxWidth = Math.min(viewportWidth - 2 * margin, 1360) - 2 * pad;
  const maxHeight = viewportHeight - 2 * margin - 2 * pad - gap;
  const least = Math.min(maxWidth, 320); // the caption's, beside a tall picture in a low window
  const heights = new Map<number, number>();
  const captionHeight = (width: number) => {
    const cached = heights.get(width);
    if (cached !== undefined) return cached;
    caption.style.width = `${width}px`;
    caption.style.height = ""; // the one of the last layout
    const height = caption.offsetHeight;
    heights.set(width, height);
    return height;
  };
  let width = maxWidth;
  let height = 0;
  let text = 0;
  // The caption wraps to the figure width, so settle the two together.
  for (let pass = 0; pass < 3; pass++) {
    text = captionHeight(Math.max(width, least));
    const scale = Math.min(maxWidth / natural.width, Math.max(48, maxHeight - text) / natural.height, 2);
    width = natural.width * scale;
    height = natural.height * scale;
  }
  const column = Math.max(width, least);
  text = captionHeight(column);
  const sheetWidth = column + 2 * pad;
  const sheetHeight = pad + height + gap + text + pad;
  const sheet = { x: (viewportWidth - sheetWidth) / 2, y: Math.max(margin, (viewportHeight - sheetHeight) / 2), width: sheetWidth, height: sheetHeight };
  const card = { x: sheet.x + pad + (column - width) / 2, y: sheet.y + pad, width, height };
  // Small screens float the close button above the sheet so it never covers a short figure.
  const above = compact && sheet.y >= closeSize + 16;
  const close = above
    ? { x: sheet.x + sheet.width - closeSize, y: sheet.y - closeSize - 10, width: closeSize, height: closeSize }
    : { x: card.x + card.width - closeSize - 10, y: card.y + 10, width: closeSize, height: closeSize };
  return { sheet, card, caption: { x: sheet.x + pad, y: card.y + height + gap, width: column, height: text }, close, radius };
}

const place = (element: HTMLElement, box: Box) => {
  element.style.left = `${box.x}px`;
  element.style.top = `${box.y}px`;
  element.style.width = `${box.width}px`;
  element.style.height = `${box.height}px`;
};

// Without a visible source, grow from a slightly smaller copy of the final frame.

function Lightbox({ image, onClose }: { image: PreviewImage | null; onClose: () => void }) {
  const { dialogRef, state, show, run, close, handleClose } = useMorphDialog(onClose);
  const veilRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLSpanElement>(null);
  const fullRef = useRef<HTMLImageElement>(null);
  const captionRef = useRef<HTMLParagraphElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mapRef = useRef<SVGFEImageElement>(null);
  const filterId = `lightbox-lens-${useId().replace(/:/g, "")}`;
  const layout = useRef<Layout | null>(null);
  const naturalRef = useRef<{ width: number; height: number } | null>(null);
  const revealRef = useRef<Animation | null>(null);
  const loading = useRef({ reveal: () => {}, stop: () => {} });
  const settled = useRef(false);
  const dotsRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ image: PreviewImage | null; index: number }>({ image: null, index: 0 });
  const slides = image?.slides && image.slides.length > 1 ? image.slides : undefined;
  const index = picked.image === image ? picked.index : image?.slide ?? 0;
  const shown = slides?.[index];

  const apply = (next: Layout) => {
    layout.current = next;
    place(sheetRef.current!, next.sheet);
    sheetRef.current!.style.borderRadius = `${next.radius}px`;
    for (const element of [paperRef.current!, figureRef.current!]) {
      place(element, next.card);
      element.style.borderRadius = `${next.radius - 16}px`;
    }
    place(captionRef.current!, next.caption);
    if (dotsRef.current) place(dotsRef.current, next.caption);
    place(closeRef.current!, next.close);
    mapRef.current?.setAttribute("width", String(next.sheet.width));
    mapRef.current?.setAttribute("height", String(next.sheet.height));
  };

  // The source frame, the thumbnail's paper and the picture inside it: the morph's far end.
  const sourceBoxes = (origin: HTMLElement | null | undefined, natural: { width: number; height: number }) => {
    const thumbnail = origin?.querySelector(".publication-thumbnail, .honor-thumbnail");
    if (!origin?.isConnected || !thumbnail) return null;
    const frame = boxOf(origin);
    if (frame.width === 0 || frame.y + frame.height < 0 || frame.y > innerHeight) return null;
    const paper = boxOf(thumbnail);
    return { frame, paper, figure: containBox(paper, natural.width, natural.height), background: getComputedStyle(thumbnail).backgroundColor };
  };

  // Puts the large picture over its thumbnail (the figure's background) once it is here, decoded, and the sheet has
  // come to rest. However long the line takes, the viewer shows the thumbnail meanwhile.
  const load = (path: string, thumbnail: string | undefined) => {
    const picture = figureRef.current!, full = fullRef.current!;
    loading.current.stop();
    let over = false, ready = false, placed = false;
    const reveal = () => {
      if (over || !ready || !settled.current || state.current.closing || !dialogRef.current?.open || full.style.opacity === "1") return;
      full.style.opacity = "1";
      if (reducedMotion()) { picture.style.backgroundImage = "none"; return; }
      const fade = full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "linear" });
      revealRef.current = fade;
      void fade.finished.then(() => {
        if (over || state.current.closing) return;
        picture.style.backgroundImage = "none";
        revealRef.current = null;
      }, () => undefined);
    };
    full.removeAttribute("src");
    full.dataset.file = path;
    delete full.dataset.arrived;
    // A picture the browser has already decoded is complete the moment its address is set; any other one is waited for.
    const look = () => { ready = full.complete && full.naturalWidth > 0; if (placed) reveal(); };
    full.onload = null;
    const leave = seek(path, () => ASKED_FOR, (url) => {
      full.onerror = () => lost(path, url); // the thumbnail stays, and the next look fetches it again
      full.src = url;
      full.dataset.arrived = "";
      look();
      if (!ready) void full.decode().then(look, () => { full.onload = look; look(); });
    });
    loading.current = { reveal, stop: () => { over = true; leave(); revealRef.current?.cancel(); revealRef.current = null; } };
    full.style.opacity = ready ? "1" : "0";
    picture.style.backgroundImage = ready ? "none" : background(thumbnail);
    placed = true;
  };

  useLayoutEffect(() => {
    const picture = figureRef.current;
    if (!image || !picture) return;
    let cancelled = false;
    let mapTimer: number | undefined;
    settled.current = false;

    const markSettled = () => {
      if (cancelled || state.current.closing || !dialogRef.current?.open) return;
      settled.current = true;
      dialogRef.current.dataset.settled = "";
      loading.current.reveal();
    };

    const open = () => {
      show(image.origin);
      const natural = image.natural;
      naturalRef.current = natural;
      const source = sourceBoxes(image.origin, natural);
      const next = finalLayout(natural, captionRef.current!, closeRef.current!.offsetWidth);
      apply(next);
      paperRef.current!.style.backgroundColor = source?.background ?? "#fff";
      // The lens only renders once the sheet has settled; keep its existing deferred preparation.
      if (fullGlass) mapTimer = window.setTimeout(() => mapRef.current?.setAttribute("href", lensMap(next.sheet.width, next.sheet.height, next.radius, next.radius - 2)));
      if (reducedMotion()) { markSettled(); return; }
      const { easing, duration } = openMotion;
      const grow = (element: Element, from: Box, to: Box) =>
        element.animate([{ transform: flip(from, to) }, { transform: "none" }], { duration, easing });
      const fadeIn = (element: Element) =>
        element.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 220, delay: duration * 0.4, easing: "ease-out", fill: "backwards" });
      const from = source ?? { frame: shrink(next.sheet), paper: shrink(next.card), figure: shrink(next.card) };
      void run([
        ...veils(veilRef.current!).map(veil => veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" })),
        grow(sheetRef.current!, from.frame, next.sheet),
        grow(paperRef.current!, from.paper, next.card),
        grow(picture, from.figure, next.card),
        fadeIn(captionRef.current!),
        ...(dotsRef.current ? [fadeIn(dotsRef.current)] : []),
      ]).then(completed => { if (completed) markSettled(); });
    };

    load(image.src, image.thumbnail);
    open();
    return () => {
      cancelled = true;
      clearTimeout(mapTimer);
      loading.current.stop();
    };
  }, [image]);

  // Keep the settled frame centred when the viewport changes while open.
  useEffect(() => {
    if (!image) return;
    const relayout = () => {
      const picture = figureRef.current;
      const natural = naturalRef.current;
      if (!dialogRef.current?.open || !layout.current || !natural || state.current.closing || !picture || !captionRef.current || !closeRef.current) return;
      const next = finalLayout(natural, captionRef.current, closeRef.current.offsetWidth);
      apply(next);
      if (fullGlass) mapRef.current?.setAttribute("href", lensMap(next.sheet.width, next.sheet.height, next.radius, next.radius - 2));
    };
    addEventListener("resize", relayout);
    return () => removeEventListener("resize", relayout);
  }, [image]);

  // Switch to another photo of the same item: the sheet reshapes to the new figure while the new image comes in
  // over its already-loaded thumbnail.
  const goTo = (next: number) => {
    const dialog = dialogRef.current;
    const picture = figureRef.current;
    const from = layout.current;
    if (!slides || !image || next === index || !dialog?.open || state.current.closing || !from || !picture) return;
    const target = slides[next];
    settled.current = true; // the new photo comes in while the sheet is still changing its shape
    load(target.src, pictureAt(target.thumbnail) ?? standIn(target.thumbnail));
    setPicked({ image, index: next });
    image.onSlide?.(next);
    naturalRef.current = target.natural;
    // The caption is measured for the new layout, so give it the new text before React re-renders it.
    if (target.caption) captionRef.current!.textContent = target.caption;
    const to = finalLayout(target.natural, captionRef.current!, closeRef.current!.offsetWidth);
    apply(to);
    if (fullGlass) mapRef.current?.setAttribute("href", lensMap(to.sheet.width, to.sheet.height, to.radius, to.radius - 2));
    if (reducedMotion()) return;
    const { easing, duration } = openMotion;
    // From where it is on the screen: the last change may not be over yet.
    const now = (element: Element, home: Box): Box => {
      const { a, d, e, f } = new DOMMatrix(currentTransform(element));
      return { x: home.x + e, y: home.y + f, width: home.width * a, height: home.height * d };
    };
    const grow = (element: Element, home: Box, b: Box) =>
      element.animate([{ transform: flip(now(element, home), b) }, { transform: "none" }], { duration, easing });
    const shift = (element: Element, home: Box, b: Box) => {
      const { x, y } = now(element, home);
      return element.animate([{ transform: `translate(${x - b.x}px, ${y - b.y}px)` }, { transform: "none" }], { duration, easing });
    };
    void run([
      grow(sheetRef.current!, from.sheet, to.sheet),
      grow(paperRef.current!, from.card, to.card),
      grow(picture, from.card, to.card),
      shift(captionRef.current!, from.caption, to.caption),
      shift(closeRef.current!, from.close, to.close),
      ...(dotsRef.current ? [shift(dotsRef.current, from.caption, to.caption)] : []),
    ]).then((completed) => { if (completed) dialog.dataset.settled = ""; }); // it may have cut the opening short
  };


  const requestClose = () => {
    const dialog = dialogRef.current;
    const picture = figureRef.current;
    const target = layout.current;
    if (!dialog || !picture || !target) { void close(); return; }
    revealRef.current?.pause();
    delete dialog.dataset.settled;
    void close(() => {
      const natural = naturalRef.current!;
      const source = sourceBoxes(state.current.origin, natural) ?? { frame: shrink(target.sheet), paper: shrink(target.card), figure: shrink(target.card) };
      const sheetTransform = currentTransform(sheetRef.current!);
      const paperTransform = currentTransform(paperRef.current!);
      const figureTransform = currentTransform(picture);
      const { easing, duration } = closeMotion;
      const shrinkTo = (element: Element, transform: string, to: Box, home: Box) =>
        element.animate([{ transform }, { transform: flip(to, home) }], { duration, easing, fill: "forwards" });
      const fadeOut = (element: Element) => element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" });
      return [
        ...veils(veilRef.current!).map(veil => veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration * 0.8, easing: "ease-in", fill: "forwards" })),
        shrinkTo(sheetRef.current!, sheetTransform, source.frame, target.sheet),
        shrinkTo(paperRef.current!, paperTransform, source.paper, target.card),
        shrinkTo(picture, figureTransform, source.figure, target.card),
        fadeOut(captionRef.current!),
        ...(dotsRef.current ? [fadeOut(dotsRef.current)] : []),
      ];
    });
  };

  return (
    <dialog
      className="glass-dialog image-lightbox"
      data-liquid-ignore=""
      ref={dialogRef}
      onCancel={(event) => { event.preventDefault(); requestClose(); }}
      onClose={handleClose}
      onKeyDown={(event) => {
        if (!slides) return;
        if (event.key === "ArrowRight") goTo((index + 1) % slides.length);
        else if (event.key === "ArrowLeft") goTo((index + slides.length - 1) % slides.length);
      }}
      data-slides={slides ? "" : undefined}
      aria-label={image ? `Enlarged image: ${shown?.caption ?? image.alt}` : "Image preview"}
    >
      {image && (
        <>
          <div className="glass-veil" ref={veilRef} onClick={requestClose} />
          <div className="glass-sheet lightbox-sheet" ref={sheetRef} aria-hidden="true"
            style={fullGlass ? { "--sheet-lens": `url(#${filterId})` } as CSSProperties : undefined}>
            {fullGlass && <svg className="glass-defs" focusable="false">
              <filter id={filterId} colorInterpolationFilters="sRGB">
                <feImage ref={mapRef} x={0} y={0} width={1} height={1} preserveAspectRatio="none" result="map" />
                <feDisplacementMap in="SourceGraphic" in2="map" scale={56} xChannelSelector="R" yChannelSelector="B" />
              </filter>
            </svg>}
            <span className="glass-sheet-optics" />
            <span className="glass-sheet-tint" />
          </div>
          <div className="lightbox-paper" ref={paperRef} />
          <span className="lightbox-figure" ref={figureRef} style={{ backgroundSize: "100% 100%", backgroundPosition: "center", backgroundRepeat: "no-repeat" }}>
            <img ref={fullRef} alt={shown?.alt ?? image.alt} decoding="async"
              style={{ display: "block", width: "100%", height: "100%", maxWidth: "none", objectFit: "fill", borderRadius: "inherit" }} />
          </span>
          {/* Read out as the photos change, unless it only repeats what the picture is said to show. */}
          <p className="lightbox-caption" ref={captionRef} aria-live="polite" aria-hidden={shown?.caption ? undefined : true}>{shown?.caption ?? image.alt}</p>
          {slides && <div className="lightbox-dots" ref={dotsRef} role="group" aria-label="Photos">
            {slides.map((slide, i) => (
              <button key={slide.src} type="button" aria-label={`Show photo ${i + 1} of ${slides.length}`}
                aria-current={i === index ? "true" : undefined} onClick={() => goTo(i)} />
            ))}
          </div>}
          <button className="glass-close lightbox-close" ref={closeRef} type="button" onClick={requestClose} onMouseDown={keepFocus}
            aria-label="Close image preview" title="Close image preview" autoFocus>
            <X size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        </>
      )}
    </dialog>
  );
}

export const ImageLightbox = apart(Lightbox);
