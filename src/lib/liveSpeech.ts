// Live speech recognition for the paragraph challenge: words arrive while the learner speaks, so
// the paragraph can follow them and fixes can turn green the moment they are said.
//
// Web: the browser's speech recognizer (Chrome, Edge, Safari), plus a MediaRecorder that keeps the
// full take. Phones: the on-device recognizer through expo-speech-recognition, which also saves
// the take to a file. Builds made before that module was added do not have it; there, and in
// browsers without a recognizer, live tracking is reported as unavailable (never simulated).
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Target, Variety } from './target';

type NativeModuleLike = {
  start(o: object): void;
  stop(): void;
  abort(): void;
  requestPermissionsAsync(): Promise<{ granted: boolean; canAskAgain?: boolean }>;
  isRecognitionAvailable(): boolean;
  supportsRecording?(): boolean;
  addListener(name: string, cb: (e: any) => void): { remove(): void };
};

let nativeMod: NativeModuleLike | null | undefined;
function native(): NativeModuleLike | null {
  if (nativeMod !== undefined) return nativeMod;
  nativeMod = null;
  if (Platform.OS === 'web') return null;
  try {
    // Only present in app builds that include the module; older builds keep working without it.
    if (!requireOptionalNativeModule('ExpoSpeechRecognition')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    nativeMod = require('expo-speech-recognition').ExpoSpeechRecognitionModule as NativeModuleLike;
  } catch {
    nativeMod = null;
  }
  return nativeMod;
}

function webRecognizer(): any {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export type LiveSupport = { live: boolean; engine: 'web' | 'native' | null; why?: 'browser' | 'update' | 'unavailable' };

/** Whether words can be followed live here, and if not, why. */
export function liveSupport(): LiveSupport {
  if (Platform.OS === 'web') return webRecognizer() ? { live: true, engine: 'web' } : { live: false, engine: null, why: 'browser' };
  const m = native();
  if (!m) return { live: false, engine: null, why: 'update' };
  try {
    return m.isRecognitionAvailable() ? { live: true, engine: 'native' } : { live: false, engine: null, why: 'unavailable' };
  } catch {
    return { live: false, engine: null, why: 'unavailable' };
  }
}

/** True on app builds that include the newer native modules (live speech, reminders, background recording). */
export const hasNewNative = () => Platform.OS !== 'web' && native() !== null;

const TAGS: Record<Target, string> = { en: 'en-US', ar: 'ar-SA', fr: 'fr-FR', es: 'es-ES', de: 'de-DE' };
const AR_TAGS: Partial<Record<Variety, string>> = { egy: 'ar-EG', lev: 'ar-JO', gulf: 'ar-AE' };
export const speechTag = (t: Target, v?: Variety) => (t === 'ar' && v && AR_TAGS[v]) || TAGS[t];

export type LiveHandlers = {
  /** Everything recognized in this take so far; `final` when the recognizer is sure of it. */
  onText: (text: string, final: boolean) => void;
  onError: (message: string, permission?: boolean) => void;
  /** The take is over. `audio` is the saved recording when one could be kept. */
  onEnd: (audio: string | null) => void;
};

export type LiveTake = { stop: () => void; cancel: () => void };

/** Starts listening. Words the paragraph contains are passed as hints where the platform allows. */
export async function startLive(target: Target, variety: Variety | undefined, hints: string[], h: LiveHandlers): Promise<LiveTake | null> {
  return Platform.OS === 'web' ? startWeb(target, variety, h) : startNative(target, variety, hints, h);
}

async function startWeb(target: Target, variety: Variety | undefined, h: LiveHandlers): Promise<LiveTake | null> {
  const Rec = webRecognizer();
  if (!Rec) {
    h.onError('Live tracking is not available in this browser.');
    return null;
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    h.onError('Your browser blocked the microphone. Allow it in the address bar and try again.', true);
    return null;
  }
  // The full take, kept separately from recognition so the learner can hear it afterwards.
  const chunks: Blob[] = [];
  let mr: MediaRecorder | null = null;
  try {
    mr = new MediaRecorder(stream, MediaRecorder.isTypeSupported?.('audio/webm') ? { mimeType: 'audio/webm' } : undefined);
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.start(1000);
  } catch {
    mr = null;
  }

  let finals = '';
  let stopped = false;
  let ended = false;
  let rec: any = null;

  const finish = (keep: boolean) => {
    if (ended) return;
    ended = true;
    const done = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = keep && chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null;
      h.onEnd(blob ? URL.createObjectURL(blob) : null);
    };
    if (mr && mr.state !== 'inactive') {
      mr.onstop = done;
      try { mr.stop(); } catch { done(); }
    } else done();
  };

  const begin = () => {
    rec = new Rec();
    rec.lang = speechTag(target, variety);
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    // Results of this session only; earlier sessions are already in `finals`.
    rec.onresult = (e: any) => {
      let fin = '';
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin += ` ${r[0].transcript}`;
        else interim += ` ${r[0].transcript}`;
      }
      const sure = `${finals} ${fin}`.trim();
      h.onText(`${sure} ${interim}`.trim(), !interim.trim());
      rec._fin = fin;
    };
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        stopped = true;
        h.onError('Lango needs microphone access to hear you practice.', true);
        finish(false);
      } else if (e.error === 'network') {
        stopped = true;
        h.onError('Live tracking needs an internet connection in this browser.');
        finish(true);
      }
      // "no-speech" and "aborted" just end this round; onend decides what happens next.
    };
    rec.onend = () => {
      finals = `${finals} ${rec?._fin || ''}`.trim();
      // Browsers end recognition after a pause. Keep listening until the learner taps stop.
      if (!stopped) {
        try { begin(); return; } catch {}
      }
      finish(true);
    };
    rec.start();
  };

  try {
    begin();
  } catch {
    finish(false);
    h.onError('Could not start live tracking. Please try again.');
    return null;
  }

  return {
    stop: () => { stopped = true; try { rec?.stop(); } catch { finish(true); } },
    cancel: () => { stopped = true; try { rec?.abort(); } catch {} finish(false); },
  };
}

async function startNative(target: Target, variety: Variety | undefined, hints: string[], h: LiveHandlers): Promise<LiveTake | null> {
  const m = native();
  if (!m) {
    h.onError('Live tracking needs the latest version of the app.');
    return null;
  }
  const perm = await m.requestPermissionsAsync().catch(() => ({ granted: false }));
  if (!perm.granted) {
    h.onError('Lango needs microphone and speech recognition access to follow you live.', true);
    return null;
  }
  let finals = '';
  let audio: string | null = null;
  let cancelled = false;
  let ended = false;
  const subs = [
    m.addListener('result', (e: any) => {
      const text = String(e?.results?.[0]?.transcript || '');
      if (e?.isFinal) {
        finals = `${finals} ${text}`.trim();
        h.onText(finals, true);
      } else {
        h.onText(`${finals} ${text}`.trim(), false);
      }
    }),
    m.addListener('audioend', (e: any) => { if (e?.uri) audio = e.uri; }),
    m.addListener('error', (e: any) => {
      if (e?.error === 'aborted' || e?.error === 'no-speech') return;
      if (e?.error === 'not-allowed') h.onError('Lango needs microphone and speech recognition access to follow you live.', true);
      else h.onError('Live tracking stopped. Please try again.');
    }),
    m.addListener('end', () => {
      if (ended) return;
      ended = true;
      subs.forEach((s) => s.remove());
      h.onEnd(cancelled ? null : audio);
    }),
  ];
  try {
    m.start({
      lang: speechTag(target, variety),
      interimResults: true,
      continuous: true,
      addsPunctuation: false,
      contextualStrings: hints.slice(0, 50),
      recordingOptions: { persist: m.supportsRecording ? m.supportsRecording() : true },
      iosTaskHint: 'dictation',
    });
  } catch {
    subs.forEach((s) => s.remove());
    h.onError('Could not start live tracking. Please try again.');
    return null;
  }
  return {
    stop: () => { try { m.stop(); } catch {} },
    cancel: () => { cancelled = true; try { m.abort(); } catch {} },
  };
}
