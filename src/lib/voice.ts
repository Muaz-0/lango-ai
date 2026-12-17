import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { requireOptionalNativeModule } from 'expo';
import { arabicVoiceCheck, speakRemote } from './api';
import type { Target } from './target';

const cache = new Map<string, string>();
let player: AudioPlayer | null = null;
let playingKey: string | null = null;
let loadingKey: string | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

async function audioUri(text: string) {
  const hit = cache.get(text);
  if (hit) return hit;
  const { audio, mimeType } = await speakRemote(text);
  let uri: string;
  if (Platform.OS === 'web') {
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
    uri = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/wav' }));
  } else {
    const file = new File(Paths.cache, `lango-voice-${hash(text)}.wav`);
    if (!file.exists) file.create();
    await file.write(audio, { encoding: 'base64' });
    uri = file.uri;
  }
  cache.set(text, uri);
  return uri;
}

/* ------------------------------------------------------------------ */
/* French, Spanish and German are read by the phone's own speech engine (or   */
/* the browser's): the AI voice service has no voice for them.         */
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

async function speakOnDevice(key: string, text: string, target: Target) {
  const speech = deviceSpeech();
  const voice = await deviceVoice(target);
  if (!speech || voice === null) return;
  const done = () => {
    if (deviceKey === key) deviceKey = null;
    if (playingKey === key) { playingKey = null; notify(); }
  };
  deviceKey = key;
  playingKey = key;
  notify();
  speech.speak(text, { language: SPEECH_TAG[target], voice: voice || undefined, rate: 0.92, onDone: done, onStopped: done, onError: done });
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

/** Plays the sentence aloud. Tapping the same one again stops it. */
export async function speak(key: string, text: string, target: Target = 'en') {
  if (playingKey === key || loadingKey === key) {
    loadingKey = null;
    stopSpeaking();
    return;
  }
  stopSpeaking();
  if (DEVICE_LANG[target]) return speakOnDevice(key, text, target);
  loadingKey = key;
  notify();
  try {
    const uri = await audioUri(text);
    if (loadingKey !== key) return;
    if (Platform.OS !== 'web') await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    const p = createAudioPlayer({ uri });
    player = p;
    playingKey = key;
    p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish && player === p) stopSpeaking();
    });
    p.play();
  } catch {
    stopSpeaking();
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
 * Can this language be read aloud here? English always can. Arabic needs the server's
 * Arabic voice, French needs a French voice on the device. Buttons only show when it works.
 */
let arVoice: Promise<boolean> | null = null;
let arVoiceAt = 0;
function arabicVoice() {
  // A "no" is asked again after a few minutes, so the voice appears once it is switched on.
  if (!arVoice || Date.now() - arVoiceAt > 5 * 60 * 1000) {
    arVoiceAt = Date.now();
    arVoice = arabicVoiceCheck().then((v) => { if (v) arVoiceAt = Infinity; return v; });
  }
  return arVoice;
}

export function useVoiceReady(target: Target) {
  // Remembers which language the answer is for, so a change of language never shows a stale yes.
  const [found, setFound] = useState<{ target: Target; ok: boolean } | null>(null);
  useEffect(() => {
    if (target === 'en') return;
    let live = true;
    const check = target === 'ar' ? arabicVoice() : deviceVoice(target).then((v) => v !== null);
    check.then((ok) => { if (live) setFound({ target, ok }); });
    return () => { live = false; };
  }, [target]);
  return target === 'en' || (found?.target === target && found.ok);
}
