import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { requireOptionalNativeModule } from 'expo';
import { hasApi, speakRemote } from './api';
import type { Target } from './target';

const cache = new Map<string, string>();
let player: AudioPlayer | null = null;
let playingKey: string | null = null;
let loadingKey: string | null = null;
const listeners = new Set<() => void>();
// 1 is normal speed. Learners can ask for a slower voice.
let rate = 1;

/** Sets how fast sentences are read aloud (0.5 to 1). */
export function setVoiceRate(r: number) {
  rate = Math.max(0.5, Math.min(1, r || 1));
}
// What useSpeaker hands out: a new object only when something changed, so React can tell (a plain read of
// the variables above inside a component is cached by the React Compiler and never updates).
let speakerNow: { playingKey: string | null; loadingKey: string | null } = { playingKey: null, loadingKey: null };
const notify = () => {
  if (speakerNow.playingKey !== playingKey || speakerNow.loadingKey !== loadingKey) speakerNow = { playingKey, loadingKey };
  listeners.forEach((l) => l());
};
const onSpeaker = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const speakerSnapshot = () => speakerNow;

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const clipId = (text: string, target: Target, coach?: string, mood?: string) => `${target}:${coach || ''}:${mood || ''}:${text}`;
async function audioUri(text: string, target: Target, coach?: string, mood?: string) {
  const id = clipId(text, target, coach, mood);
  const hit = cache.get(id);
  if (hit) return hit;
  // A line already being fetched (see preloadSpeech) is not asked for twice.
  const wait = pending.get(id);
  if (wait) return wait;
  const job = fetchAudio(id, text, target, coach, mood).finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}
const pending = new Map<string, Promise<string>>();

/*
 * How loud the voice is at each moment of a clip (web only), so a character's mouth can follow the real
 * sound of the voice: wide on loud vowels and laughs, closed in pauses. One number per 1/50 s, 0..1.
 * Measured once from the audio that was downloaded anyway; nothing is sent anywhere.
 */
const STEP = 0.02;
const loudness = new Map<string, Float32Array>();
let decoder: any = null;
function measureLoudness(uri: string, bytes: Uint8Array) {
  try {
    // One shared decoder for every clip. It never plays anything, so it needs no tap and no audio output.
    const OAC = (globalThis as any).OfflineAudioContext || (globalThis as any).webkitOfflineAudioContext;
    if (!OAC) return;
    decoder = decoder || new OAC(1, 1, 22050);
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const done = (buf: AudioBuffer) => {
      const data = buf.getChannelData(0);
      const win = Math.max(1, Math.floor(buf.sampleRate * STEP));
      const out = new Float32Array(Math.ceil(data.length / win));
      let peak = 0.0001;
      for (let i = 0; i < out.length; i++) {
        let sum = 0;
        const end = Math.min(data.length, (i + 1) * win);
        for (let j = i * win; j < end; j++) sum += data[j] * data[j];
        out[i] = Math.sqrt(sum / win);
        if (out[i] > peak) peak = out[i];
      }
      for (let i = 0; i < out.length; i++) out[i] = Math.min(1, (out[i] / peak) * 1.6);
      loudness.set(uri, out);
      // Keep only the last few lines: a line of a conversation is not said twice.
      if (loudness.size > 8) loudness.delete(loudness.keys().next().value as string);
    };
    // The callback form works on old Safari too; newer browsers also return a promise, whose failure is ignored.
    const p = decoder.decodeAudioData(copy, done, () => {});
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
}
let playingUri: string | null = null;
/** How loud the voice is right now, 0..1, or null when it cannot be measured (phones, device voice). */
export function speechLevel(key?: string): number | null {
  if (!player || !playingKey || !playingUri || (key && key !== playingKey)) return null;
  const env = loudness.get(playingUri);
  if (!env) return null;
  const i = Math.floor((player.currentTime || 0) / STEP);
  return env[Math.min(env.length - 1, Math.max(0, i))] ?? 0;
}
/** Whether a line's audio has already been fetched, so it can start at once. */
export const speechReady = (text: string, target: Target = 'en', coach?: string, mood?: string) => cache.has(clipId(text, target, coach, mood));

/** Fetches a line's audio ahead of time, so it starts without a pause when its turn comes. Fails silently. */
export function preloadSpeech(text: string, target: Target = 'en', coach?: string, mood?: string) {
  if (hasApi) audioUri(text, target, coach, mood).catch(() => {});
}
async function fetchAudio(id: string, text: string, target: Target, coach?: string, mood?: string) {
  const { audio, mimeType } = await speakRemote(text, target, coach, mood);
  let uri: string;
  if (Platform.OS === 'web') {
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
    uri = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
    if (coach === 'santa') measureLoudness(uri, bytes); // only Santa has a mouth to move
  } else {
    const file = new File(Paths.cache, `lango-voice-${hash(id)}.${/mpeg|mp3/.test(mimeType) ? 'mp3' : 'wav'}`);
    if (!file.exists) file.create();
    await file.write(audio, { encoding: 'base64' });
    uri = file.uri;
  }
  cache.set(id, uri);
  return uri;
}

/* ------------------------------------------------------------------ */
/* If the Shelled voice is out of reach, French, Spanish and German   */
/* fall back to the phone's own speech engine (or the browser's).     */
/* ------------------------------------------------------------------ */

type SpeechModule = typeof import('expo-speech');
let speechModule: SpeechModule | null | undefined;
let deviceKey: string | null = null;

/** The device speech engine, or null on app builds made before it was added. */
function deviceSpeech(): SpeechModule | null {
  if (speechModule !== undefined) return speechModule;
  try {
    const ok = Platform.OS === 'web'
      ? typeof window !== 'undefined' && 'speechSynthesis' in window
      : !!requireOptionalNativeModule('ExpoSpeech');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    speechModule = ok ? (require('expo-speech') as SpeechModule) : null;
  } catch {
    speechModule = null;
  }
  return speechModule;
}

const DEVICE_LANG: Partial<Record<Target, string>> = { fr: 'fr', es: 'es', de: 'de' };
const SPEECH_TAG: Partial<Record<Target, string>> = { fr: 'fr-FR', es: 'es-ES', de: 'de-DE' };
const deviceVoices = new Map<string, Promise<string | null>>();

/** Finds an installed voice for the language. Resolves to its id, '' to use the default, or null for none. */
function deviceVoice(target: Target): Promise<string | null> {
  const code = DEVICE_LANG[target];
  const speech = deviceSpeech();
  if (!code || !speech) return Promise.resolve(null);
  let found = deviceVoices.get(code);
  if (!found) {
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 2500));
    found = Promise.race([speech.getAvailableVoicesAsync(), timeout])
      .then((voices) => {
        const tag = (l?: string) => (l || '').toLowerCase().replace('_', '-');
        const mine = (voices || []).filter((v) => tag(v.language).startsWith(code));
        if (!mine.length) return null;
        // Prefer the main accent (France French, Spain or Mexico Spanish, Germany German) and the better quality voice.
        const main = /^(fr-fr|es-es|es-mx|es-us|de-de)/i;
        mine.sort((a, b) => Number(main.test(tag(b.language))) - Number(main.test(tag(a.language))) || Number(b.quality === 'Enhanced') - Number(a.quality === 'Enhanced'));
        return mine[0].identifier || '';
      })
      .catch(() => null);
    deviceVoices.set(code, found);
    found.then((v) => { if (v === null) deviceVoices.delete(code); });
  }
  return found;
}

async function speakOnDevice(key: string, text: string, target: Target, r = rate) {
  const speech = deviceSpeech();
  const voice = await deviceVoice(target);
  if (!speech || voice === null) {
    if (!hasApi) markNoVoice(target);
    return;
  }
  const done = () => {
    if (deviceKey === key) deviceKey = null;
    if (playingKey === key) { playingKey = null; notify(); }
  };
  deviceKey = key;
  playingKey = key;
  deviceStarted = Date.now();
  deviceText = text;
  notify();
  speech.speak(text, { language: SPEECH_TAG[target], voice: voice || undefined, rate: 0.92 * r, onDone: done, onStopped: done, onError: done });
}

/**
 * Where the voice is in what it is saying right now: seconds played and the total length, or null when
 * nothing is playing. Santa's mouth follows this, so it moves with the real audio, not a fixed loop.
 */
let deviceStarted = 0;
let deviceText = '';
export function speechClock(): { key: string; at: number; duration: number } | null {
  if (!playingKey) return null;
  if (player) {
    const d = player.duration;
    return { key: playingKey, at: player.currentTime || 0, duration: Number.isFinite(d) && d > 0 ? d : 0 };
  }
  if (deviceKey) {
    // The device engine gives no position; about 14 characters a second is a fair guess at normal speed.
    return { key: playingKey, at: (Date.now() - deviceStarted) / 1000, duration: deviceText.length / (14 * rate) };
  }
  return null;
}

/** How loud the voice playing now is, 0..1 (Santa's voice fades as he flies away). */
export function setSpeechVolume(v: number) {
  try { if (player) player.volume = Math.max(0, Math.min(1, v)); } catch {}
}

export function stopSpeaking() {
  if (deviceKey) {
    deviceKey = null;
    deviceSpeech()?.stop().catch(() => {});
  }
  if (player) {
    try { player.pause(); player.remove(); } catch {}
  }
  player = null;
  playingKey = null;
  // A line still downloading must not start playing after someone has stopped (or left the screen).
  loadingKey = null;
  notify();
}

/*
 * iPhone browsers (Safari, and Chrome on iPhone, which is Safari inside) play sound only from an audio element
 * that a tap has started once. Santa's lines start long after the tap (his voice is made, the person speaks,
 * the AI answers), so a new element for each line was refused without a sound. One element is started by the
 * tap (unlockSpeech, with a moment of silence) and then plays every line. Other browsers do the same harmlessly.
 */
let webEl: HTMLAudioElement | null = null;
// A tenth of a second of silence (800 bytes of WAV).
const SILENCE = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
/** Call inside a tap, before anything is awaited. Lets the voice play later on iPhone browsers. */
export function unlockSpeech() {
  if (Platform.OS !== 'web' || typeof Audio === 'undefined') return;
  try {
    if (!webEl) {
      webEl = new Audio();
      webEl.setAttribute('playsinline', '');
      webEl.preload = 'auto';
    }
    // Ask the phone for loudspeaker playback, not the quiet call mode it may keep after the microphone (iOS 17+).
    playbackSession();
    if (playingKey && player) return; // a line is playing on it already: it is unlocked
    webEl.src = SILENCE;
    const p = webEl.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
}
function playbackSession() {
  try { const a = (navigator as any)?.audioSession; if (a && a.type !== 'playback') a.type = 'playback'; } catch {}
}
/** Before the microphone opens, the phone may choose the audio mode again. */
export function recordingSession() {
  try { const a = (globalThis as any).navigator?.audioSession; if (a && a.type !== 'auto') a.type = 'auto'; } catch {}
}
/** The shared element dressed as the few parts of a player this file uses. */
function sharedPlayer(el: HTMLAudioElement, uri: string): AudioPlayer {
  const subs: ((s: any) => void)[] = [];
  const emit = (s: any) => subs.forEach((f) => f(s));
  const ended = () => emit({ didJustFinish: true });
  const failed = () => emit({ error: el.error ? `Playback error (code ${el.error.code})` : 'playback error' });
  el.onended = ended;
  el.onerror = failed;
  el.src = uri;
  el.volume = 1;
  el.playbackRate = 1;
  const obj = {
    get currentTime() { return el.currentTime; },
    get duration() { return el.duration; },
    get volume() { return el.volume; },
    set volume(v: number) { el.volume = v; },
    set shouldCorrectPitch(v: boolean) { try { (el as any).preservesPitch = v; } catch {} },
    setPlaybackRate(r: number) { el.playbackRate = r; },
    addListener(_n: string, f: (s: any) => void) { subs.push(f); return { remove() {} }; },
    play() { const p = el.play(); if (p && typeof p.catch === 'function') p.catch((e: any) => { if (e?.name !== 'AbortError') failed(); }); },
    pause() { try { el.pause(); } catch {} },
    remove() { subs.length = 0; if (el.onended === ended) { el.onended = null; el.onerror = null; } },
  };
  return obj as unknown as AudioPlayer;
}

/** Plays the sentence aloud. Tapping the same one again stops it. `coach` picks a live coach's voice. `slow` reads it slower once. */
export async function speak(key: string, text: string, target: Target = 'en', coach?: string, slow = false, mood?: string) {
  const r = slow ? Math.min(rate, 0.7) : rate;
  if (playingKey === key || loadingKey === key) {
    loadingKey = null;
    stopSpeaking();
    return;
  }
  stopSpeaking();
  if (!hasApi && DEVICE_LANG[target]) return speakOnDevice(key, text, target, r);
  loadingKey = key;
  // A line fetched ahead is not announced as loading: that would flash a spinner (and Santa's "getting
  // ready") for a moment before it plays.
  if (!cache.has(clipId(text, target, coach, mood))) notify();
  try {
    const uri = await audioUri(text, target, coach, mood);
    if (loadingKey !== key) return;
    if (Platform.OS !== 'web') await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    if (Platform.OS === 'web' && webEl) playbackSession();
    const p = Platform.OS === 'web' && webEl ? sharedPlayer(webEl, uri) : createAudioPlayer({ uri });
    if (r !== 1) {
      try { p.shouldCorrectPitch = true; p.setPlaybackRate(r, 'high'); } catch {}
    }
    player = p;
    playingUri = uri;
    playingKey = key;
    p.addListener('playbackStatusUpdate', (s) => {
      // A browser that refuses to play (autoplay rules) reports an error and never finishes: treat it as the end.
      if ((s.didJustFinish || (s as { error?: unknown }).error) && player === p) stopSpeaking();
    });
    p.play();
  } catch (e) {
    const stillWanted = loadingKey === key;
    stopSpeaking();
    // The server voice failed: the device can still read French, Spanish and German.
    if (stillWanted && DEVICE_LANG[target]) {
      loadingKey = null;
      return speakOnDevice(key, text, target, r);
    }
    // Only a server that says it has no voice for this language hides the buttons; a dropped
    // connection or a busy moment does not.
    if (stillWanted && target !== 'en' && (e as { code?: string })?.code === 'no_voice') markNoVoice(target);
  } finally {
    if (loadingKey === key) loadingKey = null;
    notify();
  }
}

/** Which sentence is playing or loading, so buttons can show the right icon. */
export function useSpeaker() {
  return useSyncExternalStore(onSpeaker, speakerSnapshot, speakerSnapshot);
}

/*
 * Can this language be read aloud here? Nothing is asked on screen open (no network call without a
 * tap): English always can, and with the server every language is offered. A tap that finds no voice
 * at all (the server voice failed and the device has none) hides the buttons for that language for
 * a few minutes, so a button never keeps doing nothing.
 */
const noVoice = new Set<Target>();
// Its own listeners, so a screen redraws only when a language's voice comes or goes, not on every play.
const noVoiceListeners = new Set<() => void>();
const noVoiceChanged = () => noVoiceListeners.forEach((l) => l());
const subscribeNoVoice = (l: () => void) => {
  noVoiceListeners.add(l);
  return () => { noVoiceListeners.delete(l); };
};
function markNoVoice(target: Target) {
  if (noVoice.has(target)) return;
  noVoice.add(target);
  noVoiceChanged();
  // Offered again after a few minutes, so the voice comes back once the server has it again.
  setTimeout(() => { noVoice.delete(target); noVoiceChanged(); }, 5 * 60 * 1000);
}

export function useVoiceReady(target: Target) {
  // Redraws only when a tap finds that this language's voice is missing (or it comes back).
  const missing = useSyncExternalStore(subscribeNoVoice, () => noVoice.has(target), () => false);
  // Without the server, French, Spanish and German use a voice installed on the device (a local check).
  const [device, setDevice] = useState<{ target: Target; ok: boolean } | null>(null);
  useEffect(() => {
    if (target === 'en' || target === 'ar' || hasApi) return;
    let live = true;
    deviceVoice(target).then((v) => { if (live) setDevice({ target, ok: v !== null }); });
    return () => { live = false; };
  }, [target]);
  if (target === 'en') return true;
  if (missing) return false;
  if (hasApi) return true;
  return target !== 'ar' && device?.target === target && device.ok;
}

const ANY_TAG: Record<Target, string> = { en: 'en-US', ar: 'ar-SA', fr: 'fr-FR', es: 'es-ES', de: 'de-DE' };

/**
 * Says one line and resolves when it has finished (or failed). Used by Santa, who speaks line after line.
 * The server voice is tried first; if it cannot be reached, the device's own voice reads the line, in any
 * language, so the conversation never goes silent. Resolves 'silent' only when no voice is available.
 */
export async function speakAndWait(key: string, text: string, target: Target = 'en', coach?: string, alive: () => boolean = () => true, mood?: string): Promise<'spoke' | 'silent'> {
  // Never wait forever: if the end is not reported, stop after a generous guess of the line's length.
  const limit = Math.max(8000, (text.length / 12) * 1500);
  const finished = () => new Promise<void>((resolve) => {
    if (playingKey !== key && loadingKey !== key) return resolve();
    const end = () => { listeners.delete(l); clearTimeout(timer); resolve(); };
    const l = () => { if (playingKey !== key && loadingKey !== key) end(); };
    const timer = setTimeout(() => { if (playingKey === key) stopSpeaking(); end(); }, limit);
    listeners.add(l);
  });
  if (hasApi) {
    await speak(key, text, target, coach, false, mood);
    if (playingKey === key) { await finished(); return 'spoke'; }
  }
  const speech = deviceSpeech();
  // Stopped or left while the server voice was loading: say nothing.
  if (!speech || !alive()) return 'silent';
  stopSpeaking();
  const done = new Promise<void>((resolve) => {
    const end = () => {
      if (deviceKey === key) deviceKey = null;
      if (playingKey === key) { playingKey = null; notify(); }
      resolve();
    };
    deviceKey = key;
    playingKey = key;
    deviceStarted = Date.now();
    deviceText = text;
    notify();
    speech.speak(text, { language: ANY_TAG[target], rate: 0.95 * rate, onDone: end, onStopped: end, onError: end });
  });
  await Promise.race([done, new Promise<void>((r) => setTimeout(() => { if (deviceKey === key) stopSpeaking(); r(); }, limit))]);
  return 'spoke';
}
