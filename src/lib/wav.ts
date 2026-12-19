// Small helpers for the live reading: 16 kHz mono 16-bit audio, cut into overlapping pieces and wrapped as WAV.

export const RATE = 16000;
/** A new piece every HOP seconds, each WINDOW seconds long, so any phrase under WINDOW - HOP seconds is whole in at least one piece. */
export const HOP = 3;
export const WINDOW = 7;

/** Float samples at `from` Hz to 16-bit samples at RATE, averaging neighbours. */
export function toPcm16(input: Float32Array, from: number): Int16Array {
  const ratio = from / RATE;
  const n = Math.floor(input.length / ratio);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

/** 16-bit samples at `from` Hz to RATE, by picking the nearest sample (phones usually already give RATE). */
export function resample16(input: Int16Array, from: number): Int16Array {
  if (from === RATE) return input;
  const ratio = from / RATE;
  const n = Math.floor(input.length / ratio);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = input[Math.floor(i * ratio)];
  return out;
}

/** Loudness 0..1 of some samples, for the level meter. */
export function levelOf(pcm: Int16Array): number {
  if (!pcm.length) return 0;
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 4) sum += (pcm[i] / 0x8000) ** 2;
  const rms = Math.sqrt(sum / Math.ceil(pcm.length / 4));
  return Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-6) + 55) / 55));
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}

/** A WAV file of the samples, as bytes. */
export function wavBytes(pcm: Int16Array): Uint8Array {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Uint8Array(buf);
}

export const wavBase64 = (pcm: Int16Array) => base64(wavBytes(pcm));

/**
 * Collects the samples of a reading and hands out overlapping pieces as they fill. Pure, so the timing
 * can be tested: a piece is only ever made from samples that were really recorded.
 */
export class Chunker {
  private parts: Int16Array[] = [];
  private total = 0;
  private nextAt = HOP * RATE;
  private lastEnd = 0;
  constructor(private onPiece: (p: { pcm: Int16Array; t0: number; t1: number }) => void) {}

  get seconds() {
    return this.total / RATE;
  }

  push(pcm: Int16Array) {
    this.parts.push(pcm);
    this.total += pcm.length;
    while (this.total >= this.nextAt) {
      this.emit(this.nextAt);
      this.nextAt += HOP * RATE;
    }
  }

  /** The last piece, when there is speech after the previous one. */
  finish() {
    if (this.total - this.lastEnd > RATE * 0.6) this.emit(this.total);
  }

  private emit(end: number) {
    const start = Math.max(this.dropped, end - WINDOW * RATE);
    this.onPiece({ pcm: this.slice(start, end), t0: start / RATE, t1: end / RATE });
    this.lastEnd = end;
    // Samples before the start of the next piece are never needed again.
    const keepFrom = end + HOP * RATE - WINDOW * RATE;
    while (this.parts.length > 1 && this.dropped + this.parts[0].length <= keepFrom) this.dropped += this.parts.shift()!.length;
  }

  private dropped = 0;

  private slice(start: number, end: number): Int16Array {
    const out = new Int16Array(end - start);
    let pos = this.dropped;
    let o = 0;
    for (const p of this.parts) {
      const a = Math.max(start, pos);
      const b = Math.min(end, pos + p.length);
      if (b > a) {
        out.set(p.subarray(a - pos, b - pos), o);
        o += b - a;
      }
      pos += p.length;
    }
    return out;
  }
}
