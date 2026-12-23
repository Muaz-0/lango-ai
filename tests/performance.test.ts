// My performance: only real recordings count, an empty period stays empty, and better means better.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { highlight, performance } from '../src/lib/performance.ts';
import type { Session } from '../src/lib/types.ts';

const NOW = new Date(2026, 11, 23, 15, 0).getTime();
const DAY = 864e5;
function s(ago: number, score: number, fillers = 0, extra: Partial<Session> = {}): Session {
  return {
    id: `${ago}-${score}`, createdAt: NOW - ago * DAY, context: 'casual', source: 'voice', durationSec: 60, transcript: 'x', segments: [], wordCount: 100,
    analysis: { overall: score, level: 'B1', scores: { grammar: score, vocabulary: score, fluency: score, clarity: score }, summary: '', fillers: fillers ? [{ word: 'um', count: fillers }] : [], grammar: [], vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', engine: 'ai' },
    ...extra,
  } as Session;
}
const get = (list: ReturnType<typeof performance>, key: string) => list.find((m) => m.key === key)!;

test('nothing recorded: every value and bar is empty, and there is no highlight', () => {
  const m = performance([], NOW, 'week', 'en');
  assert.ok(m.every((x) => x.value === null && x.change === null && x.bars.every((b) => b.value === null)));
  assert.equal(get(m, 'fluency').bars.length, 7);
  assert.equal(highlight(m), null);
});

test('this week next to the week before; fewer fillers is better', () => {
  const m = performance([s(0, 8, 2), s(2, 7, 4), s(8, 6, 9)], NOW, 'week', 'en');
  assert.deepEqual([get(m, 'fluency').value, get(m, 'fluency').before, get(m, 'fluency').change, get(m, 'fluency').better], [7.5, 6, 1.5, true]);
  assert.deepEqual([get(m, 'fillers').value, get(m, 'fillers').before, get(m, 'fillers').better], [3, 9, true]);
  assert.equal(get(m, 'minutes').value, 2);
  assert.equal(get(m, 'fluency').bars[6].value, 8);
  assert.equal(get(m, 'fluency').bars[5].value, null);
  assert.equal(highlight(m)!.key, 'overall');
});

test('written text, another language and the quick check give no score', () => {
  const offline = s(0, 9.5);
  offline.analysis.engine = 'offline';
  const m = performance([offline, s(0, 9, 0, { source: 'text' }), s(0, 9, 0, { target: 'fr' })], NOW, 'month', 'en');
  assert.equal(get(m, 'overall').value, null);
  assert.equal(get(m, 'minutes').value, 1);
});

test('six months are shown week by week', () => {
  const m = performance([s(100, 5), s(3, 7)], NOW, 'half', 'en');
  assert.equal(get(m, 'overall').bars.length, 26);
  assert.equal(get(m, 'overall').value, 6);
  assert.equal(get(m, 'overall').bars[25].value, 7);
});
