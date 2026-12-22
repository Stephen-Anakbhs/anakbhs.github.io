// Filters one wallpaper the way a reading sheet does (blur, then saturation) at the wallpaper's own size, off
// the page's thread, and hands it back as a lossless picture. See sheetPictures.ts.
export type SheetPictureRequest = { src: string; blur: number; saturate: string }; // blur in the wallpaper's own pixels
export type SheetPictureReply = { picture: Blob } | { error: string; unsupported: boolean };

const worker = self as unknown as {
  onmessage: (event: MessageEvent<SheetPictureRequest>) => void;
  postMessage(message: SheetPictureReply): void;
};

// Drawn by the processor on every machine: the picture is read back anyway, and the graphics chip keeps its memory.
const inMemory: CanvasRenderingContext2DSettings = { alpha: false, willReadFrequently: true };

worker.onmessage = ({ data }) => {
  let able = false;
  const make = async () => {
    // Asked of the browser rather than assumed: some ignore canvas filters silently, and some (Firefox set to
    // resist fingerprinting) hand back noise for a canvas's pixels.
    const probe = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(4, 4).getContext("2d");
    if (!probe || !OffscreenCanvas.prototype.convertToBlob) throw new Error("no canvas in a worker");
    probe.filter = "saturate(150%)";
    probe.fillStyle = "rgb(150, 100, 120)";
    probe.fillRect(0, 0, 4, 4);
    const seen = probe.getImageData(1, 1, 1, 1).data;
    if ([169, 94, 124].some((value, index) => Math.abs(seen[index] - value) > 6)) throw new Error("no canvas filters in a worker");
    able = true;
    // The page has just shown this picture, so it comes from the browser's cache.
    const response = await fetch(data.src, { cache: "force-cache" });
    if (!response.ok) throw new Error(`${data.src}: ${response.status}`);
    const wallpaper = await createImageBitmap(await response.blob());
    const { width, height } = wallpaper;
    const sheet = new OffscreenCanvas(width, height);
    const paint = sheet.getContext("2d", inMemory);
    if (!paint) throw new Error("no 2D canvas");
    if (data.blur > 0) {
      // Past its edges the wallpaper is mirrored, so the blur does not darken toward them.
      const margin = Math.ceil(data.blur * 3);
      const wide = new OffscreenCanvas(width + 2 * margin, height + 2 * margin);
      const tile = wide.getContext("2d", inMemory);
      if (!tile) throw new Error("no 2D canvas");
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
        tile.setTransform(x ? -1 : 1, 0, 0, y ? -1 : 1, margin + (x > 0 ? 2 * width : 0), margin + (y > 0 ? 2 * height : 0));
        tile.drawImage(wallpaper, 0, 0);
      }
      paint.filter = `blur(${data.blur}px) saturate(${data.saturate})`;
      paint.drawImage(wide, -margin, -margin);
    } else {
      paint.filter = `saturate(${data.saturate})`;
      paint.drawImage(wallpaper, 0, 0);
    }
    wallpaper.close();
    return sheet.convertToBlob({ type: "image/png" });
  };
  make().then(
    (picture) => worker.postMessage({ picture }),
    (error: unknown) => worker.postMessage({ error: String(error), unsupported: !able }),
  );
};
