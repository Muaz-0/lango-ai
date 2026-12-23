// My performance: how the learner spoke today, over a week, a month or six months, next to the period before.
// Computed only from their saved recordings and conversations in one language. A score counts only when the
// AI really gave it, and a period with nothing in it is left empty, never filled in.
// No runtime imports, so the unit tests run it directly.
import type { Session } from './types';

export type Span = 'day' | 'week' | 'month' | 'half';
export type MetricKey = 'confidence' | 'overall' | 'fluency' | 'clarity' | 'grammar' | 'vocabulary' | 'fillers' | 'minutes';
export const METRICS: MetricKey[] = ['confidence', 'overall', 'fluency', 'clarity', 'grammar', 'vocabulary', 'fillers', 'minutes'];

/** Bars in the chart and days in each bar. */
const SHAPE: Record<Span, { bars: number; days: number }> = { day: { bars: 1, days: 1 }, week: { bars: 7, days: 1 }, month: { bars: 30, days: 1 }, half: { bars: 26, days: 7 } };
/** Below this many words a filler rate means nothing. */
const MIN_WORDS = 30;

export type Metric = {
  key: MetricKey;
  /** The average over the period (minutes: the total). Null when there is nothing to measure. */
  value: number | null;
  /** The same for the period just before. */
  before: number | null;
  change: number | null;
  /** True when the change is a good one (fewer fillers, a higher score). Null without a change. */
  better: boolean | null;
  /** Oldest first. Null is an empty day or week. */
  bars: { from: number; value: number | null }[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Scores and word counts are trusted only from the full AI check and from conversations. */
const judged = (s: Session) => s.analysis.engine === 'ai' || s.source === 'talk';
const fillersIn = (s: Session) => s.analysis.fillers.reduce((a, f) => a + (f.count || 0), 0);
const wordsIn = (list: Session[]) => list.reduce((a, s) => a + (s.wordCount || 0), 0);
const sumOf = (list: Session[], f: (s: Session) => number) => list.reduce((a, s) => a + f(s), 0);

function measure(key: MetricKey, list: Session[]): number | null {
  if (key === 'minutes') {
    const secs = list.reduce((a, s) => a + (s.durationSec || 0), 0);
    return secs ? r1(secs / 60) : null;
  }
  // Confidence, as Lango defines it: how much of what was said came out clean. No mistakes and no filler
  // words is 10; every mistake in a hundred words takes half a point, never below 1. It is counted from the
  // words, not heard in the voice, and the screen says so.
  if (key === 'confidence') {
    const scored = list.filter(judged);
    const words = wordsIn(scored);
    // A couple of sentences are enough to count clean speech.
    if (words < 15) return null;
    const slips = sumOf(scored, (s) => (s.analysis.grammar?.length || 0) + fillersIn(s));
    return r1(Math.min(10, Math.max(1, 10 - (slips / words) * 50)));
  }
  if (key === 'fillers') {
    const scored = list.filter(judged);
    const words = wordsIn(scored);
    if (words < MIN_WORDS) return null;
    return r1((sumOf(scored, fillersIn) / words) * 100);
  }
  const values = list
    .filter(judged)
    .map((s) => (key === 'overall' ? s.analysis.overall : s.analysis.scores?.[key]))
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return values.length ? r1(values.reduce((a, v) => a + v, 0) / values.length) : null;
}

/** The start of the day `back` days before the day of `now`, in local time. */
function dayBack(now: number, back: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - back);
  return d.getTime();
}

/** What was spoken in this period and in the one just before it. Written text shows nothing about how someone speaks. */
function split(sessions: Session[], now: number, span: Span, target: string) {
  const { bars, days } = SHAPE[span];
  const length = bars * days;
  const own = sessions.filter((s) => (s.source === 'voice' || s.source === 'talk') && (s.target || 'en') === target);
  const between = (from: number, to: number) => own.filter((s) => s.createdAt >= from && s.createdAt < to);
  const start = dayBack(now, length - 1);
  return { start, between, current: between(start, dayBack(now, -1)), previous: between(dayBack(now, 2 * length - 1), start) };
}

/**
 * The filler words ring: how many were said, and a ring that is full with none. Each filler word in every
 * 100 words takes one point of ten off. Empty with too little speech to mean anything.
 */
export function fillerRing(sessions: Session[], now: number, span: Span, target: string) {
  const list = split(sessions, now, span, target).current.filter(judged);
  const words = wordsIn(list);
  const said = sumOf(list, fillersIn);
  return { said: list.length ? said : null, score: words < 15 ? null : r1(Math.min(10, Math.max(1, 10 - (said / words) * 100))) };
}

export type Fix = { quote: string; fix: string; sessionId: string };

/** The learner's own mistakes behind the rings, newest first, from the same recordings the rings count. */
export function mistakes(sessions: Session[], now: number, span: Span, target: string) {
  const list = split(sessions, now, span, target).current.filter(judged).sort((a, b) => b.createdAt - a.createdAt);
  const said = new Map<string, number>();
  const grammar: Fix[] = [];
  const clearer: Fix[] = [];
  for (const s of list) {
    for (const f of s.analysis.fillers) if (f.count) said.set(f.word, (said.get(f.word) || 0) + f.count);
    for (const g of s.analysis.grammar || []) {
      if (!g.quote || !g.fix) continue;
      const item = { quote: g.quote, fix: g.fix, sessionId: s.id };
      grammar.push(item);
      if (g.category === 'clarity' || g.category === 'structure') clearer.push(item);
    }
    for (const v of s.analysis.vocabulary || []) if (v.quote && v.better) clearer.push({ quote: v.quote, fix: v.better, sessionId: s.id });
  }
  return {
    words: wordsIn(list),
    fillerTotal: sumOf(list, fillersIn),
    fillers: [...said.entries()].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count),
    grammar,
    clearer,
    /** Recordings with a filler word in them, for showing the sentences themselves. */
    hesitated: list.filter((s) => s.transcript && fillersIn(s) > 0).slice(0, 5).map((s) => ({ id: s.id, text: s.transcript })),
  };
}

/** One line of feedback: an English text to translate, its numbers, and the measure it names, if any. */
export type Note = { text: string; vars?: Record<string, string | number>; metric?: MetricKey };

const IN: Record<Session['context'], string> = {
  professional: 'Grammar mistakes in your work and meeting talk: {n}. Lango can help you fix them.',
  presentation: 'Grammar mistakes in your presentations: {n}. Lango can help you fix them.',
  academic: 'Grammar mistakes in your study talk: {n}. Lango can help you fix them.',
  casual: 'Grammar mistakes in your everyday talk: {n}. Lango can help you fix them.',
};

/**
 * What Lango noticed, said as short notes. Every number is counted from saved recordings. A change is only
 * called better or worse when both periods hold enough words, and counts are compared through their rate.
 */
export function notes(sessions: Session[], skills: { target: string; masteredAt?: number }[], now: number, span: Span, target: string): Note[] {
  const { start, current, previous } = split(sessions, now, span, target);
  const list = current.filter(judged);
  if (!list.length) return [];
  const before = previous.filter(judged);
  const out: Note[] = [];
  // Confidence first: it is what the learner is here to build.
  const confidence = measure('confidence', current);
  const confidenceBefore = measure('confidence', previous);
  if (confidence != null && confidenceBefore != null && confidence > confidenceBefore) out.push({ text: 'Your confidence went up {p}%. Nice job!', vars: { p: Math.round(((confidence - confidenceBefore) / confidenceBefore) * 100) } });
  const words = wordsIn(list);
  const wordsBefore = wordsIn(before);
  if (words >= MIN_WORDS && wordsBefore >= MIN_WORDS) {
    const fillers = sumOf(list, fillersIn);
    const fillersBefore = sumOf(before, fillersIn);
    const rate = r1((fillers / words) * 100);
    const rateBefore = r1((fillersBefore / wordsBefore) * 100);
    if (rate < rateBefore && fillers < fillersBefore) out.push({ text: 'Your filler words went down from {before} to {now}. Nice job!', vars: { before: fillersBefore, now: fillers } });
    else if (rate < rateBefore) out.push({ text: 'Fewer filler words: {now} in every 100 words, down from {before}. Nice job!', vars: { before: rateBefore, now: rate } });
    else if (rate > rateBefore) out.push({ text: 'More filler words than before: {now} in every 100 words, it was {before}. Try a short pause instead.', vars: { before: rateBefore, now: rate } });
    const slips = r1((sumOf(list, (s) => s.analysis.grammar?.length || 0) / words) * 100);
    const slipsBefore = r1((sumOf(before, (s) => s.analysis.grammar?.length || 0) / wordsBefore) * 100);
    if (slips < slipsBefore) out.push({ text: 'Fewer grammar mistakes: {now} in every 100 words, down from {before}. Nice job!', vars: { before: slipsBefore, now: slips } });
  }
  const all = performance(sessions, now, span, target);
  const up = highlight(all);
  if (up && up.key !== 'fillers') out.push({ text: '{name} went up from {before} to {now}. Nice job!', vars: { before: up.before!, now: up.value! }, metric: up.key });
  const minutes = measure('minutes', current);
  const minutesBefore = measure('minutes', previous);
  if (minutes && minutesBefore && minutes > minutesBefore) out.push({ text: 'You spoke more than before: {now} minutes, up from {before}.', vars: { before: minutesBefore, now: minutes } });
  const mastered = skills.filter((s) => s.target === target && s.masteredAt && s.masteredAt >= start).length;
  if (mastered) out.push({ text: 'Mistakes you mastered: {n}. Nice job!', vars: { n: mastered } });
  const found = mistakes(sessions, now, span, target);
  if (found.fillers.length) out.push({ text: 'Your most used filler word is "{word}" ({n}). Try a short pause instead.', vars: { word: found.fillers[0].word, n: found.fillers[0].count } });
  const issues = new Map<string, number>();
  for (const s of list) for (const g of s.analysis.grammar || []) if (g.issue) issues.set(g.issue, (issues.get(g.issue) || 0) + 1);
  const top = [...issues.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] > 1) out.push({ text: 'Your most repeated grammar mistake: {issue} ({n}).', vars: { issue: top[0], n: top[1] } });
  // Where the grammar slips happen, by the situation chosen for each recording. The two with the most.
  const places = new Map<Session['context'], number>();
  for (const s of list) if (s.analysis.grammar?.length) places.set(s.context, (places.get(s.context) || 0) + s.analysis.grammar.length);
  for (const [context, n] of [...places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)) if (IN[context]) out.push({ text: IN[context], vars: { n } });
  const days = new Set(current.map((s) => new Date(s.createdAt).toDateString())).size;
  if (days > 1) out.push({ text: 'Days you practiced: {n}. Keep the habit.', vars: { n: days } });
  if (words) out.push({ text: 'Words Lango checked for you: {n}.', vars: { n: words } });
  return out;
}

/** Everything Lango looked at in this period: the size of the analysis, counted, never estimated. */
export function checked(sessions: Session[], now: number, span: Span, target: string) {
  const list = split(sessions, now, span, target).current;
  return {
    recordings: list.length,
    words: wordsIn(list),
    grammar: sumOf(list, (s) => s.analysis.grammar?.length || 0),
    fillers: sumOf(list, fillersIn),
    vocabulary: sumOf(list, (s) => s.analysis.vocabulary?.length || 0),
    minutes: r1(sumOf(list, (s) => s.durationSec || 0) / 60),
  };
}

export function performance(sessions: Session[], now: number, span: Span, target: string): Metric[] {
  const { bars, days } = SHAPE[span];
  const length = bars * days;
  const { between, current, previous } = split(sessions, now, span, target);
  const buckets = Array.from({ length: bars }, (_, k) => {
    const from = dayBack(now, length - 1 - k * days);
    return { from, list: between(from, dayBack(now, length - 1 - (k + 1) * days)) };
  });
  return METRICS.map((key) => {
    const value = measure(key, current);
    const before = measure(key, previous);
    const change = value != null && before != null ? r1(value - before) : null;
    return {
      key, value, before, change,
      better: change == null || change === 0 ? null : key === 'fillers' ? change < 0 : change > 0,
      bars: buckets.map((b) => ({ from: b.from, value: measure(key, b.list) })),
    };
  });
}

/** The one change worth saying first: the score that rose the most, else fewer fillers. Null if nothing got better. */
export function highlight(metrics: Metric[]): Metric | null {
  const up = metrics.filter((m) => m.better && m.key !== 'minutes' && m.key !== 'fillers' && m.key !== 'confidence').sort((a, b) => (b.change || 0) - (a.change || 0));
  return up[0] || metrics.find((m) => m.key === 'fillers' && m.better) || null;
}
