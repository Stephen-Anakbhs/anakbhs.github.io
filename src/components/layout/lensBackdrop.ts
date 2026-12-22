import type { LiquidLens } from "liquid-gl";
import { getView } from "../../lib/siteView";

// What the navigation lens sees behind the page's content.
//
// liquid-gl photographs the document once and the lens looks up its own place in that photograph. The
// wallpaper, though, is fixed to the screen: a photograph of the document can hold it at one scroll
// position only, and it goes stale whenever the scene changes. So the photograph holds the content alone
// (the wallpaper is marked data-liquid-skip), and this module is the renderer's "ground": asked for a part
// of the screen, it paints what is behind the content there at this moment — the wallpaper where it
// stands (crossfading scenes and the calm reading lane included) and any reading sheet. liquid-gl asks
// only for the part the lens can reach, and only when that part has changed.
//
// Every browser follows the wallpaper this way. The earlier way (one photograph with the wallpaper in it,
// taken again when a picture arrives or the scene changes) stays behind `?lens=photo`, to compare the two on
// a machine that misbehaves. Following the wallpaper puts a small canvas into the lens's texture on each
// scrolled frame; on a cloud Mac (macOS 26.7, Safari 27.2, 2026-12-22) that took 1–3 ms and both ways
// scrolled at 57–60 frames a second. The same Mac stood still for 15 s at a time in its first minutes
// after starting, on the build from before this module as much as on this one: its GPU process, not the
// page. No real Mac or iPhone has been looked at.
function detectLiveBackdrop() {
  if (typeof window === "undefined") return true;
  return new URLSearchParams(location.search).get("lens") !== "photo";
}

/** Whether the lens follows the wallpaper live (this module) or finds it in its photograph of the page. */
export const liveBackdrop = detectLiveBackdrop();

type Renderer = NonNullable<LiquidLens["renderer"]>;
type Area = { left: number; top: number; width: number; height: number };
type Sheet = { blur: number; saturate: string; fill: string; radius: number; insetX: number; insetY: number; border: string; borderWidth: number; opacity: number };
type Layer = { opacity: number; image: HTMLImageElement | null; calm: HTMLImageElement | null; calmOpacity: number; calmFilter: string };

const SETTLE = 1600; // ms a scene or look change may keep the picture moving (the longest fade is 700 ms)
const LARGEST = 1_400_000; // CSS px² the wallpaper copy may cover; a larger request keeps what there is
const EMPTY = { left: 0, top: 0, right: 0, bottom: 0 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const ready = (image: HTMLImageElement | null): image is HTMLImageElement => Boolean(image?.complete && image.naturalWidth);
const canFilter = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;
/** Whether a reading sheet changes the wallpaper seen through it: it may saturate it without blurring it. */
const filtersWallpaper = (sheet: Sheet) => sheet.blur > 0 || (canFilter && !/^(?:1(?:\.0+)?|100(?:\.0+)?%)$/.test(sheet.saturate));

function context(canvas: HTMLCanvasElement) {
  const made = canvas.getContext("2d");
  if (!made) throw new Error("lens backdrop: no 2D canvas");
  return made;
}

/** object-fit: cover, centered, into `box`. */
function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, box: DOMRect) {
  const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  ctx.drawImage(image, box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height);
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

/** A layer of one color ("#rrggbb") lying over what is behind it: behind·(1 - opacity) + color·opacity. */
export type Veil = { color: string; opacity: number };

/** Several such layers, lowest first, as the single layer that looks the same: the lens's tint. */
export function stackVeils(layers: Veil[]): string {
  let red = 0, green = 0, blue = 0, alpha = 0; // premultiplied
  for (const layer of layers) {
    const a = clamp(Number.isFinite(layer.opacity) ? layer.opacity : 0, 0, 1);
    const hex = /^#[0-9a-f]{6}$/i.test(layer.color) ? parseInt(layer.color.slice(1), 16) : 0xffffff;
    red = red * (1 - a) + (hex >> 16 & 255) * a;
    green = green * (1 - a) + (hex >> 8 & 255) * a;
    blue = blue * (1 - a) + (hex & 255) * a;
    alpha = alpha * (1 - a) + a;
  }
  if (alpha <= 0) return "rgba(255, 255, 255, 0)";
  return `rgba(${Math.round(red / alpha)}, ${Math.round(green / alpha)}, ${Math.round(blue / alpha)}, ${alpha.toFixed(3)})`;
}

/** The hero's shade (a left-to-right gradient over the film) where the lens sits: the film reaches the
 * lens without the shade that lies over it on the page, so the lens wears it as its lowest veil. */
export function coverShade(lensElement: HTMLElement): Veil | null {
  const overlay = document.querySelector<HTMLElement>(".hero .hero-overlay");
  if (!overlay) return null;
  const style = getComputedStyle(overlay);
  const stop = (name: string, fallback: number) => {
    const value = parseFloat(style.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };
  const start = stop("--shade-start", 0.83), mid = stop("--shade-mid", 0.36), end = stop("--shade-end", 0.2);
  const box = overlay.getBoundingClientRect(), lens = lensElement.getBoundingClientRect();
  if (!box.width || !lens.width) return null;
  const at = clamp((lens.left + lens.width / 2 - box.left) / box.width, 0, 1);
  const shade = clamp(at < 0.62 ? start + (mid - start) * (at / 0.62) : mid + (end - mid) * ((at - 0.62) / 0.38), 0, 1);
  return { color: "#05080a", opacity: shade };
}

/** Makes this module the lens renderer's ground. `onContentChange` is called when the page's own colors
 * change (a new scene or readability look), so the host can ask for a fresh photograph of the content. */
export function keepLensBackdrop(lens: LiquidLens, lensElement: HTMLElement, onContentChange: () => void) {
  const renderer = lens.renderer as Renderer;
  const root = document.documentElement;

  const wall = document.createElement("canvas"); // the wallpaper around the navigation, as on screen
  const soft = document.createElement("canvas"); // the same, blurred the way a reading sheet blurs it
  const group = document.createElement("canvas"); // one scene layer while it fades in
  const lane = document.createElement("canvas"); // the calm copy, cut to the reading lane
  const wallCtx = context(wall), softCtx = context(soft), groupCtx = context(group), laneCtx = context(lane);
  let wanted: Area | null = null; // the part of the screen the lens has asked about
  let region: Area = { left: 0, top: 0, width: 0, height: 0 }; // the part `wall` holds, in viewport CSS px
  let frame: { left: number; top: number; right: number; bottom: number } = EMPTY; // the wallpaper's own box
  let key = "";
  let version = 0;
  let cover = getView() === "cover";
  let sheet: Sheet | null = null;
  let baseColor = "#000";
  let dirtyUntil = performance.now() + 2600; // the opening scene, the look fetched from the dashboard
  let checked = -1;

  const touch = (duration = SETTLE) => {
    dirtyUntil = Math.max(dirtyUntil, performance.now() + duration);
    renderer.invalidate(duration);
  };

  const readSheet = (): Sheet | null => {
    if (root.dataset.look !== "sheets") return null;
    const body = document.querySelector(".section-body");
    if (!body) return null;
    const style = getComputedStyle(body, "::before");
    if (style.display === "none" || style.content === "none") return null;
    // Not the backdrop-filter itself: a sheet that shows a picture filtered once (sheetPictures.ts) has none.
    const filter = style.getPropertyValue("--sheet-filter");
    return {
      blur: parseFloat(/blur\(([\d.]+)px\)/.exec(filter)?.[1] ?? "0") || 0,
      saturate: /saturate\(([\d.]+%?)\)/.exec(filter)?.[1] ?? "1",
      fill: style.backgroundColor,
      radius: parseFloat(style.borderTopLeftRadius) || 0,
      insetX: parseFloat(style.left) || 0,
      insetY: parseFloat(style.top) || 0,
      border: style.borderTopColor,
      borderWidth: parseFloat(style.borderTopWidth) || 0,
      opacity: clamp(parseFloat(style.opacity), 0, 1),
    };
  };

  // Looks at the page and redraws the wallpaper copy if anything about it has changed.
  const refresh = () => {
    cover = getView() === "cover";
    const backdrop = cover ? null : document.querySelector<HTMLElement>(".site-backdrop");
    baseColor = getComputedStyle(backdrop ?? root).backgroundColor;
    sheet = cover ? null : readSheet();
    const scale = renderer.scaleFactor;
    const box = backdrop?.getBoundingClientRect();
    frame = box ?? EMPTY;
    const layers: Layer[] = Array.from(backdrop?.querySelectorAll<HTMLElement>(".backdrop-layer") ?? [], (element) => {
      const calm = element.querySelector<HTMLImageElement>("img.backdrop-calm");
      const calmStyle = calm ? getComputedStyle(calm) : null;
      return {
        opacity: clamp(parseFloat(getComputedStyle(element).opacity), 0, 1),
        image: element.querySelector<HTMLImageElement>("img:not(.backdrop-calm)"),
        calm,
        calmOpacity: calmStyle ? clamp(parseFloat(calmStyle.opacity), 0, 1) : 0,
        calmFilter: calmStyle?.filter ?? "none",
      };
    });
    // The part to hold: what the lens asked about, within the wallpaper's own box.
    let next: Area = { left: 0, top: 0, width: 0, height: 0 };
    if (box && wanted) {
      const left = Math.max(box.left, Math.floor(wanted.left)), top = Math.max(box.top, Math.floor(wanted.top));
      next = { left, top, width: Math.max(0, Math.min(box.right, Math.ceil(wanted.left + wanted.width)) - left),
        height: Math.max(0, Math.min(box.bottom, Math.ceil(wanted.top + wanted.height)) - top) };
    }
    // The reading lane the calm copy is masked to (readability.css): --lane wide, fading out over 120 px.
    const laneWidth = Math.min((parseFloat(getComputedStyle(root).getPropertyValue("--max")) || 1120) + 120, window.innerWidth);
    const nextKey = [cover, baseColor, scale, next.left, next.top, next.width, next.height, box?.left, box?.top, box?.width, box?.height, laneWidth,
      sheet && [sheet.blur, sheet.saturate, sheet.fill, sheet.radius, sheet.insetX, sheet.insetY, sheet.border, sheet.borderWidth, sheet.opacity.toFixed(3)].join(","),
      ...layers.flatMap((layer) => [layer.opacity.toFixed(3), layer.image?.currentSrc, ready(layer.image), layer.calm?.currentSrc, ready(layer.calm), layer.calmOpacity.toFixed(3), layer.calmFilter])].join("|");
    if (nextKey === key) return;
    key = nextKey;
    version += 1;
    region = next;
    if (!box || !region.width || !region.height) return;
    const width = Math.ceil(region.width * scale), height = Math.ceil(region.height * scale);
    for (const canvas of [wall, group, lane]) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
    const onScreen = (ctx: CanvasRenderingContext2D) => ctx.setTransform(scale, 0, 0, scale, -region.left * scale, -region.top * scale);
    const drawLayer = (ctx: CanvasRenderingContext2D, layer: Layer) => {
      onScreen(ctx);
      if (ready(layer.image)) drawCover(ctx, layer.image, box);
      if (layer.calmOpacity <= 0.003 || !ready(layer.calm)) return;
      laneCtx.setTransform(1, 0, 0, 1, 0, 0);
      laneCtx.globalCompositeOperation = "source-over";
      laneCtx.clearRect(0, 0, width, height);
      onScreen(laneCtx);
      if (canFilter && layer.calmFilter !== "none") laneCtx.filter = layer.calmFilter;
      drawCover(laneCtx, layer.calm, box);
      if (canFilter) laneCtx.filter = "none";
      // transparent at (lane edge - 90 px), opaque from (lane edge + 30 px), mirrored on the other side
      const from = box.left + box.width / 2 - laneWidth / 2 - 90, to = box.left + box.width / 2 + laneWidth / 2 + 90;
      const mask = laneCtx.createLinearGradient(from, 0, to, 0);
      const fade = clamp(120 / (to - from), 0, 0.5);
      mask.addColorStop(0, "rgba(0, 0, 0, 0)");
      mask.addColorStop(fade, "#000");
      mask.addColorStop(1 - fade, "#000");
      mask.addColorStop(1, "rgba(0, 0, 0, 0)");
      laneCtx.globalCompositeOperation = "destination-in";
      laneCtx.fillStyle = mask;
      laneCtx.fillRect(region.left, region.top, region.width, region.height);
      laneCtx.globalCompositeOperation = "source-over";
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = layer.calmOpacity;
      ctx.drawImage(lane, 0, 0);
      ctx.globalAlpha = 1;
    };
    wallCtx.setTransform(1, 0, 0, 1, 0, 0);
    wallCtx.globalAlpha = 1;
    wallCtx.fillStyle = baseColor;
    wallCtx.fillRect(0, 0, width, height);
    for (const layer of layers) {
      if (layer.opacity <= 0.003) continue;
      if (layer.opacity >= 0.997) { drawLayer(wallCtx, layer); continue; }
      // A scene fading in: the layer as a whole takes the opacity, as it does on the page.
      groupCtx.setTransform(1, 0, 0, 1, 0, 0);
      groupCtx.clearRect(0, 0, width, height);
      drawLayer(groupCtx, layer);
      wallCtx.setTransform(1, 0, 0, 1, 0, 0);
      wallCtx.globalAlpha = layer.opacity;
      wallCtx.drawImage(group, 0, 0);
      wallCtx.globalAlpha = 1;
    }
    wallCtx.setTransform(1, 0, 0, 1, 0, 0);
    if (!sheet || !filtersWallpaper(sheet)) return;
    if (soft.width !== width) soft.width = width;
    if (soft.height !== height) soft.height = height;
    softCtx.setTransform(1, 0, 0, 1, 0, 0);
    softCtx.clearRect(0, 0, width, height);
    softCtx.drawImage(wall, 0, 0);
    if (canFilter) {
      softCtx.filter = `blur(${(sheet.blur * scale).toFixed(2)}px) saturate(${sheet.saturate})`;
      softCtx.drawImage(wall, 0, 0);
      softCtx.filter = "none";
    } else {
      // No canvas filters (older Safari): soften by drawing the wallpaper small and back up again.
      const shrink = clamp((sheet.blur * scale) / 2, 1, 16);
      const small = { width: Math.max(1, Math.round(width / shrink)), height: Math.max(1, Math.round(height / shrink)) };
      groupCtx.setTransform(1, 0, 0, 1, 0, 0);
      groupCtx.clearRect(0, 0, width, height);
      groupCtx.drawImage(wall, 0, 0, width, height, 0, 0, small.width, small.height);
      softCtx.drawImage(group, 0, 0, small.width, small.height, 0, 0, width, height);
    }
  };

  renderer.ground = {
    // While something may be changing the page is looked at once a frame; otherwise the last answer stands.
    version() {
      if (!key || performance.now() < dirtyUntil) {
        const tick = Math.floor(performance.now() / 4);
        if (tick !== checked) { checked = tick; refresh(); }
      }
      return version;
    },
    // ctx draws in viewport CSS px and is clipped to `area`.
    paint(ctx, area) {
      ctx.fillStyle = baseColor;
      ctx.fillRect(area.left, area.top, area.width, area.height);
      if (cover) return;
      // Hold a copy of the wallpaper for this part, and for the same part along the whole navigation bar,
      // so the lens can slide from link to link without a new copy.
      const left = Math.max(area.left, frame.left), top = Math.max(area.top, frame.top);
      const right = Math.min(area.left + area.width, frame.right), bottom = Math.min(area.top + area.height, frame.bottom);
      const held = right <= left || bottom <= top
        || (left >= region.left && right <= region.left + region.width && top >= region.top && bottom <= region.top + region.height);
      if (!held && area.width * area.height <= LARGEST) {
        const bar = (lensElement.parentElement ?? lensElement).getBoundingClientRect();
        const side = Math.max(0, (area.width - lensElement.getBoundingClientRect().width) / 2) + 8;
        const from = Math.min(area.left, bar.left - side), to = Math.max(area.left + area.width, bar.right + side);
        wanted = { left: from - 4, top: area.top - 8, width: to - from + 8, height: area.height + 16 };
        refresh(); // a new copy only if the part it should hold has changed
      }
      if (region.width > 0 && region.height > 0) {
        // Above the wallpaper's top edge there is nothing on the screen: the edge carries on.
        if (area.top < region.top) ctx.drawImage(wall, 0, 0, wall.width, 1, region.left, area.top, region.width, region.top - area.top);
        ctx.drawImage(wall, region.left, region.top, region.width, region.height);
      }
      if (!sheet || sheet.opacity <= 0.003) return;
      const current = sheet;
      for (const body of document.querySelectorAll(".section-body")) {
        const rect = body.getBoundingClientRect();
        const left = rect.left + current.insetX, top = rect.top + current.insetY;
        const width = rect.width - 2 * current.insetX, height = rect.height - 2 * current.insetY;
        if (left + width <= area.left || left >= area.left + area.width || top + height <= area.top || top >= area.top + area.height) continue;
        ctx.save();
        roundedRect(ctx, left, top, width, height, current.radius);
        ctx.clip();
        ctx.globalAlpha = current.opacity;
        if (filtersWallpaper(current) && region.width > 0) ctx.drawImage(soft, region.left, region.top, region.width, region.height);
        ctx.fillStyle = current.fill;
        ctx.fillRect(area.left, area.top, area.width, area.height);
        if (current.borderWidth > 0) {
          roundedRect(ctx, left + current.borderWidth / 2, top + current.borderWidth / 2, width - current.borderWidth, height - current.borderWidth, current.radius);
          ctx.strokeStyle = current.border;
          ctx.lineWidth = current.borderWidth;
          ctx.stroke();
        }
        ctx.restore();
      }
    },
  };

  let scene = root.dataset.scene, look = root.dataset.look;
  const rootObserver = new MutationObserver(() => {
    touch();
    if (root.dataset.scene === scene && root.dataset.look === look) return;
    scene = root.dataset.scene;
    look = root.dataset.look;
    onContentChange();
  });
  rootObserver.observe(root, { attributes: true, attributeFilter: ["data-scene", "data-scene-mode", "data-look", "data-view", "style"] });
  const backdrop = document.querySelector(".site-backdrop");
  const backdropObserver = new MutationObserver(() => touch());
  if (backdrop) backdropObserver.observe(backdrop, { childList: true, subtree: true });
  const onBackdropLoad = () => touch(900);
  backdrop?.addEventListener("load", onBackdropLoad, true);
  const onResize = () => { wanted = null; key = ""; touch(700); };
  window.addEventListener("resize", onResize, { passive: true });

  return {
    /** Something behind the lens may be changing for `duration` ms: follow it frame by frame. */
    touch,
    dispose() {
      rootObserver.disconnect();
      backdropObserver.disconnect();
      backdrop?.removeEventListener("load", onBackdropLoad, true);
      window.removeEventListener("resize", onResize);
    },
  };
}
