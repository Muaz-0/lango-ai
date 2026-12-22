// The week on Home and in the weekly report: every number comes from saved sessions and practice answers,
// rings close only against a real last week, and rates are never shown on too few words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayDots, MIN_RATE_WORDS, rings, totals, weekCard, weekRanges, weekReport } from '../src/lib/week.ts';
import { emptyLearning, ingest, mistakesIn, recordAttempt } from '../src/lib/skills.ts';
import type { Learning, Mastery, Session } from '../src/lib/types.ts';

const DAY = 86400000;
const NOW = new Date(2026, 11, 17, 15, 0).getTime(); // a Thursday afternoon

type Opt = Partial<{ source: Session['source']; fillers: number; engine: 'ai' | 'offline'; sec: number | null; pron: number; vocab: number; quote: string; fix: string }>;
function session(id: string, at: number, words = 200, o: Opt = {}): Session {
  const quote = o.quote ?? 'I go to the shop yesterday';
  const fix = o.fix ?? 'I went to the shop yesterday';
  return {
    id, createdAt: at, context: 'casual', source: o.source ?? 'voice', durationSec: o.sec === undefined ? 120 : o.sec, transcript: quote, segments: [], wordCount: words,
    analysis: { overall: 6, level: 'B1', scores: { grammar: 6, vocabulary: 7, fluency: 5, clarity: 6 }, summary: '', fillers: o.fillers ? [{ word: 'um', count: o.fillers }] : [],
      grammar: [{ quote, issue: 'Past tense', fix, explanation: 'Past', time: null, category: 'tense' }],
      vocabulary: Array.from({ length: o.vocab ?? 0 }, (_, i) => ({ quote: `good thing ${i}`, better: `useful item ${i}`, explanation: '', time: null })),
      pronunciation: Array.from({ length: o.pron ?? 0 }, () => ({ word: 'thought', tip: 'th', time: null })),
      strengths: [], nextStep: '', improved: '', engine: o.engine ?? 'ai' },
  };
}
const learn = (list: Session[]): Learning => list.reduce((l, s) => ingest(l, s, s.createdAt), emptyLearning());

test('the week is today and the six days before it; last week is the seven days before that', () => {
  const r = weekRanges(NOW);
  assert.equal(new Date(r.now.from).getHours(), 0);
  assert.equal(new Date(r.now.from).getDate(), 11);
  assert.equal(new Date(r.now.to).getDate(), 18);
  assert.equal(r.before.to, r.now.from);
  assert.equal(new Date(r.before.from).getDate(), 4);
});

test('nothing saved: zeros, no rates, rings with no fill and no reference', () => {
  const c = weekCard([], emptyLearning(), NOW);
  assert.equal(c.started, false);
  assert.equal(c.hasBefore, false);
  assert.equal(c.now.sessions, 0);
  assert.deepEqual(c.now.per1000, { fillers: null, grammar: null, vocabulary: null, pronunciation: null });
  for (const r of c.rings) assert.deepEqual([r.value, r.before, r.fill], [0, null, null]);
  assert.equal(c.days.length, 7);
  assert.equal(c.days.filter((d) => d.sessions).length, 0);
  assert.equal(c.days[6].isToday, true);
});

test('first week with recordings: real totals, but still no fill because there is no last week', () => {
  const s = [session('a', NOW - 1000), session('b', NOW - 2 * DAY)];
  const c = weekCard(s, emptyLearning(), NOW);
  assert.equal(c.started, true);
  assert.equal(c.hasBefore, false);
  const speaking = c.rings.find((r) => r.key === 'speaking')!;
  assert.equal(speaking.value, 240);
  assert.equal(speaking.fill, null);
  assert.equal(speaking.before, null);
});

test('rings fill against last week and stop at full', () => {
  const s = [
    session('n1', NOW - 1000, 200, { sec: 60 }),
    session('p1', NOW - 8 * DAY, 200, { sec: 120 }), session('p2', NOW - 9 * DAY, 200, { sec: 120 }),
    session('sample', NOW - 500, 900, { source: 'sample' }),
  ];
  const c = weekCard(s, emptyLearning(), NOW);
  const [speaking, sessions, practice] = c.rings;
  assert.deepEqual([speaking.value, speaking.before, speaking.fill], [60, 240, 0.25]);
  assert.deepEqual([sessions.value, sessions.before, sessions.fill], [1, 2, 0.5]);
  // No practice answers last week: nothing to compare with, so no fill is invented.
  assert.deepEqual([practice.value, practice.before, practice.fill], [0, null, null]);
  const more = rings({ ...c.now, sessions: 5 }, c.before).find((r) => r.key === 'sessions')!;
  assert.equal(more.fill, 1);
});

test('practice ring counts practice answers, not right words heard in a recording', () => {
  const s = [session('a', NOW - 2 * DAY), session('old', NOW - 9 * DAY)];
  let l = learn(s);
  const id = l.skills[0].id;
  l = recordAttempt(l, id, { id: 't1', at: NOW - DAY, via: 'voice', ok: true, answer: 'I went', prompt: 'p1' }, NOW - DAY);
  l = recordAttempt(l, id, { id: 't2', at: NOW - DAY + 5, via: 'text', ok: false, answer: 'I go', prompt: 'p2' }, NOW - DAY);
  l = recordAttempt(l, id, { id: 't3', at: NOW - 1000, via: 'recording', ok: true, answer: 'I went' }, NOW);
  l = recordAttempt(l, id, { id: 't0', at: NOW - 8 * DAY, via: 'voice', ok: true, answer: 'I went', prompt: 'p0' }, NOW - 8 * DAY);
  const c = weekCard(s, l, NOW);
  assert.equal(c.now.practiced, 2);
  assert.equal(c.now.practicedRight, 1);
  const practice = c.rings.find((r) => r.key === 'practice')!;
  assert.deepEqual([practice.value, practice.before, practice.fill], [2, 1, 1]);
});

test('counts and rates come from analysed sessions only; rates are per 1,000 words', () => {
  const s = [
    session('a', NOW - 1000, 600, { fillers: 9, vocab: 3, pron: 2 }),
    session('b', NOW - DAY, 400, { fillers: 3 }),
    session('off', NOW - DAY - 5, 500, { fillers: 50, engine: 'offline' }),
    session('typed', NOW - 2 * DAY, 100, { source: 'text', sec: null, pron: 4 }),
  ];
  const t = totals(s, emptyLearning(), weekRanges(NOW).now);
  assert.equal(t.sessions, 4);
  assert.equal(t.spokenSessions, 3);
  assert.equal(t.typedSessions, 1);
  assert.equal(t.words, 1500, 'spoken words: typed words are not spoken');
  assert.equal(t.seconds, 360);
  assert.equal(t.days, 3);
  assert.equal(t.analysed, 3);
  assert.equal(t.analysedWords, 1100);
  assert.deepEqual(t.count, { fillers: 12, grammar: 3, vocabulary: 3, pronunciation: 2 });
  assert.equal(t.per1000.fillers, 10.9);
  assert.equal(t.per1000.grammar, 2.7);
  assert.equal(t.per1000.pronunciation, 2, 'pronunciation is measured on spoken words only');
});

test('too few words: no rate, never a made-up one', () => {
  const t = totals([session('a', NOW - 1000, MIN_RATE_WORDS - 1, { fillers: 5 })], emptyLearning(), weekRanges(NOW).now);
  assert.equal(t.count.fillers, 5);
  assert.equal(t.per1000.fillers, null);
});

test('the report compares rates with last week and hides pronunciation when there is none', () => {
  const s = [session('n', NOW - 1000, 1000, { fillers: 12 }), session('p', NOW - 8 * DAY, 500, { fillers: 9 })];
  const w = weekReport(s, learn(s), [], NOW, mistakesIn);
  assert.equal(w.hasBefore, true);
  assert.deepEqual(w.rates.map((r) => r.key), ['fillers', 'grammar', 'vocabulary']);
  assert.deepEqual(w.rates[0], { key: 'fillers', now: 12, before: 18 });
  const withPron = weekReport([...s, session('q', NOW - 9 * DAY, 300, { pron: 1 })], emptyLearning(), [], NOW, mistakesIn);
  assert.equal(withPron.rates.some((r) => r.key === 'pronunciation'), true);
});

test('first week: no comparison is offered', () => {
  const s = [session('n', NOW - 1000, 1000, { fillers: 12 })];
  const w = weekReport(s, learn(s), [], NOW, mistakesIn);
  assert.equal(w.hasBefore, false);
  assert.equal(w.rates[0].before, null);
  assert.equal(w.rates[0].now, 12);
});

test('repeated, corrected and still to improve are kept apart', () => {
  const s = [
    session('a', NOW - 3 * DAY), session('b', NOW - 2 * DAY), session('c', NOW - DAY, 200, { fillers: 7 }),
    session('d', NOW - DAY + 9, 200, { quote: 'she have a car', fix: 'she has a car' }),
    session('old', NOW - 10 * DAY, 200, { quote: 'he do not know', fix: 'he does not know' }),
  ];
  let l = learn(s);
  const tense = l.skills.find((k) => k.examples.some((e) => e.sessionId === 'a'))!;
  l = recordAttempt(l, tense.id, { id: 't1', at: NOW - 1000, via: 'voice', ok: true, answer: 'I went', prompt: 'p1' }, NOW);
  const w = weekReport(s, l, [], NOW, mistakesIn);
  assert.equal(w.repeated[0].id.includes('filler'), true, 'seven fillers is the most frequent');
  assert.equal(w.repeated[0].times, 7);
  const heard = w.repeated.find((x) => x.id === tense.id)!;
  assert.deepEqual([heard.times, heard.sessions, heard.practicedRight], [3, 3, true]);
  assert.equal(w.repeated.some((x) => x.skill?.examples.some((e) => e.sessionId === 'old') && !x.skill.examples.some((e) => e.sessionId !== 'old')), false, 'last week is not this week');
  assert.deepEqual(w.corrected.map((c) => [c.skill.id, c.right, c.tries]), [[tense.id, 1, 1]]);
  assert.equal(w.still.some((x) => x.id === tense.id), false);
  assert.equal(w.still.length, w.repeated.length - 1);
  assert.equal(w.mastered.length, 0, 'one right answer is never mastery');
});

test('fixes said right and paragraphs mastered count only inside the week', () => {
  const item = (verifiedAt: number) => ({ quote: 'a', fix: 'b', issue: '', explanation: '', span: null, attempts: 1, misses: 0, hints: 0, verified: true, verifiedAt });
  const m: Mastery[] = [
    { id: 'm1', sessionId: 'a', target: 'en', createdAt: NOW - DAY, updatedAt: NOW, original: '', corrected: '', originalAudio: null, items: [item(NOW - 1000), item(NOW - 9 * DAY)], status: 'mastered', completedAt: NOW - 500 },
    { id: 'm2', sessionId: 'b', target: 'en', createdAt: NOW - 20 * DAY, updatedAt: NOW, original: '', corrected: '', originalAudio: null, items: [item(NOW - 20 * DAY)], status: 'mastered', completedAt: NOW - 19 * DAY },
  ];
  const w = weekReport([session('a', NOW - DAY)], emptyLearning(), m, NOW, mistakesIn);
  assert.equal(w.fixesVerified, 1);
  assert.equal(w.paragraphsMastered, 1);
});

test('day dots mark the days that really had a session', () => {
  const d = dayDots([session('a', NOW - 1000), session('b', NOW - 3 * DAY), session('s', NOW - 2 * DAY, 10, { source: 'sample' })], NOW);
  assert.deepEqual(d.map((x) => x.sessions), [0, 0, 0, 1, 0, 0, 1]);
  assert.equal(d[6].day, 4, 'Thursday is last');
});
