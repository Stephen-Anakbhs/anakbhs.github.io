import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { site } from "../../content/site";
import liquidGL, { type LiquidLens } from "liquid-gl";
import { useGlassProfile } from '../../content/glassStore';
import { rgba, type GlassProfile } from '../../content/glassSchema';
import { afterFirstFrame, cover, whenEven } from '../../lib/cover';
import { frameAt, tellsFrames } from '../../lib/film';
import { fontsReady } from '../../lib/fonts';
import { getView } from '../../lib/siteView';
import { useReducedMotion } from '../../lib/reducedMotion';
import { withoutChip } from '../../lib/withoutChip';
import { coverShade, keepLensBackdrop, liveBackdrop, stackVeils } from './lensBackdrop';

if (!tellsFrames) liquidGL.frameOf = (video) => frameAt(video.currentTime);
liquidGL.piecewise = withoutChip();

type Bounds = { left: number; width: number };
type Place = Bounds & { top: string };

// The selection lens slides to the active link on a spring (stiffness 300, damping 24, mass 0.9) and keeps its
// speed when a new destination interrupts it. It rests within 0.5 px and 2 px/s, then snaps into place.
function createSpring(apply: (bounds: Bounds) => void) {
  const now: Bounds = { left: 4, width: 0 };
  const speed: Bounds = { left: 0, width: 0 };
  let target: Bounds = { ...now };
  let frame = 0;
  let last = 0;
  const step = (time: number) => {
    let remaining = Math.min(time - last, 64) / 1000; // a stalled tab does not throw the lens across the bar
    last = time;
    while (remaining > 0) {
      const dt = Math.min(remaining, 1 / 240);
      remaining -= dt;
      for (const key of ["left", "width"] as const) {
        speed[key] += ((-300 * (now[key] - target[key]) - 24 * speed[key]) / 0.9) * dt;
        now[key] += speed[key] * dt;
      }
    }
    const resting = (["left", "width"] as const).every((key) => Math.abs(now[key] - target[key]) < 0.5 && Math.abs(speed[key]) < 2);
    if (resting) { Object.assign(now, target); Object.assign(speed, { left: 0, width: 0 }); }
    apply(now);
    frame = resting ? 0 : requestAnimationFrame(step);
  };
  const stop = () => { cancelAnimationFrame(frame); frame = 0; };
  return {
    stop,
    jump(bounds: Bounds) { stop(); Object.assign(now, bounds); target = { ...bounds }; Object.assign(speed, { left: 0, width: 0 }); apply(now); },
    to(bounds: Bounds) { target = { ...bounds }; if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } },
    get: () => ({ ...now }),
  };
}

function lensSettings(p: GlassProfile) {
  return { refraction: Number(p.refraction), frost: Number(p.frost), aberration: Number(p.aberration),
    bevelDepth: Number(p.bevelDepth), bevelWidth: Number(p.bevelWidth), magnify: Number(p.magnify),
    interactionStrength: Number(p.interactionStrength), interactionRadius: Number(p.interactionRadius),
    interactionViscosity: Number(p.interactionViscosity), shadow: Boolean(p.shadow), specular: Boolean(p.specular) };
}

const plainMaterial = window.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
// While the page is still being put together: once the cover's film moves, it would stand still for it.
if (!plainMaterial.matches) void liquidGL.prepare();

export function LiquidNavigation({ tone, activeSection, onSelect, open }: {
  tone: "light" | "dark";
  activeSection: string;
  onSelect: (id: string) => void;
  open: boolean;
}) {
  const nav = useRef<HTMLElement>(null);
  const lens = useRef<LiquidLens | null>(null);
  const openState = useRef(open);
  openState.current = open;
  const wakeRenderer = useRef<() => void>(() => {});
  const tintLens = useRef<() => void>(() => {});
  const id = `navigation-lens-${useId().replace(/:/g, "")}`;
  const destination = useRef<Place | null>(null);
  const lensElement = useRef<HTMLSpanElement>(null);
  const { pathname } = useLocation();
  const reduceMotion = useReducedMotion();
  const profile = useGlassProfile('selection');
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const barProfile = useGlassProfile('navigation');
  const barRef = useRef(barProfile);
  barRef.current = barProfile;
  const toneRef = useRef(tone);
  toneRef.current = tone;
  const [simpleMaterial, setSimpleMaterial] = useState(false);
  const spring = useRef<ReturnType<typeof createSpring> | null>(null);
  spring.current ??= createSpring(({ left, width }) => {
    const element = lensElement.current;
    if (element) { element.style.left = `${left}px`; element.style.width = `${width}px`; }
    lens.current?.renderer?.invalidate();
  });

  useEffect(() => {
    const update = () => setSimpleMaterial(plainMaterial.matches);
    update();
    plainMaterial.addEventListener("change", update);
    return () => plainMaterial.removeEventListener("change", update);
  }, []);

  const positionLens = useCallback((barChanged = false) => {
    const active = nav.current?.querySelector<HTMLElement>('a[aria-current]');
    if (!active) {
      spring.current?.jump({ left: spring.current.get().left, width: 0 });
      destination.current = null;
      return;
    }
    // In the narrowest windows the links stand in two rows (global.css). Elsewhere the style sheet says how high the lens is.
    const lower = active.offsetTop > (active.parentElement?.firstElementChild as HTMLElement).offsetTop + 8;
    const next = { left: active.offsetLeft, width: active.offsetWidth, top: lower ? `${active.offsetTop}px` : "" };
    // Resize notifications must not cancel a spring already heading to these bounds.
    if (destination.current?.left === next.left && destination.current.width === next.width && destination.current.top === next.top) return;
    if (lensElement.current) lensElement.current.style.top = next.top;
    // It crosses the bar to another destination; when the bar itself changes, the labels are in place at once, and so is it.
    const immediate = !destination.current || reduceMotion || barChanged;
    destination.current = next;
    if (immediate) spring.current?.jump(next);
    else spring.current?.to(next);
  }, [reduceMotion]);

  useLayoutEffect(() => {
    positionLens();
  }, [activeSection, pathname, positionLens]);

  useEffect(() => {
    if (!nav.current) return;
    const observer = new ResizeObserver(() => positionLens(true));
    observer.observe(nav.current);
    return () => { observer.disconnect(); spring.current?.stop(); };
  }, [positionLens]);

  useEffect(() => {
    let disposed = false;
    if (simpleMaterial) return whenEven(cover.settle);
    let video: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null = null;
    let videoFrame = 0;
    let animationFrame = 0;
    let drawn: number | null = null; // the film's frame, where the browser does not tell of it
    let captureTimer = 0;
    let settleTimer = 0;
    let backdrop: ReturnType<typeof keepLensBackdrop> | null = null;
    // The lens shows the page behind the header, so it wears what lies between the two as veils, lowest
    // first: over the cover the hero's shade (the film reaches the lens without it); the bar's own fill,
    // which the lens covers; then the profile's tint. On a light page a white veil lifts the picture
    // about a third as much as on a dark one, so the tint counts double there and the lens stays as
    // easy to find.
    const applyTint = () => {
      if (!lens.current) return;
      const selection = profileRef.current, bar = barRef.current;
      const shade = getView() === 'cover' && lensElement.current ? coverShade(lensElement.current) : null;
      lens.current.setTint(stackVeils([
        ...(shade ? [shade] : []),
        { color: String(bar.fillColor), opacity: Number(bar.fillOpacity) },
        { color: String(selection.tintColor), opacity: Number(selection.tintOpacity) * (toneRef.current === 'light' ? 2 : 1) },
      ]));
    };
    tintLens.current = applyTint;
    const stopVideo = () => {
      if (videoFrame && video instanceof HTMLVideoElement) video.cancelVideoFrameCallback(videoFrame);
      cancelAnimationFrame(animationFrame);
      videoFrame = animationFrame = 0;
    };
    const drawVideo = () => {
      videoFrame = animationFrame = 0;
      if (disposed || !openState.current || document.hidden || !video) return;
      if (video instanceof HTMLVideoElement && video.paused) return;
      if (getView() !== 'cover') return;
      const at = tellsFrames || !(video instanceof HTMLVideoElement) ? null : frameAt(video.currentTime);
      if (at === null || at !== drawn) lens.current?.renderer?.invalidate();
      drawn = at;
      if (!(video instanceof HTMLVideoElement)) return; // one is a still, the other tells of its frames (hero-media-frame)
      if (tellsFrames) videoFrame = video.requestVideoFrameCallback(drawVideo);
      else animationFrame = requestAnimationFrame(drawVideo);
    };
    /** What the cover shows: its film, or the frames drawn by hand, or its poster. */
    const coverPicture = () => {
      const film = document.querySelector<HTMLVideoElement>('.hero-video');
      if (film && film.readyState >= 2) return film;
      const poster = document.querySelector<HTMLImageElement>('.hero-photo');
      return document.querySelector<HTMLCanvasElement>('.hero-fallback[data-media-ready="true"]') ?? (poster?.naturalWidth ? poster : film);
    };
    const watchVideo = () => {
      stopVideo();
      // The cover's picture is drawn over the page's own snapshot, which lies at the same place in
      // the document; once the cover has gone, the snapshot takes its place again.
      video = getView() === 'cover' ? coverPicture() : null;
      const renderer = lens.current?.renderer;
      if (renderer && (renderer._videoNodes.length !== (video ? 1 : 0) || renderer._videoNodes[0] !== video)) {
        const left = renderer._videoNodes.length > 0 && !video;
        renderer._videoNodes = video ? [video] : [];
        if (left) renderer.restoreSnapshotBand();
      }
      applyTint();
      if (renderer && video && openState.current && !document.hidden) drawVideo();
    };
    const wake = () => {
      watchVideo();
      lens.current?.renderer?.invalidate(reduceMotion ? 0 : 360);
    };
    wakeRenderer.current = wake;
    const onPointer = () => lens.current?.renderer?.invalidate(reduceMotion ? 0 : 450);
    // A snapshot rasterises the whole page (hundreds of ms on slow CPUs), so lazy images
    // arriving mid-scroll wait until scrolling settles; dialog images never change the page.
    let lastScroll = 0;
    let needsCapture = false;
    const recapture = () => {
      if (!needsCapture || disposed || document.querySelector('dialog[open]')) return;
      const quiet = performance.now() - lastScroll;
      if (quiet < 400) { captureTimer = window.setTimeout(recapture, 400 - quiet); return; }
      needsCapture = false;
      void lens.current?.renderer?.captureSnapshot();
    };
    const onImageLoad = (event: Event) => {
      if (event.target instanceof HTMLImageElement && event.target.matches('.hero-photo')) { wake(); return; }
      // Where the lens follows the wallpaper live (lensBackdrop.ts) the wallpaper is not in the snapshot;
      // what the sheets show of it (.sheet-picture) never is.
      if (!(event.target instanceof HTMLImageElement) || event.target.closest(liveBackdrop ? 'dialog, .sheet-picture, .site-backdrop' : 'dialog, .sheet-picture')) return;
      needsCapture = true;
      clearTimeout(captureTimer);
      // Under the cover the page's pictures arrive one after another while the film plays: one snapshot for all.
      captureTimer = window.setTimeout(recapture, getView() === 'cover' ? 1200 : 300);
    };
    // A new scene or look recolors the content: photograph it soon, and once more when its colors have settled.
    const onContentChange = () => {
      needsCapture = true;
      clearTimeout(captureTimer);
      captureTimer = window.setTimeout(recapture, 160);
      clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => { needsCapture = true; recapture(); }, 950);
    };
    const onDialogClose = () => {
      const renderer = lens.current?.renderer;
      if (renderer?.underDialog) { renderer.underDialog = false; needsCapture = true; } // the window was changed meanwhile
      if (!needsCapture) return;
      clearTimeout(captureTimer);
      captureTimer = window.setTimeout(recapture, 400);
    };
    // Where the wallpaper is in the snapshot (?lens=photo), nothing else tells the lens of a new scene or look.
    const root = document.documentElement;
    let scene = root.dataset.scene, look = root.dataset.look;
    const sceneObserver = liveBackdrop ? null : new MutationObserver(() => {
      if (root.dataset.scene === scene && root.dataset.look === look) return;
      scene = root.dataset.scene;
      look = root.dataset.look;
      onContentChange();
    });
    sceneObserver?.observe(root, { attributes: true, attributeFilter: ['data-scene', 'data-look'] });
    const videoEvents = ['playing', 'pause', 'seeked', 'loadeddata', 'visibilitychange', 'hero-media-change', 'rg-view-change'];
    videoEvents.forEach(name => document.addEventListener(name, wake, true));
    const onMediaFrame = () => { if (openState.current) lens.current?.renderer?.invalidate(); };
    const onMediaScroll = () => {
      lastScroll = performance.now();
      if (video && !(video instanceof HTMLVideoElement)) watchVideo();
    };
    document.addEventListener('hero-media-frame', onMediaFrame);
    window.addEventListener('scroll', onMediaScroll, { passive: true });
    document.addEventListener('load', onImageLoad, true);
    document.addEventListener('close', onDialogClose, true);
    const header = nav.current?.closest('.site-header');
    header?.addEventListener('pointermove', onPointer, { passive: true });
    header?.addEventListener('pointerleave', onPointer, { passive: true });
    const initialize = () => {
      if (disposed || !nav.current) return;
      // Keep the original navigation shader and its fluid interaction intact.
      const instance = liquidGL({
        target: `#${id}`, snapshot: "body", content: false, resolution: 0.85, frameloop: "demand",
        ...lensSettings(profileRef.current),
        specular: !reduceMotion && Boolean(profileRef.current.specular), reveal: "none", tilt: false,
        interaction: reduceMotion ? "none" : "fluid",
        tint: rgba(String(profileRef.current.tintColor), Number(profileRef.current.tintOpacity)), zIndex: 40,
      });
      lens.current = Array.isArray(instance) ? instance[0] : instance ?? null;
      if (lens.current && !lens.current.renderer) { takeDown(); return; } // no graphics at all
      const renderer = lens.current?.renderer;
      if (lens.current && renderer && lensElement.current) {
        // The lens lives in the navigation bar: its canvas need not cover the screen. Where every pixel of it costs, it ends
        // a little beyond the bar at the sides, too: as far as the lens's shadow, its spring and its wobble can reach.
        if (withoutChip()) renderer.outputSpan = () => {
          const bar = nav.current?.getBoundingClientRect();
          return bar && { left: bar.left - 96, right: bar.right + 96 };
        };
        renderer.outputBand = true;
        if (liveBackdrop) backdrop = keepLensBackdrop(lens.current, lensElement.current, onContentChange);
      }
      applyTint();
      lens.current?.renderer?.setSuspended(!openState.current);
      lensCanvas = lens.current?.renderer?.canvas ?? null;
      for (const name of lossEvents) lensCanvas?.addEventListener(name, onLost);
      wake();
    };
    // The graphics chip can be taken away: by a phone from a tab in the background, by a driver that starts anew, on
    // a laptop that wakes. What was drawn goes with it, and Chrome paints the canvas white across the top of the
    // page. So the lens goes at once, the bar shows its plain pill (.nav-lens), and a little later, once the page is
    // looked at, there is a new lens. Where it keeps happening the plain pill stays.
    const lossEvents = ['webglcontextlost', 'webgpudevicelost'];
    let lensCanvas: HTMLCanvasElement | null = null;
    let losses = 0, lostAt = 0, restart = 0;
    const takeDown = () => {
      for (const name of lossEvents) lensCanvas?.removeEventListener(name, onLost);
      lensCanvas = null;
      stopVideo();
      backdrop?.dispose();
      backdrop = null;
      lens.current?.destroy();
      lens.current = null;
    };
    const onLost = () => {
      const now = performance.now();
      losses = now - lostAt > 600_000 ? 1 : losses + 1;
      lostAt = now;
      takeDown();
      if (losses < 4) restart = window.setTimeout(() => { restartFrame = requestAnimationFrame(initialize); }, 1000 * 4 ** (losses - 1));
    };
    let restartFrame = 0;
    // The lens is the last thing the page makes when it starts (lib/cover.ts).
    const stops = [whenEven(() => {
      cover.settle();
      let asked = false;
      stops.push(fontsReady(() => {
        if (asked) { onContentChange(); return; }
        asked = true;
        stops.push(afterFirstFrame(initialize, 0, 1500));
      }));
    })];
    return () => {
      disposed = true;
      stops.forEach((stop) => stop());
      clearTimeout(captureTimer);
      clearTimeout(settleTimer);
      clearTimeout(restart);
      cancelAnimationFrame(restartFrame);
      sceneObserver?.disconnect();
      tintLens.current = () => {};
      videoEvents.forEach(name => document.removeEventListener(name, wake, true));
      document.removeEventListener('hero-media-frame', onMediaFrame);
      window.removeEventListener('scroll', onMediaScroll);
      document.removeEventListener('load', onImageLoad, true);
      document.removeEventListener('close', onDialogClose, true);
      header?.removeEventListener('pointermove', onPointer);
      header?.removeEventListener('pointerleave', onPointer);
      wakeRenderer.current = () => {};
      takeDown();
    };
  }, [id, reduceMotion, simpleMaterial]);

  useEffect(() => {
    lens.current?.renderer?.setSuspended(false);
    wakeRenderer.current();
    const timer = open ? 0 : window.setTimeout(() => lens.current?.renderer?.setSuspended(true), reduceMotion ? 0 : 280);
    return () => clearTimeout(timer);
  }, [open, reduceMotion]);

  useEffect(() => {
    if (nav.current && lens.current) {
      tintLens.current();
      const shadowChanged = lens.current.options.shadow !== Boolean(profile.shadow);
      Object.assign(lens.current.options, lensSettings(profile), { specular: !reduceMotion && Boolean(profile.specular) });
      if (shadowChanged) lens.current.setShadow(Boolean(profile.shadow));
    }
    wakeRenderer.current();
  }, [tone, profile, barProfile, reduceMotion]);

  useEffect(() => {
    wakeRenderer.current();
    const refresh = window.setTimeout(() => { void lens.current?.renderer?.captureSnapshot(); }, 220);
    return () => window.clearTimeout(refresh);
  }, [pathname]);

  return (
    <nav ref={nav} className="nav-links" aria-label="Sections">
      {site.nav.map((item) => (
        <Link key={item.id} to={item.href} className={activeSection === item.id ? "active" : undefined}
          aria-current={activeSection === item.id ? "location" : undefined}
          onClick={(event) => {
            if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
              onSelect(item.id);
            }
          }}>
          <span className="nav-label" data-liquid-ignore="">{item.label}</span>
        </Link>
      ))}
      <span ref={lensElement} id={id} className="nav-lens" style={{ left: 4, width: 0 }} aria-hidden="true" data-liquid-ignore="" data-glass-type="selection" />
    </nav>
  );
}
