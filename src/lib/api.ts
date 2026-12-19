import { Platform } from 'react-native';
import type { Target } from './target';
import { File } from 'expo-file-system';
import type { Segment, Word } from './types';
import type { ContextKey } from './theme';
import { getLang, tr } from './i18n';

const ENV_URL = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
// On the web build the API lives on the same domain. Native builds need the deployed URL.
export const API_BASE = ENV_URL;
export const hasApi = Platform.OS === 'web' || Boolean(ENV_URL);

/** An error that is safe to show. Its message is shown in the app language. */
export class FriendlyError extends Error {
  /** The server's error code, when it sent one (for example "signed_out"). */
  code?: string;
  constructor(message: string, code?: string) {
    super(tr(message));
    this.code = code;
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
    if (!r.ok) throw new FriendlyError(data?.error || 'Something went wrong. Please try again.', typeof data?.code === 'string' ? data.code : undefined);
    return data as T;
  } catch (e: any) {
    if (e instanceof FriendlyError) throw e;
    if (e?.name === 'AbortError') throw new FriendlyError('That took too long. Check your connection and try again.');
    throw new FriendlyError('No connection to the coach. Check your internet and try again.');
  } finally {
    clearTimeout(timer);
  }
}

/** Any app endpoint, with the same friendly errors. */
export const apiPost = <T = unknown>(path: string, body: unknown, ms: number) => post<T>(path, body, ms);

export type Health = { ok: boolean; transcription: boolean; analysis: { provider: string; model: string } | null; textCoach: boolean };

// Several screens ask whether the server is up. One answer is shared for a minute, so opening
// Record and Profile does not start a new server function each time. A failed check is never kept.
let health: { at: number; p: Promise<Health | null> } | null = null;
const HEALTH_FOR_MS = 60_000;

export function getHealth(): Promise<Health | null> {
  if (!hasApi) return Promise.resolve(null);
  if (health && Date.now() - health.at < HEALTH_FOR_MS) return health.p;
  const p = checkHealth();
  const entry = { at: Date.now(), p };
  health = entry;
  p.then((h) => { if (!h && health === entry) health = null; });
  return p;
}

async function checkHealth(): Promise<Health | null> {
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

/** What Whisper heard. `detected` is the language actually spoken (a Target, 'other', or null when unknown). */
export type Transcript = { text: string; segments: Segment[]; duration: number | null; detected?: Target | 'other' | null; words?: Word[] };

/** force: transcribe in `language` even when another language is heard. */
export async function transcribe(uri: string, language: Target = 'en', force = false): Promise<Transcript> {
  const payload = await readAudio(uri);
  return post('/api/transcribe', { ...payload, language, force }, 62000);
}

export async function analyzeRemote(transcript: string, context: ContextKey, segments: Segment[], source: string, target: Target = 'en', variety?: string) {
  // The coach explains in the app language. Corrections stay in the language being practiced.
  return post<any>('/api/analyze', { transcript, context, segments, source, lang: getLang(), target, variety }, 60000);
}

/** Sends a feedback message to the Lango team. */
export async function sendFeedback(body: { kind: string; rating?: number; message: string; email: string; name: string; platform: string; version: string; sessions: number; lang?: string }) {
  return post<{ ok: boolean }>('/api/feedback', body, 20000);
}

/** Flags AI feedback as wrong or inappropriate. */
export async function reportFeedback(reason: 'wrong' | 'offensive' | 'other', feedback: string) {
  return post<{ ok: boolean }>('/api/report', { reason, feedback, platform: Platform.OS }, 15000);
}

/** Asks the server whether it can read this language aloud right now. */
export async function voiceCheck(language: Target): Promise<boolean> {
  try {
    const r = await post<{ ok?: boolean }>('/api/speak', { check: language }, 20000);
    return !!r?.ok;
  } catch {
    return false;
  }
}

/** Spoken version of a sentence (base64 audio), read by the Shelled AI voice. */
export async function speakRemote(text: string, language: Target = 'en', coach?: string): Promise<{ audio: string; mimeType: string }> {
  return post('/api/speak', { text, language, coach }, 30000);
}

/* Live coach (the Talk tab). */
export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type ChatLine = { role: 'me' | 'coach'; text: string };
type AgentBase = { target: Target; lang: string; variety?: string; coach: string; name?: string };
type LevelFixes = { correction?: CoachTurn['correction']; pronunciation?: CoachTurn['pronunciation'] };
export type LevelResult =
  | ({ done: false; question: string } & LevelFixes)
  | ({ done: true; level: Level; summary: string; strengths: string[]; focus: string[]; opener: string } & LevelFixes);
export type CoachTurn = {
  reply: string;
  correction: { said: string; better: string; why: string; issue?: string } | null;
  pronunciation: { word: string; tip: string } | null;
  phrase: { better: string; why: string } | null;
};
export type Wrap = {
  summary: string; wins: string[]; next: string[]; practice: string[];
  scores?: { grammar: number; vocabulary: number; fluency: number; clarity: number } | null;
  overall?: number | null;
};
export type Idea = { text: string; meaning: string };

export function agentLevel(base: AgentBase, turns: { q: string; a: string }[]) {
  return post<LevelResult>('/api/agent', { mode: 'level', ...base, turns }, 58000);
}
export function agentChat(base: AgentBase, level: Level, history: ChatLine[]) {
  return post<CoachTurn>('/api/agent', { mode: 'chat', ...base, level, history }, 58000);
}
export function agentWrap(base: AgentBase, level: Level, history: ChatLine[]) {
  return post<Wrap>('/api/agent', { mode: 'wrap', ...base, level, history }, 58000);
}

/** Two things the learner could say next, when they are stuck. */
export function agentHint(base: AgentBase, level: Level, history: ChatLine[]) {
  return post<{ ideas: Idea[] }>('/api/agent', { mode: 'hint', ...base, level, history }, 30000).then((r) => r.ideas || []);
}

const translations = new Map<string, Promise<string>>();
/** One coach message in another language. Remembered, so each one is only asked for once. */
export function agentTranslate(text: string, to: string): Promise<string> {
  const key = `${to}:${text}`;
  let job = translations.get(key);
  if (!job) {
    job = post<{ text: string }>('/api/agent', { mode: 'translate', text, to }, 30000).then((r) => r.text);
    job.catch(() => translations.delete(key));
    translations.set(key, job);
  }
  return job;
}

/* Practice planning agent (runs on Shelled AI, see api/plan.js). */
export type PlanStep = { step: 'plan' | 'write' | 'check' | 'revise'; engine: string; model: string; ms: number };
export type PracticePlan = {
  focus: string;
  why: string;
  pattern: string;
  task: string;
  meaning: string;
  examples: string[];
  checked: boolean;
  revised: boolean;
  steps: PlanStep[];
  engine: string;
  target: Target;
  at: number;
};

/** Asks the planning agent for today's practice, from a summary of the learner's own results. */
export async function planPractice(body: { target: Target; level?: string } & Record<string, unknown>): Promise<PracticePlan> {
  return post('/api/plan', { ...body, lang: getLang() }, 70000);
}
