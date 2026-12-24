// For the test only: twice a second the page tells the log server what is on it, and it does what the test asks.
(() => {
  const tell = window.fetch.bind(window), port = location.port;
  const send = (text) => tell(`http://127.0.0.1:8123/log?${encodeURIComponent(`@${port} ${text}`)}`, { mode: "no-cors" }).catch(() => {});
  addEventListener("error", (event) => {
    const target = event.target;
    send(target && target !== window ? `LOST ${(target.currentSrc || target.src || target.href || target.tagName).slice(0, 160)}` : `ERROR ${event.message} ${(event.filename || "").split("/").pop()}:${event.lineno}`);
  }, true);
  addEventListener("unhandledrejection", (event) => send(`REJECTED ${event.reason?.name} ${event.reason?.message}`));
  for (const type of ["pageshow", "pagehide"]) addEventListener(type, (event) => send(`${type} persisted=${event.persisted}`));
  document.addEventListener("visibilitychange", () => send(`visibility ${document.visibilityState}`));
  // The call the page stands still in.
  const time = (proto, names) => {
    for (const name of names) {
      const was = proto?.[name];
      if (typeof was !== "function") continue;
      proto[name] = function (...args) {
        const from = performance.now();
        try { return was.apply(this, args); } finally {
          const ms = performance.now() - from;
          if (ms > 1000) send(`SLOWCALL ${name} ${Math.round(ms)} ms with ${args.find((arg) => arg && typeof arg === "object")?.constructor?.name ?? "nothing"} at ${(new Error().stack || "").split("\n").slice(1, 5).map((line) => line.replace(/https?:\/\/[^/]*\//, "")).join(" < ")}`);
        }
      };
    }
  };
  // How often each film reaches a WebGL canvas: painted since the last report.
  let painted = {}, asked = 0; const told = new Set();
  for (const kind of ["WebGLRenderingContext", "WebGL2RenderingContext"]) {
    const proto = window[kind]?.prototype, was = proto?.texImage2D, part = proto?.texSubImage2D;
    // A film the browser will not hand to WebGL (from another host, say): told once each.
    const refused = (error, source) => { const text = `${error.name} ${file(source?.currentSrc)}`; if (!told.has(text)) { told.add(text); send(`REFUSED ${text}`); } };
    if (part) proto.texSubImage2D = function (...args) { try { return part.apply(this, args); } catch (error) { refused(error, args[args.length - 1]); throw error; } };
    if (was) proto.texImage2D = function (...args) {
      const source = args[args.length - 1];
      if (source instanceof HTMLVideoElement || (window.VideoFrame && source instanceof VideoFrame)) { const name = `${source instanceof HTMLVideoElement ? file(source.currentSrc).split("-")[0] : "by-hand"}${this.canvas?.classList?.contains("transparent-video-canvas") ? "" : ">glass"}`; painted[name] = (painted[name] ?? 0) + 1; }
      try { return was.apply(this, args); } catch (error) { refused(error, source); throw error; }
    };
  }
  { const was = HTMLVideoElement.prototype.requestVideoFrameCallback; if (was) HTMLVideoElement.prototype.requestVideoFrameCallback = function (...args) { asked += 1; return was.apply(this, args); }; }
  time(HTMLCanvasElement.prototype, ["toDataURL", "getContext"]);
  time(window.CanvasRenderingContext2D?.prototype, ["drawImage", "getImageData", "putImageData", "fill", "fillRect", "fillText", "clearRect", "createPattern"]);
  for (const kind of ["WebGLRenderingContext", "WebGL2RenderingContext"]) time(window[kind]?.prototype, ["texImage2D", "texSubImage2D", "getParameter", "getProgramParameter", "getShaderParameter", "getError", "readPixels", "drawArrays", "drawElements", "clear", "linkProgram", "compileShader", "createTexture", "getExtension", "checkFramebufferStatus"]);
  send(`OPEN ${location.pathname}${location.search}${location.hash} ${navigator.userAgent.replace(/.*(Version\/\S+).*/, "$1")} linear=${CSS.supports("animation-timing-function", "linear(0, 1)")} mix=${CSS.supports("color", "color-mix(in srgb, red, red)")} has=${CSS.supports("selector(:has(a))")} secure=${isSecureContext} still=${matchMedia("(prefers-reduced-motion: reduce)").matches} dpr=${devicePixelRatio} ${innerWidth}x${innerHeight}`);
  // A film that takes the whole screen.
  for (const type of ["webkitbeginfullscreen", "webkitendfullscreen", "webkitpresentationmodechanged"]) document.addEventListener(type, ({ target }) => send(`SCREEN ${type} ${target.className} ${target.webkitPresentationMode}`), true);
  // The cover's film as its player tells it.
  for (const type of ["loadstart", "loadedmetadata", "canplay", "playing", "waiting", "stalled", "suspend", "seeking", "seeked", "pause", "error", "emptied"]) document.addEventListener(type, ({ target }) => {
    if (target instanceof HTMLVideoElement && target.matches(".hero-video")) send(`FILM ${type} at ${Math.round(performance.now())} t=${target.currentTime.toFixed(2)} ready=${target.readyState} net=${target.networkState}`);
  }, true);
  // Where the cover's title and chevron stand from the first frame on, and whether they move once the program is here.
  {
    let last = "", seen = 0;
    const watch = () => {
      const title = document.querySelector(".hero h1"), cue = document.querySelector(".scroll-cue");
      if (title && document.documentElement.dataset.view === "cover") {
        const now = `app=${Boolean(window.rgApp)} y=${Math.round(scrollY)} seen=${innerWidth}x${innerHeight} title=${Math.round(title.getBoundingClientRect().top)} chevron=${cue ? Math.round(cue.getBoundingClientRect().top) : "none"}`;
        if (now !== last && seen < 40) { seen += 1; last = now; send(`PLACE at ${Math.round(performance.now())} ${now}`); }
      }
      if (performance.now() < 20000) requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }
  const file = (url) => (url || "").split("/").pop().split("?")[0].slice(0, 60);
  let before = "", frames = 0;
  const count = () => { frames += 1; requestAnimationFrame(count); };
  requestAnimationFrame(count);
  const report = () => {
    const root = document.documentElement, hero = document.querySelector("video.hero-video");
    // a figure's still is fetched only where its film does not play
    const images = [...document.querySelectorAll(".site-shell img, .hero img")].filter((img) => !img.closest(".sheet-picture") && !img.matches(".hero-photo") && !(/anim|still/.test(img.dataset.file || "") && img.dataset.arrived === undefined));
    const away = images.filter((img) => img.dataset.file && img.dataset.arrived === undefined);
    const inView = (element) => { const box = element.getBoundingClientRect(); return box.width > 0 && box.bottom > 0 && box.top < innerHeight; };
    const wall = document.querySelector(".site-backdrop img"), dialog = document.querySelector("dialog[open]");
    const state = {
      at: Math.round(performance.now()), app: Boolean(window.rgApp), view: root.dataset.view, y: Math.round(scrollY), h: root.scrollHeight, hash: location.hash,
      total: images.filter((img) => img.dataset.file).length, arrived: images.filter((img) => img.dataset.file && img.dataset.arrived !== undefined).length,
      away: away.slice(0, 5).map((img) => file(img.dataset.file)), awayInView: away.filter(inView).length,
      broken: images.filter((img) => img.complete && img.getAttribute("src") && !img.naturalWidth).map((img) => file(img.dataset.file || img.getAttribute("src"))).slice(0, 5),
      film: hero && { t: Math.round(hero.currentTime * 100) / 100, paused: hero.paused, ready: hero.readyState, net: hero.networkState, to: hero.buffered.length ? Math.round(hero.buffered.end(hero.buffered.length - 1) * 10) / 10 : 0, src: file(hero.currentSrc), from: (hero.currentSrc.match(/:(\d+)\//) || [])[1], error: hero.error?.code, drawn: hero.dataset.drawn ?? hero.parentElement?.dataset.state, opacity: getComputedStyle(hero).opacity },
      shown: Boolean(window.rgCover?.showing), fallback: Boolean(document.querySelector(".hero-fallback, .hero-fallback-layer canvas")),
      films: [...document.querySelectorAll(".site-shell video, dialog[open] video")].map((video) => ({ f: file(video.currentSrc), t: Math.round(video.currentTime * 10) / 10, p: video.paused, r: video.readyState, v: inView(video) })).slice(0, 6),
      wall: wall ? (wall.dataset.arrived !== undefined && wall.naturalWidth > 1000 ? "here" : `stand-in ${wall.naturalWidth}`) : "none", scene: root.dataset.scene,
      lens: (() => { const r = window.__liquidGLRenderer__; return r ? `${r.backend?.kind ?? "gl"}${r._backendFailed ? " failed" : ""}` : "none"; })(),
      glass: document.querySelector(".hero h1")?.dataset.glass, note: document.getElementById("boot-note")?.hidden === false, plain: Boolean(document.querySelector("body > .plain-page, .plain-page")?.offsetHeight),
      dialog: dialog?.className, hidden: document.hidden, frames, painted, asked, state: document.readyState, whole: Boolean(window.rgWhole),
      // What the page knows of its line: whether it is a slow one, the better server, and the second one's pace: as a piece has shown it (when, KB a second), and as it is noted (when, KB, since when).
      line: { slow: window.rgSlowLine, better: window.rgBetter, first: window.rgServer, shown: window.rgShown?.[1]?.map((one, i) => Math.round(i ? one / 1000 : one)), notes: (window.rgNotes?.[1] ?? []).slice(0, 5).map(([at, bytes, since]) => [Math.round(at), Math.round(bytes / 1000), Math.round(since)]) },
    };
    frames = 0; painted = {}; asked = 0;
    send(`STATE ${JSON.stringify(state)}`);
  };
  setInterval(report, 500);
  // The test moves the page through the log server, so everything stays in one tab.
  let done = 0;
  try { done = Number(sessionStorage.getItem("probe-cmd") || 0); } catch { /* then every page starts anew */ }
  let first = true;
  setInterval(() => {
    tell("http://127.0.0.1:8123/cmd", { cache: "no-store" }).then((response) => response.json()).then((cmd) => {
      if (first && !done) { done = cmd.id; first = false; return; } // a page on a new port has no memory: it is where the last order sent it
      first = false;
      if (cmd.id <= done) return;
      done = cmd.id;
      try { sessionStorage.setItem("probe-cmd", String(done)); } catch { /* see above */ }
      if (cmd.url) location.href = cmd.url;
      else { try { const value = (0, eval)(cmd.js); send(`RAN ${String(value).slice(0, 700)}`); } catch (error) { send(`RAN AND FAILED ${error.message}`); } }
    }).catch(() => {});
  }, 250);
})();
