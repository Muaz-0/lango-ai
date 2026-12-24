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

/** A phrase shorter than this is played with the word before and after it. */
const SHORT_PHRASE_SEC = 1.2;
/** A neighbouring word further away than this belongs to another breath, so it is left out. */
const SAME_BREATH_SEC = 0.6;
/**
 * Speech-to-text gives the pause after a word to that word, so a word "longer" than this ends in
 * a pause: what comes after it is another breath, and only its first part is sound.
 */
const PAUSE_WORD_SEC = 0.8;
/**
 * Margins around the words, in seconds. Word times from speech-to-text run into each other (one
 * word ends where the next begins) and are right to about a twentieth of a second, so the margins
 * are just enough not to clip the first and last sound, and too short to play half of a neighbour.
 * The player fades the sound in and out over these margins (see clips.ts).
 */
export const LEAD_SEC = 0.04;
export const TAIL_SEC = 0.05;
const ms = (x: number) => Math.round(x * 1000) / 1000;
const long = (w: Word) => w.e - w.s > PAUSE_WORD_SEC;

/**
 * The part of a recording to play so a quoted phrase is heard whole, on word boundaries: from its
 * first word to its last. A very short phrase (a word or two) also takes in the whole word before
 * and the whole word after when they were said in the same breath, so it is heard in context.
 * Null when the phrase cannot be found reliably. A phrase said twice plays where it was first said.
 */
export function listenSpan(words: Word[], quote: string): { start: number; end: number } | null {
  const hit = findSpan(words, quote);
  if (!hit) return null;
  let first = hit.index;
  let last = hit.index;
  while (last + 1 < words.length && words[last].e < hit.end) last++;
  if (hit.end - hit.start < SHORT_PHRASE_SEC) {
    // Not across a pause: a word that ends in one closes its sentence.
    if (first > 0 && !long(words[first - 1]) && words[first].s - words[first - 1].e <= SAME_BREATH_SEC) first--;
    if (last + 1 < words.length && !long(words[last]) && words[last + 1].s - words[last].e <= SAME_BREATH_SEC) last++;
  }
  const start = Math.max(0, words[first].s - LEAD_SEC);
  // Do not play the silence that follows the last word.
  const end = Math.min(words[last].e, words[last].s + PAUSE_WORD_SEC) + TAIL_SEC;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return { start: ms(start), end: ms(end) };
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

/** One heard word, and whether it is one of the sentence's words said in order. */
export type HeardWord = { text: string; ok: boolean };

/**
 * What was heard, word by word, against the sentence that was asked for. A word is marked right when it
 * is one of that sentence's words said in order; an extra or different word is not. `right` of `total`
 * counts the asked sentence's words that were heard. This compares written words from a transcript: it
 * says nothing about how a word was pronounced. Hesitations are never marked wrong.
 */
export function heardMarks(fix: string, heard: string): { words: HeardWord[]; right: number; total: number } {
  const want = normWords(fix);
  const tokens = String(heard || '').split(/\s+/).filter(Boolean);
  const got = tokens.map((t) => normWords(t).join(' '));
  const n = want.length;
  const m = got.length;
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = sameWord(want[i - 1], got[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  const hit = new Array<boolean>(m).fill(false);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (sameWord(want[i - 1], got[j - 1]) && dp[i][j] === dp[i - 1][j - 1] + 1) { hit[j - 1] = true; i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
    else j--;
  }
  return { words: tokens.map((text, k) => ({ text, ok: hit[k] || !got[k] || isFiller(got[k]) })), right: dp[n][m], total: n };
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

/**
 * Follows the learner through the paragraph. `transcript` is everything recognized so far in this
 * take (partial results included). Words are matched in order with a small look-ahead, so a
 * skipped or misheard word does not lose the place. A fix turns green only when all its words were
 * said in one piece, and on a partial result only after it is seen twice (partials get revised).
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
  plan.items.forEach((it, idx) => {
    if (green[idx] || it.from < 0) return;
    let whole = true;
    for (let k = it.from; k < it.to; k++) {
      if (!heard[k]) { whole = false; break; }
      // Said in one piece: each word right after the previous one.
      if (k > it.from && at[k] !== at[k - 1] + 1) { whole = false; break; }
    }
    if (!whole) return;
    if (final || prev.pending[idx]) green[idx] = true;
    else pending[idx] = true;
  });
  // Keep earlier words marked as heard: a revised partial result should not jump the place back.
  const keep = heard.map((h, i) => h || (prev.heard[i] && i < prev.cursor));
  return { cursor: Math.max(p, prev.cursor), heard: keep, green, pending };
}

/** Joins the words of a plan back into the paragraph text. */
export const planText = (plan: Plan) => plan.words.map((w) => w.text).join(' ');

/* ------------------------------------------------------------------ */
/* Where each mistake sits in what was said, so the transcript can be coloured by kind and tapped. */
/* A quote that cannot be found in the text is left unmarked: nothing is highlighted by guesswork. */
/* ------------------------------------------------------------------ */

export type MarkKind = 'grammar' | 'vocabulary' | 'filler';
/** A piece of the transcript. `ref` is the item it belongs to: the index in the list of its kind, or the number of the filler. */
export type Run = { text: string; kind: MarkKind | null; ref: number; start: number };

/** The words of a text with where each one starts and ends, in the shape the matcher reads. */
export function textWords(text: string): { w: string; s: number; e: number }[] {
  const out: { w: string; s: number; e: number }[] = [];
  const re = /[\p{L}\p{M}\p{N}'\u2019]+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ w: m[0], s: m.index, e: m.index + m[0].length });
  return out;
}

/**
 * The transcript as coloured pieces. Grammar wins over word choice where the two overlap, and a filler
 * keeps its own colour inside either. `fillers` is the text split by the filler counter.
 */
export function markRuns(text: string, grammar: { quote: string }[], vocabulary: { quote: string }[], fillers: { text: string; filler: boolean }[]): Run[] {
  const words = textWords(text);
  const kinds: (MarkKind | null)[] = new Array(text.length).fill(null);
  const refs: number[] = new Array(text.length).fill(-1);
  const paint = (from: number, to: number, kind: MarkKind, ref: number) => {
    for (let i = from; i < to && i < text.length; i++) { kinds[i] = kind; refs[i] = ref; }
  };
  const quotes = (list: { quote: string }[], kind: MarkKind) => {
    const after = new Map<string, number>();
    list.forEach((item, ref) => {
      const quote = String(item.quote || '').trim();
      if (!quote) return;
      // The same words quoted twice were said twice: the second one marks the second place.
      const hit = findSpan(words, quote, after.get(quote) ?? 0) ?? findSpan(words, quote);
      if (!hit) return;
      after.set(quote, hit.index + 1);
      paint(hit.start, hit.end, kind, ref);
    });
  };
  quotes(vocabulary, 'vocabulary');
  quotes(grammar, 'grammar');
  let pos = 0;
  let n = 0;
  for (const piece of fillers) {
    if (piece.filler) paint(pos, pos + piece.text.length, 'filler', n++);
    pos += piece.text.length;
  }

  const out: Run[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1];
    if (last && last.kind === kinds[i] && last.ref === refs[i]) last.text += text[i];
    else out.push({ text: text[i], kind: kinds[i], ref: refs[i], start: i });
  }
  return out;
}

/** The filler at this place with a few words around it: enough to find the same moment in the recording. */
export function around(text: string, start: number, length: number, by = 2): string {
  const words = textWords(text);
  const first = words.findIndex((w) => w.e > start);
  if (first < 0) return '';
  let last = first;
  while (last + 1 < words.length && words[last + 1].s < start + length) last++;
  return words.slice(Math.max(0, first - by), last + by + 1).map((w) => w.w).join(' ');
}

/** The first `limit` characters of the pieces, cut at a space so no word is halved. */
export function shorten(runs: Run[], limit: number): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    if (run.start >= limit) break;
    if (run.start + run.text.length <= limit) { out.push(run); continue; }
    const room = limit - run.start;
    const space = run.text.lastIndexOf(' ', room);
    const cut = run.text.slice(0, space >= 0 ? space : room);
    if (cut) out.push({ ...run, text: cut });
    break;
  }
  return out;
}
