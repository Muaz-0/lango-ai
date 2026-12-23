// My performance: only real recordings count, an empty period stays empty, and better means better.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillerRing, highlight, mistakes, notes, performance } from '../src/lib/performance.ts';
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

test('today is compared with yesterday, and the filler ring counts what was said', () => {
  const list = [s(0, 8, 3), s(1, 6, 9)];
  const day = performance(list, NOW, 'day', 'en');
  assert.deepEqual([get(day, 'fluency').value, get(day, 'fluency').before, get(day, 'fluency').bars.length], [8, 6, 1]);
  assert.deepEqual(fillerRing(list, NOW, 'day', 'en'), { said: 3, score: 7 });
  assert.deepEqual(fillerRing([], NOW, 'day', 'en'), { said: null, score: null });
  assert.equal(fillerRing([s(0, 8, 2, { wordCount: 10 })], NOW, 'day', 'en').score, null);
});

test('the mistakes behind the rings come from the same period, newest first', () => {
  const withFix = (ago: number, quote: string) => {
    const x = s(ago, 7, 2, { transcript: 'Um, hello.' });
    x.analysis.grammar = [{ quote, fix: 'fixed', issue: 'Tense', explanation: '', time: null }];
    x.analysis.vocabulary = [{ quote: 'very big', better: 'huge', explanation: '', time: null }];
    return x;
  };
  const found = mistakes([withFix(2, 'older'), withFix(0, 'newer'), withFix(20, 'too old')], NOW, 'week', 'en');
  assert.deepEqual(found.grammar.map((g) => g.quote), ['newer', 'older']);
  assert.deepEqual(found.fillers, [{ word: 'um', count: 4 }]);
  assert.equal(found.clearer.length, 2);
  assert.equal(found.hesitated.length, 2);
});

test('notes say only what the recordings show', () => {
  assert.deepEqual(notes([], [], NOW, 'month', 'en'), []);
  const better = notes([s(1, 8, 2), s(40, 6, 9)], [{ target: 'en', masteredAt: NOW - DAY }], NOW, 'month', 'en');
  assert.equal(better[0].text, 'Your confidence went up {p}%. Nice job!');
  assert.ok((better[0].vars!.p as number) > 0);
  assert.deepEqual(better[1], { text: 'Your filler words went down from {before} to {now}. Nice job!', vars: { before: 9, now: 2 } });
  assert.ok(better.some((n) => n.metric === 'overall' && n.vars!.before === 6 && n.vars!.now === 8));
  assert.ok(better.some((n) => n.text.startsWith('Mistakes you mastered')));
  // Less talking is not fewer fillers: the rate went up, so it is not praised.
  const quieter = notes([s(1, 7, 4, { wordCount: 40 }), s(40, 7, 6, { wordCount: 200 })], [], NOW, 'month', 'en');
  assert.ok(quieter.some((n) => n.text.startsWith('More filler words than before')));
  assert.ok(!quieter.some((n) => n.text.includes('went down')));
  // Nothing to compare with: no claim of change.
  assert.ok(!notes([s(1, 8, 2)], [], NOW, 'month', 'en').some((n) => /down|more than before|went up/.test(n.text)), 'no change claimed');
});
