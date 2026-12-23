import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleData } from '../src/lib/demoData.ts';
import { performance } from '../src/lib/performance.ts';
import { scoreOf } from '../src/lib/score.ts';
import { statusOf } from '../src/lib/skills.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');

test('the sample year shows improvement in every period, through the same code as real data', () => {
  const x = exampleData(NOW);
  for (const span of ['month', 'half'] as const) {
    const m = performance(x.sessions, NOW, span, 'en');
    for (const metric of m) assert.equal(metric.value != null, true, `${span} ${metric.key}`);
    assert.equal(m.find((y) => y.key === 'overall')!.better, true, span);
    assert.equal(m.find((y) => y.key === 'fillers')!.better, true, span);
  }
  assert.ok(x.trends.every((t) => t.now < t.then), JSON.stringify(x.trends));
  const score = scoreOf(x.learning, statusOf, 'en');
  assert.equal(score.mastered, 12);
  assert.ok(score.points > 0);
});

test('confidence is 10 with nothing wrong, falls with mistakes, and is empty with too little speech', () => {
  const one = (words: number, grammar: number, fillers: number) => ({ id: 'x', createdAt: NOW - 3600e3, source: 'voice', wordCount: words, durationSec: 20, analysis: { engine: 'ai', overall: 7, scores: {}, fillers: fillers ? [{ word: 'um', count: fillers }] : [], grammar: Array(grammar).fill({}), vocabulary: [] } }) as never;
  const value = (s: never) => performance([s], NOW, 'week', 'en').find((m) => m.key === 'confidence')!.value;
  assert.equal(value(one(100, 0, 0)), 10);
  assert.equal(value(one(100, 4, 6)), 5);
  assert.equal(value(one(100, 40, 40)), 1);
  assert.equal(value(one(10, 0, 0)), null);
});
