// Paragraph Mastery: the pure logic. Which corrections to practice, where each mistake is in the
// recording, whether an attempt used the correction, and the live tracker that follows a reading.
// Nothing here guesses: every result points at words the speech-to-text actually heard, and a
// phrase only counts when its corrected words were heard clearly.
import { hasRun, normWords, withoutRuns } from './learningLoop';
import type { Mastery, MasteryItem, Segment, Session, TimedWord } from './types';

/** Below this speech-to-text confidence (exp of Whisper's average log probability) a phrase stays pending. */
export const MIN_CONFIDENCE = 0.4;

/* ------------------------------------------------------------------ */
/* What changes                                                         */
/* ------------------------------------------------------------------ */

export type Change = {
  /** The words that differ, without context. Either side can be empty (a word added or removed). */
  coreBefore: string[];
  coreAfter: string[];
  /** The differing words with one word of context on each side: what has to be found in speech. */
  before: string[];
  after: string[];
};

/** What the correction changes, by words. Null when the two are the same once normalized. */
export function changeOf(quote: string, fix: string): Change | null {
  const b = normWords(quote);
  const a = normWords(fix);
  if (!b.length || !a.length || b.join(' ') === a.join(' ')) return null;
  let p = 0;
  while (p < b.length && p < a.length && b[p] === a[p]) p++;
  let s = 0;
  while (s < b.length - p && s < a.length - p && b[b.length - 1 - s] === a[a.length - 1 - s]) s++;
  const from = Math.max(0, p - 1);
  const before = b.slice(from, Math.min(b.length, b.length - s + 1));
  const after = a.slice(from, Math.min(a.length, a.length - s + 1));
  if (!before.length || !after.length) return null;
  return { coreBefore: b.slice(p, b.length - s), coreAfter: a.slice(p, a.length - s), before, after };
}

/* ------------------------------------------------------------------ */
/* Finding words in a transcript                                        */
/* ------------------------------------------------------------------ */

/** Index of each run of `phrase` in `words`, in order. */
export function runsOf(words: string[], phrase: string[]): number[] {
  const out: number[] = [];
  if (!phrase.length) return out;
  outer: for (let i = 0; i + phrase.length <= words.length; i++) {
    for (let j = 0; j < phrase.length; j++) if (words[i + j] !== phrase[j]) continue outer;
    out.push(i);
  }
  return out;
}

/** Sentences of a transcript, with the index of their first normalized word. */
export function sentencesOf(text: string): { text: string; from: number; words: string[] }[] {
  const parts = (text || '').match(/[^.!?\u061F\u06D4\n]+[.!?\u061F\u06D4]*/g) || [];
  const out: { text: string; from: number; words: string[] }[] = [];
  let at = 0;
  for (const raw of parts) {
    const t = raw.trim();
    if (!t) continue;
    const words = normWords(t);
    if (!words.length) continue;
    out.push({ text: t, from: at, words });
    at += words.length;
  }
  return out;
}

/** Each normalized word of the segments, with the segment it came from. */
function segmentWords(segments: Segment[]) {
  const words: string[] = [];
  const seg: number[] = [];
  segments.forEach((s, i) => {
    for (const w of normWords(s.text)) {
      words.push(w);
      seg.push(i);
    }
  });
  return { words, seg };
}

/**
 * Where a sentence was said in the recording. With word times it is the sentence itself; with only
 * segment times it is the whole segment (or segments) the sentence is in. Null when the words cannot be found,
 * so no time is ever made up.
 */
export function locateSentence(sentence: string, segments: Segment[], words?: TimedWord[] | null): MasteryItem['clip'] {
  const target = normWords(sentence);
  if (!target.length) return null;
  if (words?.length) {
    const flat: { w: string; i: number }[] = [];
    words.forEach((tw, i) => normWords(tw.word).forEach((w) => flat.push({ w, i })));
    const at = runsOf(flat.map((f) => f.w), target)[0];
    if (at != null) {
      const first = words[flat[at].i];
      const last = words[flat[at + target.length - 1].i];
      return { start: Math.max(0, first.start - 0.15), end: last.end + 0.25, precise: true };
    }
  }
  if (!segments.length) return null;
  const sw = segmentWords(segments);
  let at = runsOf(sw.words, target)[0];
  let len = target.length;
  // Whisper and the analysis can split a sentence differently; the middle of it is still enough to place it.
  if (at == null && target.length >= 6) {
    const core = target.slice(1, -1);
    at = runsOf(sw.words, core)[0];
    len = core.length;
  }
  if (at == null) return null;
  const a = segments[sw.seg[at]];
  const b = segments[sw.seg[at + len - 1]];
  return { start: a.start, end: Math.max(a.end, b.end), precise: false };
}

/* ------------------------------------------------------------------ */
/* Choosing the corrections                                             */
/* ------------------------------------------------------------------ */

/**
 * The grammar corrections of a spoken session whose words really appear in the transcript, in the order
 * they were said. Word choice suggestions are optional improvements, not mistakes, so they are left out.
 */
export function masteryItems(s: Session, words?: TimedWord[] | null): MasteryItem[] {
  if (s.source !== 'voice' || !s.transcript) return [];
  const all = normWords(s.transcript);
  const sentences = sentencesOf(s.transcript);
  const used = new Set<number>();
  const found: { at: number; item: MasteryItem }[] = [];
  s.analysis.grammar.forEach((g, n) => {
    const c = changeOf(g.quote, g.fix);
    if (!c) return;
    // The first place this mistake was said that another correction has not taken.
    const at = runsOf(all, c.before).find((i) => !used.has(i));
    if (at == null) return;
    used.add(at);
    const sentence = sentences.find((x) => at >= x.from && at < x.from + x.words.length)?.text || g.quote;
    found.push({
      at,
      item: {
        id: `g${n}`,
        quote: g.quote,
        fix: g.fix,
        issue: g.issue,
        explanation: g.explanation,
        sentence,
        clip: locateSentence(sentence, s.segments, words),
        tries: 0,
        misses: 0,
      },
    });
  });
  return found.sort((a, b) => a.at - b.at).map((f) => f.item);
}

export function newMastery(s: Session, words?: TimedWord[] | null): Mastery | null {
  const items = masteryItems(s, words);
  if (!items.length) return null;
  const now = Date.now();
  return { v: 1, startedAt: now, updatedAt: now, items, attempts: [] };
}

export const isPracticed = (it: MasteryItem) => !!it.practice;
export const allPracticed = (m: Mastery) => m.items.every(isPracticed);

/* ------------------------------------------------------------------ */
/* Text marks                                                           */
/* ------------------------------------------------------------------ */

export type Piece = { text: string; item?: string; changed?: boolean };

/**
 * A text cut into pieces for display, with the words of each correction marked. `changed` marks the
 * words that differ (the mistake, or in a fix the new words). Each item is matched once, in order.
 */
export function markText(text: string, marks: { id: string; words: string[]; core: string[] }[]): Piece[] {
  const tokens = (text || '').split(/(\s+)/).filter((t) => t !== '');
  // Normalized words of each token, flattened, with the token they belong to.
  const flat: { w: string; tok: number }[] = [];
  tokens.forEach((t, i) => {
    if (/^\s+$/.test(t)) return;
    for (const w of normWords(t)) flat.push({ w, tok: i });
  });
  const words = flat.map((f) => f.w);
  const owner: (string | undefined)[] = tokens.map(() => undefined);
  const changed: boolean[] = tokens.map(() => false);
  const taken = new Set<number>();
  for (const m of marks) {
    const at = runsOf(words, m.words).find((i) => !taken.has(i));
    if (at == null) continue;
    taken.add(at);
    // The changed words inside the window; with no changed words (a deletion) the whole window.
    const coreAt = m.core.length ? runsOf(m.words, m.core)[0] : -1;
    for (let j = 0; j < m.words.length; j++) {
      const tok = flat[at + j].tok;
      owner[tok] = m.id;
      if (coreAt < 0 || (j >= coreAt && j < coreAt + m.core.length)) changed[tok] = true;
    }
  }
  const out: Piece[] = [];
  tokens.forEach((t, i) => {
    const last = out[out.length - 1];
    const isSpace = /^\s+$/.test(t);
    // Spaces between two words of the same mark stay inside it, so the highlight is one piece.
    if (isSpace) {
      const next = owner[i + 1];
      if (last && last.item && next === last.item && changed[i + 1] === last.changed) last.text += t;
      else if (last && !last.item) last.text += t;
      else out.push({ text: t });
      return;
    }
    if (last && last.item === owner[i] && !!last.changed === changed[i] && (owner[i] || !last.item)) last.text += t;
    else out.push({ text: t, ...(owner[i] ? { item: owner[i], changed: changed[i] } : null) });
  });
  return out;
}

/** The original transcript with each mistake marked. */
export function markMistakes(transcript: string, items: MasteryItem[]): Piece[] {
  return markText(
    transcript,
    items.flatMap((it) => {
      const c = changeOf(it.quote, it.fix);
      return c ? [{ id: it.id, words: c.before, core: c.coreBefore }] : [];
    }),
  );
}

/** The correction with its new words marked. */
export function markFix(it: MasteryItem): Piece[] {
  const c = changeOf(it.quote, it.fix);
  return c ? markText(it.fix, [{ id: it.id, words: c.after, core: c.coreAfter }]) : [{ text: it.fix }];
}

/** The quote with the words that change marked. */
export function markQuote(it: MasteryItem): Piece[] {
  const c = changeOf(it.quote, it.fix);
  return c ? markText(it.quote, [{ id: it.id, words: c.before, core: c.coreBefore }]) : [{ text: it.quote }];
}

/** The sentence as said, with this item's mistake marked. */
export function markSentence(it: MasteryItem): Piece[] {
  const c = changeOf(it.quote, it.fix);
  return c ? markText(it.sentence, [{ id: it.id, words: c.before, core: c.coreBefore }]) : [{ text: it.sentence }];
}

/* ------------------------------------------------------------------ */
/* Checking one practice attempt                                        */
/* ------------------------------------------------------------------ */

export type Verdict =
  /** The corrected words were heard clearly and the mistake did not come back. */
  | 'correct'
  /** The corrected words were heard, and the mistake as well. */
  | 'mixed'
  /** The mistake was said again. */
  | 'old'
  /** The corrected words may be there, but the speech-to-text was not sure enough. */
  | 'unclear'
  /** Neither was heard. */
  | 'missing';

/** Lowest confidence of the segments that hold the words at `at`..`at+len` of the segment words. */
function confidenceAt(segments: Segment[], at: number, len: number): number | null {
  const sw = segmentWords(segments);
  if (!sw.words.length) return null;
  let low: number | null = null;
  for (let i = at; i < at + len && i < sw.seg.length; i++) {
    const c = segments[sw.seg[i]]?.confidence;
    if (typeof c === 'number') low = low == null ? c : Math.min(low, c);
  }
  return low;
}

/** Whether a practice attempt used the correction, from what the speech-to-text heard. */
export function checkAttempt(it: MasteryItem, heard: { text: string; segments: Segment[] }): { verdict: Verdict; confidence: number | null } {
  const c = changeOf(it.quote, it.fix);
  if (!c) return { verdict: 'missing', confidence: null };
  // Match against the segments when they hold the same words as the text, so confidence lines up.
  const segText = heard.segments.map((s) => s.text).join(' ');
  const useSegs = heard.segments.length > 0 && normWords(segText).join(' ') === normWords(heard.text).join(' ');
  const said = normWords(useSegs ? segText : heard.text);
  const oldAgain = hasRun(said, c.before);
  const at = runsOf(withoutRuns(said, c.before), c.after)[0];
  if (at == null) return { verdict: oldAgain ? 'old' : 'missing', confidence: null };
  const confidence = useSegs ? confidenceAt(heard.segments, at, c.after.length) : null;
  if (confidence != null && confidence < MIN_CONFIDENCE) return { verdict: 'unclear', confidence };
  return { verdict: oldAgain ? 'mixed' : 'correct', confidence };
}

/* ------------------------------------------------------------------ */
/* Hints                                                                */
/* ------------------------------------------------------------------ */

/** Practice misses (or paragraph misses) before "Need a hint?" appears. */
export const HINT_AFTER = 2;

/**
 * A first hint that explains without giving the answer: the coach's note only when it does not
 * contain any of the new words, and how many words change.
 */
export function clueFor(it: MasteryItem): { wrong: string; note: string | null; changes: number } {
  const c = changeOf(it.quote, it.fix);
  const fresh = new Set((c?.coreAfter || []).filter((w) => !(c?.coreBefore || []).includes(w)));
  const reveals = (t: string) => normWords(t).some((w) => fresh.has(w)) || normWords(t).join(' ').includes(normWords(it.fix).join(' '));
  const note = [it.explanation, it.issue].find((t) => t && !reveals(t)) || null;
  const wrong = markQuote(it).filter((p) => p.changed).map((p) => p.text.trim()).join(' ') || it.quote;
  return { wrong, note, changes: Math.max(c?.coreBefore.length || 0, c?.coreAfter.length || 0, 1) };
}

/* ------------------------------------------------------------------ */
/* Live tracking of a whole-paragraph reading                           */
/* ------------------------------------------------------------------ */

export type LiveState = 'pending' | 'old' | 'unsure' | 'done';

/** One piece of the live recording as the speech-to-text heard it. `t0` is where it starts in the reading, in seconds. */
export type Chunk = { t0: number; t1: number; text: string; segments: Segment[]; words?: TimedWord[] };

type Entry = {
  item: MasteryItem;
  change: Change;
  /** True when the corrected words also appear elsewhere in the original paragraph, so they need context to count. */
  needsContext: boolean;
  context: Set<string>;
  /** Same corrected words as earlier items: the n-th of them needs n separate times. */
  rank: number;
  key: string;
};

/**
 * Follows a reading as pieces of it are transcribed. A phrase turns done only when its corrected words
 * are heard clearly (and, when those words are common in the paragraph, near the words around it).
 * Where the reader is comes from the words heard too, never from elapsed time.
 */
export class LiveTracker {
  readonly entries: Entry[];
  readonly sentences: { text: string; from: number; words: string[] }[];
  state: Record<string, LiveState> = {};
  /** Times (seconds into the reading) each set of corrected words was heard clearly. */
  private times: Record<string, number[]> = {};
  current = -1;

  constructor(transcript: string, items: MasteryItem[]) {
    const all = normWords(transcript);
    this.sentences = sentencesOf(transcript);
    const seen: Record<string, number> = {};
    this.entries = [];
    for (const item of items) {
      const change = changeOf(item.quote, item.fix);
      if (!change) continue;
      const key = change.after.join(' ');
      const rank = (seen[key] = (seen[key] || 0) + 1);
      const at = runsOf(all, change.before)[0] ?? -1;
      const near = at < 0 ? [] : [...all.slice(Math.max(0, at - 3), at), ...all.slice(at + change.before.length, at + change.before.length + 3)];
      // Does the paragraph, apart from this mistake, already contain the corrected words?
      const rest = at < 0 ? all : [...all.slice(0, at), '\u0000', ...all.slice(at + change.before.length)];
      const others = runsOf(rest, change.after);
      // Context words that only surround this mistake, not the places the corrected words already appear.
      const elsewhere = new Set(others.flatMap((o) => rest.slice(Math.max(0, o - 5), o + change.after.length + 5)));
      const context = new Set(near.filter((w) => !change.after.includes(w) && w.length > 1 && !elsewhere.has(w)));
      const needsContext = others.length > 0;
      // With nothing to tell them apart, the corrected words must be heard once more than the paragraph already has them.
      this.entries.push({ item, change, needsContext, context, rank: rank + (needsContext && !context.size ? others.length : 0), key });
      this.state[item.id] = 'pending';
    }
  }

  get doneCount() {
    return Object.values(this.state).filter((s) => s === 'done').length;
  }
  get allDone() {
    return this.entries.length > 0 && this.entries.every((e) => this.state[e.item.id] === 'done');
  }

  /** Adds a transcribed piece. Returns the ids that just turned done. */
  feed(chunk: Chunk): string[] {
    const segs = chunk.segments.length ? chunk.segments : [{ start: 0, end: chunk.t1 - chunk.t0, text: chunk.text, confidence: null }];
    const sw = segmentWords(segs);
    const words = sw.words;
    const timeOf = (i: number): number => {
      const w = chunk.words?.length ? wordTime(chunk.words, words, i) : null;
      if (w != null) return chunk.t0 + w;
      // Within a segment, assume an even pace: only used to tell two separate sayings apart.
      const seg = segs[sw.seg[i]];
      const inSeg = sw.seg.filter((s, j) => s === sw.seg[i] && j < i).length;
      const count = sw.seg.filter((s) => s === sw.seg[i]).length || 1;
      return chunk.t0 + seg.start + ((seg.end - seg.start) * inSeg) / count;
    };
    const newly: string[] = [];
    const freshTimes: Record<string, number[]> = {};
    for (const e of this.entries) {
      const id = e.item.id;
      if (this.state[id] === 'done') continue;
      const cleaned = withoutRuns(words, e.change.before);
      const hits = runsOf(cleaned, e.change.after).filter((at) => !e.needsContext || hasContext(words, at, e.change.after.length, e.context));
      let clear = false;
      let unsure = false;
      for (const at of hits) {
        const conf = confidenceAt(segs, at, e.change.after.length);
        if (conf != null && conf < MIN_CONFIDENCE) {
          unsure = true;
          continue;
        }
        clear = true;
        const t = timeOf(at);
        const list = (this.times[e.key] = this.times[e.key] || []);
        // The same saying heard again in an overlapping piece is one saying.
        if (!list.some((x) => Math.abs(x - t) < 2.5)) {
          list.push(t);
          (freshTimes[e.key] = freshTimes[e.key] || []).push(t);
        }
      }
      if (clear && (this.times[e.key]?.length || 0) >= e.rank) {
        this.state[id] = 'done';
        newly.push(id);
      } else if (clear) {
        // Heard clearly, but an earlier phrase with the same words needs this saying first.
      } else if (unsure) {
        this.state[id] = 'unsure';
      } else if (runsOf(words, e.change.before).some((at) => !e.needsContext || hasContext(words, at, e.change.before.length, e.context))) {
        this.state[id] = 'old';
      }
    }
    this.follow(words);
    return newly;
  }

  /** Moves the current sentence to the one that best matches the last words heard. */
  private follow(words: string[]) {
    const tail = words.slice(-8);
    if (tail.length < 3) return;
    let best = -1;
    let bestScore = 0;
    this.sentences.forEach((s, i) => {
      const set = new Set(s.words);
      let score = tail.filter((w) => set.has(w)).length;
      for (let j = 0; j + 1 < tail.length; j++) if (hasRun(s.words, [tail[j], tail[j + 1]])) score += 1;
      if (i >= this.current) score += 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0 && bestScore >= 3.5) this.current = best;
  }

  verified() {
    return this.entries.filter((e) => this.state[e.item.id] === 'done').map((e) => e.item.id);
  }
  unsure() {
    return this.entries.filter((e) => this.state[e.item.id] === 'unsure').map((e) => e.item.id);
  }
}

function hasContext(words: string[], at: number, len: number, context: Set<string>): boolean {
  if (!context.size) return true;
  for (let i = Math.max(0, at - 5); i < Math.min(words.length, at + len + 5); i++) if (i < at || i >= at + len) if (context.has(words[i])) return true;
  return false;
}

/** Start time of the i-th normalized word, from the timed words, when they line up. */
function wordTime(timed: TimedWord[], norm: string[], i: number): number | null {
  const flat: number[] = [];
  const fw: string[] = [];
  for (const tw of timed) for (const w of normWords(tw.word)) {
    fw.push(w);
    flat.push(tw.start);
  }
  if (fw.length !== norm.length || fw[i] !== norm[i]) return null;
  return flat[i];
}

/* ------------------------------------------------------------------ */
/* Joining live pieces                                                  */
/* ------------------------------------------------------------------ */

/**
 * Joins transcribed pieces that overlap in time into one text, dropping the words heard twice.
 * Only used when the full recording is too large to send in one piece.
 */
export function stitch(chunks: Chunk[]): string {
  let out: string[] = [];
  let outNorm: string[] = [];
  for (const c of [...chunks].sort((a, b) => a.t0 - b.t0)) {
    const raw = c.text.split(/\s+/).filter(Boolean);
    const norm = raw.map((w) => normWords(w).join(' '));
    if (!out.length) {
      out = raw;
      outNorm = norm;
      continue;
    }
    // The longest run at the start of this piece that matches the end of what we have.
    let cut = 0;
    for (let k = Math.min(norm.length, 25); k >= 2; k--) {
      const head = norm.slice(0, k).join(' ');
      for (let back = Math.max(0, outNorm.length - 40); back + k <= outNorm.length; back++) {
        if (outNorm.slice(back, back + k).join(' ') === head) {
          out = out.slice(0, back);
          outNorm = outNorm.slice(0, back);
          cut = -1;
          break;
        }
      }
      if (cut < 0) break;
    }
    out = out.concat(raw);
    outNorm = outNorm.concat(norm);
  }
  return out.join(' ');
}
