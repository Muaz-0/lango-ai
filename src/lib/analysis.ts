import type { Analysis, FillerCount, GrammarItem, Segment, VocabItem } from './types';
import type { ContextKey } from './theme';
import { langInText, tr } from './i18n';
import { targetName, type Target } from './target';
import { isCategory } from './skills';
import { honestStrengths } from './strengths';

// Everything shown in the app goes through clean(): no long dashes, tidy spaces.
export function clean(text: unknown): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\s*[\u2014\u2015]\s*/g, ', ')
    .replace(/[\u2010-\u2013\u2212]/g, '-')
    .replace(/\s*[\u2192\u21D2]\s*/g, ' to ')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// Arabic letters and digits (vowel marks included), without Arabic punctuation such as ، and ؟.
const AR_CHARS = '\u0621-\u065F\u0660-\u0669\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F';
// Latin letters with accents (é, à, ç, ñ...), leaving out the × and ÷ signs.
const LATIN_X = '\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F';
const WORD_RE = new RegExp(`[A-Za-z0-9'${LATIN_X}${AR_CHARS}]+`, 'g');

export function countWords(text: string): number {
  const m = text.match(WORD_RE);
  return m ? m.length : 0;
}

/* ------------------------------------------------------------------ */
/* Arabic fillers: يعني, hesitation sounds, and English um/uh slipping in. */
/* ------------------------------------------------------------------ */

const stripMarks = (w: string) => w.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
// Drawn out sounds: اممم, ممم, آآ, ااا, إمم, أمم, هممم. A single اه or آه is skipped: it often means "yes".
const AR_HESITATION = /^(?:[اأإ]?م{2,}|[اأإآ]م+|آ{2,}|ا{2,}|آا+|ه+م{2,}|ا+ه{2,})$/;
const YANI_NOT_FILLER_BEFORE = new Set(['ماذا', 'ما', 'شو', 'ايش', 'إيش', 'وش', 'ايه', 'إيه', 'شنو', 'اش']);

function arTokens(text: string) {
  const out: { w: string; commaAfter: boolean; sentenceStart: boolean }[] = [];
  const re = new RegExp(`([A-Za-z'${AR_CHARS}]+)([^A-Za-z'${AR_CHARS}]*)`, 'g');
  let m: RegExpExecArray | null;
  let nextStart = true;
  while ((m = re.exec(text))) {
    const trail = m[2] || '';
    out.push({ w: stripMarks(m[1]).toLowerCase(), commaAfter: /[,،]/.test(trail), sentenceStart: nextStart });
    nextStart = /[.!?؟]/.test(trail);
  }
  return out;
}

/** True for a single word that is an Arabic filler or hesitation sound. */
export function isArabicFiller(word: string, prev?: string) {
  const w = stripMarks(word);
  if (AR_HESITATION.test(w)) return true;
  if (w === 'يعني' || w === 'يعنى') return !(prev && YANI_NOT_FILLER_BEFORE.has(stripMarks(prev)));
  return false;
}

/** Splits Arabic text into pieces, marking the fillers, for highlighting in a transcript. */
export function arabicFillerSpans(text: string): { text: string; filler: boolean }[] {
  const out: { text: string; filler: boolean }[] = [];
  const re = new RegExp(`([A-Za-z'${AR_CHARS}]+)|([^A-Za-z'${AR_CHARS}]+)`, 'g');
  let m: RegExpExecArray | null;
  let prev = '';
  while ((m = re.exec(text))) {
    if (m[1]) {
      const latin = ALWAYS.get(m[1].toLowerCase());
      out.push({ text: m[1], filler: latin === 'um' || latin === 'uh' || latin === 'hmm' || isArabicFiller(m[1], prev) });
      prev = m[1];
    } else out.push({ text: m[2], filler: false });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* French fillers: euh, ben, genre, tu vois, du coup, en fait...      */
/* ------------------------------------------------------------------ */

const FR_ALWAYS = new Map<string, string>([
  ['euh', 'euh'], ['euhh', 'euh'], ['euhhh', 'euh'], ['heu', 'euh'], ['heuu', 'euh'],
  ['hum', 'hum'], ['humm', 'hum'], ['hmm', 'hum'], ['hmmm', 'hum'], ['mmh', 'hum'],
  ['bah', 'bah'], ['beh', 'bah'], ['ben', 'ben'],
  ['um', 'um'], ['uh', 'uh'],
]);
const ES_ALWAYS = new Map<string, string>([
  ['eh', 'eh'], ['ehh', 'eh'], ['ehhh', 'eh'], ['em', 'em'], ['emm', 'em'], ['emmm', 'em'],
  ['mm', 'mmm'], ['mmm', 'mmm'], ['mmmm', 'mmm'], ['um', 'um'], ['uh', 'uh'],
]);
const DE_ALWAYS = new Map<string, string>([
  ['äh', 'äh'], ['ähh', 'äh'], ['ähhh', 'äh'], ['öh', 'äh'],
  ['ähm', 'ähm'], ['ähmm', 'ähm'], ['öhm', 'ähm'], ['ehm', 'ähm'], ['hm', 'hm'], ['hmm', 'hm'], ['hmmm', 'hm'],
  ['um', 'um'], ['uh', 'uh'], ['sozusagen', 'sozusagen'], ['quasi', 'quasi'], ['naja', 'na ja'],
]);
const HESITATION = new Set(['euh', 'hum', 'um', 'uh', 'eh', 'em', 'mmm', 'äh', 'ähm', 'hm']);
const ALWAYS_FOR: Partial<Record<Target, Map<string, string>>> = { fr: FR_ALWAYS, es: ES_ALWAYS, de: DE_ALWAYS };
const isLatinTarget = (target: Target) => target === 'fr' || target === 'es' || target === 'de';

type LatinToken = { w: string; commaAfter: boolean; sentenceStart: boolean; questionAfter?: boolean };

/** Marks which Spanish words are fillers. Returns the filler name per word, or '' for normal words. */
function spanishFillerMarks(t: LatinToken[]) {
  const marks: string[] = t.map(() => '');
  for (let i = 0; i < t.length; i++) {
    const cur = t[i];
    const prev = t[i - 1];
    const next = t[i + 1];
    const always = ES_ALWAYS.get(cur.w);
    if (always) { marks[i] = always; continue; }
    const clauseEnd = cur.commaAfter || !next || next.sentenceStart;
    const commaBefore = !!prev?.commaAfter;
    if (cur.w === 'sea' && prev?.w === 'o') { marks[i - 1] = marks[i] = 'o sea'; continue; }
    if (cur.w === 'plan' && prev?.w === 'en' && (cur.commaAfter || prev.sentenceStart || t[i - 2]?.commaAfter)) { marks[i - 1] = marks[i] = 'en plan'; continue; }
    if (cur.w === 'este' && cur.commaAfter && (commaBefore || cur.sentenceStart)) { marks[i] = 'este'; continue; }
    if (cur.w === 'tipo' && (cur.commaAfter || commaBefore || cur.sentenceStart)) { marks[i] = 'tipo'; continue; }
    if (cur.w === 'digamos' && (cur.commaAfter || commaBefore)) { marks[i] = 'digamos'; continue; }
    if ((cur.w === 'pues' || cur.w === 'bueno' || cur.w === 'vale') && cur.commaAfter && (cur.sentenceStart || commaBefore)) { marks[i] = cur.w; continue; }
    if (cur.w === 'sabes' && commaBefore && (clauseEnd || cur.questionAfter)) { marks[i] = '¿sabes?'; continue; }
    if (cur.w === 'no' && commaBefore && cur.questionAfter && clauseEnd) { marks[i] = '¿no?'; continue; }
  }
  return marks;
}

const DE_ASK = new Set(['wo', 'was', 'wie', 'wann', 'warum', 'wer', 'wen', 'wem', 'wessen', 'woher', 'wohin', 'welche', 'welcher', 'welches', 'welchen', 'ob', 'dass', 'wieso', 'weshalb', 'womit', 'worüber']);

/** Marks which German words are fillers. Returns the filler name per word, or '' for normal words. */
function germanFillerMarks(t: LatinToken[]) {
  const marks: string[] = t.map(() => '');
  for (let i = 0; i < t.length; i++) {
    const cur = t[i];
    const prev = t[i - 1];
    const next = t[i + 1];
    const always = DE_ALWAYS.get(cur.w);
    if (always) { marks[i] = always; continue; }
    const clauseEnd = cur.commaAfter || !next || next.sentenceStart;
    const commaBefore = !!prev?.commaAfter;
    // "Halt!" at the start of a sentence is the word stop; anywhere else it is the filler.
    if (cur.w === 'halt' && !cur.sentenceStart) { marks[i] = 'halt'; continue; }
    if (cur.w === 'also' && cur.commaAfter && (cur.sentenceStart || commaBefore)) { marks[i] = 'also'; continue; }
    if (cur.w === 'ja' && prev?.w === 'na' && !marks[i - 1]) { marks[i - 1] = marks[i] = 'na ja'; continue; }
    // "Weißt du, wo..." is a real question; "..., weißt du?" and "Weißt du, ich..." are fillers.
    if (cur.w === 'du' && prev?.w === 'weißt' && (cur.questionAfter || clauseEnd) && (t[i - 2]?.commaAfter || (prev.sentenceStart && cur.commaAfter && !DE_ASK.has(next?.w || '')))) {
      marks[i - 1] = marks[i] = 'weißt du';
      continue;
    }
    if (cur.w === 'weißte' && (cur.questionAfter || clauseEnd)) { marks[i] = 'weißt du'; continue; }
    if ((cur.w === 'ne' || cur.w === 'nä' || cur.w === 'gell') && commaBefore && cur.questionAfter) { marks[i] = 'ne?'; continue; }
  }
  return marks;
}

/** Marks which French words are fillers. Returns the filler name per word, or '' for normal words. */
function frenchFillerMarks(t: LatinToken[]) {
  const marks: string[] = t.map(() => '');
  for (let i = 0; i < t.length; i++) {
    const cur = t[i];
    const prev = t[i - 1];
    const next = t[i + 1];
    const always = FR_ALWAYS.get(cur.w);
    if (always) { marks[i] = always; continue; }
    const clauseEnd = cur.commaAfter || !next || next.sentenceStart;
    if (cur.w === 'genre' && (cur.commaAfter || prev?.commaAfter || cur.sentenceStart)) { marks[i] = 'genre'; continue; }
    if ((cur.w === 'vois' || cur.w === 'sais') && prev?.w === 'tu' && (clauseEnd || t[i - 2]?.commaAfter)) {
      marks[i - 1] = marks[i] = `tu ${cur.w}`;
      continue;
    }
    if (cur.w === 'coup' && prev?.w === 'du' && (cur.commaAfter || (prev.sentenceStart && next?.w !== 'de' && next?.w !== "d'" && !next?.w.startsWith("d'")))) { marks[i - 1] = marks[i] = 'du coup'; continue; }
    if (cur.w === 'fait' && prev?.w === 'en' && cur.commaAfter) { marks[i - 1] = marks[i] = 'en fait'; continue; }
    if ((cur.w === 'bon' || cur.w === 'alors' || cur.w === 'bref') && cur.sentenceStart && cur.commaAfter) { marks[i] = cur.w; continue; }
    if (cur.w === 'quoi' && prev?.commaAfter && clauseEnd) { marks[i] = 'quoi'; continue; }
  }
  return marks;
}

function latinTokens(text: string) {
  const out: (LatinToken & { raw: string; start: number; end: number })[] = [];
  const re = new RegExp(`([A-Za-z'${LATIN_X}]+)([^A-Za-z'${LATIN_X}]*)`, 'g');
  let m: RegExpExecArray | null;
  let nextStart = true;
  while ((m = re.exec(text))) {
    const trail = m[2] || '';
    out.push({ w: m[1].toLowerCase().replace(/^'+|'+$/g, ''), raw: m[1], commaAfter: /,/.test(trail), questionAfter: /\?/.test(trail), sentenceStart: nextStart, start: m.index, end: m.index + m[1].length });
    nextStart = /[.!?]/.test(trail);
  }
  return out;
}

const latinMarks = (t: LatinToken[], target: Target) => (target === 'es' ? spanishFillerMarks(t) : target === 'de' ? germanFillerMarks(t) : frenchFillerMarks(t));

function countFillersLatin(text: string, target: Target) {
  const t = latinTokens(text);
  const marks = latinMarks(t, target);
  const counts = new Map<string, number>();
  let repeats = 0;
  for (let i = 0; i < t.length; i++) {
    const k = marks[i];
    // Two-word fillers are marked on both words; count them once.
    if (k && !(i > 0 && marks[i - 1] === k && k.includes(' '))) counts.set(k, (counts.get(k) || 0) + 1);
    if (!k && i > 0 && t[i - 1].w === t[i].w && t[i].w.length < 6 && !['très', 'non', 'oui', 'si', 'ha', 'nous', 'vous', 'muy', 'no', 'sí', 'ja', 'que', 'sehr', 'nein', 'die', 'das'].includes(t[i].w)) repeats++;
  }
  const fillers = [...counts.entries()].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count);
  return { fillers, total: fillers.reduce((s, f) => s + f.count, 0), repeats };
}

/** Hesitation sounds only (um, euh, اممم), so they are not counted as words. */
export function hesitationCount(text: string, target: Target = 'en'): number {
  if (target === 'ar') return arTokens(text).filter((x, i, all) => x.w !== 'يعني' && x.w !== 'يعنى' && isArabicFiller(x.w, all[i - 1]?.w)).length + (text.match(/\b(um+|uh+)\b/gi) || []).length;
  if (isLatinTarget(target)) return latinTokens(text).filter((x) => HESITATION.has(ALWAYS_FOR[target]?.get(x.w) || '')).length;
  return (text.match(/\b(um+|uh+|erm|hmm+|mhm)\b/gi) || []).length;
}

/** Splits a transcript into pieces, marking the fillers, for highlighting. */
export function fillerSpans(text: string, target: Target): { text: string; filler: boolean }[] {
  if (target === 'ar') return arabicFillerSpans(text);
  if (target === 'en') {
    const out: { text: string; filler: boolean }[] = [];
    let pos = 0;
    for (const f of scanEnglish(text).at) {
      if (f.start > pos) out.push({ text: text.slice(pos, f.start), filler: false });
      out.push({ text: text.slice(Math.max(pos, f.start), f.end), filler: true });
      pos = f.end;
    }
    if (pos < text.length) out.push({ text: text.slice(pos), filler: false });
    return out;
  }
  const t = latinTokens(text);
  const marks = latinMarks(t, target);
  const out: { text: string; filler: boolean }[] = [];
  let pos = 0;
  t.forEach((tok, i) => {
    if (!marks[i]) return;
    // Join a two-word filler and the space between into one highlight.
    const joinPrev = i > 0 && marks[i - 1] === marks[i] && marks[i].includes(' ');
    if (joinPrev && out.length && out[out.length - 1].filler) {
      out[out.length - 1].text += text.slice(pos, tok.end);
    } else {
      if (tok.start > pos) out.push({ text: text.slice(pos, tok.start), filler: false });
      out.push({ text: text.slice(tok.start, tok.end), filler: true });
    }
    pos = tok.end;
  });
  if (pos < text.length) out.push({ text: text.slice(pos), filler: false });
  return out;
}

function countFillersAr(text: string) {
  const t = arTokens(text);
  const counts = new Map<string, number>();
  const add = (k: string) => counts.set(k, (counts.get(k) || 0) + 1);
  let repeats = 0;
  for (let i = 0; i < t.length; i++) {
    const cur = t[i];
    const prev = t[i - 1];
    const latin = ALWAYS.get(cur.w);
    if (latin === 'um' || latin === 'uh' || latin === 'hmm') { add(latin); continue; }
    if (isArabicFiller(cur.w, prev?.w)) { add(/^(يعني|يعنى)$/.test(cur.w) ? 'يعني' : /م/.test(cur.w) ? 'اممم' : 'آآ'); continue; }
    if (cur.w === 'طيب' && cur.sentenceStart && cur.commaAfter) { add('طيب'); continue; }
    if (prev && prev.w === cur.w && cur.w.length < 6 && !['جدا', 'كتير', 'كثير', 'شوي', 'لا', 'آه', 'اه'].includes(cur.w)) repeats++;
  }
  const fillers = [...counts.entries()].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count);
  return { fillers, total: fillers.reduce((s, f) => s + f.count, 0), repeats };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo = 0, hi = 10) => Math.max(lo, Math.min(hi, n));

/* ------------------------------------------------------------------ */
/* Filler words: counted on device so the numbers are exact and free. */
/* ------------------------------------------------------------------ */

const ALWAYS = new Map<string, string>([
  ['um', 'um'], ['umm', 'um'], ['ummm', 'um'], ['uhm', 'um'], ['erm', 'um'],
  ['uh', 'uh'], ['uhh', 'uh'], ['er', 'uh'], ['ah', 'uh'], ['ahh', 'uh'],
  ['hmm', 'hmm'], ['hmmm', 'hmm'], ['mm', 'hmm'], ['mhm', 'mhm'], ['mmhmm', 'mhm'],
  ['basically', 'basically'], ['literally', 'literally'],
]);
const LIKE_OK_BEFORE = new Set(['i', 'you', 'we', 'they', 'would', "i'd", "you'd", "we'd", "they'd", 'feel', 'feels', 'felt', 'look', 'looks', 'looked', 'sound', 'sounds', 'seem', 'seems', 'something', 'anything', 'nothing', 'not', "don't", "didn't", "doesn't", 'really', 'also', 'kinda', 'more', 'much', 'exactly', 'he', 'she', 'it', 'people', 'who', 'that', 'dislike', 'to']);
const LIKE_FILLER_BEFORE = new Set(['um', 'uh', 'so', 'and', 'but', 'was', 'were', 'is', 'are', "it's", "i'm", "he's", "she's", "they're", "we're", 'totally', 'literally']);
const KNOW_OK_AFTER = new Set(['what', 'how', 'that', 'the', 'why', 'where', 'who', 'if', 'when', 'it', 'him', 'her', 'them', 'me', 'about', 'this', 'a', 'an', 'my', 'your', 'whether', 'which']);

type Tok = { w: string; commaAfter: boolean; sentenceStart: boolean; start: number; end: number };

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  const re = /([A-Za-z']+)([^A-Za-z']*)/g;
  let m: RegExpExecArray | null;
  let nextStart = true;
  while ((m = re.exec(text))) {
    const trail = m[2] || '';
    out.push({ w: m[1].toLowerCase(), commaAfter: /[,]/.test(trail), sentenceStart: nextStart, start: m.index, end: m.index + m[1].length });
    nextStart = /[.!?]/.test(trail);
  }
  return out;
}

export function countFillers(text: string, target: Target = 'en'): { fillers: FillerCount[]; total: number; repeats: number } {
  if (target === 'ar') return countFillersAr(text);
  if (isLatinTarget(target)) return countFillersLatin(text, target);
  const { fillers, total, repeats } = scanEnglish(text);
  return { fillers, total, repeats };
}

/** Counts the English fillers and notes where each one is, so what is highlighted is exactly what is counted. */
function scanEnglish(text: string): { fillers: FillerCount[]; total: number; repeats: number; at: { start: number; end: number; word: string }[] } {
  const t = tokenize(text);
  const counts = new Map<string, number>();
  const at: { start: number; end: number; word: string }[] = [];
  let repeats = 0;

  for (let i = 0; i < t.length; i++) {
    const cur = t[i];
    const prev = t[i - 1];
    const next = t[i + 1];
    /** A filler of one word, or of two ("you know") that started on the word before. */
    const add = (word: string, two = false) => {
      counts.set(word, (counts.get(word) || 0) + 1);
      at.push({ start: two ? prev!.start : cur.start, end: cur.end, word });
    };

    const always = ALWAYS.get(cur.w);
    if (always) { add(always); continue; }

    if (cur.w === 'like') {
      const commaAround = cur.commaAfter || (prev && prev.commaAfter);
      if (prev && LIKE_OK_BEFORE.has(prev.w) && !commaAround) continue;
      if (commaAround || cur.sentenceStart || (prev && LIKE_FILLER_BEFORE.has(prev.w))) add('like');
      continue;
    }
    if (cur.w === 'know' && prev?.w === 'you') {
      const endsClause = cur.commaAfter || !next || next.sentenceStart;
      const afterComma = Boolean(t[i - 2]?.commaAfter) && (!next || !KNOW_OK_AFTER.has(next.w));
      if (endsClause || afterComma) add('you know', true);
      continue;
    }
    if (cur.w === 'mean' && prev?.w === 'i' && (cur.commaAfter || prev.sentenceStart)) { add('I mean', true); continue; }
    if (cur.w === 'yeah' && (next?.w === 'so' || prev?.w === 'so' || prev?.w === 'yeah')) { add('yeah'); continue; }
    if (cur.w === 'so' && cur.sentenceStart && (cur.commaAfter || next?.w === 'um' || next?.w === 'uh' || next?.w === 'yeah')) { add('so'); continue; }

    // Stutters such as "I I think" or "the the".
    if (prev && prev.w === cur.w && cur.w.length < 6 && !['had', 'that', 'very', 'bye', 'no', 'ha', 'yeah', 'so'].includes(cur.w)) repeats++;
  }

  const fillers = [...counts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);
  return { fillers, total: fillers.reduce((s, f) => s + f.count, 0), repeats, at };
}

/* ------------------------------------------------------------------ */
/* Offline grammar and vocabulary checks (used when the AI is offline). */
/* ------------------------------------------------------------------ */

type Rule = { re: RegExp; issue: string; fix: (m: RegExpMatchArray) => string; explanation: string };

const VOWEL_EXCEPT = /^(uni|use|usu|uti|eu|one|once|ure|uk|us\b)/i;
const SILENT_H = /^(hour|honest|honou?r|heir)/i;
const PAST_TO_BASE: Record<string, string> = { went: 'go', saw: 'see', came: 'come', did: 'do', had: 'have', made: 'make', took: 'take', gave: 'give', got: 'get', ate: 'eat', wrote: 'write', said: 'say', told: 'tell', knew: 'know', bought: 'buy', thought: 'think', found: 'find' };

const RULES: Rule[] = [
  { re: /\b(could|should|would|must|might) of\b/gi, issue: "Use 'have', not 'of'", fix: (m) => `${m[1]} have`, explanation: "It sounds like 'of' but the verb is 'have'." },
  { re: /\b(he|she|it) don't\b/gi, issue: "Use 'doesn't' with he, she, it", fix: (m) => `${m[1]} doesn't`, explanation: 'Third person singular takes does.' },
  { re: /\b(he|she|it) have (?!to\b)/gi, issue: "Use 'has' with he, she, it", fix: (m) => `${m[1]} has `, explanation: 'Third person singular takes has.' },
  { re: /\bI (is|are)\b/g, issue: "Use 'am' with I", fix: () => 'I am', explanation: "'I' always pairs with 'am'." },
  { re: /\b(we|they|you) was\b/gi, issue: "Use 'were' with we, you, they", fix: (m) => `${m[1]} were`, explanation: 'Plural subjects take were.' },
  { re: /\bmore (better|easier|faster|bigger|smaller|worse|cheaper)\b/gi, issue: 'Double comparative', fix: (m) => m[1], explanation: "The word is already comparative, drop 'more'." },
  { re: /\b(didn't|did not|doesn't|does not|don't|do not) (went|saw|came|did|had|made|took|gave|got|ate|wrote|said|told|knew|bought|thought|found)\b/gi, issue: 'Use the base verb after do or did', fix: (m) => `${m[1]} ${PAST_TO_BASE[m[2].toLowerCase()]}`, explanation: "After 'did' or 'don't', the verb stays in its base form." },
  { re: /\bsince (\d+|two|three|four|five|six|seven|eight|nine|ten|many|several) (years|months|weeks|days|hours)\b/gi, issue: "Use 'for' with a length of time", fix: (m) => `for ${m[1]} ${m[2]}`, explanation: "'Since' needs a starting point, 'for' needs a duration." },
  { re: /\bdiscuss about\b/gi, issue: "'Discuss' needs no 'about'", fix: () => 'discuss', explanation: "You discuss something, not about something." },
  { re: /\bexplain me\b/gi, issue: "Say 'explain to me'", fix: () => 'explain to me', explanation: "'Explain' needs 'to' before the person." },
  { re: /\b(informations|advices|furnitures|equipments|feedbacks|knowledges)\b/gi, issue: 'Uncountable noun', fix: (m) => m[1].toLowerCase().replace(/s$/, ''), explanation: 'This noun has no plural form.' },
  { re: /\bpeoples\b(?! of)/gi, issue: "'People' is already plural", fix: () => 'people', explanation: "Use 'people' for more than one person." },
  { re: /(^|[.!?]\s+|\s)i(\s|')/g, issue: "Capitalize 'I'", fix: (m) => `${m[1]}I${m[2]}`, explanation: "'I' is always a capital letter." },
];

function articleChecks(text: string): GrammarItem[] {
  const out: GrammarItem[] = [];
  const re = /\b(a|an) ([A-Za-z]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const art = m[1].toLowerCase();
    const word = m[2];
    const vowel = /^[aeiou]/i.test(word) && !VOWEL_EXCEPT.test(word);
    const needsAn = vowel || SILENT_H.test(word);
    if (art === 'a' && needsAn) out.push({ quote: m[0], issue: tr("Use 'an' before a vowel sound"), fix: `an ${word}`, explanation: tr("'An' goes before words that start with a vowel sound."), time: null });
    if (art === 'an' && !needsAn && /^[a-z]/i.test(word) && !/^[aeiou]/i.test(word) && word.length > 1 && !/^(mba|fbi|mri|x|hr|sms|nba|nfl|l|f|m|n|s|r)$/i.test(word)) out.push({ quote: m[0], issue: tr("Use 'a' before a consonant sound"), fix: `a ${word}`, explanation: tr("'A' goes before words that start with a consonant sound."), time: null });
  }
  return out;
}

const VOCAB: { re: RegExp; better: string; explanation: string; contexts?: ContextKey[] }[] = [
  { re: /\bvery good\b/i, better: 'great, excellent', explanation: 'One strong word sounds more natural than very + weak word.' },
  { re: /\bvery bad\b/i, better: 'terrible, awful', explanation: 'A stronger single word is more expressive.' },
  { re: /\bvery big\b/i, better: 'huge, massive', explanation: 'A stronger single word is more expressive.' },
  { re: /\bvery important\b/i, better: 'crucial, essential', explanation: 'Sounds more precise and confident.' },
  { re: /\bvery tired\b/i, better: 'exhausted', explanation: 'A stronger single word is more expressive.' },
  { re: /\bvery happy\b/i, better: 'thrilled, delighted', explanation: 'A stronger single word is more expressive.' },
  { re: /\bgonna\b/i, better: 'going to', explanation: "Fine with friends, but 'going to' sounds more polished.", contexts: ['professional', 'academic', 'presentation'] },
  { re: /\bwanna\b/i, better: 'want to', explanation: "Fine with friends, but 'want to' sounds more polished.", contexts: ['professional', 'academic', 'presentation'] },
  { re: /\b(stuff|things like that)\b/i, better: 'a specific noun', explanation: 'Naming the exact thing makes you sound clearer.', contexts: ['professional', 'academic', 'presentation'] },
  { re: /\breturn back\b/i, better: 'return', explanation: "'Return' already means go back." },
  { re: /\brepeat again\b/i, better: 'repeat', explanation: "'Repeat' already means do again." },
];

export function offlineAnalysis(text: string, context: ContextKey, source: 'voice' | 'text' | 'sample' | 'talk', target: Target = 'en'): Analysis {
  if (target !== 'en') return offlineAnalysisForeign(text, target);
  const words = Math.max(1, countWords(text));
  const { fillers, total: fillerTotal, repeats } = countFillers(text);

  const grammar: GrammarItem[] = [];
  for (const rule of RULES) {
    if (source !== 'text' && rule.issue.startsWith('Capitalize')) continue;
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text)) && grammar.length < 8) {
      grammar.push({ quote: m[0].trim(), issue: tr(rule.issue), fix: rule.fix(m).trim(), explanation: tr(rule.explanation), time: null });
      if (!rule.re.global) break;
    }
  }
  grammar.push(...articleChecks(text));

  const vocabulary: VocabItem[] = VOCAB.filter((v) => (!v.contexts || v.contexts.includes(context)) && v.re.test(text))
    .slice(0, 4)
    .map((v) => ({ quote: (text.match(v.re) || [''])[0], better: v.better, explanation: tr(v.explanation), time: null }));

  const tokens = (text.toLowerCase().match(/[a-z']+/g) || []).filter((w) => !ALWAYS.has(w));
  const ttr = tokens.length ? new Set(tokens).size / tokens.length : 0.5;
  const fillerRate = (fillerTotal + repeats) / words;

  const scores = {
    grammar: round1(clamp(10 - (grammar.length / words) * 100 * 0.9, 3)),
    fluency: round1(clamp(10 - fillerRate * 45, 2)),
    vocabulary: round1(clamp(4.5 + ttr * 6 - vocabulary.length * 0.4, 3)),
    clarity: round1(clamp(8.4 - (words < 15 ? 1 : 0))),
  };
  const overall = round1(scores.grammar * 0.3 + scores.fluency * 0.3 + scores.vocabulary * 0.2 + scores.clarity * 0.2);

  const strengths: string[] = [];
  if (scores.grammar >= 8.5) strengths.push(tr('Your sentences were grammatically solid.'));
  if (scores.fluency >= 8) strengths.push(tr('You kept a smooth flow with very few fillers.'));
  if (ttr > 0.6) strengths.push(tr('You used a nice variety of words.'));
  if (words >= 60) strengths.push(tr('You kept talking with confidence for a good stretch.'));
  if (!strengths.length) strengths.push(tr('You showed up and practiced, which is how fluency is built.'));

  const top = fillers[0];
  return {
    overall,
    level: overall >= 8.6 ? 'C1' : overall >= 7.2 ? 'B2' : overall >= 5.5 ? 'B1' : 'A2',
    scores,
    summary: clean(
      `${tr(overall >= 8 ? 'Strong session.' : overall >= 6 ? 'Good effort.' : 'A solid start.')} ` +
        (top ? tr('Your most used filler was "{word}" ({count}x), so that is the habit to work on next.', { word: top.word, count: top.count }) : tr(grammar.length ? 'Focus on the grammar fixes below and you will hear the difference fast.' : 'Keep practicing longer answers to stretch your range.')),
    ),
    fillers,
    grammar: grammar.slice(0, 6),
    vocabulary,
    pronunciation: [],
    strengths: strengths.slice(0, 3),
    nextStep: top
      ? tr('Tomorrow, talk for 60 seconds about your day and replace every "{word}" with a short silent pause.', { word: top.word })
      : tr('Tomorrow, describe your favorite place for 60 seconds without stopping.'),
    improved: '',
    engine: 'offline',
  };
}

/** Without the AI coach we cannot judge Arabic grammar, so this only reports fillers and pace. */
function offlineAnalysisForeign(text: string, target: Target): Analysis {
  const words = Math.max(1, countWords(text));
  const { fillers, total, repeats } = countFillers(text, target);
  const fluency = round1(clamp(10 - ((total + repeats) / words) * 45, 2));
  const scores = { grammar: 7, vocabulary: round1(clamp(5 + Math.min(words, 80) / 40, 3)), fluency, clarity: 7.5 };
  const overall = round1(scores.grammar * 0.3 + scores.fluency * 0.3 + scores.vocabulary * 0.2 + scores.clarity * 0.2);
  const top = fillers[0];
  return {
    overall,
    level: null,
    scores,
    summary: top
      ? tr('Your most used filler was "{word}" ({count}x), so that is the habit to work on next.', { word: top.word, count: top.count })
      : tr('Nice flow. Connect to the internet to get your grammar and vocabulary checked.'),
    fillers,
    grammar: [],
    vocabulary: [],
    pronunciation: [],
    strengths: [tr('You showed up and practiced, which is how fluency is built.')],
    nextStep: tr('Tomorrow, talk for 60 seconds about your day in {language} without stopping.', { language: langInText(targetName(target)) }),
    improved: '',
    engine: 'offline',
  };
}

/** Combine the AI result with exact on-device filler counts. */
export function mergeAnalysis(ai: any, text: string, target: Target = 'en'): Analysis {
  const words = Math.max(1, countWords(text));
  const { fillers, total, repeats } = countFillers(text, target);
  const localFluency = clamp(10 - ((total + repeats) / words) * 45, 2);
  const s = ai?.scores || {};
  const scores = {
    grammar: round1(clamp(Number(s.grammar) || 7)),
    vocabulary: round1(clamp(Number(s.vocabulary) || 7)),
    fluency: round1(clamp(((Number(s.fluency) || 7) + localFluency) / 2)),
    clarity: round1(clamp(Number(s.clarity) || 7)),
  };
  const weighted = scores.grammar * 0.3 + scores.fluency * 0.3 + scores.vocabulary * 0.2 + scores.clarity * 0.2;
  const aiOverall = Number(ai?.overall);
  const overall = round1(clamp(Number.isFinite(aiOverall) ? (weighted + aiOverall) / 2 : weighted));

  const list = (v: any) => (Array.isArray(v) ? v : []);
  return {
    overall,
    level: typeof ai?.level === 'string' ? ai.level : null,
    scores,
    summary: clean(ai?.summary) || tr('Here is your breakdown.'),
    fillers,
    grammar: list(ai?.grammar).map((g: any) => ({ quote: clean(g.quote), issue: clean(g.issue), fix: clean(g.fix), explanation: clean(g.explanation), time: g.time ?? null, ...(isCategory(g.category) ? { category: g.category } : null), ...(typeof g.rule === 'string' && g.rule ? { rule: clean(g.rule).slice(0, 60) } : null) })),
    vocabulary: list(ai?.vocabulary).map((v: any) => ({ quote: clean(v.quote), better: clean(v.better), explanation: clean(v.explanation), time: v.time ?? null })),
    pronunciation: list(ai?.pronunciation).map((p: any) => ({ word: clean(p.word), tip: clean(p.tip), time: p.time ?? null })),
    // Never praise a filler that was counted or a sentence that was corrected (see strengths.ts).
    strengths: honestStrengths(
      list(ai?.strengths).map(clean).filter(Boolean),
      fillers.filter((f) => f.count > 0).map((f) => f.word),
      [...list(ai?.grammar).map((g: any) => clean(g.quote)), ...list(ai?.vocabulary).map((v: any) => clean(v.quote))],
    ),
    nextStep: clean(ai?.nextStep),
    improved: clean(ai?.improved),
    rephrase: list(ai?.rephrase)
      .map((r: any) => ({ quote: clean(r?.quote), options: list(r?.options).map((o: any) => ({ style: o?.style, text: clean(o?.text) })).filter((o: any) => o.text) }))
      .filter((r: any) => r.quote && r.options.length >= 2),
    ...(target === 'ar' ? { romanized: clean(ai?.romanized) } : null),
    ...(target !== 'en' ? { meaning: clean(ai?.meaning) } : null),
    engine: 'ai',
  };
}

/** Find when a phrase was said, using Whisper segments. */
export function findTime(segments: Segment[], quote: string): number | null {
  if (!quote || !segments.length) return null;
  const norm = (t: string) => stripMarks(t.toLowerCase()).replace(new RegExp(`[^a-z0-9' ${LATIN_X}${AR_CHARS}]`, 'g'), '').replace(/\s+/g, ' ').trim();
  const q = norm(quote);
  if (!q) return null;
  const hit = segments.find((s) => norm(s.text).includes(q));
  return hit ? hit.start : null;
}

export function mistakeTotal(a: Analysis) {
  const fillers = a.fillers.reduce((s, f) => s + f.count, 0);
  return { fillers, grammar: a.grammar.length, pronunciation: a.pronunciation.length, vocabulary: a.vocabulary.length, all: fillers + a.grammar.length + a.pronunciation.length };
}
