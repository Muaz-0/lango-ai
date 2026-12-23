// Made-up history for the "See an example" view of My performance, so someone with no recordings yet can
// see what the page becomes. It lives in memory only: it is never saved, synced or mixed with the learner's
// own data, and the screen says it is sample data the whole time it is shown.
// No runtime imports, so the unit tests run it directly.
import type { Learning, Session } from './types';

const DAY = 864e5;

export type ExampleKind = 'tense' | 'agreement' | 'article' | 'preposition' | 'vocabulary' | 'filler';
/** Mistakes per 100 words in the first and the last four weeks of the sample year, by kind. Counted from the sessions. */
export type ExampleTrend = { kind: ExampleKind; then: number; now: number };

export type Example = { sessions: Session[]; learning: Learning; trends: ExampleTrend[] };

/** A small repeatable wobble, so the charts look like real weeks and are the same every time. */
const wobble = (i: number, size: number) => (Math.sin(i * 2.3) + Math.sin(i * 0.9)) * (size / 2);
const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number) => Math.min(10, Math.max(0, r1(n)));
// What the sample learner "said", so tapping a ring in the example has something to show.
const SLIPS = [['I go there yesterday', 'I went there yesterday'], ['we was ready', 'we were ready'], ['I am student', 'I am a student'], ['we discussed about it', 'we discussed it']];
const WORDING = [['very good', 'excellent'], ['a big problem', 'a serious problem']];
const KINDS: Exclude<ExampleKind, 'filler'>[] = ['tense', 'agreement', 'tense', 'article', 'preposition', 'tense', 'vocabulary', 'agreement', 'article'];

export function exampleData(now: number): Example {
  const sessions: Session[] = [];
  const trends = new Map<ExampleKind, { then: number; now: number }>();
  const said = { then: 0, now: 0 };
  const count = (kind: ExampleKind, ago: number, n: number) => {
    const t = trends.get(kind) || { then: 0, now: 0 };
    if (ago >= 364 - 28) t.then += n;
    else if (ago < 28) t.now += n;
    trends.set(kind, t);
  };
  let next = 0;
  // A year of speaking every other day or so, getting better at an uneven pace.
  for (let ago = 363, i = 0; ago >= 0; ago -= i % 3 === 0 ? 3 : 2, i++) {
    const p = 1 - ago / 363;
    const seconds = Math.round(40 + 110 * p + wobble(i, 14));
    const words = Math.round(seconds * (1.7 + 0.5 * p));
    const fillers = Math.max(1, Math.round((words * (8.5 - 6 * p + wobble(i + 3, 1.2))) / 100));
    const mistakes = Math.max(0, Math.round(6 - 5 * p + wobble(i + 7, 1.4)));
    for (let m = 0; m < mistakes; m++) count(KINDS[next++ % KINDS.length], ago, 1);
    count('filler', ago, fillers);
    if (ago >= 364 - 28) said.then += words;
    else if (ago < 28) said.now += words;
    const score = (from: number, gain: number, k: number) => clamp(from + gain * p + wobble(i + k, 0.6));
    sessions.push({
      id: `example-${i}`,
      createdAt: now - ago * DAY - 3600e3,
      context: 'professional',
      source: i % 4 === 0 ? 'talk' : 'voice',
      durationSec: seconds,
      transcript: 'Um, I think the new plan is very good.',
      segments: [],
      wordCount: words,
      target: 'en',
      analysis: {
        engine: 'ai', overall: score(5, 3.1, 1), level: null,
        scores: { grammar: score(4.6, 3.6, 2), vocabulary: score(5.4, 2.4, 4), fluency: score(4.8, 3.3, 5), clarity: score(5.6, 2.7, 6) },
        summary: '', fillers: [{ word: 'um', count: fillers }],
        // The kinds are counted separately above; these are a few sample sentences.
        grammar: Array.from({ length: mistakes }, (_, m) => { const [quote, fix] = SLIPS[(i + m) % SLIPS.length]; return { quote, issue: '', fix, explanation: '', time: null }; }),
        vocabulary: Array.from({ length: mistakes > 2 ? 2 : 1 }, (_, m) => { const [quote, better] = WORDING[(i + m) % WORDING.length]; return { quote, better, explanation: '', time: null }; }), pronunciation: [], strengths: [], nextStep: '', improved: '',
      },
    });
  }
  sessions.reverse();
  return { sessions, learning: exampleLearning(now), trends: [...trends.entries()].map(([kind, t]) => ({ kind, then: r1((t.then / said.then) * 100), now: r1((t.now / said.now) * 100) })).sort((a, b) => b.then - a.then) };
}

/** Enough practised targets for the sample points and league: twelve mastered, nine on the way. */
function exampleLearning(now: number): Learning {
  const skills = Array.from({ length: 21 }, (_, i) => {
    const mastered = i < 12;
    const right = mastered ? 4 : 2;
    return {
      id: `example-skill-${i}`, target: 'en', category: 'tense', before: '', after: '', examples: [], count: 2, from: ['a', 'b'],
      firstAt: now - 200 * DAY, lastAt: now - 3 * DAY, attempts: [], right, streak: right, usedRight: 1, relapses: 0, status: mastered ? 'mastered' : 'improving',
      rightPrompts: Array.from({ length: right }, (_, k) => `p${i}-${k}`), rightDays: ['d1', 'd2'], firstRightAt: now - 60 * DAY, lastRightAt: now - 3 * DAY,
    };
  });
  return { v: 1, skills, seen: [] } as unknown as Learning;
}
