import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SANTA_ANSWERS, SANTA_LINES, santaGoodbye, santaHmm, santaPacking, santaStep } from '../src/lib/santaScript.ts';

const L = SANTA_LINES.en;

test('he opens by asking about the best thing today', () => {
  const open = santaStep('en', 'Sam', 0)!;
  assert.match(open.lines[0], /Hello Sam, I'm Lango Santa/);
  assert.equal(open.lines[1], L.day);
  assert.match(santaStep('en', '', 0)!.lines[0], /my friend/);
});

test('two more questions, about confidence and then their wishes, then the wrap up', () => {
  assert.deepEqual(santaStep('en', 'Sam', 1)!.lines, [L.got, L.confidence]);
  assert.deepEqual(santaStep('en', 'Sam', 2)!.lines, [L.noted, L.wish]);
  assert.equal(santaStep('en', 'Sam', SANTA_ANSWERS), null);
});

test('Arabic follows the variety: Levantine for that choice, standard otherwise', () => {
  assert.match(santaStep('ar', '', 0, 'lev')!.lines[1], /احكيلي/);
  assert.match(santaStep('ar', '', 0, 'msa')!.lines[1], /أخبرني/);
  assert.equal(santaHmm('ar', 'msa'), santaHmm('ar', 'lev'));
  assert.notEqual(santaPacking('ar', 'msa'), santaPacking('ar', 'lev'));
});

test('every language has every line', () => {
  for (const L2 of Object.values(SANTA_LINES)) {
    assert.deepEqual(Object.keys(L2), Object.keys(L));
    for (const [k, v] of Object.entries(L2)) if (typeof v === 'string') assert.ok(v.length > 2, k);
  }
});

test('he leaves with their wishes in his bag, then says goodbye by name', () => {
  const end = santaGoodbye('en', 'Sam');
  assert.match(end.bag, /wishes in my bag/);
  assert.match(end.bye, /Good luck, Sam, and Merry Christmas/);
  assert.match(santaGoodbye('en', '').bye, /my friend/);
  assert.match(santaGoodbye('ar', '', 'lev').bag, /بشنتتي/);
  assert.match(santaGoodbye('ar', '', 'msa').bag, /حقيبتي/);
});
