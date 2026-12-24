import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stretch } from '../src/lib/stretch.ts';

const RATE = 24000;
const tone = (hz: number, sec: number) => Float32Array.from({ length: RATE * sec }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE));
/** How often the wave crosses zero upwards in a second: its pitch. */
const pitch = (x: Float32Array) => {
  let n = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
  return n / (x.length / RATE);
};

test('a slower voice is longer and keeps its pitch', () => {
  for (const hz of [110, 220, 330]) {
    const out = stretch(tone(hz, 2), 0.8, RATE);
    assert.equal(out.length, (RATE * 2) / 0.8);
    assert.ok(Math.abs(pitch(out) - hz) < hz * 0.02, `${hz} became ${pitch(out)}`);
  }
});

test('the loudness stays even, with no gaps between the pieces', () => {
  const out = stretch(tone(220, 2), 0.8, RATE);
  const win = RATE * 0.02;
  for (let at = win * 2; at + win * 3 < out.length; at += win) {
    const peak = Math.max(...out.subarray(at, at + win));
    assert.ok(peak > 0.4 && peak < 0.55, `peak ${peak} at ${at / RATE}`);
  }
});

test('normal speed changes nothing', () => {
  const x = tone(200, 1);
  assert.deepEqual(stretch(x, 1, RATE), x);
});
