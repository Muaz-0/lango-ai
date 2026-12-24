// Slows a voice down (or speeds it up) without changing its pitch: short overlapping pieces are laid further
// apart, each one moved a little so that its waves line up with the piece before. Pure, so the unit tests run it.

/** `rate` below 1 is slower: the result is `data.length / rate` long. */
export function stretch(data: Float32Array, rate: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const half = Math.round(sampleRate * 0.015);
  const size = half * 2;
  const reach = Math.round(sampleRate * 0.007);
  // Lining up needs no more detail than this, and it keeps the work short on a phone.
  const step = Math.max(1, Math.round(sampleRate / 6000));
  const shift = Math.max(1, Math.round(sampleRate / 12000));
  const out = new Float32Array(Math.round(data.length / rate));
  if (rate === 1 || data.length < size * 2) {
    out.set(data.subarray(0, out.length));
    return out;
  }
  const fade = new Float32Array(size);
  for (let i = 0; i < size; i++) fade[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  const add = (from: number, to: number, first: boolean) => {
    const end = Math.min(size, data.length - from, out.length - to);
    for (let i = 0; i < end; i++) out[to + i] += data[from + i] * (first && i < half ? 1 : fade[i]);
  };
  let from = 0;
  add(0, 0, true);
  for (let to = half; to < out.length; to += half) {
    const want = Math.round(to * rate);
    // What would have followed the last piece: the new one is placed where it looks most like that.
    const next = from + half;
    let best = want;
    let score = -Infinity;
    for (let c = Math.max(0, want - reach); c <= want + reach; c += shift) {
      let sum = 0;
      for (let i = 0; i < half; i += step) sum += (data[c + i] || 0) * (data[next + i] || 0);
      if (sum > score) { score = sum; best = c; }
    }
    from = best;
    add(from, to, false);
  }
  return out;
}
