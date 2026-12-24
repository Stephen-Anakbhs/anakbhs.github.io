import { useEffect, type RefObject } from "react";
import { onDensityChange } from "../../lib/density";
import { fontsReady } from "../../lib/fonts";
import { withoutChip } from "../../lib/withoutChip";

// Text as frosted glass over the hero video, the way the lock-screen clock sits on an iOS
// wallpaper. The element keeps its text (for readers, search and selection) but draws it
// transparent; a layer inside it blurs and lightens the video and is masked to the glyphs. The
// mask is painted on a canvas word by word where the browser laid each word out, so it follows
// the browser's wrapping and fonts, and repaints as the text changes.
const pixelScale = () => Math.min(window.devicePixelRatio || 1, 2);
const BLUR_REACH = 30; // px: a little more than three times the layer's blur (hero-glass.css)

// Browsers set to resist fingerprinting (Tor, LibreWolf, a setting in Firefox) hand back a blank sheet or noise
// for a canvas, which would turn the lettering into a block. They keep the plain letters.
let faithful: boolean | undefined;
function readsBackFaithfully() {
  if (faithful !== undefined) return faithful;
  faithful = false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    context.fillRect(0, 0, 4, 8);
    const { data } = context.getImageData(0, 0, 8, 8);
    faithful = Array.from({ length: 64 }, (_, pixel) => (data[pixel * 4 + 3] > 127) === (pixel % 8 < 4)).every(Boolean);
  } catch { /* it cannot be read at all */ }
  return faithful;
}

function paintGlyphs(element: HTMLElement, box: DOMRect) {
  if (!box.width || !box.height || !readsBackFaithfully()) return null;
  const scale = pixelScale();
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil(box.height * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.scale(scale, scale);
  context.fillStyle = "#fff";
  context.textBaseline = "alphabetic";
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let painted = false;
  let right = 0; // where the words end
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const parent = text.parentElement;
    if (!parent || parent.closest(".glass-text-layer")) continue;
    const style = getComputedStyle(parent);
    const size = parseFloat(style.fontSize);
    context.font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    const ascent = context.measureText("H").fontBoundingBoxAscent || size * 0.95;
    for (const match of text.data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(text, match.index);
      range.setEnd(text, match.index + match[0].length);
      const rect = range.getClientRects()[0];
      if (!rect) continue;
      context.fillText(match[0], rect.left - box.left, rect.top - box.top + ascent);
      right = Math.max(right, rect.right - box.left);
      painted = true;
    }
  }
  return painted ? { canvas, right } : null;
}

/** The same picture without the last `spare` px, as wide as the screen has pixels there: the browser has nothing left to fit
 * in that direction, and the letters stay exactly where the whole picture has them. */
function cutGlyphs(glyphs: HTMLCanvasElement, { left, right }: DOMRect, spare: number) {
  const ratio = window.devicePixelRatio || 1;
  const across = Math.round(right * ratio) - Math.round(left * ratio);
  const canvas = document.createElement("canvas");
  canvas.width = across - Math.round(spare * ratio);
  canvas.height = glyphs.height;
  canvas.getContext("2d")?.drawImage(glyphs, 0, 0, across, glyphs.height);
  return canvas;
}

/** Keeps the glass layer inside `ref`'s element masked to its current text. */
export function useGlassText(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current;
    const layer = element?.querySelector<HTMLElement>(":scope > .glass-text-layer");
    if (!element || !layer) return;
    let frame = 0;
    let disposed = false;
    const draw = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const glyphs = paintGlyphs(element, box);
      // Without a graphics chip every blurred pixel takes the processor its time in every frame of the film, and half of the
      // layer lies behind the last word: it ends there, so far off that the blur of the letters does not notice.
      const spare = glyphs && withoutChip() ? Math.max(0, Math.floor((box.width - glyphs.right - BLUR_REACH) / 32) * 32) : 0;
      const picture = glyphs ? (spare ? cutGlyphs(glyphs.canvas, box, spare) : glyphs.canvas).toDataURL() : "";
      if (picture.length < 100) { delete element.dataset.glass; return; } // "data:," when there was no memory for it: that would mask the letters away
      layer.style.setProperty("--glyphs", `url("${picture}")`);
      layer.style.right = spare ? `${spare}px` : "";
      element.dataset.glass = "";
    };
    const schedule = () => { if (!frame && !disposed) frame = requestAnimationFrame(draw); };
    // The font can arrive after the first paint without changing the box.
    const stopFonts = fontsReady(schedule);
    const stopDensity = onDensityChange(schedule);
    const size = new ResizeObserver(schedule);
    size.observe(element);
    const text = new MutationObserver(schedule);
    text.observe(element, { childList: true, characterData: true, subtree: true });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stopFonts();
      stopDensity();
      size.disconnect();
      text.disconnect();
      delete element.dataset.glass;
    };
  }, [ref]);
}

export function GlassTextLayer() {
  return <span className="glass-text-layer" aria-hidden="true" data-liquid-ignore="" />;
}
