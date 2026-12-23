import test from 'node:test';
import assert from 'node:assert/strict';
import { addPart, endTalk, EMPTY_TALK, MAX_TALK_SEC, MIN_PART_WORDS, MIN_TALK_WORDS } from '../src/lib/liveBuffer.ts';

const part = (words: number, sec = 120) => ({ text: Array.from({ length: words }, (_, i) => `w${i}`).join(' '), words, sec });

test('speech is kept until the conversation ends', () => {
  const a = addPart(EMPTY_TALK, part(40));
  assert.equal(a.talk, null);
  assert.equal(a.open.words, 40);
  const b = addPart(a.open, part(30));
  assert.equal(b.talk, null);
  assert.equal(b.open.words, 70);
  assert.equal(b.open.sec, 240);
});

test('a quiet part ends the conversation and it is coached once', () => {
  const a = addPart(EMPTY_TALK, part(60));
  const b = addPart(a.open, part(MIN_PART_WORDS - 1));
  assert.equal(b.talk?.words, 60);
  assert.deepEqual(b.open, EMPTY_TALK);
  const c = addPart(b.open, part(0));
  assert.equal(c.talk, null);
});

test('a few words between silences are never coached', () => {
  const a = addPart(EMPTY_TALK, part(MIN_TALK_WORDS - 1));
  assert.equal(addPart(a.open, part(0)).talk, null);
  assert.equal(endTalk(a.open), null);
});

test('a long conversation is coached without waiting for silence', () => {
  let open = EMPTY_TALK;
  let talks = 0;
  for (let i = 0; i < 6; i++) { const r = addPart(open, part(50, MAX_TALK_SEC / 5)); open = r.open; if (r.talk) talks++; }
  assert.equal(talks, 1);
  assert.equal(open.words, 50);
});

test('turning off coaches what is still open, if it is enough', () => {
  const a = addPart(EMPTY_TALK, part(MIN_TALK_WORDS));
  assert.equal(endTalk(a.open)?.words, MIN_TALK_WORDS);
  assert.equal(endTalk(EMPTY_TALK), null);
});
