import { useEffect, useRef, useState } from 'react';
import { cover } from '../../lib/cover';
import { COVER_FILM } from '../../lib/film';
import { getView, onViewChange } from '../../lib/siteView';
import { playCanvasHero } from './canvasHeroPlayback';

const notify = () => document.dispatchEvent(new Event('hero-media-change'));

/** Reuse the original file without palette conversion or frame removal. */
export default function AnimatedHeroFallback() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<'canvas' | 'poster'>(() =>
    typeof VideoDecoder === 'undefined' ? 'poster' : 'canvas');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const refresh = () => {
      const on = !document.hidden && getView() === 'cover';
      setActive(on);
      if (!on) setReady(false); // the canvas goes with it
    };
    const stopView = onViewChange(refresh);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    notify();
    return () => { stopView(); document.removeEventListener('visibilitychange', refresh); notify(); };
  }, []);

  useEffect(() => {
    if (mode !== 'canvas' || !active || !canvas.current) return;
    const controller = new AbortController();
    const target = canvas.current;
    // From the beginning each time: until its first frame is drawn the poster shows, which is just that frame.
    void playCanvasHero(target, COVER_FILM, controller.signal, 0, () => {
      if (target.dataset.mediaReady !== 'true') {
        target.dataset.mediaReady = 'true';
        setReady(true);
        notify();
      }
      document.dispatchEvent(new Event('hero-media-frame'));
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.warn('Animated background unavailable', error);
      setReady(false); setMode('poster');
    });
    return () => controller.abort();
  }, [active, mode]);

  // Where nothing can draw the film by hand, the visitor's first touch may be what the browser's own player waits for.
  useEffect(() => {
    if (mode !== 'poster' || !active || cover.fallback === 'cannot-play' || cover.fallback === 'fills-the-screen') return;
    const gestures = ['touchend', 'click', 'keydown'];
    const again = () => cover.again();
    for (const name of gestures) window.addEventListener(name, again, { passive: true, once: true });
    return () => { for (const name of gestures) window.removeEventListener(name, again); };
  }, [active, mode]);

  useEffect(() => { notify(); }, [ready, active, mode]);

  return <div className="hero-fallback-layer" data-mode={mode} aria-hidden="true">
    {active && mode === 'canvas' && <canvas ref={canvas} className="hero-fallback" width={1920} height={1080}
      data-media-ready={ready} />}
  </div>;
}
