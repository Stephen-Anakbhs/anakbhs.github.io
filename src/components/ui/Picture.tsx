import { useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { onDensityChange } from "../../lib/density";
import { lost, pictureAt, pictureOf, screensAway, seek, standIn } from "../../lib/pictures";
import { apart } from "./Boundary";

type PictureProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "sizes" | "loading"> & {
  /** The same picture in one or more sizes: the smallest that is sharp in its box is the one fetched. */
  files: string[];
  /** Screens added to its distance from what is on screen: when it is fetched, among its neighbors. */
  later?: number;
};

type Shown = { file: string; url: string; whole: boolean };

const still = (file: string) => pictureOf(file)?.still;

/** The best there is to show at once: the picture, the first frame of an animated one, or a stand-in. */
function best(files: string[]): Shown {
  for (const file of files) { const url = pictureAt(file); if (url) return { file, url, whole: true }; }
  const first = still(files[0]);
  if (first) { const url = pictureAt(first); return { file: first, url: url ?? standIn(first), whole: false }; }
  const drawn = files.find((file) => pictureOf(file)?.mini) ?? files[0];
  return { file: drawn, url: standIn(drawn), whole: false };
}

/** The smallest version that is sharp enough at the size the element has on this screen. */
function choose(files: string[], element: HTMLImageElement) {
  if (files.length < 2) return files[0];
  const sized = files.map((file) => ({ file, w: pictureOf(file)?.w ?? 1, h: pictureOf(file)?.h ?? 1 })).sort((a, b) => a.w - b.w);
  const { clientWidth: width, clientHeight: height } = element;
  if (!width || !height) return sized[sized.length - 1].file;
  const fit = getComputedStyle(element).objectFit;
  const density = Math.min(window.devicePixelRatio || 1, 3);
  const stretch = ({ w, h }: { w: number; h: number }) => (fit === "cover" ? Math.max(width / w, height / h) : fit === "contain" ? Math.min(width / w, height / h) : width / w);
  return (sized.find((size) => stretch(size) * density <= 1.08) ?? sized[sized.length - 1]).file;
}

function LivePicture({ files, later = 0, alt, ...rest }: PictureProps) {
  const image = useRef<HTMLImageElement>(null);
  const [shown, setShown] = useState(() => best(files));
  const [losses, setLosses] = useState(0);
  const wait = useRef(later);
  wait.current = later;
  const key = files.join(" ");

  useLayoutEffect(() => {
    const element = image.current;
    if (!element) return;
    setShown((now) => ((files.includes(now.file) || now.file === still(files[0])) && now.url === (pictureAt(now.file) ?? standIn(now.file)) ? now : best(files)));
    let wanted = "";
    let whole = false, width = 0; // of the one that is here
    let questions: (() => void)[] = [];
    const distance = () => screensAway(element) + wait.current;
    const ask = () => {
      const file = choose(files, element);
      if (file === wanted) return;
      // A window made larger may need a larger version; what is there stays until that one has arrived.
      wanted = file;
      questions.forEach((stop) => stop());
      questions = [];
      if ((pictureOf(file)?.w ?? 1) <= width) return;
      const first = still(file);
      questions = [seek(file, distance, (url) => { whole = true; width = pictureOf(file)?.w ?? 1; setShown({ file, url, whole: true }); })];
      if (first && !whole) questions.push(seek(first, distance, (url) => { if (!whole) setShown({ file: first, url, whole: false }); }));
    };
    ask();
    let timer = 0;
    const resized = () => { window.clearTimeout(timer); timer = window.setTimeout(ask, 500); };
    if (files.length > 1) window.addEventListener("resize", resized, { passive: true });
    const stopDensity = files.length > 1 ? onDensityChange(resized) : undefined;
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", resized);
      stopDensity?.();
      questions.forEach((stop) => stop());
    };
  }, [key, losses]);

  // What was looked at before it was shown can still be gone when the browser reads it again.
  const onError = () => {
    if (shown.url === standIn(shown.file)) return;
    lost(shown.file, shown.url);
    setLosses((count) => count + 1);
  };
  return <img decoding="sync" {...rest} ref={image} src={shown.url} onError={onError} alt={alt} data-file={shown.file} data-arrived={shown.whole ? "" : undefined} />;
}

/** An `<img>` that always has something to show (lib/pictures.ts). `data-file` names the picture in it and
 * `data-arrived` says that it is the real one. Its box must not depend on the picture's own size. */
export const Picture = apart(LivePicture, ({ files, later, alt, ...rest }) => (
  <img {...rest} src={files[0]} alt={alt} onError={({ currentTarget }) => { if (!currentTarget.src.startsWith("data:")) currentTarget.src = standIn(files[0]); }} />
));
