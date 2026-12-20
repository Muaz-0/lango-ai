// Plays the learner's own recordings: a whole take, or just the seconds where a mistake was said.
// Web: the recording is decoded once and the exact slice is played with Web Audio, because
// browser recordings (webm) often cannot be seeked reliably. Phones: expo-audio seeks the file.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { audioBlob, audioUri, type AudioRef } from './audioStore';
import { stopSpeaking } from './voice';
import { LEAD_SEC, TAIL_SEC } from './words';

let playing: string | null = null;
let loading: string | null = null;
/** A clip that was paused part way, and one that played to its end (until something else plays). */
let paused: string | null = null;
let finished: string | null = null;
/** The web sound engine being put to sleep for a pause; a new clip waits for it. */
let suspending: Promise<void> | null = null;
let player: AudioPlayer | null = null;
let webSource: AudioBufferSourceNode | null = null;
let ctx: AudioContext | null = null;
let endTimer: ReturnType<typeof setInterval> | null = null;
let endAt: number | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const MAX_DECODED = 3;
const listeners = new Set<() => void>();
/**
 * What buttons read. A fresh object after every change: the React Compiler keeps a hook's result
 * when it is built from module variables, so returning those directly left every button on "play".
 */
let state: { playing: string | null; loading: string | null; paused: string | null; finished: string | null } = { playing, loading, paused, finished };
const notify = () => {
  state = { playing, loading, paused, finished };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
const current = () => state;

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
  paused = null;
  finished = null;
  notify();
}

/** Stops a phone clip at the end of the mistake, not the end of the recording. */
function watchEnd(p: AudioPlayer) {
  if (endTimer) clearInterval(endTimer);
  endTimer = null;
  const to = endAt;
  if (to == null) return;
  endTimer = setInterval(() => {
    if (player !== p) return;
    if (p.currentTime >= to) endClip();
  }, 40);
}

/** The clip reached its end by itself. */
function endClip() {
  const key = playing || paused;
  stopClip();
  finished = key;
  notify();
}

/** Holds the clip where it is. `resumeClip` carries on from the same place. */
export function pauseClip() {
  if (!playing) return;
  try {
    if (webSource && ctx) suspending = ctx.suspend().catch(() => {});
    else {
      player?.pause();
      // Nothing to watch while it is held.
      if (endTimer) clearInterval(endTimer);
      endTimer = null;
    }
  } catch {}
  paused = playing;
  playing = null;
  notify();
}

export async function resumeClip() {
  const key = paused;
  if (!key) return;
  stopSpeaking();
  try {
    if (webSource && ctx) {
      await suspending;
      if (paused !== key) return;
      await ctx.resume();
    } else if (player) {
      player.play();
      watchEnd(player);
    } else return stopClip();
  } catch {
    return stopClip();
  }
  if (paused !== key) return;
  playing = key;
  paused = null;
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
 * stops it, unless `restart` asks to play it again from its start. `exact` plays from `start` to
 * `end` as given, for callers that already chose where a phrase begins and ends. Resolves false
 * when the recording is no longer on this device.
 */
export async function playClip(key: string, ref: AudioRef | null | undefined, start?: number | null, end?: number | null, opts: { restart?: boolean; exact?: boolean } = {}): Promise<boolean> {
  if (!opts.restart && (playing === key || loading === key)) {
    stopClip();
    return true;
  }
  stopClip();
  stopSpeaking();
  if (!ref) return false;
  loading = key;
  notify();
  const from = start != null ? Math.max(0, start - (opts.exact ? 0 : PAD_BEFORE)) : 0;
  const to = end != null ? end + (opts.exact ? 0 : PAD_AFTER) : null;
  try {
    if (Platform.OS === 'web' && ref.startsWith('idb:')) {
      const buf = await webBuffer(ref);
      if (loading !== key) return true;
      if (!buf || !ctx) { stopClip(); return false; }
      // A pause puts the whole sound engine to sleep: wake it before the next clip.
      await suspending;
      suspending = null;
      if (loading !== key) return true;
      if (ctx.state !== 'running') await ctx.resume();
      // Waking the sound engine can take a moment: the person may have left or tapped something else.
      if (loading !== key) return true;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const length = to != null ? Math.max(0.1, Math.min(buf.duration, to) - from) : undefined;
      if (opts.exact && length) {
        // A phrase cut out of running speech: fade in and out over its small margins, so the end of
        // the word before and the start of the word after are not heard, and there is no click.
        const gain = ctx.createGain();
        const t0 = ctx.currentTime;
        if (from > 0) {
          gain.gain.setValueAtTime(0, t0);
          gain.gain.linearRampToValueAtTime(1, t0 + LEAD_SEC);
        }
        gain.gain.setValueAtTime(1, t0 + Math.max(LEAD_SEC, length - TAIL_SEC));
        gain.gain.linearRampToValueAtTime(0, t0 + length);
        src.connect(gain);
        gain.connect(ctx.destination);
      } else src.connect(ctx.destination);
      src.onended = () => { if (webSource === src) endClip(); };
      src.start(0, Math.min(from, Math.max(0, buf.duration - 0.05)), length);
      webSource = src;
    } else {
      const uri = await audioUri(ref);
      if (loading !== key) return true;
      if (!uri) { stopClip(); return false; }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      if (loading !== key) return true;
      const p = createAudioPlayer({ uri }, { updateInterval: 50 });
      player = p;
      p.addListener('playbackStatusUpdate', (s) => {
        if (player !== p) return;
        if (s.didJustFinish) endClip();
      });
      if (from > 0) await p.seekTo(from);
      // Stopped while it was seeking: this player was already put away.
      if (player !== p) return true;
      p.play();
      endAt = to;
      watchEnd(p);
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

/** Which clip is playing, loading, paused or just finished, so buttons can show the right state. */
export function useClip() {
  return useSyncExternalStore(subscribe, current, current);
}
