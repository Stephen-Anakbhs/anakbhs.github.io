import { useEffect, useRef, useState } from "react";
import { canPlay, clearFilm, drawingGone, frameAt, mayComeEarly, playsInPage, runFilm, tellsFrames } from "../../lib/film";
import { giveWay, pictureAt, pictureComes, picturesComing } from "../../lib/pictures";
import { useReducedMotion } from "../../lib/reducedMotion";
import { boundFor, getView, onSetOut, onViewChange } from "../../lib/siteView";
import { withoutChip } from "../../lib/withoutChip";
import { playDecodedFrames } from "../home/canvasHeroPlayback";
import { apart } from "./Boundary";
import { Picture } from "./Picture";
import "../../styles/transparent-video.css";

// A film with a real alpha channel that plays the same everywhere. No video format carries alpha in
// every browser, so the file is plain H.264 with the color (premultiplied) in its top half and the alpha
// in its bottom half, joined again here on a canvas. It plays only while it can be seen, and begins to arrive
// (lib/film.ts) up to a screen and a half before that, or as soon as the line is free. Where the browser will not start a video without a tap (iOS Low
// Power Mode), the frames are decoded by hand; failing that, the poster stays until the visitor touches the page,
// and under reduced motion for good. All films on the screen play at the same time, on every computer.
//
// Without a graphics chip (lib/withoutChip.ts) the page itself would have to copy each frame of each film to its canvas
// and back, 5 to 10 ms a time: three films then keep it busy all the time. Browsers of that kind (Chromium) can play a
// transparent film by themselves, off the page's thread: there it is the same film as VP9 with an alpha channel (.webm),
// shown by the player itself. Should that not work out, the canvas takes over.

const VERTEX = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_position.x * 0.5 + 0.5, 0.5 - a_position.y * 0.5);
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D u_frame;
varying vec2 v_uv;
void main() {
  vec3 color = texture2D(u_frame, vec2(v_uv.x, v_uv.y * 0.5)).rgb;
  // Lift the compression noise out of the clear areas.
  float alpha = clamp((texture2D(u_frame, vec2(v_uv.x, 0.5 + v_uv.y * 0.5)).r - 0.015) / 0.97, 0.0, 1.0);
  gl_FragColor = vec4(min(color, vec3(alpha)), alpha);
}`;

type Source = TexImageSource;

/** Paints the film's present frame once more: such a canvas can be read only right after it has been painted. */
export type FilmSurface = HTMLCanvasElement & { repaint?: () => boolean };

/** A WebGL context can be taken away at any time (iOS does when a tab has been in the background). */
function createPainter(canvas: HTMLCanvasElement, onLost: () => void) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" }) as WebGLRenderingContext | null;
  if (!gl || gl.isContextLost()) return null;
  const compile = (type: number, text: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    return shader;
  };
  const prepare = () => {
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, canvas.width, canvas.height);
    return true;
  };
  if (!prepare()) return null;
  let lost = false;
  const handleLost = (event: Event) => { event.preventDefault(); lost = true; onLost(); };
  const handleRestored = () => { lost = !prepare(); };
  canvas.addEventListener("webglcontextlost", handleLost);
  canvas.addEventListener("webglcontextrestored", handleRestored);
  return {
    lost: () => lost || gl.isContextLost(),
    /** False when there is no context to draw with right now. */
    draw(source: Source, width: number, height: number) {
      if (lost || drawingGone(gl)) return false;
      const rows = Math.round(height / 2);
      if (canvas.width !== width || canvas.height !== rows) {
        canvas.width = width;
        canvas.height = rows;
        gl.viewport(0, 0, width, rows);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    release() {
      canvas.removeEventListener("webglcontextlost", handleLost);
      canvas.removeEventListener("webglcontextrestored", handleRestored);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

type FilmProps = {
  /** The film, and lighter and lighter versions of it for slow lines. */
  files: string[];
  poster: string;
  alt: string;
  className?: string;
  /** False while something else (an open detail sheet) has taken over. */
  active?: boolean;
  /** Whether it may arrive before the visitor comes near it. */
  ahead?: boolean;
};

/** Whether the player's picture can be seen through: a browser that does not know of the alpha channel fills it with black. */
function isClear(video: HTMLVideoElement) {
  const probe = document.createElement("canvas");
  probe.width = 16;
  probe.height = 12;
  const context = probe.getContext("2d", { willReadFrequently: true });
  if (!context) return false;
  context.drawImage(video, 0, 0, 16, 12);
  return context.getImageData(0, 0, 16, 12).data.some((value, index) => index % 4 === 3 && value < 128);
}

let opaque = false; // the browser has filled a clear film with black
const canShowItself = (paths: string[]) => !opaque && withoutChip() && paths.every((path) => clearFilm(path));

function Film({ files, poster, alt, className = "", active = true, ahead = false }: FilmProps) {
  const list = files.join(" ");
  const host = useRef<HTMLSpanElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const activeNow = useRef(active);
  activeNow.current = active;
  const syncRef = useRef<() => void>(() => {});
  const [playing, setPlaying] = useState(false);
  const [itself, setItself] = useState(() => canShowItself(files)); // the browser's own player shows it, not a canvas
  const still = useReducedMotion();

  useEffect(() => {
    const element = video.current;
    const box = host.current;
    if (!element || !box || still || !(itself || canPlay())) return;
    // The muted state has to be on the element before its first load, or a phone refuses to play it.
    element.muted = true;
    element.defaultMuted = true;
    element.setAttribute("muted", "");

    const versions = list.split(" ");
    let disposed = false;
    let inView = false;
    let close = false; // near enough to begin fetching
    let surface: HTMLCanvasElement | null = null;
    let painter: ReturnType<typeof createPainter> = null;
    let frame = 0; // the loop that draws it, or only looks after it where the player shows it itself
    let frameCallback = 0;
    let freshFrame = false;
    let lastCallback = 0;
    let lastFrame = -1;
    let decoding: AbortController | null = null;
    let resumeAt = 0;
    let pending = false;
    const fills = !playsInPage(); // it would take the whole screen: never play()
    let refused = fills; // the browser will not play it by itself
    let byHand = false; // it has been drawn by hand since
    let unreadable = false;
    let bare = false; // the browser gives nothing to draw on, for now
    let tries = 0; // to get a surface, since the last one
    let announced = false;
    let seenThrough = false;
    let lastSeen = -1;
    let lastProgress = 0;
    let lastTick = 0;
    // The film opens by fading in from nothing, so the poster stays until there is something to see.
    const announce = (time: number) => {
      if (announced || disposed || time < 0.4) return;
      announced = true;
      setPlaying(true);
    };
    const giveUp = () => {
      if (disposed) return;
      announced = false;
      setPlaying(false);
    };
    /** Takes the canvas away with what was drawn last, once the poster is there: the two would show through each other. */
    const clear = () => {
      const old = { painter, surface };
      painter = surface = null;
      window.setTimeout(() => { old.painter?.release(); old.surface?.remove(); }, 320);
    };
    // A context that is not given back after a while is gone for good: the film gets another canvas.
    const onLost = () => {
      giveUp();
      window.setTimeout(() => { if (!disposed && (decoding || wanted())) prepareSurface(); }, 3000);
    };
    const onScreen = () => inView && activeNow.current && !document.hidden && getView() === "content";
    const wanted = () => onScreen() && !refused && !unreadable && !bare;
    const able = () => activeNow.current && !refused && !unreadable && !bare;
    const near = () => (close || inView) && able() && getView() === "content";
    // The cover is lifting, and what the visitor will see then is the section this film is in.
    const soon = () => { const section = boundFor(); return Boolean(section && able() && document.getElementById(section)?.contains(box)); };
    // All of it when the pictures are here; for somebody who is still on the cover its beginning does not wait for them all.
    const comesEarly = () => (!ahead || !able() || document.hidden || !mayComeEarly() ? 0 : !picturesComing() ? 2 : getView() === "cover" && pictureComes(poster) ? 1 : 0);
    const away = () => { const { top, bottom } = box.getBoundingClientRect(); return Math.abs(top + bottom - window.innerHeight) / 2; };

    // A canvas keeps its WebGL context for life and the page may only hold a few at once, so each film gets its
    // own canvas when it is about to play and gives the context back when it goes.
    const prepareSurface = () => {
      if (itself || (painter && !painter.lost())) return true;
      if (painter) giveUp(); // nobody may have told of it yet
      painter?.release();
      surface?.remove();
      surface = document.createElement("canvas");
      surface.className = "transparent-video-canvas";
      surface.setAttribute("aria-hidden", "true");
      surface.dataset.liquidIgnore = "";
      box.insertBefore(surface, element);
      painter = createPainter(surface, onLost);
      (surface as FilmSurface).repaint = () => !refused && element.readyState > 1 && element.videoWidth > 0
        && Boolean(painter?.draw(element, element.videoWidth, element.videoHeight));
      if (painter) { tries = 0; return true; }
      surface.remove();
      surface = null;
      bare = true;
      decoding?.abort();
      decoding = null;
      sync(); // it rests until there is one
      // After a graphics driver has started anew, a browser may give no page a context for a while (Chromium: two minutes).
      if (tries < 6) window.setTimeout(() => { if (!disposed) { bare = false; sync(); } }, 3000 * 2 ** tries++);
      return false;
    };

    // Native playback was refused: decode the frames ourselves, or keep the poster.
    const fallBack = () => {
      if (decoding || disposed || unreadable || bare || typeof VideoDecoder === "undefined" || !prepareSurface()) return;
      const controller = decoding = new AbortController();
      void playDecodedFrames(versions, controller.signal, resumeAt, (decoded, end) => {
        resumeAt = end;
        if (painter?.draw(decoded, decoded.displayWidth, decoded.displayHeight)) announce(end);
      }).catch(() => {
        if (controller.signal.aborted) return;
        unreadable = true;
        giveUp();
        clear();
      });
    };
    const refuse = () => {
      if (itself) { setItself(false); return; } // the canvas has its own ways out
      refused = true;
      stopLoop();
      element.pause();
      if (element.currentTime) resumeAt = element.currentTime; // it goes on from there
      if (onScreen()) fallBack();
      if (decoding) { byHand = true; element.removeAttribute("src"); element.load(); } // the film is fetched by hand from here on
      else { giveUp(); clear(); }
    };
    // WeChat plays a film only from inside its own callback.
    let bridgeAsked = false;
    const askBridge = () => {
      const bridge = (window as Window & { WeixinJSBridge?: { invoke(method: string, options: object, callback: () => void): void } }).WeixinJSBridge;
      if (bridgeAsked || typeof bridge?.invoke !== "function") return false;
      bridgeAsked = true;
      try { bridge.invoke("getNetworkType", {}, () => { if (wanted()) start(true); }); } catch { return false; }
      return true;
    };

    const paint = () => {
      if (element.readyState < 2 || !element.videoWidth || !painter) return;
      try {
        if (!painter.draw(element, element.videoWidth, element.videoHeight)) return;
      } catch {
        refuse();
        return;
      }
      announce(element.currentTime);
    };
    /** The player shows it itself, and has a new picture on the screen. */
    const appear = () => {
      if (element.readyState < 2 || !element.videoWidth) return;
      try {
        if (!seenThrough && !isClear(element)) { opaque = true; refuse(); return; }
      } catch { refuse(); return; }
      seenThrough = true;
      surface?.remove();
      surface = null;
      announce(element.currentTime);
    };
    /** Its source is about to change, and the player's picture goes with it: the last one stays until there is another. */
    const leave = () => {
      if (!itself || !announced || surface) return;
      surface = document.createElement("canvas");
      surface.className = "transparent-video-canvas";
      surface.setAttribute("aria-hidden", "true");
      surface.dataset.liquidIgnore = "";
      surface.width = element.videoWidth;
      surface.height = element.videoHeight;
      try { surface.getContext("2d")!.drawImage(element, 0, 0); } catch { giveUp(); }
      box.insertBefore(surface, element);
    };
    const callbackFrame = () => {
      frameCallback = 0;
      if (disposed || !frame) return;
      if (itself) {
        appear();
        if (frame && (!announced || surface)) frameCallback = element.requestVideoFrameCallback(callbackFrame);
        return;
      }
      freshFrame = true;
      lastCallback = performance.now();
      frameCallback = element.requestVideoFrameCallback(callbackFrame);
    };
    const tick = () => {
      const now = performance.now(), time = element.currentTime;
      if (!itself) frame = requestAnimationFrame(tick);
      // Some in-app browsers neither play nor refuse: go by progress, not by the promise. A film still arriving
      // is not a refusal.
      if (time !== lastSeen || film.waiting() || now - lastTick > 1500) { // or the whole page stood still
        lastSeen = time;
        lastProgress = now;
      } else if (now - lastProgress > 4000) {
        refuse();
        return;
      }
      lastTick = now;
      if (itself) {
        if (!tellsFrames && (!announced || surface)) appear();
        return;
      }
      // A browser that does not tell of its frames, or stops for a video it thinks nobody sees, still advances the clock.
      const quiet = now - lastCallback > 400, at = frameAt(time);
      if (freshFrame || (quiet && at !== lastFrame)) {
        freshFrame = false;
        lastFrame = at;
        paint();
      }
    };
    const stopLoop = () => {
      if (itself) window.clearInterval(frame); else cancelAnimationFrame(frame);
      frame = 0;
      if (frameCallback) element.cancelVideoFrameCallback(frameCallback);
      frameCallback = 0;
    };
    const startLoop = () => {
      if (!frame) {
        lastProgress = performance.now();
        frame = itself ? window.setInterval(tick, 200) : requestAnimationFrame(tick);
      }
      if (!frameCallback && tellsFrames) frameCallback = element.requestVideoFrameCallback(callbackFrame);
    };

    const start = (fromBridge = false) => {
      if (!prepareSurface()) return;
      startLoop();
      if (!fromBridge && (pending || !element.paused)) return;
      pending = true;
      void Promise.resolve(element.play()).then(() => {
        if (!wanted()) element.pause();
      }).catch((error: DOMException) => {
        if (!disposed && error.name === "NotAllowedError" && wanted() && !askBridge()) refuse();
      }).finally(() => { pending = false; });
    };
    const broken = () => { refuse(); if (typeof VideoDecoder === "undefined") unreadable = true; }; // no touch will change that
    const paths = itself ? versions.map((path) => clearFilm(path)!) : versions;
    const film = runFilm(element, paths, { wanted, near, soon, ahead: comesEarly, away, play: () => start(), leave, broken, replaceable: itself });
    const stopGivingWay = giveWay(film.hungry);

    const sync = () => {
      if (disposed) return;
      if (!onScreen()) {
        stopLoop();
        element.pause();
        decoding?.abort();
        decoding = null;
      }
      film.sync();
      if (refused && onScreen()) fallBack();
    };
    syncRef.current = sync;
    // A touch may be all the browser was waiting for. A film drawn by hand stays so.
    const onTouch = () => {
      if (!refused || fills || decoding || byHand || unreadable || bare || !onScreen()) return;
      refused = false;
      sync();
    };

    // On a busy page one call can bring several looks at the film: the last one counts.
    const screen = new IntersectionObserver((looks) => { inView = looks[looks.length - 1].isIntersecting; sync(); }, { rootMargin: "120px 0px" });
    const vicinity = new IntersectionObserver((looks) => { close = looks[looks.length - 1].isIntersecting; sync(); }, { rootMargin: "150% 0px" });
    screen.observe(box);
    vicinity.observe(box);
    const stops = [onViewChange(sync), onSetOut(sync)];
    const gestures = ["touchend", "click", "keydown"]; // what counts as the visitor's own doing
    // Told late, it may be playing again: after a rest that ended at once.
    const onPause = () => { if (element.paused) stopLoop(); };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    for (const name of gestures) window.addEventListener(name, onTouch, { passive: true });
    element.addEventListener("pause", onPause);
    return () => {
      disposed = true;
      syncRef.current = () => {};
      screen.disconnect();
      vicinity.disconnect();
      stops.forEach((stop) => stop());
      stopGivingWay();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
      for (const name of gestures) window.removeEventListener(name, onTouch);
      element.removeEventListener("pause", onPause);
      stopLoop();
      decoding?.abort();
      film.close();
      painter?.release();
      surface?.remove();
      setPlaying(false);
    };
  }, [list, still, itself, ahead, poster]);

  useEffect(() => { syncRef.current(); }, [active]);

  return (
    <span ref={host} className={`transparent-video ${className}`} data-playing={playing} data-itself={itself ? "" : undefined}>
      <Picture className="transparent-video-poster" files={[poster]} alt={alt} draggable={false} data-shown={!playing} />
      <video ref={video} className="transparent-video-source" muted playsInline loop preload="none" crossOrigin="anonymous" disablePictureInPicture
        disableRemotePlayback tabIndex={-1} aria-hidden="true" data-liquid-ignore="" />
    </span>
  );
}

export const TransparentVideo = apart<FilmProps>(Film, ({ poster, alt, className = "" }) => (
  <span className={`transparent-video ${className}`}><Picture className="transparent-video-poster" files={[poster]} alt={alt} draggable={false} data-shown /></span>
));
