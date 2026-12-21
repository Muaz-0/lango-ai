import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextPhase } from '../src/lib/micPhase.ts';

test('a tap moves the mic one step and a second tap is never lost or doubled', () => {
  assert.equal(nextPhase('idle', 'start'), 'starting');
  assert.equal(nextPhase('starting', 'start'), 'starting', 'double tap while starting does not open the mic twice');
  assert.equal(nextPhase('recording', 'start'), 'recording');
  assert.equal(nextPhase('recording', 'stop'), 'stopping');
  assert.equal(nextPhase('stopping', 'stop'), 'stopping', 'double tap on stop does not stop twice');
  assert.equal(nextPhase('idle', 'stop'), 'idle');
  assert.equal(nextPhase('starting', 'stop'), 'starting');
});
