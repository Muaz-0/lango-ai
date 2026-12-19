// Learning Loop: pick one fix from a finished voice session, then compare a second attempt with the
// first using only what the transcripts show. No scores are made up here: every result points at
// words that were (or were not) said.
import { countFillers } from './analysis';
import { asTarget, type Target } from './target';
import type { RetryFocus, Session } from './types';

/* ------------------------------------------------------------------ */
/* Text matching                                                       */
/* ------------------------------------------------------------------ */

/** Lower case, no punctuation, Arabic vowel marks and letter variants folded, so speech-to-text spelling differences do not matter. */
export function normWords(text: string): string[] {
  return (text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    // Arabic: vowel marks and the stretching line, then one form of alef, ya and ta marbuta.
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    // Anything that is not a letter, digit or in-word apostrophe splits words.
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .split(' ')
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/** True when the words of `phrase` appear one after another in `words`. */
export function hasRun(words: string[], phrase: string[]): boolean {
  if (!phrase.length || phrase.length > words.length) return false;
  outer: for (let i = 0; i + phrase.length <= words.length; i++) {
    for (let j = 0; j < phrase.length; j++) if (words[i + j] !== phrase[j]) continue outer;
    return true;
  }
  return false;
}

/** `words` with every run of `phrase` blanked out, so a fix hidden inside the old phrase is not counted as used. */
export function withoutRuns(words: string[], phrase: string[]): string[] {
  if (!phrase.length) return words;
  const out = words.slice();
  for (let i = 0; i + phrase.length <= out.length; i++) {
    if (phrase.every((p, j) => out[i + j] === p)) {
      for (let j = 0; j < phrase.length; j++) out[i + j] = '\u0000';
      i += phrase.length - 1;
    }
  }
  return out;
}

/**
 * The part of a correction that actually changes, with one word of context on each side.
 * "I am agree with you" to "I agree with you" gives "i am agree" and "i agree": short enough to
 * find again when the learner says the idea in a new sentence, specific enough to mean the same fix.
 */
export function changeWindow(before: string, after: string): { before: string[]; after: string[] } | null {
  const b = normWords(before);
  const a = normWords(after);
  if (!b.length || !a.length) return null;
  if (b.join(' ') === a.join(' ')) return null;
  let p = 0;
  while (p < b.length && p < a.length && b[p] === a[p]) p++;
  let s = 0;
  while (s < b.length - p && s < a.length - p && b[b.length - 1 - s] === a[a.length - 1 - s]) s++;
  const from = Math.max(0, p - 1);
  const bw = b.slice(from, Math.min(b.length, b.length - s + 1));
  const aw = a.slice(from, Math.min(a.length, a.length - s + 1));
  if (!bw.length || !aw.length) return null;
  return { before: bw, after: aw };
}

/* ------------------------------------------------------------------ */
/* Choosing the fix                                                    */
/* ------------------------------------------------------------------ */

/** Fillers said at least this often are worth a second try. */
const MIN_FILLER_COUNT = 3;

/**
 * One useful fix from a voice session, or null. Grammar first, then a better word, then the most
 * used filler. A grammar or word fix only counts when its words really appear in the transcript.
 */
export function pickTopFix(s: Session): RetryFocus | null {
  if (s.source !== 'voice' || !s.transcript) return null;
  const said = normWords(s.transcript);
  for (const g of s.analysis.grammar) {
    const w = changeWindow(g.quote, g.fix);
    if (w && hasRun(said, w.before)) return { kind: 'grammar', before: g.quote, after: g.fix, issue: g.issue, explanation: g.explanation };
  }
  for (const v of s.analysis.vocabulary) {
    const w = changeWindow(v.quote, v.better);
    if (w && hasRun(said, w.before)) return { kind: 'vocabulary', before: v.quote, after: v.better, issue: '', explanation: v.explanation };
  }
  const target = asTarget(s.target);
  const top = countFillers(s.transcript, target).fillers[0];
  if (top && top.count >= MIN_FILLER_COUNT) return { kind: 'filler', word: top.word };
  return null;
}

/* ------------------------------------------------------------------ */
/* Comparing the two attempts                                          */
/* ------------------------------------------------------------------ */

export type FixOutcome =
  /** Said the correction, and the old phrase did not come back. */
  | 'used'
  /** Said the correction, and also said the old phrase again. */
  | 'mixed'
  /** Said the old phrase again without the correction. */
  | 'not-yet'
  /** Neither came up, so there is nothing to judge either way. */
  | 'not-observed';

export type FillerOutcome = 'none' | 'fewer' | 'same' | 'more';

/** `per100` is only used to decide fewer or more between attempts of different lengths; it is not shown. */
export type FillerSide = { count: number; words: number; per100: number };

export type Comparison =
  | {
      kind: 'grammar' | 'vocabulary';
      outcome: FixOutcome;
      /** The sentences that show it: the mistake in the first attempt, then the fix and the old phrase in the second. */
      firstLine: string | null;
      fixLine: string | null;
      oldLine: string | null;
    }
  | { kind: 'filler'; outcome: FillerOutcome; word: string; first: FillerSide; second: FillerSide };

/** Sentences, each with its words for matching. Long run-on speech is cut into shorter pieces at commas. */
function sentences(text: string): { text: string; words: string[] }[] {
  const parts = (text || '').match(/[^.!?\u061F\u06D4\n]+[.!?\u061F\u06D4]*/g) || [];
  const out: { text: string; words: string[] }[] = [];
  for (const raw of parts) {
    const t = raw.trim();
    if (!t) continue;
    const pieces = t.length > 220 ? t.split(/(?<=[,\u060C])\s+/) : [t];
    for (const piece of pieces) if (piece.trim()) out.push({ text: piece.trim(), words: normWords(piece) });
  }
  return out;
}

/** The first sentence that contains `phrase`, skipping any part covered by `skip`. */
function lineWith(text: string, phrase: string[], skip?: string[]): string | null {
  for (const s of sentences(text)) {
    const words = skip ? withoutRuns(s.words, skip) : s.words;
    if (hasRun(words, phrase)) return s.text;
  }
  // A phrase can run across a sentence break the speech-to-text added.
  const all = skip ? withoutRuns(normWords(text), skip) : normWords(text);
  return hasRun(all, phrase) ? text.trim() : null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function fillerSide(transcript: string, word: string, words: number, target: Target): FillerSide {
  const count = countFillers(transcript, target).fillers.find((f) => f.word === word)?.count ?? 0;
  return { count, words, per100: words > 0 ? round1((count / words) * 100) : 0 };
}

/** Compares the second attempt with the first, by what each transcript actually contains. */
export function compareAttempts(s: Session): Comparison | null {
  const r = s.retry;
  if (!r) return null;
  const target = asTarget(s.target);
  const f = r.focus;

  if (f.kind === 'filler') {
    const first = fillerSide(s.transcript, f.word, s.wordCount, target);
    const second = fillerSide(r.transcript, f.word, r.wordCount, target);
    const outcome: FillerOutcome =
      second.count === 0 ? 'none' : second.per100 < first.per100 ? 'fewer' : second.per100 > first.per100 ? 'more' : 'same';
    return { kind: 'filler', outcome, word: f.word, first, second };
  }

  const w = changeWindow(f.before, f.after);
  if (!w) return { kind: f.kind, outcome: 'not-observed', firstLine: null, fixLine: null, oldLine: null };
  const said = normWords(r.transcript);
  const oldAgain = hasRun(said, w.before);
  const fixUsed = hasRun(withoutRuns(said, w.before), w.after);
  const outcome: FixOutcome = fixUsed ? (oldAgain ? 'mixed' : 'used') : oldAgain ? 'not-yet' : 'not-observed';
  const firstLine = lineWith(s.transcript, w.before);
  const fixLine = fixUsed ? lineWith(r.transcript, w.after, w.before) : null;
  const oldLine = oldAgain ? lineWith(r.transcript, w.before) : null;
  return { kind: f.kind, outcome, firstLine, fixLine, oldLine };
}
