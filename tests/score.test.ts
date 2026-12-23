// The score: only real practice counts, and everyone starts in Bronze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreOf, LEAGUES } from '../src/lib/score.ts';
import { emptyLearning, ingest, recordAttempt, statusOf } from '../src/lib/skills.ts';
import type { Session } from '../src/lib/types.ts';

const NOW = new Date(2026, 11, 17, 15, 0).getTime();
function session(id: string, at: number): Session {
  return {
    id, createdAt: at, context: 'casual', source: 'voice', durationSec: 30, transcript: 'I go to the shop yesterday', segments: [], wordCount: 50,
    analysis: { overall: 6, level: 'B1', scores: { grammar: 6, vocabulary: 6, fluency: 6, clarity: 6 }, summary: '', fillers: [],
      grammar: [{ quote: 'I go to the shop yesterday', issue: 'Past tense', fix: 'I went to the shop yesterday', explanation: 'Past', time: null, category: 'tense' }],
      vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', engine: 'ai' },
  };
}

test('no practice: 0 points, Bronze, and the way to Silver is known', () => {
  const s = scoreOf(emptyLearning(), statusOf);
  assert.deepEqual({ points: s.points, league: s.league, next: s.next, toNext: s.toNext, progress: s.progress }, { points: 0, league: 'Bronze', next: 'Silver', toNext: LEAGUES[1].from, progress: 0 });
  assert.equal(scoreOf(undefined, statusOf).points, 0);
});

test('a recording alone gives no points; a right practice answer gives 10, a wrong one none', () => {
  let l = ingest(emptyLearning(), session('a', NOW), NOW);
  assert.equal(scoreOf(l, statusOf).points, 0);
  const id = l.skills[0].id;
  l = recordAttempt(l, id, { id: 'x1', at: NOW + 1000, via: 'voice', ok: false, prompt: 'p1', answer: 'I go' }, NOW + 1000);
  assert.equal(scoreOf(l, statusOf).points, 0);
  l = recordAttempt(l, id, { id: 'x2', at: NOW + 2000, via: 'voice', ok: true, prompt: 'p2', answer: 'I went' }, NOW + 2000);
  assert.equal(scoreOf(l, statusOf).points, 10);
  assert.equal(scoreOf(l, statusOf).league, 'Bronze');
  assert.equal(scoreOf(l, statusOf, 'fr').points, 0);
});

test('saying the same sentence right again adds nothing', () => {
  let l = ingest(emptyLearning(), session('a', NOW), NOW);
  const id = l.skills[0].id;
  for (let k = 1; k <= 5; k++) l = recordAttempt(l, id, { id: `r${k}`, at: NOW + k * 1000, via: 'voice', ok: true, prompt: 'same', answer: 'I went' }, NOW + k * 1000);
  assert.equal(scoreOf(l, statusOf).points, 10);
});

test('leagues follow the points', () => {
  const l = ingest(emptyLearning(), session('a', NOW), NOW);
  const withRight = (n: number) => ({ ...l, skills: [{ ...l.skills[0], rightPrompts: Array.from({ length: n }, (_, k) => `p${k}`) }] });
  assert.equal(scoreOf(withRight(14), statusOf).league, 'Bronze');
  assert.equal(scoreOf(withRight(15), statusOf).league, 'Silver');
  assert.equal(scoreOf(withRight(50), statusOf).league, 'Gold');
  const top = scoreOf(withRight(400), statusOf);
  assert.deepEqual({ league: top.league, next: top.next, progress: top.progress }, { league: 'Diamond', next: null, progress: 1 });
});
