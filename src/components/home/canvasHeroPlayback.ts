import type { HeroFrameMessage } from './heroFrameWorker';
import workerUrl from './heroFrameWorker?worker&url';
import { better, deliver, here, pause, there, WAITS } from '../../lib/delivery';
import { filmAt, firstFilm, lineIsSlow } from '../../lib/film';
import { giveWay } from '../../lib/pictures';

type Present = (frame: VideoFrame, endTime: number, item: HeroFrameMessage, drawMs: number) => void;
/** Whether frames are wanted before the film can go on, when they last were on a line that has been too slow for it once
 * (0: never), and when a byte last came. */
type Supply = { short: boolean; slow: number; heard: number };

/** The line's fault, not the film's: worth another try. */
class LineError extends Error {}
/** The line is alive, but slower than the film; or this device is, and a smaller film helps it just as well. */
class SlowLine extends LineError {}

const SILENT = 6000; // ms without a byte after which the line counts as lost
const BEHIND = 2500; // ms spent waiting for frames that call for the light version
const BEHIND_AT_FIRST = 5000; // the same before the first one, with everything else still on its way
const FORGIVEN = 20; // a wait no longer counts after so many times as long without one
let workerAt = workerUrl; // this site's own, or a copy fetched by hand once that one has failed
let copies = 0; // fetched by hand
let fetching: Promise<void> | undefined;
const fetchWorker = () => fetching ??= (async () => {
  workerAt = URL.createObjectURL((await deliver({ path: workerUrl, version: '', bytes: 0, spoiled: copies })).blob);
  copies += 1;
})().finally(() => { fetching = undefined; });

/** Decode ahead off-thread, then hand over each original frame on its media timestamp. A line that fails or falls
 * silent is not the end of it: it goes on from the frame it had reached, by turns from the two servers. */
export async function playDecodedFrames(paths: string[], signal: AbortSignal, start: number, present: Present) {
  const light = filmAt(paths[paths.length - 1]);
  let film = filmAt(firstFilm(paths));
  let spoiled = 0;
  const supply: Supply = { short: true, slow: 0, heard: performance.now() };
  // As film.ts does. On a slow line, half a second of frames does not say that there is room for the pictures.
  const stopGivingWay = giveWay(() => {
    const now = performance.now();
    return (supply.short || (supply.slow > 0 && now - supply.slow < 10_000)) && now - supply.heard < 2000;
  });
  signal.addEventListener('abort', stopGivingWay, { once: true });
  const servers = better() ? [there, here] : [here, there];
  if (better() && workerAt === workerUrl) await fetchWorker();
  for (let round = 0; !signal.aborted; round++) {
    const from = start;
    try {
      await playFrom(servers[round % 2](film), signal, start, (frame, endTime, item, drawMs) => {
        start = endTime;
        present(frame, endTime, item, drawMs);
      }, supply, film.path !== light.path);
    } catch (error) {
      if (signal.aborted) return;
      if (!(error instanceof LineError) && ++spoiled > 2) { stopGivingWay(); throw error; } // a damaged copy need not be the only one
      if (error instanceof SlowLine) { supply.slow = performance.now(); lineIsSlow(); film = light; round -= 1; continue; }
      if (start !== from) { round = -(round % 2); continue; } // it had got on: the other server, at once
      if (round % 2) await pause(WAITS[Math.min((round + 1) / 2, WAITS.length - 1)]);
    }
  }
}

async function playFrom(src: string, signal: AbortSignal, start: number, present: Present, supply: Supply, hurry: boolean) {
  const worker = new Worker(workerAt, { type: 'module' });
  const capacity = 12;
  const queue: HeroFrameMessage[] = [];
  let failure: Error | undefined;
  let wake: (() => void) | undefined;
  let releaseWait: (() => void) | undefined;
  let timer = 0;
  const stop = () => { worker.terminate(); clearTimeout(timer); wake?.(); releaseWait?.(); };
  signal.addEventListener('abort', stop, { once: true });
  let alive = false; // the worker has said something
  worker.onmessage = (event: MessageEvent<HeroFrameMessage | { error: string; final: boolean } | 'bytes'>) => {
    alive = true;
    if (event.data === 'bytes') supply.heard = performance.now();
    else if ('error' in event.data) failure = event.data.final ? new Error(event.data.error) : new LineError(event.data.error);
    else if (signal.aborted) event.data.frame.close();
    else queue.push(event.data);
    wake?.();
  };
  worker.onerror = (event) => { alive = false; failure = new LineError(event.message || 'Frame worker failed'); wake?.(); };
  /** Resolves with the next message from the worker. */
  const waitForData = () => new Promise<void>(resolve => {
    const silence = window.setTimeout(() => {
      failure ??= new LineError('Nothing for a long time');
      resolve();
    }, SILENT);
    wake = () => { clearTimeout(silence); resolve(); };
  });
  let behind = 0, waited = 0; // ms of waiting in all, and when the last of it ended
  /** Collects a supply of frames, unless the light version would be here sooner. */
  const fill = async (since: number, patience: number, frames = capacity) => {
    supply.short = true;
    while (!signal.aborted && !failure && queue.length < frames) {
      await waitForData();
      if (hurry && !failure && behind + performance.now() - since > patience) throw new SlowLine('The line is slower than the film');
    }
    supply.short = false;
    if (supply.slow) supply.slow = performance.now();
  };
  const waitUntil = (deadline: number): Promise<void> => {
    if (signal.aborted || performance.now() >= deadline) return Promise.resolve();
    return new Promise<void>(resolve => {
      releaseWait = resolve;
      const tick = () => {
        const remaining = deadline - performance.now();
        if (signal.aborted || remaining <= 0) { releaseWait = undefined; resolve(); }
        else timer = window.setTimeout(tick, remaining);
      };
      tick();
    });
  };
  try {
    worker.postMessage({ type: 'start', src: new URL(src, location.href).href, start, capacity });
    // A short queue absorbs bursty worker delivery without dropping frames or slowing playback.
    await fill(performance.now(), BEHIND_AT_FIRST);
    let origin: number | undefined;
    let drawMs = 0;
    while (!signal.aborted) {
      if (failure && !queue.length) throw failure;
      if (!queue.length) {
        const since = performance.now();
        behind = Math.max(0, behind - (since - waited) / FORGIVEN);
        await fill(since, BEHIND, 1);
        const standstill = performance.now() - since >= 250;
        if (standstill) {
          // The line has fallen behind. Collect a supply again and go on from here, not hurrying to catch up.
          supply.slow = performance.now();
          await fill(since, BEHIND);
          origin = undefined;
        }
        waited = performance.now();
        behind += waited - since; // short waits, too: many of them are a film in slow motion
        continue;
      }
      const item = queue.shift()!;
      worker.postMessage({ type: 'next' });
      try {
        const now = performance.now() - item.clock * 1000;
        // After a standstill of the whole page (a call, a device asleep) it goes on from here, not hurrying to catch up.
        if (origin === undefined || now - origin > 500) origin = now;
        await waitUntil(origin + item.clock * 1000);
        if (signal.aborted) return;
        const drawnAt = performance.now();
        present(item.frame, item.endTime, item, drawMs);
        drawMs += performance.now() - drawnAt;
      } finally { item.frame.close(); }
    }
  } finally {
    stop();
    signal.removeEventListener('abort', stop);
    for (const item of queue) item.frame.close();
    worker.onmessage = null;
    worker.onerror = null;
    if (failure && !alive && !signal.aborted) { // it failed, or never arrived
      if (copies > 3) throw new Error('The decoder does not run here');
      await fetchWorker();
    }
  }
}

/** The hero's opaque picture on a plain 2D canvas, also kept for the navigation glass to sample. */
export async function playCanvasHero(
  canvas: HTMLCanvasElement, paths: string[], signal: AbortSignal, start: number,
  onFrame: (time: number) => void,
) {
  if (signal.aborted) return;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas is not supported');
  const mediaCanvas = canvas as HTMLCanvasElement & { liquidVideoFrame?: VideoFrame };
  // WebKit omits alpha from getContextAttributes(); this full-frame H.264 canvas is opaque.
  canvas.dataset.mediaOpaque = 'true';
  let frames = 0;
  try {
    await playDecodedFrames(paths, signal, start, (frame, endTime, item, drawMs) => {
      if (canvas.width !== frame.displayWidth) canvas.width = frame.displayWidth;
      if (canvas.height !== frame.displayHeight) canvas.height = frame.displayHeight;
      context.drawImage(frame, 0, 0, canvas.width, canvas.height);
      // The glass renderer can sample the decoded frame without a slow canvas readback.
      const previousFrame = mediaCanvas.liquidVideoFrame;
      mediaCanvas.liquidVideoFrame = frame.clone();
      previousFrame?.close();
      canvas.dataset.frame = String(++frames);
      canvas.dataset.time = String(item.time);
      canvas.dataset.loop = String(item.loop);
      canvas.dataset.decodeWaitMs = String(item.decodeWaitMs);
      canvas.dataset.drawMs = String(drawMs);
      onFrame(endTime);
    });
  } finally {
    mediaCanvas.liquidVideoFrame?.close();
    delete mediaCanvas.liquidVideoFrame;
  }
}
