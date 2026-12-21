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
const notify = () => listeners.forEach((l) => l());

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

async function audioUri(text: string, target: Target, coach?: string) {
  const id = `${target}:${coach || ''}:${text}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const { audio, mimeType } = await speakRemote(text, target, coach);
  let uri: string;
  if (Platform.OS === 'web') {
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
    uri = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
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
  notify();
  speech.speak(text, { language: SPEECH_TAG[target], voice: voice || undefined, rate: 0.92 * r, onDone: done, onStopped: done, onError: done });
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
  notify();
}

/** Plays the sentence aloud. Tapping the same one again stops it. `coach` picks a live coach's voice. `slow` reads it slower once. */
export async function speak(key: string, text: string, target: Target = 'en', coach?: string, slow = false) {
  const r = slow ? Math.min(rate, 0.7) : rate;
  if (playingKey === key || loadingKey === key) {
    loadingKey = null;
    stopSpeaking();
    return;
  }
  stopSpeaking();
  if (!hasApi && DEVICE_LANG[target]) return speakOnDevice(key, text, target, r);
  loadingKey = key;
  notify();
  try {
    const uri = await audioUri(text, target, coach);
    if (loadingKey !== key) return;
    if (Platform.OS !== 'web') await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    const p = createAudioPlayer({ uri });
    if (r !== 1) {
      try { p.shouldCorrectPitch = true; p.setPlaybackRate(r, 'high'); } catch {}
    }
    player = p;
    playingKey = key;
    p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish && player === p) stopSpeaking();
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
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return { playingKey, loadingKey };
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
