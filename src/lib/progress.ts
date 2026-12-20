// What a spoken session shows about how someone speaks, measured only from what was actually said
// (transcript, timing, and the coach's corrections). These numbers are used to choose the next
// challenge and to compare one session with the one before. Nothing here asks the AI again.
import { countFillers, hesitationCount } from './analysis';
import { asTarget, type Target } from './target';
import { tr } from './i18n';
import type { Session } from './types';

/** Too few words make every rate meaningless, so shorter sessions are never compared. */
export const MIN_WORDS = 30;
/** A silence between two stretches of speech at least this long counts as a long pause. */
export const LONG_PAUSE_SEC = 2;

export type Metrics = {
  words: number;
  fillers: number;
  topFiller: { word: string; count: number } | null;
  fillersPer100: number;
  grammar: number;
  grammarPer100: number;
  /** Better-word suggestions from the coach. */
  wording: number;
  wordingPer100: number;
  /** Share of different words, averaged over a sliding window so long and short sessions compare fairly. Null when too short. */
  variety: number | null;
  /** The content word said most often, when it is said often enough to stand out. */
  repeated: { word: string; count: number } | null;
  /** Silences of 2 seconds or more between stretches of speech. Null when there is no timing to read. */
  longPauses: number | null;
  pausesPerMin: number | null;
  /** Restarted words, like "I I think". */
  restarts: number;
  restartsPer100: number;
  /** "I think", "maybe", "I guess"... English only, null in other languages. */
  hedges: number | null;
  hedgesPer100: number | null;
  /** Average words per sentence, to spot run-on speech. */
  sentenceLength: number;
  minutes: number | null;
};

const per100 = (n: number, words: number) => (words > 0 ? Math.round((n / words) * 1000) / 10 : 0);

/* Words that are naturally said often, so they never count as repeated vocabulary. */
const COMMON: Record<Target, Set<string>> = {
  en: new Set('the a an and or but so because then that this these those there their they them it its i me my we our you your he she his her him is are was were be been being am have has had do does did not no yes to of in on at for with from by about as into like just very really also some any all more most can could will would should what when where which who how than too well yeah okay going get got know think want things thing people time make'.split(' ')),
  fr: new Set('le la les un une des et ou mais donc parce que qui quoi dans sur avec pour par pas plus très aussi cette ces son sa ses mon ma mes nous vous ils elles elle est sont était être avoir fait faire comme alors tout tous bien quand leur leurs même'.split(' ')),
  es: new Set('el la los las un una unos unas y o pero porque que con para por muy también esta este esto estos estas son era ser estar tener hace hacer como entonces todo todos bien cuando su sus mi mis nosotros ellos ellas pues más'.split(' ')),
  de: new Set('der die das den dem des ein eine einen einem und oder aber weil dass mit für von auf ist sind war sein haben hat habe nicht auch sehr noch wie dann alles wenn wir ihr sie mein meine dein deine eben also schon mehr'.split(' ')),
  ar: new Set('في من على إلى الى عن مع هذا هذه ذلك التي الذي كان كانت هو هي أنا انا نحن هم أن ان إن لا ما لم لن قد كل بعد قبل عند ثم أو او بس كتير كثير يعني شي اللي هاد هيك كمان'.split(' ')),
};

const AR_MARKS = /[\u064B-\u065F\u0670\u0640]/g;

/** Lower case words without punctuation or Arabic vowel marks. */
export function plainWords(text: string): string[] {
  return (text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(AR_MARKS, '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .split(' ')
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/** Moving-average share of different words over a 30 word window. */
function variety(words: string[]): number | null {
  const W = 30;
  if (words.length < MIN_WORDS + 10) return null;
  let sum = 0;
  let n = 0;
  for (let i = 0; i + W <= words.length; i++) {
    sum += new Set(words.slice(i, i + W)).size / W;
    n++;
  }
  return n ? Math.round((sum / n) * 100) / 100 : null;
}

function mostRepeated(words: string[], target: Target): { word: string; count: number } | null {
  const minLen = target === 'ar' ? 3 : 4;
  const counts = new Map<string, number>();
  for (const w of words) {
    if (w.length < minLen || COMMON[target].has(w) || /^\d+$/.test(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  let best: { word: string; count: number } | null = null;
  for (const [word, count] of counts) if (!best || count > best.count) best = { word, count };
  // Stands out: said at least 4 times and at least 3 words in every 100.
  return best && best.count >= 4 && best.count / words.length >= 0.03 ? best : null;
}

const HEDGES = /\b(i think|i guess|maybe|sort of|kind of|i'm not sure|i am not sure|i don't know|probably)\b/gi;

function longPauses(s: Session): number | null {
  const seg = s.segments || [];
  if (s.source !== 'voice' || seg.length < 2 || !s.durationSec || s.durationSec < 15) return null;
  let n = 0;
  for (let i = 1; i < seg.length; i++) if (seg[i].start - seg[i - 1].end >= LONG_PAUSE_SEC) n++;
  return n;
}

export function measure(s: Session): Metrics {
  const target = asTarget(s.target);
  const all = plainWords(s.transcript);
  const words = Math.max(1, s.wordCount || all.length - hesitationCount(s.transcript, target));
  const fillers = s.analysis.fillers.reduce((n, f) => n + f.count, 0);
  const top = s.analysis.fillers.slice().sort((a, b) => b.count - a.count)[0];
  const fillerWords = new Set(s.analysis.fillers.map((f) => f.word.toLowerCase()));
  const content = all.filter((w) => !fillerWords.has(w));
  const pauses = longPauses(s);
  const minutes = s.durationSec ? s.durationSec / 60 : null;
  const { repeats } = countFillers(s.transcript, target);
  const hedges = target === 'en' ? (s.transcript.match(HEDGES) || []).length : null;
  const sentences = (s.transcript.match(/[^.!?\u061F]+[.!?\u061F]*/g) || []).filter((x) => x.trim()).length || 1;
  return {
    words,
    fillers,
    topFiller: top ? { word: top.word, count: top.count } : null,
    fillersPer100: per100(fillers, words),
    grammar: s.analysis.grammar.length,
    grammarPer100: per100(s.analysis.grammar.length, words),
    wording: s.analysis.vocabulary.length,
    wordingPer100: per100(s.analysis.vocabulary.length, words),
    variety: variety(content),
    repeated: mostRepeated(content, target),
    longPauses: pauses,
    pausesPerMin: pauses != null && minutes ? Math.round((pauses / minutes) * 10) / 10 : null,
    restarts: repeats,
    restartsPer100: per100(repeats, words),
    hedges,
    hedgesPer100: hedges == null ? null : per100(hedges, words),
    sentenceLength: Math.round(words / sentences),
    minutes,
  };
}

/** The learner's own spoken sessions in one language, newest first. Samples, typed and live-coach sessions are left out. */
export function spokenHistory(sessions: Session[], target: Target): Session[] {
  return sessions.filter((s) => s.source === 'voice' && asTarget(s.target) === target && s.transcript);
}

/* ------------------------------------------------------------------ */
/* Comparing two sessions                                              */
/* ------------------------------------------------------------------ */

export type MetricKey = 'fillers' | 'grammar' | 'wording' | 'variety' | 'pauses' | 'restarts' | 'hedges';

export type Change = {
  key: MetricKey;
  /** Plain values to show, like "9 in 120 words". The decision itself uses rates per 100 words or per minute. */
  before: string;
  after: string;
};

type Rule = {
  key: MetricKey;
  /** The rate used to decide, or null when this session cannot show it. */
  rate: (m: Metrics) => number | null;
  /** How much the rate must move before it counts as a real change, not noise. */
  margin: (before: number) => number;
  lowerIsBetter: boolean;
  show: (m: Metrics) => string;
};

const wordsTxt = (n: number, words: number) => tr('{n} in {words} words', { n, words });
const minTxt = (m: Metrics) => {
  const sec = Math.round((m.minutes || 0) * 60);
  return tr('{n} in {time}', { n: m.longPauses ?? 0, time: `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` });
};

const RULES: Rule[] = [
  { key: 'fillers', rate: (m) => m.fillersPer100, margin: (b) => Math.max(1, b * 0.25), lowerIsBetter: true, show: (m) => wordsTxt(m.fillers, m.words) },
  { key: 'grammar', rate: (m) => m.grammarPer100, margin: (b) => Math.max(1, b * 0.25), lowerIsBetter: true, show: (m) => wordsTxt(m.grammar, m.words) },
  { key: 'wording', rate: (m) => m.wordingPer100, margin: (b) => Math.max(1, b * 0.3), lowerIsBetter: true, show: (m) => wordsTxt(m.wording, m.words) },
  { key: 'variety', rate: (m) => m.variety, margin: () => 0.04, lowerIsBetter: false, show: (m) => `${Math.round((m.variety || 0) * 100)}%` },
  { key: 'pauses', rate: (m) => m.pausesPerMin, margin: (b) => Math.max(0.5, b * 0.3), lowerIsBetter: true, show: minTxt },
  { key: 'restarts', rate: (m) => m.restartsPer100, margin: (b) => Math.max(1, b * 0.3), lowerIsBetter: true, show: (m) => wordsTxt(m.restarts, m.words) },
  { key: 'hedges', rate: (m) => m.hedgesPer100, margin: (b) => Math.max(1, b * 0.3), lowerIsBetter: true, show: (m) => wordsTxt(m.hedges ?? 0, m.words) },
];

export type Verdict = 'better' | 'worse' | 'same';

/** Better, worse or about the same for one measure, or null when the two sessions cannot show it. */
export function judge(key: MetricKey, before: Metrics, after: Metrics): Verdict | null {
  const r = RULES.find((x) => x.key === key)!;
  const b = r.rate(before);
  const a = r.rate(after);
  if (b == null || a == null) return null;
  const diff = a - b;
  if (Math.abs(diff) < r.margin(b)) return 'same';
  return (diff < 0) === r.lowerIsBetter ? 'better' : 'worse';
}

export type Comparison = {
  previous: Session;
  improved: Change[];
  slipped: Change[];
};

/** Compares a session with the spoken session before it in the same language. Null when there is nothing fair to compare. */
export function compareWithPrevious(s: Session, sessions: Session[]): Comparison | null {
  if (s.source !== 'voice') return null;
  const history = spokenHistory(sessions, asTarget(s.target)).filter((x) => x.createdAt < s.createdAt);
  const previous = history[0];
  if (!previous) return null;
  const before = measure(previous);
  const after = measure(s);
  if (before.words < MIN_WORDS || after.words < MIN_WORDS) return null;
  const improved: Change[] = [];
  const slipped: Change[] = [];
  for (const r of RULES) {
    const v = judge(r.key, before, after);
    if (!v || v === 'same') continue;
    const c = { key: r.key, before: r.show(before), after: r.show(after) };
    (v === 'better' ? improved : slipped).push(c);
  }
  return { previous, improved, slipped };
}
