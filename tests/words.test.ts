import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, checkFix, findSpan, heardMarks, initialLive, listenSpan, planText, saidFix, trackLive, type Word } from '../src/lib/words.ts';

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

test('listenSpan plays a longer phrase from its first word to its last', () => {
  assert.deepEqual(listenSpan(words, 'we discuss about the new project'), { start: 3.46, end: 6.45 });
});

test('listenSpan adds the word before and after a very short phrase', () => {
  // "go" alone lasts 0.4 seconds: play "I go to" so it is not cut off.
  assert.deepEqual(listenSpan(words, 'go'), { start: 0.46, end: 1.95 });
  // At the start of the recording there is no word before.
  assert.deepEqual(listenSpan(words, 'Yesterday'), { start: 0, end: 0.95 });
  // At the end there is no word after.
  assert.deepEqual(listenSpan(words, 'project'), { start: 5.46, end: 6.45 });
});

test('listenSpan leaves out a neighbour that is a long pause away', () => {
  const gap: Word[] = [{ w: 'Well', s: 0, e: 0.3 }, { w: 'grow', s: 2, e: 2.4 }, { w: 'money', s: 2.5, e: 2.9 }];
  assert.deepEqual(listenSpan(gap, 'grow'), { start: 1.96, end: 2.95 });
});

test('listenSpan gives up on a phrase that was never said', () => {
  assert.equal(listenSpan(words, 'completely different words here'), null);
  assert.equal(listenSpan([], 'I go'), null);
});

test('listenSpan does not reach across a pause or play the silence after a sentence', () => {
  // Speech-to-text gives the pause after "sales." and "keep." to those words.
  const real: Word[] = [
    { w: 'in', s: 2.32, e: 2.52 }, { w: 'sales.', s: 2.52, e: 3.62 }, { w: 'This', s: 3.62, e: 3.8 }, { w: 'year,', s: 3.8, e: 4.26 },
    { w: 'our', s: 4.26, e: 4.38 }, { w: 'to', s: 7.6, e: 7.78 }, { w: 'keep.', s: 7.78, e: 8.64 }, { w: 'We', s: 8.64, e: 8.76 },
  ];
  // "This year": the sentence before it is left out, the next word of the same breath comes along.
  assert.deepEqual(listenSpan(real, 'This year'), { start: 3.58, end: 4.43 });
  // "to keep": stops after the word, not after the pause, and does not run into "We".
  assert.deepEqual(listenSpan(real, 'to keep'), { start: 7.56, end: 8.63 });
});

test('listenSpan gives up on word times that are not numbers', () => {
  const broken = [{ w: 'I', s: NaN, e: NaN }, { w: 'go', s: NaN, e: NaN }] as Word[];
  assert.equal(listenSpan(broken, 'I go'), null);
});

test('heardMarks colours an extra word and counts the asked words that were heard', () => {
  const r = heardMarks('I went to the bank yesterday.', 'I was went to the bank yesterday');
  assert.deepEqual(r.words.filter((w) => !w.ok).map((w) => w.text), ['was']);
  assert.deepEqual([r.right, r.total], [6, 6]);
});

test('heardMarks counts a missing or changed word, keeps punctuation and never blames a hesitation', () => {
  const r = heardMarks('My friends were waiting', 'Um, my friends was waiting.');
  assert.equal(r.words.map((w) => w.text).join(' '), 'Um, my friends was waiting.');
  assert.deepEqual(r.words.map((w) => w.ok), [true, true, true, false, true]);
  assert.deepEqual([r.right, r.total], [3, 4]);
  assert.deepEqual(heardMarks('I went home', ''), { words: [], right: 0, total: 3 });
});
