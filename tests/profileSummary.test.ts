// Profile numbers come only from saved data, and say nothing (null) when there is not enough.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commProfile, progressSummary } from '../src/lib/profileSummary.ts';
import { emptyLearning, ingest, statusOf } from '../src/lib/skills.ts';
import type { Session } from '../src/lib/types.ts';

const DAY = 86400000;
const NOW = new Date(2026, 11, 17, 15, 0).getTime();

function session(id: string, at: number, o: Partial<{ source: Session['source']; words: number; sec: number | null; fillers: number; strengths: string[] }> = {}): Session {
  return {
    id, createdAt: at, context: 'casual', source: o.source ?? 'voice', durationSec: o.sec === undefined ? 30 : o.sec, transcript: 'I go to the shop yesterday', segments: [], wordCount: o.words ?? 60,
    analysis: { overall: 6, level: 'B1', scores: { grammar: 6, vocabulary: 6, fluency: 6, clarity: 6 }, summary: '', fillers: o.fillers ? [{ word: 'um', count: o.fillers }] : [],
      grammar: [{ quote: 'I go to the shop yesterday', issue: 'Past tense', fix: 'I went to the shop yesterday', explanation: 'Past', time: null, category: 'tense' }],
      vocabulary: [], pronunciation: [], strengths: o.strengths ?? [], nextStep: '', improved: '', engine: 'ai' },
  };
}

test('no sessions: no pace, no filler rate, no strengths', () => {
  const p = commProfile([]);
  assert.deepEqual(p, { strengths: [], pace: null, fillersPer100: null, voiceSessions: 0 });
  const g = progressSummary([], emptyLearning(), statusOf, NOW);
  assert.equal(g.sessions, 0);
  assert.equal(g.activeDays7, 0);
  assert.equal(g.practiceTotal, 0);
});

test('pace is words per minute over voice recordings of 10 seconds or more; samples never count', () => {
  const s = [
    session('a', NOW - 1000, { words: 60, sec: 30 }),
    session('b', NOW - 2000, { words: 90, sec: 30 }),
    session('short', NOW - 3000, { words: 20, sec: 4 }),
    session('typed', NOW - 4000, { source: 'text', words: 500, sec: null }),
    session('sample', NOW - 5000, { source: 'sample', words: 900, sec: 30 }),
  ];
  const p = commProfile(s);
  assert.equal(p.pace, 150); // 150 words in 60 seconds
  assert.equal(p.voiceSessions, 3);
});

test('filler rate is per 100 spoken words', () => {
  const p = commProfile([session('a', NOW, { words: 200, fillers: 5 })]);
  assert.equal(p.fillersPer100, 2.5);
});

test('strengths are the newest ones, without repeats, at most three', () => {
  const p = commProfile([
    session('new', NOW, { strengths: ['Clear structure', 'Good examples'] }),
    session('old', NOW - DAY, { strengths: ['clear structure', 'Natural pace', 'Rich vocabulary'] }),
  ]);
  assert.deepEqual(p.strengths, ['Clear structure', 'Good examples', 'Natural pace']);
});

test('active days counts distinct days in the last week only', () => {
  const s = [session('a', NOW - 1000), session('b', NOW - 2000), session('c', NOW - 2 * DAY), session('old', NOW - 10 * DAY)];
  let l = emptyLearning();
  for (const x of s) l = ingest(l, x, x.createdAt);
  const g = progressSummary(s, l, statusOf, NOW);
  assert.equal(g.activeDays7, 2);
  assert.equal(g.sessions, 4);
  assert.equal(g.speakingSec, 120);
  // Mistakes found in recordings are not practice answers.
  assert.equal(g.practiceTotal, 0);
});
