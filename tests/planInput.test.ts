import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planInput } from '../src/lib/planInput.ts';
import type { Session } from '../src/lib/types.ts';

const NOW = Date.UTC(2026, 11, 19, 12);

function session(id: string, i: number, o: Partial<{ target: Session['target']; grammar: string[]; source: Session['source']; fillers: number; sounds: string[]; grammarScore: number }> = {}): Session {
  return {
    id,
    createdAt: NOW - i * 3600000,
    context: 'casual',
    source: o.source ?? 'voice',
    durationSec: 40,
    transcript: 'secret full transcript',
    segments: [],
    wordCount: 60,
    target: o.target,
    analysis: {
      overall: 6,
      level: 'B1',
      scores: { grammar: o.grammarScore ?? 5, vocabulary: 7, fluency: 6, clarity: 8 },
      summary: '',
      fillers: o.fillers ? [{ word: 'Um', count: o.fillers }] : [],
      grammar: (o.grammar ?? []).map((issue) => ({ quote: 'I go yesterday', issue, fix: 'I went yesterday', explanation: '', time: null })),
      vocabulary: [],
      pronunciation: (o.sounds ?? []).map((word) => ({ word, tip: '', time: null })),
      strengths: [],
      nextStep: '',
      improved: '',
      engine: 'ai',
    },
  };
}

test('plan input sums the learner own results in one language, most repeated issue first', () => {
  const list = [
    session('a', 0, { grammar: ['Articles', 'Past tense.'], fillers: 3, sounds: ['thought'], grammarScore: 4 }),
    session('b', 1, { grammar: ['past tense', 'Past tense'], fillers: 2, sounds: ['thought', 'comfortable'], grammarScore: 6 }),
    session('fr', 0, { target: 'fr', grammar: ['Genre'] }),
    session('s', 0, { grammar: ['Articles'], source: 'sample' }),
  ];
  const p = planInput(list, 'en');
  assert.ok(p);
  assert.equal(p.sessions, 2);
  assert.deepEqual(p.issues.map((i) => [i.issue, i.sessions]), [['Past tense', 2], ['Articles', 1]]);
  assert.equal(p.issues[0].fix, 'I went yesterday');
  assert.deepEqual(p.fillers, [{ word: 'um', count: 5 }]);
  assert.deepEqual(p.sounds, ['thought', 'comfortable']);
  assert.equal(p.scores.grammar, 5);
  // Only the summary is sent, never transcripts.
  assert.ok(!JSON.stringify(p).includes('secret full transcript'));
});

test('plan input is empty without own sessions in that language', () => {
  assert.equal(planInput([session('s', 0, { source: 'sample', grammar: ['x'] })], 'en'), null);
  assert.equal(planInput([session('a', 0, { grammar: ['x'] })], 'de'), null);
});
