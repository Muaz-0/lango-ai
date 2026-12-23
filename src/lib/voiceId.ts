// Voice recognition in a recording: keeping the learner's own words and leaving out the other voices.
// Pure, with no runtime imports, so it is unit tested.
import type { Segment } from './types';
import type { Word } from './words';

/** The learner's voiceprint as this device keeps it. The text is sealed by the server and cannot be read here. */
export type VoiceId = {
  /** The sealed voiceprint, sent with a recording when voice recognition is on. */
  token: string;
  /** When the learner agreed to the voiceprint notice, and when the voiceprint was made. */
  consentAt: number;
  at: number;
  model?: string;
  /** Voice recognition is used for new recordings. The learner can turn it off without deleting the voiceprint. */
  on: boolean;
  /** When the "That's you" check last passed, and how sure the service was (0 to 100). */
  checkedAt?: number;
  confidence?: number | null;
};

/** Who spoke when, as the server answers it. Times are seconds in the recording. */
export type Speakers = {
  voices: number;
  matched: boolean;
  confidence: number | null;
  threshold?: number;
  /** Seconds of speech the score rests on, and whether that was too little to judge. */
  heardSec?: number;
  short?: boolean;
  mine: [number, number][];
  others: [number, number][];
};

/** What voice recognition did with one recording, kept with the session so the result can say so. */
export type VoiceNote = {
  /**
   * mine: the learner's voice was found. unsure: it was not, so nothing was left out.
   * unavailable: voice recognition gave no answer for this recording, so everything was coached.
   */
  state: 'mine' | 'unsure' | 'unavailable';
  voices: number;
  confidence: number | null;
  /** Words from other voices that were left out of the coaching. */
  left: number;
};

const overlap = (start: number, end: number, spans: [number, number][]) => {
  let sum = 0;
  for (const [s, e] of spans) sum += Math.max(0, Math.min(end, e) - Math.max(start, s));
  return sum;
};
const count = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

type Heard = { text: string; segments: Segment[]; words?: Word[]; duration?: number | null };

/** What to note when voice recognition was on but gave no answer. */
export const NO_ANSWER: VoiceNote = { state: 'unavailable', voices: 0, confidence: null, left: 0 };

/**
 * The transcript with only the learner's own sentences. A sentence goes when another voice clearly spoke
 * more of it than the learner; anything in doubt stays, because being coached on a stranger's sentence is
 * a smaller mistake than losing your own. When the learner's voice was not found, nothing is left out.
 * When sentences are left out, `duration` becomes the learner's own speaking time, so pace and speaking
 * time are never worked out from other people's talking.
 */
export function keepMine<T extends Heard>(heard: T, sp: Speakers | null | undefined): { heard: T; note: VoiceNote | null } {
  if (!sp || typeof sp.voices !== 'number') return { heard, note: null };
  const base = { voices: sp.voices, confidence: sp.confidence ?? null };
  if (!sp.matched) return { heard, note: { state: 'unsure', ...base, left: 0 } };
  if (!sp.others?.length || !heard.segments?.length) return { heard, note: { state: 'mine', ...base, left: 0 } };

  const theirs = (start: number, end: number) => overlap(start, end, sp.others) > overlap(start, end, sp.mine);
  const segments = heard.segments.filter((g) => !theirs(g.start, g.end));
  if (segments.length === heard.segments.length) return { heard, note: { state: 'mine', ...base, left: 0 } };
  const gone = heard.segments.filter((g) => theirs(g.start, g.end));
  // A word belongs to a sentence that was left out when its middle falls inside that sentence.
  const words = heard.words?.filter((w) => !gone.some((g) => (w.s + w.e) / 2 >= g.start && (w.s + w.e) / 2 < g.end));
  const text = segments.map((g) => g.text.trim()).filter(Boolean).join(' ');
  const left = gone.reduce((n, g) => n + count(g.text), 0);
  const duration = Math.round(segments.reduce((n, g) => n + Math.max(0, g.end - g.start), 0) * 10) / 10;
  return { heard: { ...heard, text, segments, duration, ...(heard.words ? { words } : null) }, note: { state: 'mine', ...base, left } };
}
