// Loudness of the microphone during the Santa call, on the web. On some phone browsers the recorder's own
// meter can stay at silence once sound has been played, and then the call never notices that an answer is
// over. This meter's audio engine is woken by the person's own tap ("Call Santa" or the microphone), which
// those browsers require, and only reads the stream the recorder has already opened. Nothing is stored or
// sent. The phone apps use the recorder's metering.
import { Platform } from 'react-native';
import { closeCallSound, isApplePhoneWeb, openCallSound } from './callAudio';

let ctx: AudioContext | null = null;

/** Call this inside a tap, before anything is awaited. */
export function wakeCallMeter() {
  if (Platform.OS !== 'web') return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = ctx || new AC();
    ctx.resume().catch(() => {});
    openCallSound(ctx);
  } catch {}
}

/** After the call: the audio engine is put to sleep so it costs no battery. */
export function restCallMeter() {
  closeCallSound();
  ctx?.suspend().catch(() => {});
}

/** A meter on the recorder's open microphone (dBFS, like the recorder's), or null when there is none. */
export function openCallMeter(recorder: unknown): { read: () => number | null; close: () => void } | null {
  // On an iPhone the call's own recorder already measures the loudness.
  if (Platform.OS !== 'web' || !ctx || isApplePhoneWeb()) return null;
  try {
    const stream = (recorder as { stream?: MediaStream | null }).stream;
    const audio = ctx;
    if (!stream) return null;
    if (audio.state !== 'running') audio.resume().catch(() => {});
    const source = audio.createMediaStreamSource(stream);
    const analyser = audio.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    return {
      read: () => {
        if (audio.state !== 'running') return null;
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (const x of data) sum += x * x;
        const rms = Math.sqrt(sum / data.length);
        return rms ? 20 * Math.log10(rms) : null;
      },
      close: () => { try { source.disconnect(); analyser.disconnect(); } catch {} },
    };
  } catch {
    return null;
  }
}

// Both calls (Santa and the rehearsal call) end a turn with src/lib/turnEnd.ts. It is named here, in a file the
// start code already holds, so that it is not split into one more file that every visitor must fetch at start.
export { hear, newTurn, spoke } from './turnEnd';
