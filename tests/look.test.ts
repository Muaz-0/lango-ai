// The cartoon of the person on a rehearsal call: what is kept from a description, and how the rest is filled.
// No AI is involved here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, fullLook, hasLooks } from '../src/lib/look.ts';
import { liveScenarios, saveScenario, type Scenario } from '../src/lib/scenarios.ts';
import { takeCall, armCall } from '../src/lib/callStart.ts';

test('a look keeps only known fields with known values', () => {
  assert.deepEqual(cleanLook({ hair: 'bald', beard: 'full', glasses: true, skin: 4, age: 'ancient', hairColor: 'purple', extra: 1 }), { hair: 'bald', beard: 'full', glasses: true, skin: 4 });
  assert.equal(cleanLook({ skin: 9, glasses: 'yes' }), undefined);
  assert.equal(cleanLook(null), undefined);
  assert.equal(cleanLook('a tall man'), undefined);
});

test('a mood or clothes alone are not what someone looks like', () => {
  assert.equal(hasLooks({ mood: 'serious', outfit: 'suit' }), false);
  assert.equal(hasLooks({ glasses: false }), true);
  assert.equal(hasLooks(undefined), false);
});

test('what was described is kept, and the rest is the same every time for the same name', () => {
  const a = fullLook({ beard: 'short', glasses: true, age: 'older' }, 'John', 'male');
  assert.equal(a.beard, 'short');
  assert.equal(a.glasses, true);
  assert.equal(a.hairColor, 'grey', 'an older person has grey hair unless a colour was given');
  assert.deepEqual(fullLook({ beard: 'short', glasses: true, age: 'older' }, 'John', 'male'), a);
  assert.equal(fullLook({ age: 'older', hairColor: 'black' }, 'John', 'male').hairColor, 'black');
  const none = fullLook(undefined, 'Sara', 'female');
  assert.equal(none.beard, 'none');
  assert.equal(none.glasses, false);
  assert.ok(['long', 'bun', 'curly'].includes(none.hair));
});

test('a saved scenario keeps its look, and one saved before looks existed still loads', () => {
  const old = { id: 'a', at: 1, voice: 'leo', kind: 'meeting', title: 'T', name: 'John', role: '', traits: '', topic: 'car', wants: '', goal: '', notes: '' } as Scenario;
  const list = saveScenario([old], { ...old, id: 'b', at: 2, look: { glasses: true, hair: 'bald' } });
  const live = liveScenarios(JSON.parse(JSON.stringify(list)));
  assert.deepEqual(live.find((s) => s.id === 'b')?.look, { glasses: true, hair: 'bald' });
  assert.equal('look' in (live.find((s) => s.id === 'a') as object), false);
  const odd = liveScenarios([{ ...old, look: { hair: 'mohawk', glasses: true } }])[0].look;
  assert.equal(fullLook(odd, 'John', 'male').glasses, true);
  assert.notEqual(fullLook(odd, 'John', 'male').hair, 'mohawk', 'an unknown value is never drawn');
});

test('a call starts by itself only right after the tap on "Call", and only once', () => {
  assert.equal(takeCall(1000), false, 'nothing was tapped');
  armCall(1000);
  assert.equal(takeCall(2000), true);
  assert.equal(takeCall(2100), false, 'a reload of the call screen starts nothing');
  armCall(1000);
  assert.equal(takeCall(20000), false, 'the tap was too long ago');
});
