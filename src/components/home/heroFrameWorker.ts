import { Input, MP4, UrlSource, VideoSampleSink } from 'mediabunny';

export type HeroFrameMessage = {
  frame: VideoFrame;
  time: number;
  endTime: number;
  clock: number;
  loop: number;
  decodeWaitMs: number;
};

type Command = { type: 'start'; src: string; start: number; capacity: number } | { type: 'next' };
const worker = self as unknown as {
  onmessage: (event: MessageEvent<Command>) => void;
  postMessage(message: HeroFrameMessage | { error: string; final: boolean } | 'bytes', transfer?: Transferable[]): void;
};
/** The film itself cannot be read here; any other failure is the line's. */
class Unreadable extends Error {}
let credits = 0;
let resume: (() => void) | undefined;

worker.onmessage = ({ data }) => {
  if (data.type === 'next') { credits++; resume?.(); return; }
  credits = data.capacity;
  void decode(data.src, data.start).catch((error: unknown) => {
    const final = error instanceof Unreadable || (error instanceof DOMException && /^(Encoding|NotSupported|Data)Error$/.test(error.name));
    worker.postMessage({ error: error instanceof Error ? error.message : String(error), final });
  });
};

/** Tells the page that something is arriving, however long the next frame takes. */
const fetchAloud: typeof fetch = async (request, init) => {
  const response = await fetch(request, init);
  let told = -Infinity;
  const aloud = new TransformStream<Uint8Array, Uint8Array>({ transform(part, out) {
    if (performance.now() - told > 500) { told = performance.now(); worker.postMessage('bytes'); }
    out.enqueue(part);
  } });
  return response.body ? new Response(response.body.pipeThrough(aloud), response) : response;
};

async function decode(src: string, start: number) {
  if (typeof VideoDecoder === 'undefined') throw new Unreadable('Worker VideoDecoder is not supported');
  const input = new Input({ formats: [MP4], source: new UrlSource(src, {
    fetchFn: fetchAloud,
    maxCacheSize: 16 * 1024 * 1024,
    getRetryDelay: attempt => attempt < 2 ? 0.5 : null,
  }) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) throw new Unreadable('Original H.264 cannot be decoded');
    // Leaving Home on the last frame saves its end timestamp, not a decodable frame.
    if (start > 0 && start >= await track.computeDuration() - 1e-6) start = 0;
    // WebKit's default decoder produced bursty frames in the fallback regression.
    // This decoder is used only after native muted playback has been blocked.
    const sink = new VideoSampleSink(track, { optimizeForLatency: true, hardwareAcceleration: 'prefer-software' });
    let loop = 0;
    let offset = 0;
    let decodeWaitMs = 0;
    while (true) {
      let lastEnd = start;
      let requestedAt = performance.now();
      for await (const sample of sink.samples(start)) {
        try {
          decodeWaitMs += performance.now() - requestedAt;
          while (credits === 0) await new Promise<void>(resolve => { resume = resolve; });
          credits--;
          const frame = sample.toVideoFrame();
          lastEnd = sample.timestamp + sample.duration;
          try {
            worker.postMessage({ frame, time: sample.timestamp, endTime: lastEnd,
              clock: offset + sample.timestamp, loop, decodeWaitMs }, [frame]);
          } catch (error) { frame.close(); throw error; }
        } finally { sample.close(); requestedAt = performance.now(); }
      }
      if (lastEnd <= start) throw new Unreadable('Video contains no decodable frames');
      offset += lastEnd;
      start = 0;
      loop++;
    }
  } finally { input.dispose(); }
}
