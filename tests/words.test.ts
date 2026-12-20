import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, checkFix, findSpan, initialLive, planText, saidFix, trackLive, type Word } from '../src/lib/words.ts';

const words: Word[] = 'Yesterday I go to the office and we discuss about the new project'.split(' ').map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));

test('findSpan finds the exact time of a quoted mistake', () => {
  assert.deepEqual(findSpan(words, 'I go'), { start: 0.5, end: 1.4, index: 1 });
  const d = findSpan(words, 'we discuss about');
  assert.ok(d);
  assert.equal(d.start, 3.5);
  assert.equal(d.end, 4.9);
});

test('findSpan gives up on a quote that was never said', () => {
  assert.equal(findSpan(words, 'completely different words here'), null);
});

test('saidFix needs the whole fix in one piece', () => {
  assert.equal(saidFix('I went', 'yesterday I went to the office'), true);
  assert.equal(saidFix('I went', 'I um went'), true);
  assert.equal(saidFix('I went', 'I go'), false);
  assert.equal(saidFix('we discussed', 'we discussed about'), true);
  assert.equal(saidFix('discussed the project', 'discussed about the project'), false);
});

test('checkFix notices a repeated mistake', () => {
  const r = checkFix('I go', 'I went', 'yesterday I go to the office');
  assert.equal(r.passed, false);
  assert.equal(r.repeatedMistake, true);
  assert.equal(checkFix('I go', 'I went', 'I went there').passed, true);
});

test('buildPlan swaps mistakes for fixes and keeps punctuation', () => {
  const plan = buildPlan('Yesterday I go to the office, and we discuss about the project.', [
    { quote: 'I go', fix: 'I went' },
    { quote: 'discuss about the project', fix: 'discussed the project' },
  ]);
  assert.equal(planText(plan), 'Yesterday I went to the office, and we discussed the project.');
  assert.deepEqual(plan.items.map((i) => [i.from, i.to]), [[1, 3], [8, 11]]);
});

test('trackLive follows speech and turns fixes green only when said', () => {
  const plan = buildPlan('Yesterday I go to the office and we discuss about the project', [
    { quote: 'I go', fix: 'I went' },
    { quote: 'discuss about', fix: 'discussed' },
  ]);
  let st = initialLive(plan);
  st = trackLive(plan, 'yesterday I go to the', st, true);
  assert.equal(st.green[0], false, 'the old mistake does not turn green');
  st = initialLive(plan);
  st = trackLive(plan, 'yesterday I went', st, false);
  assert.equal(st.green[0], false, 'a partial result waits for a second look');
  assert.equal(st.pending[0], true);
  st = trackLive(plan, 'yesterday I went to', st, false);
  assert.equal(st.green[0], true);
  assert.equal(st.cursor, 4);
  st = trackLive(plan, 'yesterday I went to the office and we discussed the project', st, true);
  assert.deepEqual(st.green, [true, true]);
  assert.equal(st.cursor, plan.words.length);
});

test('trackLive keeps the place when a word is misheard', () => {
  const plan = buildPlan('I like to read books in the evening', []);
  const st = trackLive(plan, 'I like to reed books in the', initialLive(plan), true);
  assert.equal(st.cursor, 7);
  assert.equal(st.heard[3], false);
});

test('green fixes stay green', () => {
  const plan = buildPlan('I go home', [{ quote: 'I go', fix: 'I went' }]);
  let st = trackLive(plan, 'I went home', initialLive(plan), true);
  st = trackLive(plan, 'I', st, false);
  assert.equal(st.green[0], true);
});

test('two fixes in one sentence both turn green', () => {
  const plan = buildPlan('Yesterday I go to the office and we discuss about the project', [
    { quote: 'I go', fix: 'I went' },
    { quote: 'discuss about', fix: 'discussed' },
  ]);
  const st = trackLive(plan, 'yesterday I went to the office and we discussed the project', initialLive(plan), true);
  assert.deepEqual(st.green, [true, true]);
});

test('a word the recognizer adds inside a fix does not keep it red', () => {
  const plan = buildPlan('We discuss about the project', [{ quote: 'discuss about', fix: 'have discussed' }]);
  // "and" is not in the paragraph: the recognizer put it there, not the learner.
  const st = trackLive(plan, 'we have and discussed the project', initialLive(plan), true);
  assert.equal(st.green[0], true);
});

test('a fix said after reading past it still counts', () => {
  const plan = buildPlan('Yesterday I go to the office and we discuss about the project', [
    { quote: 'I go', fix: 'I went' },
    { quote: 'discuss about', fix: 'discussed' },
  ]);
  // The learner reads the second one wrong, carries on, then goes back and says it properly.
  const st = trackLive(plan, 'yesterday I went to the office and we discuss about the project we discussed the project', initialLive(plan), true);
  assert.deepEqual(st.green, [true, true]);
});

test('repeating the original mistake never turns a fix green', () => {
  const plan = buildPlan('Yesterday I go to the office and we discuss about the project', [
    { quote: 'I go', fix: 'I went' },
    { quote: 'discuss about', fix: 'discussed' },
  ]);
  const st = trackLive(plan, 'yesterday I go to the office and we discuss about the project', initialLive(plan), true);
  assert.deepEqual(st.green, [false, false]);
});

test('a far-away word is not borrowed to complete a fix', () => {
  const plan = buildPlan('I go to the office every day and I went home late', [{ quote: 'I go', fix: 'I went' }]);
  // "went" appears much later in the paragraph; the fix at the start stays red.
  const st = trackLive(plan, 'I go to the office every day and I went home late', initialLive(plan), true);
  assert.equal(st.green[0], false);
});
