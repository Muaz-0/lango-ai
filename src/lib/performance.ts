// My performance: how the learner spoke over a week, a month or six months, next to the period before.
// Computed only from their saved recordings and conversations in one language. A score counts only when the
// AI really gave it, and a period with nothing in it is left empty, never filled in.
// No runtime imports, so the unit tests run it directly.
import type { Session } from './types';

export type Span = 'week' | 'month' | 'half';
export type MetricKey = 'confidence' | 'overall' | 'fluency' | 'clarity' | 'grammar' | 'vocabulary' | 'fillers' | 'minutes';
export const METRICS: MetricKey[] = ['confidence', 'overall', 'fluency', 'clarity', 'grammar', 'vocabulary', 'fillers', 'minutes'];

/** Bars in the chart and days in each bar. */
const SHAPE: Record<Span, { bars: number; days: number }> = { week: { bars: 7, days: 1 }, month: { bars: 30, days: 1 }, half: { bars: 26, days: 7 } };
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

function measure(key: MetricKey, list: Session[]): number | null {
  if (key === 'minutes') {
    const secs = list.reduce((a, s) => a + (s.durationSec || 0), 0);
    return secs ? r1(secs / 60) : null;
  }
  // Confidence, as Lango defines it: how much of what was said came out clean. No mistakes and no filler
  // words is 10; every mistake in a hundred words takes half a point, never below 1. It is counted from the
  // words, not heard in the voice, and the screen says so.
  if (key === 'confidence') {
    const scored = list.filter((s) => s.analysis.engine === 'ai' || s.source === 'talk');
    const words = scored.reduce((a, s) => a + (s.wordCount || 0), 0);
    // A couple of sentences are enough to count clean speech.
    if (words < 15) return null;
    const slips = scored.reduce((a, s) => a + (s.analysis.grammar?.length || 0) + s.analysis.fillers.reduce((b, f) => b + (f.count || 0), 0), 0);
    return r1(Math.min(10, Math.max(1, 10 - (slips / words) * 50)));
  }
  if (key === 'fillers') {
    const scored = list.filter((s) => s.analysis.engine === 'ai' || s.source === 'talk');
    const words = scored.reduce((a, s) => a + (s.wordCount || 0), 0);
    if (words < MIN_WORDS) return null;
    return r1((scored.reduce((a, s) => a + s.analysis.fillers.reduce((b, f) => b + (f.count || 0), 0), 0) / words) * 100);
  }
  const values = list
    .filter((s) => s.analysis.engine === 'ai' || s.source === 'talk')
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

/** Everything Lango looked at in this period: the size of the analysis, counted, never estimated. */
export function checked(sessions: Session[], now: number, span: Span, target: string) {
  const { bars, days } = SHAPE[span];
  const list = sessions.filter((s) => (s.source === 'voice' || s.source === 'talk') && (s.target || 'en') === target && s.createdAt >= dayBack(now, bars * days - 1) && s.createdAt < dayBack(now, -1));
  const sum = (f: (s: Session) => number) => list.reduce((a, s) => a + f(s), 0);
  return {
    recordings: list.length,
    words: sum((s) => s.wordCount || 0),
    grammar: sum((s) => s.analysis.grammar?.length || 0),
    fillers: sum((s) => s.analysis.fillers.reduce((a, f) => a + (f.count || 0), 0)),
    vocabulary: sum((s) => s.analysis.vocabulary?.length || 0),
    minutes: r1(sum((s) => s.durationSec || 0) / 60),
  };
}

export function performance(sessions: Session[], now: number, span: Span, target: string): Metric[] {
  const { bars, days } = SHAPE[span];
  const length = bars * days;
  // Only what was spoken: written text shows nothing about how someone speaks.
  const own = sessions.filter((s) => (s.source === 'voice' || s.source === 'talk') && (s.target || 'en') === target);
  const between = (from: number, to: number) => own.filter((s) => s.createdAt >= from && s.createdAt < to);
  const start = dayBack(now, length - 1);
  const end = dayBack(now, -1);
  const current = between(start, end);
  const previous = between(dayBack(now, 2 * length - 1), start);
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
