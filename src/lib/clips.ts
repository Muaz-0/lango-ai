// Plays the learner's own recordings: a whole take, or just the seconds where a mistake was said.
// Web: the recording is decoded once and the exact slice is played with Web Audio, because
// browser recordings (webm) often cannot be seeked reliably. Phones: expo-audio seeks the file.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { audioBlob, audioUri, type AudioRef } from './audioStore';
import { stopSpeaking } from './voice';

let playing: string | null = null;
let loading: string | null = null;
let player: AudioPlayer | null = null;
let webSource: AudioBufferSourceNode | null = null;
let ctx: AudioContext | null = null;
let endTimer: ReturnType<typeof setInterval> | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const MAX_DECODED = 3;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function stopClip() {
  if (endTimer) clearInterval(endTimer);
  endTimer = null;
  if (player) {
    try { player.pause(); player.remove(); } catch {}
  }
  player = null;
  if (webSource) {
    try { webSource.onended = null; webSource.stop(); } catch {}
  }
  webSource = null;
  playing = null;
  loading = null;
  notify();
}

function webBuffer(ref: AudioRef): Promise<AudioBuffer | null> {
  let job = buffers.get(ref);
  if (!job) {
    job = (async () => {
      const blob = await audioBlob(ref);
      if (!blob) return null;
      ctx = ctx || new AudioContext();
      return await ctx.decodeAudioData(await blob.arrayBuffer());
    })().catch(() => null);
    buffers.set(ref, job);
    // Decoded sound is large (a 30 second take is several megabytes). Keep only the last few.
    while (buffers.size > MAX_DECODED) buffers.delete(buffers.keys().next().value as string);
    job.then((b) => { if (!b) buffers.delete(ref); });
  }
  return job;
}

/** Small margins so the first and last sound are not clipped. */
const PAD_BEFORE = 0.2;
const PAD_AFTER = 0.3;

/**
 * Plays a recording, or the part between `start` and `end` seconds. Tapping the same key again
 * stops it. Resolves false when the recording is no longer on this device.
 */
export async function playClip(key: string, ref: AudioRef | null | undefined, start?: number | null, end?: number | null): Promise<boolean> {
  if (playing === key || loading === key) {
    stopClip();
    return true;
  }
  stopClip();
  stopSpeaking();
  if (!ref) return false;
  loading = key;
  notify();
  const from = start != null ? Math.max(0, start - PAD_BEFORE) : 0;
  const to = end != null ? end + PAD_AFTER : null;
  try {
    if (Platform.OS === 'web' && ref.startsWith('idb:')) {
      const buf = await webBuffer(ref);
      if (loading !== key) return true;
      if (!buf || !ctx) { stopClip(); return false; }
      if (ctx.state === 'suspended') await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      const length = to != null ? Math.max(0.1, Math.min(buf.duration, to) - from) : undefined;
      src.onended = () => { if (webSource === src) stopClip(); };
      src.start(0, Math.min(from, Math.max(0, buf.duration - 0.05)), length);
      webSource = src;
    } else {
      const uri = await audioUri(ref);
      if (loading !== key) return true;
      if (!uri) { stopClip(); return false; }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      const p = createAudioPlayer({ uri }, { updateInterval: 50 });
      player = p;
      p.addListener('playbackStatusUpdate', (s) => {
        if (player !== p) return;
        if (s.didJustFinish) stopClip();
      });
      if (from > 0) await p.seekTo(from);
      p.play();
      if (to != null) {
        // Stop at the end of the mistake, not the end of the recording.
        endTimer = setInterval(() => {
          if (player !== p) return;
          if (p.currentTime >= to) stopClip();
        }, 40);
      }
    }
    playing = key;
    loading = null;
    notify();
    return true;
  } catch (e) {
    console.warn('clip failed', e);
    stopClip();
    return false;
  }
}

/** Which clip is playing or loading, so buttons can show the right state. */
export function useClip() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return { playing, loading };
}
