declare module "liquid-gl" {
  export interface LiquidLens {
    options: { frost: number; aberration: number; shadow: boolean };
    renderer: {
      canvas: HTMLCanvasElement;
      _videoNodes: (HTMLVideoElement | HTMLImageElement | HTMLCanvasElement)[];
      suspended: boolean;
      /** Whether it has a snapshot to look at, and so draws. */
      hasTexture: boolean;
      /** Snapshot pixels per CSS px. */
      scaleFactor: number;
      /** What lies behind the page's content. With one, the snapshot holds the content alone and the part a
       * lens can reach is put together from both each time `version()` changes or the page has scrolled.
       * `paint` draws in viewport CSS px, clipped to `area`. */
      ground?: {
        version(): number;
        paint(ctx: CanvasRenderingContext2D, area: { left: number; top: number; width: number; height: number }): void;
      };
      /** Set once it has taken a snapshot with a dialog open, in which what the dialog came from is missing. */
      underDialog?: boolean;
      /** The output canvas ends a little below the lowest lens instead of covering the viewport. */
      outputBand?: boolean;
      /** The part of the width the lenses can ever reach, in viewport CSS px: the output canvas covers no more. */
      outputSpan?: () => { left: number; right: number } | undefined;
      invalidate(duration?: number): void;
      setSuspended(value: boolean): void;
      render(): void;
      captureSnapshot(): Promise<boolean | void>;
      restoreSnapshotBand(cssHeight?: number): void;
    } | null;
    setTint(value: string): void;
    setShadow(enabled: boolean): void;
    destroy(): void;
  }
  interface LiquidOptions {
    target: string;
    snapshot: string;
    content: string | false;
    resolution: number;
    frameloop?: "always" | "demand";
    refraction: number;
    aberration: number;
    bevelDepth: number;
    bevelWidth: number;
    frost: number;
    shadow: boolean;
    specular: boolean;
    reveal: "none";
    tilt: boolean;
    interaction: "fluid" | "none";
    interactionStrength: number;
    interactionRadius: number;
    interactionViscosity: number;
    magnify: number;
    tint: string;
    zIndex: number;
  }
  interface RasteriseOptions {
    width?: number;
    height?: number;
    scale?: number;
    budgetMs?: number;
    backgroundColor?: string | null;
    ignoreElements?: (element: Element) => boolean;
  }
  const liquidGL: {
    (options: LiquidOptions): LiquidLens | LiquidLens[] | undefined;
    /** Asks for the graphics device ahead of the first lens: making it stops the graphics process for a moment. */
    prepare(): Promise<void>;
    /** The frame a video is at, where the browser is not to be asked to tell of each (lib/film.ts). */
    frameOf?: (video: HTMLVideoElement) => number;
    /** Whether a film goes to the graphics side only in the piece a lens can reach: where there is no graphics chip. */
    piecewise?: boolean;
    /** Paints an element into a canvas in CSS-pixel document space, in main-thread slices. */
    rasterise(element: Element, options?: RasteriseOptions): Promise<HTMLCanvasElement>;
    /** The two halves of rasterise: a synchronous measure of the element, then chunked painting. */
    painter: {
      measure(element: Element, options?: RasteriseOptions): PaintPlan | null;
      paint(plan: PaintPlan, canvas: HTMLCanvasElement): HTMLCanvasElement;
      paintChunked(plan: PaintPlan, canvas: HTMLCanvasElement, budgetMs?: number): Promise<HTMLCanvasElement>;
    };
  };
  /** What measure() found: ops in document CSS px, `base` mapping them onto a `width` x `height` canvas. */
  interface PaintPlan { assets: Promise<unknown>[]; base: number[]; width: number; height: number; scale: number }
  export default liquidGL;
}
