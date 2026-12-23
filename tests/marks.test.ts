import { test } from 'node:test';
import assert from 'node:assert/strict';
import { around, markRuns, shorten } from '../src/lib/words.ts';

const text = 'Um, we was playing football. Yesterday I go to school, um, by bus. It was very big.';
const fillers = [{ text: 'Um', filler: true }, { text: ', we was playing football. Yesterday I go to school, ', filler: false }, { text: 'um', filler: true }, { text: ', by bus. It was very big.', filler: false }];
const marked = (runs: { text: string; kind: string | null; ref: number }[]) => runs.filter((r) => r.kind).map((r) => `${r.kind}:${r.ref}:${r.text}`);

test('marks each mistake where it was said, and keeps every character', () => {
  const runs = markRuns(text, [{ quote: 'We was playing' }, { quote: 'yesterday i go' }], [{ quote: 'very big' }], fillers);
  assert.equal(runs.map((r) => r.text).join(''), text);
  assert.deepEqual(marked(runs), ['filler:0:Um', 'grammar:0:we was playing', 'grammar:1:Yesterday I go', 'filler:1:um', 'vocabulary:0:very big']);
});

test('a quote that was never said marks nothing', () => {
  const runs = markRuns(text, [{ quote: 'completely different words' }, { quote: '' }], [], []);
  assert.deepEqual(marked(runs), []);
  assert.equal(runs.map((r) => r.text).join(''), text);
});

test('the same mistake made twice is marked in both places', () => {
  const runs = markRuns('I go there and then I go home.', [{ quote: 'I go' }, { quote: 'I go' }], [], []);
  assert.deepEqual(marked(runs), ['grammar:0:I go', 'grammar:1:I go']);
});

test('a filler keeps its own colour inside a sentence with a mistake', () => {
  const runs = markRuns('we um was late', [{ quote: 'we um was' }], [], [{ text: 'we ', filler: false }, { text: 'um', filler: true }, { text: ' was late', filler: false }]);
  assert.deepEqual(marked(runs), ['grammar:0:we ', 'filler:0:um', 'grammar:0: was']);
});

test('Arabic quotes are found and marked', () => {
  const runs = markRuns('أنا يعني ذهب إلى المدرسة أمس', [{ quote: 'ذهب إلى المدرسة' }], [], []);
  assert.deepEqual(marked(runs), ['grammar:0:ذهب إلى المدرسة']);
});

test('around gives the neighbouring words, and shorten cuts at a space', () => {
  assert.equal(around(text, text.indexOf('um, by'), 2), 'to school um by bus');
  const runs = shorten(markRuns(text, [{ quote: 'We was playing' }], [], []), 20);
  assert.equal(runs.map((r) => r.text).join(''), 'Um, we was playing');
});
