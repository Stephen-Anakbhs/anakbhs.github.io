// Displacement map for a convex glass slab: the centre stays clear and only the
// bezel refracts, sampling the backdrop from further inside like a real lens edge.
// Channels follow feDisplacementMap: R = x offset, B = y offset, 128 = none.
const cache = new Map<string, string>();
const MAX_SIDE = 320;
const MARGIN = 3; // px of the map beyond what a strip shows, for the smoothing between them
const NEUTRAL = 0xff808080;

export function lensBezel(width: number, height: number): number {
  return Math.max(4, Math.min(28, Math.min(width, height) * 0.24));
}

function measure(width: number, height: number, radius: number, bezel: number) {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  return {
    key: `${w}x${h}:${Math.round(radius)}:${Math.round(bezel)}`, scale,
    cw: Math.max(2, Math.round(w * scale)), ch: Math.max(2, Math.round(h * scale)),
  };
}

function remember(key: string, url: string) {
  if (cache.size > 96) cache.delete(cache.keys().next().value!);
  cache.set(key, url);
  return url;
}

export function lensMap(width: number, height: number, radius: number, bezel = lensBezel(width, height)): string {
  const { key } = measure(width, height, radius, bezel);
  return cache.get(key) ?? remember(key, draw(width, height, radius, bezel)?.toDataURL("image/png") ?? "");
}

export type LensPiece = { href: string; x: number; y: number; width: number; height: number };
let whole: { key: string; canvas: HTMLCanvasElement } | undefined; // the last one that pieces were cut from: the four of a pane are asked for in a row

/** The piece of the same map under a strip along one edge of the pane, `depth` px wide, and where on the pane it lies.
 * Every frame hands the maps of all glass on the screen from one process to the other: a strip brings only what it needs. */
export function lensPiece(width: number, height: number, radius: number, side: "top" | "bottom" | "left" | "right", depth: number): LensPiece {
  const bezel = lensBezel(width, height);
  const { key, cw, ch } = measure(width, height, radius, bezel);
  const across = side === "top" || side === "bottom"; // it is cut from the map's rows, else from its columns
  const all = across ? ch : cw;
  const length = across ? height : width;
  const count = Math.min(all, Math.ceil(depth * all / length) + MARGIN);
  const start = side === "bottom" || side === "right" ? all - count : 0;
  const name = `${key}:${side}:${count}`;
  let href = cache.get(name);
  if (href === undefined) {
    if (whole?.key !== key) {
      const canvas = draw(width, height, radius, bezel);
      whole = canvas && { key, canvas };
    }
    const piece = document.createElement("canvas");
    piece.width = across ? cw : count;
    piece.height = across ? count : ch;
    const context = piece.getContext("2d", { willReadFrequently: true });
    if (whole) context?.drawImage(whole.canvas, across ? 0 : -start, across ? -start : 0);
    href = remember(name, whole && context ? piece.toDataURL("image/png") : "");
  }
  const from = start * length / all, size = count * length / all;
  return across ? { href, x: 0, y: from, width, height: size } : { href, x: from, y: 0, width: size, height };
}

function draw(width: number, height: number, radius: number, bezel: number) {
  const { scale, cw, ch } = measure(width, height, radius, bezel);
  const hx = cw / 2;
  const hy = ch / 2;
  const r = Math.min(radius * scale, hx, hy);
  const depthMax = Math.max(1, Math.min(bezel * scale, hx, hy));
  const band = Math.ceil(Math.max(depthMax, r)) + 1;

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const context = canvas.getContext("2d", { willReadFrequently: true }); // read back at once: no business of the graphics card
  if (!context) return;
  const image = context.createImageData(cw, ch);
  const pixels = new Uint32Array(image.data.buffer);
  pixels.fill(NEUTRAL);

  for (let y = 0; y < ch; y++) {
    const py = y + 0.5 - hy;
    const edgeRow = y < band || y >= ch - band;
    for (let x = 0; x < cw; x++) {
      // Rows away from the top and bottom only need their left and right bands.
      if (!edgeRow && x === band && cw - band > band) x = cw - band;
      const px = x + 0.5 - hx;
      const qx = Math.abs(px) - (hx - r);
      const qy = Math.abs(py) - (hy - r);
      let nx = 0;
      let ny = 0;
      let depth: number;
      if (qx > 0 && qy > 0) {
        const length = Math.hypot(qx, qy);
        depth = r - length;
        nx = (qx / length) * Math.sign(px);
        ny = (qy / length) * Math.sign(py);
      } else if (qx > qy) {
        depth = r - qx;
        nx = Math.sign(px);
      } else {
        depth = r - qy;
        ny = Math.sign(py);
      }
      if (depth >= depthMax) continue;
      // Convex profile: steepest at the rim, flattening smoothly into the clear centre.
      const falloff = 1 - Math.max(0, depth) / depthMax;
      const strength = falloff * falloff;
      const red = Math.round(128 - 127 * nx * strength);
      const blue = Math.round(128 - 127 * ny * strength);
      pixels[y * cw + x] = (0xff000000 | (blue << 16) | (128 << 8) | red) >>> 0;
    }
  }

  context.putImageData(image, 0, 0);
  return canvas;
}
