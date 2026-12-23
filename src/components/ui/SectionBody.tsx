import { useEffect, useRef, type ReactNode } from "react";
import { sheetPictureLost, sheetPictures, useSheetPictures } from "../../lib/sheetPictures";

// Marks the sheets within a window's height of the window: only those carry a picture the size of the window.
let observer: IntersectionObserver | undefined;
function watchNear(element: HTMLElement) {
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) entry.target.toggleAttribute("data-near", entry.isIntersecting);
  }, { rootMargin: "100% 0px" });
  observer.observe(element);
  return () => observer?.unobserve(element);
}

/** Everything of a section below its heading. In the "sheets" look it lies on a frosted sheet, which shows the
 * once-filtered wallpaper (lib/sheetPictures.ts) where there is one. The picture comes last in the markup, so
 * the page's :first-child rules see the content. */
export function SectionBody({ className, children }: { className?: string; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const pictures = useSheetPictures();
  useEffect(() => sheetPictures ? watchNear(body.current!) : undefined, []);
  return (
    <div ref={body} className={className ? `section-body ${className}` : "section-body"} data-sheet-picture={pictures.length ? "" : undefined}>
      {children}
      {sheetPictures && <span className="sheet-picture" aria-hidden="true" data-liquid-ignore="">
        {pictures.map((picture) => (
          <img key={picture.key} src={picture.url} alt="" decoding="sync" data-entering={picture.entering ? "" : undefined} onError={() => sheetPictureLost(picture.url)} />
        ))}
      </span>}
    </div>
  );
}
