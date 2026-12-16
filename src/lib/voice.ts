import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { arabicVoiceCheck, speakRemote } from './api';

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

export function stopSpeaking() {
  if (player) {
    try { player.pause(); player.remove(); } catch {}
  }
  player = null;
  playingKey = null;
  notify();
}

/** Plays the sentence aloud. Tapping the same one again stops it. */
export async function speak(key: string, text: string) {
  if (playingKey === key || loadingKey === key) {
    loadingKey = null;
    stopSpeaking();
    return;
  }
  stopSpeaking();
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

/* Arabic read-aloud is only offered once the server confirms the Arabic voice works. */
let arVoice: Promise<boolean> | null = null;
let arVoiceAt = 0;
export function useArabicVoice(needed: boolean) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!needed) return;
    let live = true;
    // A "no" is asked again after a few minutes, so the voice appears once it is switched on.
    if (!arVoice || Date.now() - arVoiceAt > 5 * 60 * 1000) {
      arVoiceAt = Date.now();
      arVoice = arabicVoiceCheck().then((v) => { if (v) arVoiceAt = Infinity; return v; });
    }
    arVoice.then((v) => { if (live) setOk(v); });
    return () => { live = false; };
  }, [needed]);
  return ok;
}
