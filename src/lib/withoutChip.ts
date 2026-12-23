// Whether the browser draws without a graphics chip: acceleration switched off in its settings, no driver it trusts, a
// remote desktop. The processor then puts every frame of the page together by itself, and what a chip does in passing
// (a film on a WebGL canvas, glass worked out anew for each frame) takes up most of the frame. The page looks the same
// there. Only the way it is drawn differs where that matters: the project films (components/ui/TransparentVideo.tsx),
// large panes of glass (components/ui/GlassSurface.tsx), the cover's lettering (components/hero/GlassText.tsx) and what
// the navigation's lens takes of the cover's film (components/layout/LiquidNavigation.tsx).
let answer: boolean | undefined;

function ask() {
  const asked = new URLSearchParams(location.search).get("chip"); // ?chip=no shows it on a computer that has one
  if (asked === "no" || asked === "yes") return asked === "no";
  // Only Chromium tells: it gives no context that a chip would not draw. Safari always has one, Firefox does not say.
  if (!/Chrom(e|ium)\//.test(navigator.userAgent)) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !gl;
  } catch { return false; }
}

export const withoutChip = () => (answer ??= ask());
