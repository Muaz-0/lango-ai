// What Practice celebrates: only points really added since it was last looked at, and a level reached once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeLevelUp, forgetLevelNews, levelNews, LEVEL_ORDER, look, onLevelNews, resetLevelNews, shownGain } from '../src/lib/levelNews.ts';
import { LEAGUES } from '../src/lib/score.ts';

test('the levels are in the same order as the score uses', () => {
  assert.deepEqual(LEVEL_ORDER, LEAGUES.map((l) => l.name));
});

test('the first look celebrates nothing, however many points there are', () => {
  resetLevelNews();
  look('en', 480, 'Silver');
  assert.deepEqual(levelNews(), { gained: 0, burst: 0, up: null });
});

test('points earned since the last look are shown, each gain once', () => {
  resetLevelNews();
  look('en', 20, 'Bronze');
  look('en', 20, 'Bronze');
  assert.equal(levelNews().gained, 0);
  look('en', 30, 'Bronze');
  assert.deepEqual(levelNews(), { gained: 10, burst: 1, up: null });
  look('en', 40, 'Bronze');
  assert.deepEqual(levelNews(), { gained: 10, burst: 2, up: null });
});

test('reaching a level opens its screen until it is closed, and not again', () => {
  resetLevelNews();
  let calls = 0;
  const off = onLevelNews(() => { calls++; });
  look('en', 140, 'Bronze');
  look('en', 150, 'Silver');
  assert.equal(levelNews().up, 'Silver');
  closeLevelUp();
  assert.equal(levelNews().up, null);
  look('en', 150, 'Silver');
  assert.equal(levelNews().up, null);
  assert.equal(calls, 2);
  off();
});

test('switching the language being learned is not a gain or a new level', () => {
  resetLevelNews();
  look('en', 10, 'Bronze');
  look('fr', 600, 'Gold');
  assert.deepEqual(levelNews(), { gained: 0, burst: 0, up: null });
});

test('fewer points (a mastered mistake came back) celebrates nothing', () => {
  resetLevelNews();
  look('en', 160, 'Silver');
  look('en', 110, 'Bronze');
  assert.deepEqual(levelNews(), { gained: 0, burst: 0, up: null });
});

test('points that arrive with a sign in or a sync are not celebrated', () => {
  resetLevelNews();
  look('en', 0, 'Bronze');
  forgetLevelNews();
  look('en', 600, 'Gold');
  assert.deepEqual(levelNews(), { gained: 0, burst: 0, up: null });
  look('en', 610, 'Gold');
  assert.equal(levelNews().gained, 10);
});

test('a gain that was shown does not show again', () => {
  resetLevelNews();
  look('en', 10, 'Bronze');
  look('en', 20, 'Bronze');
  shownGain();
  assert.equal(levelNews().gained, 0);
  look('en', 20, 'Bronze');
  assert.equal(levelNews().gained, 0);
});
