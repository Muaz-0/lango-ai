import { test } from 'node:test';
import assert from 'node:assert/strict';
import { END_QUIET_MS, NOTHING_MS, hear, newTurn } from '../src/lib/turnEnd.ts';

/** Feeds readings every 200 ms and says when and how the turn ended. */
function run(parts: [level: number, ms: number][]) {
  const turn = newTurn(0);
  let now = 0;
  for (const [level, ms] of parts) {
    for (let t = 0; t < ms; t += 200) {
      now += 200;
      const r = hear(turn, level, now);
      if (r !== 'wait') return { r, now };
    }
  }
  return { r: 'wait', now };
}

test('speech then a long silence ends the turn, and only after the full pause', () => {
  const out = run([[0.05, 600], [0.6, 3000], [0.05, 6000]]);
  assert.equal(out.r, 'done');
  assert.ok(out.now - 3600 >= END_QUIET_MS, String(out.now));
});

test('a pause to think does not cut the person off', () => {
  const out = run([[0.05, 600], [0.6, 2000], [0.05, 2000], [0.6, 2000], [0.05, 2000]]);
  assert.equal(out.r, 'wait');
});

test('talking at once, before any silence, is still heard as speech', () => {
  assert.equal(run([[0.7, 2000], [0.05, 4000]]).r, 'done');
});

test('a soft voice is not taken for silence', () => {
  assert.equal(run([[0.05, 600], [0.6, 1000], [0.21, 4000]]).r, 'wait');
});

test('silence alone turns the microphone off, never sends it', () => {
  const out = run([[0.05, NOTHING_MS + 2000]]);
  assert.equal(out.r, 'nothing');
});

test('a room that never goes quiet waits for the tap', () => {
  assert.equal(run([[0.6, 30000]]).r, 'wait');
});
