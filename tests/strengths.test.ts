import { test } from 'node:test';
import assert from 'node:assert/strict';
import { honestStrengths } from '../src/lib/strengths.ts';

test('a counted filler or a corrected sentence is never listed as a strength', () => {
  const list = [
    'You used "um" to keep the conversation going.',
    'Nice use of fillers to sound natural.',
    'You described your weekend in clear order.',
    'Great sentence: "I go to the office yesterday".',
    'You used varied words like "however" and "although".',
  ];
  const kept = honestStrengths(list, ['um', 'like'], ['I go to the office yesterday']);
  assert.deepEqual(kept, ['You described your weekend in clear order.', 'You used varied words like "however" and "although".']);
});

test('filler talk is only dropped when fillers were counted, in any app language', () => {
  assert.deepEqual(honestStrengths(['Very few filler words.'], [], []), ['Very few filler words.']);
  assert.deepEqual(honestStrengths(['Bonne utilisation des mots de remplissage.'], ['euh'], []), []);
  assert.deepEqual(honestStrengths(['Gute Füllwörter.'], ['äh'], []), []);
  assert.deepEqual(honestStrengths(['استخدمت كلمات الحشو بشكل طبيعي'], ['يعني'], []), []);
});
