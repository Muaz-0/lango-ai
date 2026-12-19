import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextPractice, recurringIssues, tierFor, weekly } from '../src/lib/insights.ts';
import type { Mastery, Session } from '../src/lib/types.ts';

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 19, 12);

function session(id: string, daysAgo: number, o: Partial<{ overall: number; grammar: string[]; fluency: number; source: Session['source']; words: number; secs: number; fillers: number }> = {}): Session {
  const overall = o.overall ?? 6;
  return {
    id,
    createdAt: NOW - daysAgo * DAY,
    context: 'casual',
    source: o.source ?? 'voice',
    durationSec: o.secs ?? 40,
    transcript: 'I go to the shop yesterday',
    segments: [],
    wordCount: o.words ?? 60,
    analysis: {
      overall,
      level: 'B1',
      scores: { grammar: overall, vocabulary: 7, fluency: o.fluency ?? 7, clarity: 7 },
      summary: '',
      fillers: o.fillers ? [{ word: 'um', count: o.fillers }] : [],
      grammar: (o.grammar ?? []).map((issue) => ({ quote: 'I go', issue, fix: 'I went', explanation: '', time: null })),
      vocabulary: [],
      pronunciation: [],
      strengths: [],
      nextStep: '',
      improved: '',
      engine: 'ai',
    },
  };
}

test('recurring issues count sessions, not just mentions, and ignore samples', () => {
  const list = [
    session('a', 0, { grammar: ['Past tense', 'Past tense'] }),
    session('b', 1, { grammar: ['past tense.'] }),
    session('c', 2, { grammar: ['Articles'] }),
    session('s', 0, { grammar: ['Articles'], source: 'sample' }),
  ];
  const r = recurringIssues(list);
  assert.equal(r[0].issue, 'Past tense');
  assert.equal(r[0].sessions, 2);
  assert.equal(r[0].times, 3);
  assert.equal(r.find((x) => x.issue === 'Articles')?.sessions, 1);
});

test('difficulty rises with scores', () => {
  assert.equal(tierFor([session('a', 0, { overall: 4 }), session('b', 1, { overall: 5 })]).name, 'foundation');
  assert.equal(tierFor([session('a', 0, { overall: 7 }), session('b', 1, { overall: 6.5 })]).name, 'building');
  assert.equal(tierFor([session('a', 0, { overall: 8.5 }), session('b', 1, { overall: 8 })]).seconds, 90);
});

test('next practice is tied to real results', () => {
  const list = [session('a', 0, { grammar: ['Past tense'], fluency: 4, fillers: 6 }), session('b', 1, { grammar: ['Past tense'], fluency: 5 })];
  const recs = nextPractice(list, []);
  assert.equal(recs[0].kind, 'master');
  assert.equal(recs[0].route.params?.id, 'a');
  assert.ok(recs.some((r) => r.kind === 'issue' && r.vars.issue === 'Past tense'));
  const skill = recs.find((r) => r.kind === 'skill');
  assert.equal(skill?.vars.skill, 'fluency');
  assert.match(skill!.why, /filler/);
});

test('an unfinished journey comes first', () => {
  const list = [session('a', 0, { grammar: ['Past tense'] })];
  const m = { sessionId: 'a', status: 'practicing', items: [{ verified: false }, { verified: true }] } as unknown as Mastery;
  const recs = nextPractice(list, [m]);
  assert.equal(recs[0].kind, 'continue');
  assert.equal(recs[0].vars.n, 1);
});

test('no history means one honest suggestion', () => {
  assert.deepEqual(nextPractice([], []).map((r) => r.kind), ['start']);
});

test('weekly report compares with the week before', () => {
  const list = [
    session('a', 1, { overall: 7, secs: 60, words: 100, grammar: ['Past tense'], fillers: 2 }),
    session('b', 3, { overall: 8, secs: 30, words: 100, source: 'text' }),
    session('c', 9, { overall: 5, words: 100, grammar: ['Past tense', 'Articles'], fillers: 8 }),
    session('old', 30, { overall: 1 }),
  ];
  const m = [{ status: 'mastered', completedAt: NOW - DAY, items: [{ verifiedAt: NOW - 2 * DAY }, { verifiedAt: NOW - 20 * DAY }] } as unknown as Mastery];
  const w = weekly(list, m, NOW);
  assert.equal(w.sessions, 2);
  assert.equal(w.typedSessions, 1);
  assert.equal(w.seconds, 90);
  assert.equal(w.days, 2);
  assert.equal(w.overall.now, 7.5);
  assert.equal(w.overall.before, 5);
  assert.equal(w.grammarPer100.now, 0.5);
  assert.equal(w.grammarPer100.before, 2);
  assert.equal(w.fillersPer100.now, 1);
  assert.equal(w.fillersPer100.before, 8);
  assert.equal(w.fixesVerified, 1);
  assert.equal(w.mastered, 1);
  assert.deepEqual(w.topIssues, [{ issue: 'Past tense', times: 1 }]);
});
