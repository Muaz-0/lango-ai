import { Platform } from 'react-native';
import type { Target } from './target';
import { File } from 'expo-file-system';
import type { Segment } from './types';
import type { ContextKey } from './theme';
import { getLang, tr } from './i18n';

const ENV_URL = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
// On the web build the API lives on the same domain. Native builds need the deployed URL.
export const API_BASE = ENV_URL;
export const hasApi = Platform.OS === 'web' || Boolean(ENV_URL);

/** An error that is safe to show. Its message is shown in the app language. */
export class FriendlyError extends Error {
  constructor(message: string) {
    super(tr(message));
  }
}

async function post<T>(path: string, body: unknown, ms: number): Promise<T> {
  if (!hasApi) throw new FriendlyError('The AI coach is not connected in this build.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new FriendlyError(data?.error || 'Something went wrong. Please try again.');
    return data as T;
  } catch (e: any) {
    if (e instanceof FriendlyError) throw e;
    if (e?.name === 'AbortError') throw new FriendlyError('That took too long. Check your connection and try again.');
    throw new FriendlyError('No connection to the coach. Check your internet and try again.');
  } finally {
    clearTimeout(timer);
  }
}

export type Health = { ok: boolean; transcription: boolean; analysis: { provider: string; model: string } | null; textCoach: boolean };

export async function getHealth(): Promise<Health | null> {
  if (!hasApi) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(`${API_BASE}/api/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    return (await r.json()) as Health;
  } catch {
    return null;
  }
}

async function readAudio(uri: string): Promise<{ audio: string; mimeType: string }> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const dataUrl: string = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
    return { audio: dataUrl.split(',').pop() || '', mimeType: blob.type || 'audio/webm' };
  }
  const audio = await new File(uri).base64();
  const ext = uri.split('.').pop()?.toLowerCase();
  const mimeType = ext === 'm4a' || ext === 'mp4' ? 'audio/m4a' : ext === 'wav' ? 'audio/wav' : ext === '3gp' ? 'audio/3gpp' : 'audio/m4a';
  return { audio, mimeType };
}

export async function transcribe(uri: string, language: Target = 'en'): Promise<{ text: string; segments: Segment[]; duration: number | null }> {
  const payload = await readAudio(uri);
  return post('/api/transcribe', { ...payload, language }, 60000);
}

export async function analyzeRemote(transcript: string, context: ContextKey, segments: Segment[], source: string, target: Target = 'en', variety?: string) {
  // The coach explains in the app language. Corrections stay in the language being practiced.
  return post<any>('/api/analyze', { transcript, context, segments, source, lang: getLang(), target, variety }, 60000);
}

/** Sends a feedback message to the Lango team. */
export async function sendFeedback(body: { kind: string; message: string; email: string; name: string; platform: string; version: string; sessions: number; lang?: string }) {
  return post<{ ok: boolean }>('/api/feedback', body, 20000);
}

/** Flags AI feedback as wrong or inappropriate. */
export async function reportFeedback(reason: 'wrong' | 'offensive' | 'other', feedback: string) {
  return post<{ ok: boolean }>('/api/report', { reason, feedback, platform: Platform.OS }, 15000);
}

/** Spoken version of a sentence (WAV, base64) in the same voice the iMessage coach uses. */
/** Asks the server whether Arabic can be read aloud right now. */
export async function arabicVoiceCheck(): Promise<boolean> {
  try {
    const r = await post<{ ok?: boolean }>('/api/speak', { check: 'ar' }, 20000);
    return !!r?.ok;
  } catch {
    return false;
  }
}

export async function speakRemote(text: string): Promise<{ audio: string; mimeType: string }> {
  return post('/api/speak', { text }, 30000);
}
