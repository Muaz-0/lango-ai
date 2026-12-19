// Web: decodes the recording with the Web Audio API and plays exactly the part asked for.
// Browser recordings (WebM) often have no seek index, so an <audio> element cannot jump to a time reliably.
let ctx: AudioContext | null = null;
let src: AudioBufferSourceNode | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const cache = new Map<string, Promise<AudioBuffer>>();

function decode(uri: string): Promise<AudioBuffer> {
  let p = cache.get(uri);
  if (!p) {
    p = fetch(uri)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx!.decodeAudioData(b));
    p.catch(() => cache.delete(uri));
    cache.set(uri, p);
  }
  return p;
}

function clear() {
  if (timer) clearInterval(timer);
  timer = null;
  if (src) {
    src.onended = null;
    try {
      src.stop();
    } catch {}
    src.disconnect();
  }
  src = null;
}

export const engine = {
  async play(uri: string, from: number, end: number | null, onPos: (s: number) => void, onEnd: () => void): Promise<number> {
    clear();
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const buf = await decode(uri);
    const total = buf.duration;
    const stopAt = Math.min(end ?? total, total);
    const at = Math.min(Math.max(0, from), Math.max(0, stopAt - 0.05));
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    const began = ctx.currentTime;
    node.start(0, at, Math.max(0.05, stopAt - at));
    src = node;
    node.onended = () => {
      if (src !== node) return;
      clear();
      onPos(stopAt);
      onEnd();
    };
    timer = setInterval(() => {
      if (src === node && ctx) onPos(Math.min(stopAt, at + (ctx.currentTime - began)));
    }, 80);
    return total;
  },
  stop() {
    clear();
  },
};
