// Word level helpers shared by the correction journey: finding where a mistake was said in the
// recording, checking that a correction was really spoken, and following a paragraph live.
// Pure functions with no app imports, so they run in the unit tests too.

/** One spoken word with its time in the recording, in seconds. */
export type Word = { w: string; s: number; e: number };

/** Words to compare: no punctuation, case, Arabic vowel marks or curly quotes. */
export function normWords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u2019\u2018`]/g, "'")
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Hesitations never count for or against a correction. */
const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'hmm', 'mm', 'euh', 'eh', 'ehh', 'äh', 'ähm']);
const isFiller = (w: string) => FILLERS.has(w);

/** Small spelling slips in long words ("recieve") still match; short words must be exact. */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  // One edit apart.
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * Where a quoted phrase was said in the recording. Looks for the run of spoken words that best
 * matches the quote and returns its start and end, or null when it cannot be found reliably.
 */
export function findSpan(words: Word[], quote: string, from = 0): { start: number; end: number; index: number } | null {
  const want = normWords(quote);
  const said = words.map((x) => normWords(x.w)[0] || '');
  if (!want.length || !said.length) return null;
  let best: { i: number; len: number; hits: number } | null = null;
  // Allow the spoken run to be one word longer or shorter than the quote (a filler, a dropped word).
  for (const len of [want.length, want.length + 1, want.length - 1]) {
    if (len < 1) continue;
    for (let i = from; i + len <= said.length; i++) {
      const hits = lcs(want, said.slice(i, i + len));
      if (!best || hits > best.hits || (hits === best.hits && len === want.length && best.len !== want.length)) best = { i, len, hits };
    }
  }
  if (!best || best.hits < Math.max(1, Math.ceil(want.length * 0.7))) return null;
  const first = words[best.i];
  const last = words[best.i + best.len - 1];
  return { start: first.s, end: last.e, index: best.i };
}

/** Longest common subsequence length, with fuzzy word equality. */
export function lcs(a: string[], b: string[]): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = sameWord(a[i - 1], b[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

/** Share of the target words said in order (0 to 1). Extra words around them do not hurt. */
export function orderedShare(target: string, heard: string): number {
  const want = normWords(target);
  if (!want.length) return 0;
  return lcs(want, normWords(heard).filter((w) => !isFiller(w))) / want.length;
}

/**
 * Whether `heard` contains the whole corrected phrase, word for word and in one piece (hesitations
 * allowed), so a learner who repeats the old mistake never passes. Words that only the fix has
 * (the actual correction) must be there exactly.
 */
export function saidFix(fix: string, heard: string): boolean {
  const want = normWords(fix);
  const got = normWords(heard).filter((w) => !isFiller(w));
  if (!want.length || !got.length) return false;
  for (let i = 0; i + want.length <= got.length; i++) {
    let ok = true;
    for (let k = 0; k < want.length; k++) {
      if (!sameWord(want[k], got[i + k])) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

/** Result of checking one recorded attempt at a correction. */
export type FixCheck = { passed: boolean; score: number; repeatedMistake: boolean };

export function checkFix(quote: string, fix: string, heard: string): FixCheck {
  const score = orderedShare(fix, heard);
  const passed = saidFix(fix, heard);
  // They said the old version again (and it differs from the fix).
  const repeatedMistake = !passed && normWords(quote).join(' ') !== normWords(fix).join(' ') && saidFix(quote, heard);
  return { passed, score, repeatedMistake };
}

/* ---------- Live paragraph tracking ---------- */

/** One word of the paragraph to read, and which correction (if any) it belongs to. */
export type PlanWord = { text: string; norm: string; item: number | null };
export type Plan = { words: PlanWord[]; items: { quote: string; fix: string; from: number; to: number }[] };

/**
 * The paragraph the learner reads back: the original transcript with every mistake swapped for
 * its fix. Each fix keeps its word range, so it can turn green when it is said.
 */
export function buildPlan(original: string, fixes: { quote: string; fix: string }[]): Plan {
  const raw = String(original || '').split(/\s+/).filter(Boolean);
  const norms = raw.map((w) => normWords(w).join(''));
  const marks: { at: number; len: number; idx: number }[] = [];
  fixes.forEach((f, idx) => {
    const q = normWords(f.quote);
    if (!q.length) return;
    // First place the quote appears that is not already taken by another fix.
    outer: for (let i = 0; i + q.length <= norms.length; i++) {
      for (let k = 0; k < q.length; k++) if (norms[i + k] !== q[k]) continue outer;
      if (marks.some((m) => i < m.at + m.len && m.at < i + q.length)) continue;
      marks.push({ at: i, len: q.length, idx });
      return;
    }
  });
  marks.sort((a, b) => a.at - b.at);
  const words: PlanWord[] = [];
  const items: Plan['items'] = fixes.map((f) => ({ quote: f.quote, fix: f.fix, from: -1, to: -1 }));
  let i = 0;
  for (const m of marks) {
    for (; i < m.at; i++) words.push({ text: raw[i], norm: norms[i], item: null });
    // Keep the punctuation that followed the original words.
    const tail = raw[m.at + m.len - 1].match(/[.,!?;:\u060C\u061F]+$/)?.[0] || '';
    const fixWords = String(fixes[m.idx].fix).split(/\s+/).filter(Boolean);
    items[m.idx].from = words.length;
    fixWords.forEach((w, k) => words.push({ text: k === fixWords.length - 1 && tail && !/[.,!?;:]$/.test(w) ? w + tail : w, norm: normWords(w).join(''), item: m.idx }));
    items[m.idx].to = words.length;
    i = m.at + m.len;
  }
  for (; i < raw.length; i++) words.push({ text: raw[i], norm: norms[i], item: null });
  return { words: words.filter((w) => w.norm || w.item !== null), items };
}

export type LiveState = {
  /** Index of the next paragraph word the learner is expected to say. */
  cursor: number;
  /** Paragraph words heard so far. */
  heard: boolean[];
  /** Fixes confirmed by speech. Once green, always green. */
  green: boolean[];
  /** Fixes seen in a partial result once, waiting for a second look before turning green. */
  pending: boolean[];
};

export function initialLive(plan: Plan): LiveState {
  return { cursor: 0, heard: plan.words.map(() => false), green: plan.items.map(() => false), pending: plan.items.map(() => false) };
}

/** Spoken words allowed between two words of a fix before it stops counting as one piece. */
const GAP = 2;

/** Every place the whole corrected phrase was said, word for word, as runs of spoken-word positions. */
function fixRuns(fix: string, said: string[]): number[][] {
  const want = normWords(fix);
  const runs: number[][] = [];
  if (!want.length) return runs;
  for (let i = 0; i + want.length <= said.length; i++) {
    let ok = true;
    for (let k = 0; k < want.length; k++) if (!sameWord(want[k], said[i + k])) { ok = false; break; }
    if (ok) runs.push(Array.from({ length: want.length }, (_, k) => i + k));
  }
  return runs;
}

/**
 * Follows the learner through the paragraph. `transcript` is everything recognized so far in this
 * take (partial results included). Words are matched in order with a small look-ahead, so a
 * skipped or misheard word does not lose the place.
 *
 * A fix turns green when its words were said in order while reading, or when the whole corrected
 * phrase appears anywhere in the take. The second rule matters: recognizers drop and add words, and
 * a learner who reads on and then goes back to say it properly has still said it right. Every word
 * of the fix must still be heard, so repeating the original mistake never passes.
 * On a partial result a fix waits to be seen twice, because partials get revised.
 */
export function trackLive(plan: Plan, transcript: string, prev: LiveState, final: boolean): LiveState {
  const said = normWords(transcript).filter((w) => !isFiller(w));
  const heard = plan.words.map(() => false);
  const LOOK = 6;
  let p = 0;
  // Where in the spoken words each paragraph word was matched.
  const at: number[] = plan.words.map(() => -1);
  for (let s = 0; s < said.length && p < plan.words.length; s++) {
    let hit = -1;
    for (let k = 0; k < LOOK && p + k < plan.words.length; k++) {
      if (sameWord(plan.words[p + k].norm, said[s])) { hit = p + k; break; }
    }
    if (hit >= 0) {
      heard[hit] = true;
      at[hit] = s;
      p = hit + 1;
    }
  }
  const green = [...prev.green];
  const pending = plan.items.map(() => false);
  // Which paragraph word each spoken word was taken for, so a word already read as part of the
  // paragraph is not borrowed to complete a fix somewhere else.
  const claimed: number[] = said.map(() => -1);
  at.forEach((s, w) => { if (s >= 0) claimed[s] = w; });
  plan.items.forEach((it, idx) => {
    if (green[idx] || it.from < 0) return;
    let whole = true;
    for (let k = it.from; k < it.to; k++) {
      if (!heard[k] || (k > it.from && at[k] <= at[k - 1])) { whole = false; break; }
    }
    // One or two stray words in the middle are the recognizer's, not the learner's.
    if (whole && at[it.to - 1] - at[it.from] > it.to - it.from - 1 + GAP) whole = false;
    // Said properly somewhere else in the take: only words that were not read as another part of
    // the paragraph count, so a phrase the paragraph repeats elsewhere cannot pass a fix.
    const elsewhere = () => fixRuns(it.fix, said)
      .some((run) => run.every((s) => claimed[s] < 0 || (claimed[s] >= it.from && claimed[s] < it.to)));
    if (!whole && !elsewhere()) return;
    if (final || prev.pending[idx]) green[idx] = true;
    else pending[idx] = true;
  });
  // Keep earlier words marked as heard: a revised partial result should not jump the place back.
  const keep = heard.map((h, i) => h || (prev.heard[i] && i < prev.cursor));
  return { cursor: Math.max(p, prev.cursor), heard: keep, green, pending };
}

/** Joins the words of a plan back into the paragraph text. */
export const planText = (plan: Plan) => plan.words.map((w) => w.text).join(' ');
