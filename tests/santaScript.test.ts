import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SANTA_LINES, kindOf, santaNextLines, santaStep, yesOrNo } from '../src/lib/santaScript.ts';

const L = SANTA_LINES.en;

test('four easy questions, then the wrap up', () => {
  const answers: string[] = [];
  const open = santaStep('en', 'Sam', answers)!;
  assert.match(open.lines[0], /Hello Sam, I'm Lango Santa/);
  assert.equal(open.lines[1], L.work);
  answers.push('I work in sales');
  assert.deepEqual(santaStep('en', 'Sam', answers)!.lines, [L.heard.customers, L.confidence]);
  answers.push('Yes, definitely');
  assert.deepEqual(santaStep('en', 'Sam', answers)!.lines, [L.yes, L.goal]);
  answers.push('I want to speak calmly with my manager');
  assert.deepEqual(santaStep('en', 'Sam', answers)!.lines, [L.noted, L.hard]);
  answers.push('Finding words');
  assert.equal(santaStep('en', 'Sam', answers), null);
});

test('an unclear short answer to the confidence question is asked once more', () => {
  const a = ['student', 'hmm maybe'];
  assert.deepEqual(santaStep('en', '', a)!.lines, [L.again]);
  assert.deepEqual(santaStep('en', '', [...a, 'no'])!.lines, [L.no, L.wish]);
  assert.deepEqual(santaStep('en', '', [...a, 'um'])!.lines, [L.unsure, L.goal]);
  assert.deepEqual(santaStep('en', '', [...a, 'um', 'better talks'])!.lines, [L.noted, L.hard]);
  assert.equal(santaStep('en', '', [...a, 'um', 'better talks', 'nerves']), null);
});

test('yes and no are heard in every language', () => {
  for (const s of ['Yes please', 'yeah, not too much', 'اه أكيد', 'Oui, bien sûr', 'sí, claro', 'ja, gerne', 'I would love that']) assert.equal(yesOrNo(s), 'yes', s);
  for (const s of ['No', "not really", 'لا', 'non merci', 'nein']) assert.equal(yesOrNo(s), 'no', s);
  assert.equal(yesOrNo('when I present to the board'), null);
});

test('a no said another way is not taken for a yes, and why not is a yes', () => {
  for (const s of ['ما بدي', 'ما بحب', "I don't want to", 'I would rather not']) assert.notEqual(yesOrNo(s), 'yes', s);
  for (const s of ['Why not', 'ليش لا', 'I do', 'okay', 'ماشي']) assert.equal(yesOrNo(s), 'yes', s);
});

test('a mixed or negated answer gets the neutral reply, never a wrong guess', () => {
  for (const s of ["I work, I don't study", 'بشتغل ما بدرس', 'I work at a design studio', 'I teach at a school', 'أنا مدرس', 'I found a new job']) assert.equal(kindOf(s), 'other', s);
});

test('Arabic follows the variety: Levantine for that choice, standard otherwise', () => {
  assert.match(santaStep('ar', '', [], 'lev')!.lines[1], /بتشتغل/);
  assert.match(santaStep('ar', '', [], 'msa')!.lines[1], /تعمل أم تدرس/);
});

test('what they do picks what he says back', () => {
  assert.equal(kindOf("I'm a student at the university"), 'student');
  assert.equal(kindOf('I talk to customers all day'), 'customers');
  assert.equal(kindOf('I am the founder of a startup'), 'builder');
  assert.equal(kindOf('I am a nurse'), 'other');
  assert.equal(kindOf('بدرس بالجامعة'), 'student');
});

test('an easy question ends the turn sooner than the goal question', () => {
  assert.ok(santaStep('en', 'Sam', [])!.quietMs < santaStep('en', 'Sam', ['work', 'yes'])!.quietMs);
});

test('the lines of the next step are ready before the answer ends', () => {
  const paths = [['sales', 'yes', 'calm', 'words'], ['student', 'no', 'talk', 'nerves'], ['nurse', 'um', 'yes', 'calm', 'words']];
  for (const answers of paths) {
    for (let n = 0; n < answers.length; n++) {
      const ready = santaNextLines('en', santaStep('en', 'Sam', answers.slice(0, n))!);
      const next = santaStep('en', 'Sam', answers.slice(0, n + 1));
      // The one question asked again is the only line that is not fetched ahead.
      if (next && next.lines[0] !== L.again) for (const line of next.lines) assert.ok(ready.includes(line), `${answers} ${n}: ${line}`);
      if (!next) assert.ok(ready.includes(L.packing));
    }
  }
});

test('every language has every line', () => {
  for (const L2 of Object.values(SANTA_LINES)) {
    for (const [k, v] of Object.entries(L2)) if (typeof v === 'string') assert.ok(v.length > 2, k);
  }
});
