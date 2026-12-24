// The cover's film. The build puts this script into index.html itself (inline.ts), right after the cover's markup: the
// film is on its way before the site's program has been asked for, and it plays whether or not the program ever arrives.
// The program puts its own half of the cover (components/home/Hero.tsx) into the same section and never touches
// what is here: the poster, the player over it, and the still that stands in while the player changes its source.
//
// The poster covers the player until a frame of the film is on the screen. Should the browser refuse to play a
// silent film by itself (an iPhone saving power, some in-app browsers), the player is taken away and the program
// draws the film frame by frame (AnimatedHeroFallback.tsx).
import { deliver } from "../lib/delivery";
import { canPlay, COVER_FILM, playsInPage, runFilm } from "../lib/film";
import { boundFor, enlarged, getView, isCoverHash, onSetOut, onViewChange, pageTop } from "../lib/siteView";
import { fault } from "../lib/trouble";

export type Cover = {
  /** Why the browser's own player was given up, if it was. */
  fallback: string | null;
  /** Whether a frame of the film has been on the screen. */
  showing: boolean;
  /** Whether its first frame is still to be decoded. */
  due(): boolean;
  /** The page has done the work of its start: the film may move. */
  settle(): void;
  onChange(listener: () => void): () => void;
  /** Fetches the beginning for a visitor who is about to come here. */
  prepare(): void;
  /** Tries the browser's player again: the visitor has touched the page, which may be all it was waiting for. */
  again(): void;
  /** Puts the lettering and the chevron where they belong on the screen as it is now. */
  measure(): void;
  /** Whether the film needs the line to itself. */
  hungry(): boolean;
  /** What has come of it so far, in bytes, and how long ago the last of it came, in ms; nothing if it is not asked for. */
  arrived(): [bytes: number, ago: number] | undefined;
};

export function startCover() {
  const hero = document.getElementById("home") as HTMLElement;
  const photo = hero.querySelector<HTMLImageElement>(".hero-photo")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const wechat = /MicroMessenger/i.test(navigator.userAgent);
  const wanted = () => getView() === "cover" && !document.hidden;
  let expected = -Infinity; // when the visitor last set out for the cover
  // The browser's tab turns for as long as a film that was begun before the page had "loaded" owes its first picture
  // (index.html): this one sets off after that, or after a moment. Not in WeChat, which may ask for it any time (askBridge).
  let loaded = wechat || document.readyState === "complete";
  const near = () => loaded && (getView() === "cover" || performance.now() - expected < 5000);

  // The cover is in its final place from the first paint on. Its lettering and chevron go by what is visible now: in
  // iPhone landscape 100dvh leaves out Safari's tab bar (measured on iOS 26.2). And on an iPhone the page rests a little
  // way down the document (--runway in global.css); left at the very top, it would jump when the program puts it there.
  // Of a page that is drawn larger an iPhone gives the part that is seen: nothing moves until it is small again.
  let visible = 0;
  function measure() {
    const { clientWidth, style } = document.documentElement;
    if (enlarged()) return;
    const height = Math.round(window.innerHeight * Math.max(1, clientWidth / window.innerWidth));
    if (height !== visible) style.setProperty("--visible-height", `${visible = height}px`);
  }
  function rest() {
    if ("scrolls" in hero.dataset) return; // the plain cover (PlainCover.tsx) is left that way
    if (getView() === "cover" && Math.abs(window.scrollY - pageTop()) > 1) window.scrollTo({ top: pageTop(), behavior: "instant" });
  }
  measure();
  rest();
  window.addEventListener("resize", () => { measure(); rest(); });
  window.visualViewport?.addEventListener("resize", measure);
  window.addEventListener("scroll", rest, { passive: true }); // to "#home", say, by the browser itself

  let posterAsked = false;
  function fetchPoster() {
    if (posterAsked) return;
    posterAsked = true;
    // By hand: while the browser waits for a picture of its own, its tab goes on turning, for minutes should the server
    // hang. Until it is here its stand-in shows (the element's background), never the browser's broken-picture mark.
    photo.addEventListener("error", () => photo.removeAttribute("src"));
    void deliver({ path: photo.dataset.file!, version: photo.dataset.version!, bytes: 0, low: "rgLook" in window }).then(({ blob }) => { photo.src = URL.createObjectURL(blob); });
  }

  function createPlayer(refuse: (reason: string) => void) {
    const video = document.createElement("video");
    video.className = "hero-video";
    const attributes = { muted: "", loop: "", playsinline: "", preload: "auto", crossorigin: "anonymous", disablepictureinpicture: "", tabindex: "-1", "aria-hidden": "true" };
    for (const [name, value] of Object.entries(attributes)) video.setAttribute(name, value);
    video.muted = video.defaultMuted = true;
    video.dataset.ready = "false";
    video.dataset.mediaOpaque = "true"; // spares the navigation's glass a look at the frame (liquidGL.js)
    photo.dataset.coverPlayer = "true";
    photo.after(video);

    // ---------- The first frame ----------
    let frame = 0;
    let decoded = false;
    let shown = false;
    let last: HTMLCanvasElement | null = null; // the last frame of the source before
    const show = () => {
      if (shown || video.error || video.seeking) return;
      shown = true;
      video.dataset.ready = "true";
      photo.dataset.coverPlayer = "false";
      last?.remove();
      last = null;
      if (!cover.showing) { cover.showing = true; tell(); }
    };
    // A presented frame is valid even if WebKit briefly pauses during startup, and the first one is there before the
    // film moves.
    const watchFrame = () => {
      if (shown || frame || typeof video.requestVideoFrameCallback !== "function") return;
      frame = video.requestVideoFrameCallback(() => {
        frame = 0;
        if (video.readyState >= 2) show();
        watchFrame();
      });
    };
    // The film is about to change its source, or gets its first.
    const leave = () => {
      if (frame) video.cancelVideoFrameCallback(frame);
      frame = 0;
      if (shown) {
        shown = false;
        try {
          last = document.createElement("canvas");
          last.className = "hero-still";
          last.width = video.videoWidth;
          last.height = video.videoHeight;
          last.getContext("2d")!.drawImage(video, 0, 0);
          video.after(last);
        } catch { last = null; }
      }
      if (!last) { video.dataset.ready = "false"; photo.dataset.coverPlayer = "true"; }
      watchFrame();
    };

    // ---------- Playing ----------
    let pending = false;
    let denied = false; // asking again is no use until something has changed
    let attempts = 0;
    let bridgeTimer = 0;
    let bridgeReady = !wechat || "WeixinJSBridge" in window;
    let bridgeAsked = false;
    let bridgePending = false;
    let lastProgress = performance.now();
    const play = (fromBridge = false) => {
      if (!wanted() || video.error) return;
      watchFrame();
      if (!fromBridge && (pending || denied || !video.paused)) return;
      video.muted = video.defaultMuted = true;
      if (!video.autoplay) video.setAttribute("autoplay", "");
      pending = true;
      const attempt = ++attempts;
      void Promise.resolve(video.play()).then(() => {
        if (!wanted()) video.pause();
      }).catch((error: DOMException) => {
        // An interrupted attempt (AbortError) is followed by the next one: film.ts goes on asking.
        if (attempt !== attempts || error.name !== "NotAllowedError" || !wanted()) return;
        denied = true;
        // WeChat may set up its bridge after the page has opened.
        if (!bridgeReady || bridgePending) {
          window.clearTimeout(bridgeTimer);
          bridgeTimer = window.setTimeout(() => { if (wanted() && isCoverHash(location.hash) && video.paused) refuse("autoplay-denied"); }, 1500);
        } else refuse("autoplay-denied");
      }).finally(() => { if (attempt === attempts) pending = false; });
    };
    const away = () => (near() ? -Infinity : Infinity); // before all others, or nowhere
    const film = runFilm(video, COVER_FILM, { wanted, near, away, leaving: () => Boolean(boundFor()), play: () => play(), leave, broken: () => refuse("cannot-play") });

    const askBridge = () => {
      if (!wechat || bridgeAsked || !wanted()) return;
      const bridge = (window as Window & { WeixinJSBridge?: { invoke(method: string, options: Record<string, never>, callback: () => void): void } }).WeixinJSBridge;
      if (typeof bridge?.invoke !== "function") return;
      bridgeAsked = bridgePending = true;
      try {
        // play() belongs in the host's own callback.
        bridge.invoke("getNetworkType", {}, () => {
          bridgePending = false;
          window.clearTimeout(bridgeTimer);
          // A callback that comes while the cover is away has not used up the chance.
          if (wanted()) play(true); else bridgeAsked = false;
        });
      } catch { bridgePending = false; }
    };
    const refresh = () => { denied = false; lastProgress = performance.now(); askBridge(); film.sync(); };
    const onBridge = () => {
      bridgeReady = true;
      window.clearTimeout(bridgeTimer);
      play(true); // on the host's stack, even if an earlier attempt is still open
      askBridge();
    };

    // Some hosts neither play nor refuse: go by the picture's progress. A film still arriving is not a refusal, nor is
    // one that stood still along with the whole page (a device asleep, a tab put away).
    let lastTime = 0;
    let lastLook = performance.now();
    const watchdog = window.setInterval(() => {
      const now = performance.now();
      if (!wanted() || film.waiting() || now - lastLook > 1500 || Math.abs(video.currentTime - lastTime) > 0.01) lastProgress = now;
      lastTime = video.currentTime;
      lastLook = now;
      if (now - lastProgress >= 4000) refuse("no-frame-progress");
    }, 500);

    video.addEventListener("loadeddata", () => { decoded = true; tell(); });
    video.addEventListener("playing", () => { window.clearTimeout(bridgeTimer); show(); });
    // Cached playback in WebKit can start before anything hears of it.
    video.addEventListener("timeupdate", () => { if (!video.paused && video.readyState >= 2 && video.currentTime > 0) show(); });
    // While the page turns, its player may get to where it would ask for the next few megabytes.
    const stopView = onViewChange(refresh), stopSetOut = onSetOut(() => { film.sync(); window.setTimeout(film.sync, 300); });
    const gestures = ["pointerdown", "touchend"];
    document.addEventListener("visibilitychange", refresh);
    document.addEventListener("WeixinJSBridgeReady", onBridge);
    window.addEventListener("pageshow", refresh);
    for (const name of gestures) window.addEventListener(name, refresh, { passive: true });
    refresh();

    return {
      refresh,
      decoded: () => decoded,
      hungry: film.hungry,
      arrived: film.arrived,
      remove() {
        window.clearInterval(watchdog);
        window.clearTimeout(bridgeTimer);
        if (frame) video.cancelVideoFrameCallback(frame);
        stopView();
        stopSetOut();
        document.removeEventListener("visibilitychange", refresh);
        document.removeEventListener("WeixinJSBridgeReady", onBridge);
        window.removeEventListener("pageshow", refresh);
        for (const name of gestures) window.removeEventListener(name, refresh);
        film.close();
        last?.remove();
        video.remove();
        photo.dataset.coverPlayer = "false";
      },
    };
  }

  let player: ReturnType<typeof createPlayer> | null = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  const cover: Cover = {
    fallback: null,
    showing: false,
    due: () => Boolean(player) && !player!.decoded() && getView() === "cover",
    settle() { player?.refresh(); },
    onChange(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    prepare,
    again() { setFallback(null); prepare(); },
    measure,
    hungry: () => player?.hungry() ?? false,
    arrived: () => player?.arrived(),
  };

  function setFallback(reason: string | null) {
    cover.fallback = reason;
    if (reason) hero.dataset.mediaFallback = reason; else delete hero.dataset.mediaFallback;
    tell();
  }
  function prepare() {
    if (getView() !== "cover") expected = performance.now();
    fetchPoster();
    player?.refresh(); // what had not arrived when the visitor left goes on arriving
    if (player || cover.fallback || still.matches || !canPlay()) return;
    if (!playsInPage()) { setFallback("fills-the-screen"); return; }
    try {
      player = createPlayer((reason) => {
        player?.remove();
        player = null;
        setFallback(reason);
      });
    } catch (error) { // something put into the browser broke it half way: the program draws the film by hand
      hero.querySelector(".hero-video")?.remove();
      photo.dataset.coverPlayer = "false";
      setFallback("broken");
      fault(error);
    }
  }
  const open = () => { if (getView() === "cover") prepare(); };
  // The tab's picture is asked for when the film is there: on a line with a long way Chromium keeps a player's request back for as long as one of a higher
  // priority is under way, and that is one. (Without any address the browser asks for /favicon.ico.)
  if ("rgLook" in window) {
    const icons = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]'), (icon) => [icon, icon.href] as const);
    icons.forEach(([icon]) => { icon.href = "data:,"; });
    const back = () => { window.clearTimeout(late); off(); icons.forEach(([icon, address]) => { icon.href = address; }); };
    const late = window.setTimeout(back, 5000), off = cover.onChange(() => { if (cover.showing || cover.fallback) back(); });
  }

  onViewChange(open);
  still.addEventListener("change", () => {
    if (still.matches) { player?.remove(); player = null; setFallback(null); } else open();
  });
  hero.hidden = location.pathname !== "/";
  Object.assign(window, { rgCover: cover }); // before anything of it begins: should it break half way, it is not begun a second time
  open();
  const setOff = () => { if (!loaded) { loaded = true; player?.refresh(); } };
  window.setTimeout(setOff, 300);
  const onLoad = () => {
    window.setTimeout(setOff);
    window.setTimeout(fetchPoster, 4000); // for whoever came in elsewhere, once the rest is here
  };
  if (document.readyState === "complete") onLoad(); else window.addEventListener("load", onLoad);
}
