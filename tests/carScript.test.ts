import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_LINES, carDeck, carJudge, carMinutes, heardCommand } from '../src/lib/carScript.ts';
import { buildLearning, priority, statusOf } from '../src/lib/skills.ts';
import { checkFix } from '../src/lib/words.ts';

const DAY = 864e5;
const session = (id: string, grammar: { quote: string; fix: string }[], target = 'en') => ({
  id, createdAt: Date.now() - DAY, context: 'casual', source: 'voice', durationSec: 9, transcript: grammar.map((g) => g.quote).join('. '), segments: [], words: [], wordCount: 14, target,
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: '', fillers: [], vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', alternatives: [],
    grammar: grammar.map((g, i) => ({ ...g, issue: 'Grammar', explanation: 'x', time: i })) },
}) as any;
const by = { statusOf, priority };

test('the deck is made only from the learner\'s own mistakes, in their practice language', () => {
  const l = buildLearning([session('s1', [{ quote: 'We was playing football', fix: 'We were playing football' }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school' }])]);
  const deck = carDeck(l, 'en', Date.now(), by);
  assert.equal(deck.length, 2);
  assert.ok(deck.every((c) => c.sessionId === 's1' && c.quote && c.fix));
  assert.deepEqual(carDeck(l, 'fr', Date.now(), by), []);
  assert.deepEqual(carDeck(undefined, 'en', Date.now(), by), []);
});

test('a sentence too long to keep in mind at the wheel is left out, and the deck is capped', () => {
  const long = 'I would have gone to the big meeting yesterday if my very old car had not broken down again';
  const l = buildLearning([session('s1', [{ quote: long.replace('gone', 'went'), fix: long }, { quote: 'She go home', fix: 'She goes home' }, { quote: 'He have a car', fix: 'He has a car' }])]);
  assert.deepEqual(carDeck(l, 'en', Date.now(), by).map((c) => c.fix).sort(), ['He has a car', 'She goes home']);
  assert.equal(carDeck(l, 'en', Date.now(), by, 1).length, 1);
});

test('skip, repeat and stop are heard only when they are all that was said', () => {
  assert.equal(heardCommand('Skip.', 'en'), 'skip');
  assert.equal(heardCommand('Say it again!', 'en'), 'repeat');
  assert.equal(heardCommand('stop', 'en'), 'stop');
  assert.equal(heardCommand('I want to stop the car', 'en'), null);
  assert.equal(heardCommand('We were playing football', 'en'), null);
  assert.equal(heardCommand('التالي', 'ar'), 'skip');
  assert.equal(heardCommand('Encore une fois.', 'fr'), 'repeat');
  assert.equal(heardCommand('Otra vez', 'es'), 'repeat');
  assert.equal(heardCommand('Stopp!', 'de'), 'stop');
  assert.equal(heardCommand('', 'en'), null);
});

test('an answer is right only when the corrected sentence was really said', () => {
  const card = { quote: 'We was playing football', fix: 'We were playing football' };
  assert.deepEqual(carJudge(card, 'Um, we were playing football.', 'en', checkFix), { kind: 'right' });
  assert.deepEqual(carJudge(card, 'We was playing football', 'en', checkFix), { kind: 'wrong', repeated: true });
  assert.deepEqual(carJudge(card, 'We playing', 'en', checkFix), { kind: 'wrong', repeated: false });
  assert.deepEqual(carJudge(card, 'next', 'en', checkFix), { kind: 'command', command: 'skip' });
});

test('every language has every line and its own words for skip, repeat and stop', () => {
  for (const [lang, L] of Object.entries(CAR_LINES)) {
    for (const text of [L.intro('Sam'), L.intro(''), L.youSaidThis, L.youSaid('x'), L.sayIt('x'), L.again('x'), ...L.right, L.streak, L.later, L.skipped, L.unheard('x'), L.unheardNext, L.endQuiet, L.endTrouble, L.back, L.done(2, 3), L.done(3, 3), L.stopped]) assert.ok(text.trim().length > 3, lang);
    for (const k of ['skip', 'repeat', 'stop'] as const) {
      assert.ok(L.commands[k].length >= 1, lang);
      for (const w of L.commands[k]) assert.equal(heardCommand(w, lang), k, `${lang} ${w}`);
    }
    assert.ok(L.done(2, 3).includes('2') && L.done(2, 3).includes('3') && L.done(3, 3).includes('3'));
    assert.ok(L.intro('Sam').includes('Sam') && !L.intro('').startsWith(' '));
  }
  assert.equal(carMinutes(0), 1);
  assert.equal(carMinutes(10), 6);
});
