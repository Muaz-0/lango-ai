import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreLabel, wasSpoken } from '../src/lib/scoreLabel.ts';

test('score labels follow score bands, with no praise for very low scores', () => {
  assert.equal(scoreLabel(9.2), 'Excellent work');
  assert.equal(scoreLabel(8.5), 'Excellent work');
  assert.equal(scoreLabel(7), 'Nice job');
  assert.equal(scoreLabel(6), 'Good progress');
  assert.equal(scoreLabel(4.5), 'Great start');
  assert.equal(scoreLabel(3.9), 'Keep going');
  assert.equal(scoreLabel(0), 'Keep going');
  assert.equal(scoreLabel(NaN), 'Keep going');
});

test('only spoken sessions show pronunciation and fluency', () => {
  assert.ok(wasSpoken('voice'));
  assert.ok(wasSpoken('talk'));
  assert.ok(!wasSpoken('text'));
  assert.ok(!wasSpoken('sample'));
});
