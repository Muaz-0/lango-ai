import { Platform } from 'react-native';
import { getLive } from './liveCoach';
import { noteVoiceServer, voiceServerAsking } from './voiceServer';
import type { Target } from './target';
import { File } from 'expo-file-system';
import type { Segment, Word } from './types';
import type { ContextKey } from './theme';
import type { Brief } from './scenarios';
import type { LookHint } from './look';
import { getLang, getNative, tr } from './i18n';
import type { Speakers, VoiceNote } from './voiceId';
import { fromResponse, fromThrown, MAX_BODY_BYTES, MESSAGES, newRequestId, refLine, retryable } from './netError';

const ENV_URL = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
// On the web build the API lives on the same domain. Native builds need the deployed URL.
export const API_BASE = ENV_URL;
export const hasApi = Platform.OS === 'web' || Boolean(ENV_URL);

/** An error that is safe to show. Its message is shown in the app language. */
export class FriendlyError extends Error {
  /** The server's error code, when it sent one (for example "signed_out"). */
  code?: string;
  /** Request id, endpoint and HTTP status or failure kind, for the small print under an error. */
  ref?: string;
  constructor(message: string, code?: string, ref?: string) {
    super(tr(message));
    this.code = code;
    this.ref = ref;
  }
}

const online = () => (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : undefined);

/**
 * Before trying again after a dropped request: wait until the page is on screen (phones stop
 * network requests for pages in the background) and online, then a short pause.
 */
function settle(): Promise<void> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return new Promise((r) => setTimeout(r, 1200));
  return new Promise((resolve) => {
    let done = false;
    // The Live Coach works with its page behind a meeting: there, do not wait to be looked at.
    const behind = getLive().on;
    const finish = () => {
      if (done || (!behind && document.visibilityState !== 'visible')) return;
      done = true;
      document.removeEventListener('visibilitychange', finish);
      window.removeEventListener('online', finish);
      setTimeout(resolve, 800);
    };
    document.addEventListener('visibilitychange', finish);
    window.addEventListener('online', finish);
    // Online or not, try again once the page is visible: the second answer says what is wrong.
    setTimeout(finish, online() === false ? 6000 : 400);
  });
}

type PostOpts = { retry?: boolean; rid?: string };

async function attempt<T>(path: string, body: string, ms: number, rid: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const started = Date.now();
  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': rid },
      body,
      signal: ctrl.signal,
    });
    const text = await r.text().catch(() => '');
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch {}
    console.info(`[lango] ${rid} ${path} ${r.status} ${Date.now() - started}ms`);
    if (!r.ok) {
      const f = fromResponse(r.status, data, text.slice(0, 400));
      throw new FriendlyError(f.message, f.code, refLine(rid, path, f));
    }
    return data as T;
  } catch (e: any) {
    if (e instanceof FriendlyError) throw e;
    const f = fromThrown(e, online());
    console.info(`[lango] ${rid} ${path} failed: ${f.kind} after ${Date.now() - started}ms`);
    throw Object.assign(new FriendlyError(f.message, f.code, refLine(rid, path, f)), { retry: retryable(f) });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POSTs JSON to the API. A request that got no answer at all (a dropped mobile connection, a page
 * the phone put to sleep) is tried once more when `retry` is set; only safe, repeatable requests set it.
 */
async function post<T>(path: string, payload: unknown, ms: number, opts: PostOpts = {}): Promise<T> {
  const rid = opts.rid || newRequestId();
  if (!hasApi) throw new FriendlyError('The AI coach is not connected in this build.', 'no_api', refLine(rid, path, { kind: 'http' }));
  const body = JSON.stringify(payload);
  if (body.length > MAX_BODY_BYTES) {
    throw new FriendlyError(MESSAGES.tooLarge, 'too_large', `${refLine(rid, path, { kind: 'too_large' })} · ${(body.length / 1e6).toFixed(1)} MB`);
  }
  try {
    return await attempt<T>(path, body, ms, rid);
  } catch (e: any) {
    if (!opts.retry || !e?.retry) throw e;
    await settle();
    return attempt<T>(path, body, ms, rid);
  }
}

/** Any app endpoint, with the same friendly errors. Set retry only for requests that are safe to repeat. */
export const apiPost = <T = unknown>(path: string, body: unknown, ms: number, opts?: PostOpts) => post<T>(path, body, ms, opts);

export type Health = { ok: boolean; transcription: boolean; analysis: { provider: string; model: string } | null; textCoach: boolean; /** Voice recognition is set up on the server. */ voiceId?: boolean };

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
  voiceServerAsking(true);
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(`${API_BASE}/api/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const h = (await r.json()) as Health;
    noteVoiceServer(!!h.voiceId);
    return h;
  } catch {
    return null;
  } finally {
    voiceServerAsking(false);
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
export type Transcript = {
  text: string; segments: Segment[]; duration: number | null; detected?: Target | 'other' | null; words?: Word[];
  /** Only when a voiceprint was sent: who spoke when, or a ticket to ask again while that is still being worked out. */
  speakers?: Speakers | { pending: string } | null;
  /** Added by the app once the voices are told apart: what was left out of `text`. */
  voiceNote?: VoiceNote | null;
};

/**
 * force: transcribe in `language` even when another language is heard.
 * voiceprint: the learner's sealed voiceprint, sent only when they turned voice recognition on.
 */
export async function transcribe(uri: string, language: Target = 'en', force = false, rid?: string, voiceprint?: string): Promise<Transcript> {
  const payload = await readAudio(uri);
  return post('/api/transcribe', { ...payload, language, force, ...(voiceprint ? { voiceprint } : null) }, 62000, { retry: true, rid });
}

/* Voice recognition (see api/_lib/voiceprint.js). Every call here follows a tap. */
type VoiceJob<T> = T | { pending: string };
const WAIT_MS = 3 * 60 * 1000;

/** A job the server could not finish inside one request: ask again until it is done, for three minutes at most, or until the screen that asked is gone. */
async function finishJob<T extends object>(first: VoiceJob<T>, alive: () => boolean): Promise<T> {
  let r = first;
  const until = Date.now() + WAIT_MS;
  while ('pending' in r && r.pending) {
    if (!alive()) throw new FriendlyError(MESSAGES.generic, 'voice_left');
    if (Date.now() > until) throw new FriendlyError(MESSAGES.slow, 'voice_slow');
    r = await post<VoiceJob<T>>('/api/transcribe', { voiceAction: 'result', job: r.pending }, 50000, { retry: true });
  }
  return r as T;
}

/** True for a failure where the request never reached the server, so sending the same clip again costs nothing. */
export const neverArrived = (e: unknown) => e instanceof FriendlyError && (e as FriendlyError & { retry?: boolean }).retry === true;

/** Makes a voiceprint from the enrollment clip. Answers with the sealed voiceprint; the clip is not kept. */
export async function voiceEnroll(uri: string, alive: () => boolean = () => true): Promise<{ voiceprint: string; model?: string }> {
  const payload = await readAudio(uri);
  // Not retried by itself: each try makes (and bills) a new voiceprint.
  return finishJob(await post<VoiceJob<{ voiceprint: string; model?: string }>>('/api/transcribe', { ...payload, voiceAction: 'enroll' }, 55000), alive);
}

/** Says whether the voice in a short clip is the one in the voiceprint. */
export async function voiceCheck(uri: string, voiceprint: string, alive: () => boolean = () => true): Promise<Speakers> {
  const payload = await readAudio(uri);
  return (await finishJob(await post<VoiceJob<{ speakers: Speakers }>>('/api/transcribe', { ...payload, voiceAction: 'check', voiceprint }, 55000), alive)).speakers;
}

/**
 * Who spoke in a recording that was just transcribed. An answer that was not ready with the transcript is
 * waited for, but for 12 seconds at most in all; after that the recording is coached as a whole (null).
 */
export async function speakersOf(res: Transcript, waitMs = 12000): Promise<Speakers | null> {
  let sp = res.speakers;
  const until = Date.now() + waitMs;
  try {
    while (sp && 'pending' in sp) {
      const rest = until - Date.now();
      if (rest < 1500) return null;
      const r: VoiceJob<{ speakers: Speakers }> = await post('/api/transcribe', { voiceAction: 'result', job: sp.pending, waitSec: Math.floor((rest - 1000) / 1000) }, rest);
      sp = 'pending' in r ? { pending: r.pending } : r.speakers;
    }
  } catch {
    return null;
  }
  return sp && 'voices' in sp ? sp : null;
}

export async function analyzeRemote(transcript: string, context: ContextKey, segments: Segment[], source: string, target: Target = 'en', variety?: string, rid?: string) {
  // The coach explains in the learner's native language (the app language until they choose one).
  // Corrections stay in the language being practiced.
  return post<any>('/api/analyze', { transcript, context, segments, source, lang: getNative(), target, variety }, 60000, { retry: true, rid });
}

/** Sends a feedback message to the Lango team. */
export async function sendFeedback(body: { kind: string; rating?: number; message: string; email: string; name: string; platform: string; version: string; sessions: number; lang?: string }) {
  return post<{ ok: boolean }>('/api/feedback', body, 20000);
}

/**
 * Tells the Lango team that someone new finished setting up: the first name they chose and their
 * languages (see api/feedback.js). Sent once, after they tap to start, and never waited on.
 */
let announced = false;
export function announceNewLearner(p: { name: string; target?: string; native?: string | null }) {
  // Once per app run, so a double tap on Start never sends two emails.
  if (!hasApi || announced) return;
  announced = true;
  post('/api/feedback', { kind: 'joined', name: p.name, target: p.target, native: p.native ?? undefined, lang: getLang(), platform: Platform.OS }, 15000).catch(() => {});
}

/** Flags AI feedback as wrong or inappropriate. */
export async function reportFeedback(reason: 'wrong' | 'offensive' | 'other', feedback: string) {
  return post<{ ok: boolean }>('/api/report', { reason, feedback, platform: Platform.OS }, 15000);
}

/** Spoken version of a sentence (base64 audio), read by the Shelled AI voice. */
export async function speakRemote(text: string, language: Target = 'en', coach?: string, mood?: string): Promise<{ audio: string; mimeType: string; model?: string | null; voiceId?: string | null }> {
  return post('/api/speak', { text, language, coach, mood }, 30000, { retry: true });
}

/* Live coach (the Talk tab). */
export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type ChatLine = { role: 'me' | 'coach'; text: string };
/** `scene`: a meeting being rehearsed (a key of src/lib/meetings.ts). The coach then plays its part. */
type AgentBase = { target: Target; lang: string; variety?: string; coach: string; name?: string; scene?: string; /** The learner typed (a text rehearsal): nothing is said about pronunciation. */ typed?: boolean; /** With scene "custom": the conversation the learner described. */ custom?: Brief };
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
  /** After a rehearsal: how they handled the conversation, and tips on coming across as more confident (from their words only). */
  handled?: string;
  confidence?: string[];
};
export type Idea = { text: string; meaning: string };

export function agentLevel(base: AgentBase, turns: { q: string; a: string }[]) {
  return post<LevelResult>('/api/agent', { mode: 'level', ...base, turns }, 58000, { retry: true });
}
export function agentChat(base: AgentBase, level: Level, history: ChatLine[]) {
  return post<CoachTurn>('/api/agent', { mode: 'chat', ...base, level, history }, 58000, { retry: true });
}
/** The first line of a rehearsed meeting, said by the coach in its role. Sends no words of the learner. */
export function agentScene(base: AgentBase & { scene: string }, level: Level) {
  return post<{ reply: string }>('/api/agent', { mode: 'scene', ...base, level }, 40000, { retry: true }).then((r) => r.reply);
}
/** What the scenario helper answers: the brief so far, whether it is enough to start, and one question about what is missing. */
export type BriefAnswer = { /** Null when they only asked Lango a question before describing anything. */ brief: Brief | null; ready: boolean; ask: string; gender: 'male' | 'female' | null; /** What the description says about how the person looks. */ look?: LookHint | null; /** Lango answered a question of theirs in `ask`; the scene did not change. */ answered?: boolean; /** A question about how the person looks, when nothing is known yet. */ askLook?: string };
/** Turns the learner's own description of a conversation into a brief (and adds to one already started). Sent only on a tap. */
export function agentBrief(lang: string, text: string, brief: Brief | null, file?: { name: string; text: string } | null, look?: LookHint, canAttach = false) {
  return post<BriefAnswer>('/api/agent', { mode: 'brief', lang, text, ...(brief ? { custom: brief } : null), ...(file ? { file } : null), ...(look ? { look } : null), ...(canAttach ? { canAttach: true } : null) }, 40000, { retry: true });
}
export function agentWrap(base: AgentBase, level: Level, history: ChatLine[]) {
  return post<Wrap>('/api/agent', { mode: 'wrap', ...base, level, history }, 58000, { retry: true });
}

/** A first impression of the level from the words of the chat with Santa. Not an exam. `cefr` is null when too little was said. */
export type SantaLevel = { cefr: Level | null; confidence: 'low' | 'medium' | 'high'; why: string; words: number; /** The practice language is their first language: no level, only how they communicate. */ native?: boolean };
export type SantaProfile = { goal: 'casual' | 'professional' | 'academic' | 'presentation' | null; goals: string[]; challenges: string[]; noticed: string[]; focus: string; level?: SantaLevel };
/** `bag` and `bye` come with the last turn: what he says while he packs the answers, and as he flies off. */
export type SantaTurn = { lines: string[]; done: boolean; profile: SantaProfile | null; bag?: string | null; bye?: string | null };
/** One turn with Santa: what he says to the answer and asks next, or with `last` his goodbye joke and the profile. */
export function santaTurn(base: { target: Target; lang: string; variety?: string; name?: string; native?: string }, history: ChatLine[], last: boolean) {
  // `flow: 'day'`: he answers what he heard and asks the next question. `last`: the wrap up.
  return post<SantaTurn>('/api/agent', { mode: 'santa', ...base, coach: 'Santa', history, ...(last ? { last } : { flow: 'day' }) }, last ? 45000 : 12000, { retry: last });
}

/** Two things the learner could say next, when they are stuck. */
export function agentHint(base: AgentBase, level: Level, history: ChatLine[]) {
  return post<{ ideas: Idea[] }>('/api/agent', { mode: 'hint', ...base, level, history }, 30000, { retry: true }).then((r) => r.ideas || []);
}

const translations = new Map<string, Promise<string>>();
/** One coach message in another language. Remembered, so each one is only asked for once. */
export function agentTranslate(text: string, to: string): Promise<string> {
  const key = `${to}:${text}`;
  let job = translations.get(key);
  if (!job) {
    job = post<{ text: string }>('/api/agent', { mode: 'translate', text, to }, 30000, { retry: true }).then((r) => r.text);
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
  return post('/api/plan', { ...body, lang: getLang() }, 70000, { retry: true });
}

/* Personal practice (see api/practice.js): exercises for one learning target, in the learner's native language. */
export type SkillBrief = { category: string; before: string; after: string; label?: string; rule?: string; quote?: string; fix?: string };
export type PracticeBase = { target: Target; native: string; variety?: string; level?: string; skill: SkillBrief };
export type Challenge = { prompt: string; answer: string; topic: string };
export type Verdict = { ok: boolean; meaning: 'yes' | 'partly' | 'no'; target: boolean; repeated: boolean; natural: boolean; part: string; better: string; feedback: string; hint: string };

/** A new sentence to translate and say. Asked for only when the learner wants one. */
export function practiceChallenge(base: PracticeBase, opts: { avoid?: string[]; topic?: string; change?: 'easier' | 'replace' | 'topic'; base?: string; word?: string } = {}) {
  return post<Challenge | { isTarget: true; note: string }>('/api/practice', { mode: 'challenge', ...base, ...opts }, 45000, { retry: true });
}
export function practiceWord(base: PracticeBase, sentence: string, word: string) {
  return post<{ meaning: string; note: string; isTarget: boolean }>('/api/practice', { mode: 'word', ...base, base: sentence, word }, 30000, { retry: true });
}
export function practiceEvaluate(base: PracticeBase, body: { prompt: string; reference: string; answer: string; via: 'voice' | 'text' }) {
  return post<Verdict>('/api/practice', { mode: 'evaluate', ...base, ...body }, 45000, { retry: true });
}

/** Coaching for a practised presentation: how it went, sentences to say better, and the talk arranged better. */
export type PresentCoach = {
  verdict: string; strengths: string[]; improve: string[];
  better: { said: string; better: string; why: string }[];
  slides: { title: string; points: string[]; say: string }[];
};
export function practicePresent(body: { target: Target; native: string; variety?: string; transcript: string; slides?: string; topic?: string; audience?: string; seconds: number }) {
  return post<PresentCoach>('/api/practice', { mode: 'present', skill: {}, ...body }, 58000, { retry: true });
}

const explanations = new Map<string, Promise<{ why: string; kind: string; lang: string }>>();
/** Why one correction was made, in the learner's native language. Remembered, so each one is only asked for once. */
export function practiceExplain(target: Target, native: string, quote: string, fix: string) {
  const key = `${native}:${quote}>${fix}`;
  let job = explanations.get(key);
  if (!job) {
    job = post<{ why: string; kind: string; lang: string }>('/api/practice', { mode: 'explain', target, native, skill: {}, quote, fix }, 45000, { retry: true });
    job.catch(() => explanations.delete(key));
    explanations.set(key, job);
  }
  return job;
}
