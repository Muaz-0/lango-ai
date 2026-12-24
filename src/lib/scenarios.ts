// "Create your own scenario": a conversation the learner describes (who the other person is, what it is
// about), which an AI then plays so they can rehearse it out loud. This file holds the brief of such a
// conversation and the small list saved on the profile. Pure, so it is unit tested.
// The other person is always played by an AI with one of the app's own voices. No voice is copied.

import type { LookHint } from './look';

export type ScenarioKind = 'meeting' | 'interview' | 'call' | 'other';
export type VoiceKey = 'maya' | 'leo' | 'sara' | 'omar';

/** What the AI needs to play the other person. Every field is plain text written from the learner's own description. */
export type Brief = {
  kind: ScenarioKind;
  /** A short name for the conversation, such as "Selling my car to John". */
  title: string;
  /** What to call the other person. */
  name: string;
  /** Who they are to the learner. */
  role: string;
  /** How they are and how they talk. */
  traits: string;
  topic: string;
  /** What the other person wants or pushes for. */
  wants: string;
  /** What the learner wants to get out of it. */
  goal: string;
  /** Other facts the other person would know. */
  notes: string;
};

export type Scenario = Brief & {
  id: string;
  /** When it was last changed (or deleted). */
  at: number;
  voice: VoiceKey;
  /** What is known about how the person looks, for the cartoon on a call. Missing in scenarios saved before it existed. */
  look?: LookHint;
  /** Deleted. Kept as an empty record so another device cannot bring it back. */
  gone?: boolean;
};

/** The same limits the server applies (api/agent.js, `customOf`). */
export const LIMITS: Record<Exclude<keyof Brief, 'kind'>, number> = { title: 60, name: 30, role: 80, traits: 240, topic: 160, wants: 200, goal: 200, notes: 900 };
export const KINDS: ScenarioKind[] = ['meeting', 'interview', 'call', 'other'];
/** How much the learner can write in one message, and how many messages one scenario takes. */
export const MAX_MESSAGE = 800;
export const MAX_MESSAGES = 8;
/** A text file attached to the description: how much of it is sent (the same as the server reads), and the largest file opened. */
export const FILE_CHARS = 4000;
export const FILE_BYTES = 1024 * 1024;
/** File names Lango can read: plain text only. */
export const isTextFile = (name: string, type = '') => /\.(txt|md|markdown|csv|tsv|json|log|srt|vtt)$/i.test(name) || /^text\//.test(type);
/** How many scenarios can be saved. A new one is refused past this; nothing is ever removed to make room. */
export const MAX_SAVED = 8;
const MAX_GONE = 40;

/** The app's AI voices. `gender` only helps suggest one that fits the person described. */
export const VOICES: { key: VoiceKey; name: string; gender: 'female' | 'male'; about: string }[] = [
  { key: 'maya', name: 'Maya', gender: 'female', about: 'Calm and clear' },
  { key: 'sara', name: 'Sara', gender: 'female', about: 'Patient and kind' },
  { key: 'leo', name: 'Leo', gender: 'male', about: 'Easygoing and funny' },
  { key: 'omar', name: 'Omar', gender: 'male', about: 'Direct and focused' },
];
const isVoice = (v: unknown): v is VoiceKey => VOICES.some((x) => x.key === v);

const text = (v: unknown, n: number) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** A brief from anything (a server answer, stored data): only known fields, cut to their limits. Null when nothing useful is in it. */
export function cleanBrief(raw: unknown): Brief | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const b: Brief = {
    kind: KINDS.includes(r.kind as ScenarioKind) ? (r.kind as ScenarioKind) : 'meeting',
    title: text(r.title, LIMITS.title), name: text(r.name, LIMITS.name), role: text(r.role, LIMITS.role), traits: text(r.traits, LIMITS.traits),
    topic: text(r.topic, LIMITS.topic), wants: text(r.wants, LIMITS.wants), goal: text(r.goal, LIMITS.goal), notes: text(r.notes, LIMITS.notes),
  };
  return b.name || b.role || b.topic ? b : null;
}

/** Enough to start: we know who the other person is and what the talk is about. */
export const briefReady = (b: Brief | null | undefined): b is Brief => !!b && !!(b.name || b.role) && !!b.topic;

/** The voice suggested for the person described. A voice the learner already chose is kept. */
export function voiceFor(gender: unknown, chosen?: VoiceKey | null): VoiceKey {
  if (chosen && isVoice(chosen)) return chosen;
  return gender === 'female' ? 'maya' : gender === 'male' ? 'leo' : 'maya';
}

// Written without accents or marks, the way `plainWords` leaves them.
const START_WORDS = new Set([
  'start', 'begin', 'lets start', 'let us start', 'start now', 'start it', 'start please', 'ok start', 'okay start', 'yes start', 'ok lets start', 'okay lets start', 'start the rehearsal', 'start the call', 'start rehearsal', 'lets begin',
  'ابدا', 'نبدا', 'لنبدا', 'هيا نبدا', 'يلا نبدا', 'ابدا الان', 'بلش', 'نبلش', 'يلا بلش', 'يلا نبلش', 'ابدا التدريب', 'ابدا المكالمة', 'ستارت',
  'commencer', 'commencons', 'on commence', 'demarrer', 'demarre', 'cest parti', 'on y va', 'allons y', 'commencer la repetition',
  'empezar', 'empieza', 'empezamos', 'empecemos', 'comenzar', 'comencemos', 'iniciar', 'inicia', 'empezar el ensayo',
  'starten', 'anfangen', 'fang an', 'leg los', 'los gehts', 'beginnen', 'lass uns anfangen', 'fangen wir an', 'probe starten',
]);
const plainWords = (said: string) => said.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
  .replace(/[\u2019'`]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
/**
 * The learner said or wrote only "start" (in any of the app's languages): they want the rehearsal to begin,
 * not to add that word to the description. A longer sentence is never read as this, and neither is a lone
 * "go" or "يلا", which a short or noisy take can turn into.
 */
export function isStartWord(said: string): boolean {
  const words = plainWords(said);
  return !!words && words.split(' ').length <= 4 && START_WORDS.has(words);
}

/** Only the brief of a saved scenario: what is sent to the AI. */
export function briefOf(s: Scenario): Brief {
  return { kind: s.kind, title: s.title, name: s.name, role: s.role, traits: s.traits, topic: s.topic, wants: s.wants, goal: s.goal, notes: s.notes };
}

/** The saved scenarios that can be shown, newest first. Stored data from any version is read safely. */
export function liveScenarios(list: unknown): Scenario[] {
  return (Array.isArray(list) ? list : []).flatMap((x): Scenario[] => {
    if (!x || typeof x !== 'object' || (x as Scenario).gone) return [];
    const b = cleanBrief(x);
    const id = text((x as Scenario).id, 40);
    if (!b || !id) return [];
    // Kept as stored; it is checked where it is drawn (`fullLook` in src/lib/look.ts).
    const raw = (x as Scenario).look;
    const look = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    return [{ ...b, id, at: Number((x as Scenario).at) || 0, voice: voiceFor(null, (x as Scenario).voice), ...(look ? { look } : null) }];
  }).sort((a, b) => b.at - a.at);
}

// Every scenario stays until the learner deletes it. Only the oldest empty records of deleted ones are dropped.
const tidy = (list: Scenario[]) => {
  const sorted = [...list].sort((a, b) => b.at - a.at);
  return [...sorted.filter((s) => !s.gone), ...sorted.filter((s) => s.gone).slice(0, MAX_GONE)];
};
const gone = (id: string, at: number): Scenario => ({ id, at, gone: true, voice: 'maya', kind: 'meeting', title: '', name: '', role: '', traits: '', topic: '', wants: '', goal: '', notes: '' });

/** Whether one more scenario can be saved (changing a saved one always can). */
export const canAddScenario = (list: unknown) => liveScenarios(list).length < MAX_SAVED;

/** The first letter of a name, whole (a name may start with a character made of two parts). */
export const initial = (name: string) => (Array.from(name.trim())[0] || '?').toUpperCase();

/** Adds a scenario or replaces the one with the same id. */
export function saveScenario(list: Scenario[] | undefined, s: Scenario): Scenario[] {
  return tidy([s, ...(list || []).filter((x) => x && x.id !== s.id)]);
}

/** Deletes one. What was written about the other person is removed; only the id and the time stay. */
export function removeScenario(list: Scenario[] | undefined, id: string, now: number): Scenario[] {
  return tidy((list || []).map((x) => (x.id === id ? gone(id, now) : x)));
}

export const newScenarioId = (now: number) => `sc${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
