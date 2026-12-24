import { test } from 'node:test';
import assert from 'node:assert/strict';
import { END_QUIET_MS, NOISY_END_MS, NOTHING_MS, SHORT_QUIET_MS, hear, newTurn } from '../src/lib/turnEnd.ts';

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
  // A longer pause after a few words, a shorter one in the middle of a real answer.
  const out = run([[0.05, 600], [0.6, 2000], [0.05, 2200], [0.6, 3000], [0.05, 1400], [0.6, 1000]]);
  assert.equal(out.r, 'wait');
});

test('getting quieter while still talking never ends the turn', () => {
  assert.equal(run([[0.05, 600], [0.9, 800], [0.5, 8000]]).r, 'wait');
  assert.equal(run([[0.05, 600], [0.8, 2000], [0.45, 8000]]).r, 'wait');
});

test('after only a few words the silence has to be longer', () => {
  const out = run([[0.05, 600], [0.6, 1200], [0.05, 6000]]);
  assert.equal(out.r, 'done');
  assert.ok(out.now - 1800 >= SHORT_QUIET_MS, String(out.now));
});

test('in a room that is never fully quiet, a long stretch far below their voice ends the turn', () => {
  const out = run([[0.3, 600], [0.85, 4000], [0.42, 9000]]);
  assert.equal(out.r, 'done');
  assert.ok(out.now - 4600 >= NOISY_END_MS, String(out.now));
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

test('a question can ask for a shorter or longer silence', () => {
  const run2 = (quiet: number) => {
    const turn = newTurn(0, quiet);
    let now = 0;
    for (const [level, ms] of [[0.05, 600], [0.6, 1200], [0.05, 6000]]) {
      for (let t = 0; t < ms; t += 200) {
        now += 200;
        if (hear(turn, level, now) === 'done') return now - 1800;
      }
    }
    return Infinity;
  };
  assert.ok(run2(1400) <= 1600 && run2(1400) >= 1400);
  assert.ok(run2(2200) >= 2200);
});

/** Readings for one of Santa's turns: when did it end, counted from `from`? */
function santa(levels: number[], quiet = 1500, extra = 700) {
  const turn = newTurn(0, quiet, extra);
  for (const [i, level] of levels.entries()) if (hear(turn, level, (i + 1) * 200) === 'done') return (i + 1) * 200;
  return null;
}
const times = (n: number, ...pattern: number[]) => Array.from({ length: n }, (_, i) => pattern[i % pattern.length]);
// A microphone that starts at silence, then their voice.
const talk = (n: number) => [0, 0, ...times(n, 0.64, 0.7, 0.45, 0.68)];

test('a room loud enough to pass for speech still ends the turn, about as fast as silence', () => {
  const said = talk(18);
  const end = santa([...said, ...times(40, 0.37, 0.39, 0.38)]);
  assert.ok(end != null && end - said.length * 200 >= 1500 && end - said.length * 200 <= 2000, String(end));
});

test('quieter speech that goes up and down is not taken for the room', () => {
  assert.equal(santa([...talk(18), ...times(40, 0.24, 0.41, 0.3, 0.55)]), null);
});

test('after only a few words Santa waits a little longer', () => {
  const short = talk(6), long = talk(18);
  const after = (said: number[]) => santa([...said, ...times(40, 0.02)])! - said.length * 200;
  assert.ok(after(long) >= 1500 && after(long) < 2000, String(after(long)));
  assert.ok(after(short) >= 2200, String(after(short)));
});

test('someone who drops their voice and keeps talking is not cut off', () => {
  assert.equal(santa([...talk(18), ...times(40, 0.34, 0.43, 0.38)]), null);
});
