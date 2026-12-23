import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countSessions, isSample, ownSessions } from '../src/lib/sessionCount.ts';

test('samples are never counted as the learner own sessions', () => {
  const list = [{ source: 'voice' }, { source: 'sample' }, { source: 'text' }, { source: 'talk' }, { source: 'sample' }] as const;
  assert.deepEqual(countSessions([...list]), { own: 3, samples: 2 });
  assert.equal(ownSessions([...list]).length, 3);
  assert.ok(isSample({ source: 'sample' }));
  assert.ok(!isSample({ source: 'voice' }));
  assert.deepEqual(countSessions([]), { own: 0, samples: 0 });
});
