// What Home says: every number and sentence must come from saved data, and say nothing when there is none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biggestImprovement, dayDetail, todayNumbers, todaysWin, trendOf, weekDays, weekStart } from '../src/lib/home.ts';
import { emptyLearning, ingest, recordAttempt } from '../src/lib/skills.ts';
import type { Session } from '../src/lib/types.ts';

const DAY = 86400000;
const NOW = new Date(2026, 11, 17, 15, 0).getTime(); // a Thursday afternoon

function session(id: string, at: number, words = 50, o: Partial<{ source: Session['source']; fillers: number }> = {}): Session {
  return {
    id, createdAt: at, context: 'casual', source: o.source ?? 'voice', durationSec: 30, transcript: 'I go to the shop yesterday', segments: [], wordCount: words,
    analysis: { overall: 6, level: 'B1', scores: { grammar: 6, vocabulary: 6, fluency: 6, clarity: 6 }, summary: '', fillers: o.fillers ? [{ word: 'um', count: o.fillers }] : [],
      grammar: [{ quote: 'I go to the shop yesterday', issue: 'Past tense', fix: 'I went to the shop yesterday', explanation: 'Past', time: null, category: 'tense' }],
      vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', engine: 'ai' },
  };
}

test('no data: a welcome, never an invented win', () => {
  const w = todaysWin([], emptyLearning(), { now: null, before: null }, NOW);
  assert.equal(w.welcome, true);
  assert.match(w.text, /Every great speaker/);
  assert.equal(biggestImprovement(emptyLearning(), 'en', { fillersPer100: { now: null, before: null }, grammarPer100: { now: null, before: null } }, NOW), null);
});

test('words spoken today is the real total of today only', () => {
  const s = [session('a', NOW - 1000, 120), session('b', NOW - 2000, 30), session('old', NOW - 3 * DAY, 999), session('sample', NOW - 10, 500, { source: 'sample' })];
  const w = todaysWin(s, emptyLearning(), { now: null, before: null }, NOW);
  assert.equal(w.vars?.n, 150);
});

test('filler win only when the rate really dropped', () => {
  const up = todaysWin([session('x', NOW - 3 * DAY)], emptyLearning(), { now: 4, before: 3 }, NOW);
  assert.notEqual(up.icon, 'trending-down');
  const down = todaysWin([session('x', NOW - 3 * DAY)], emptyLearning(), { now: 2, before: 3.5 }, NOW);
  assert.equal(down.icon, 'trending-down');
  assert.deepEqual(down.vars, { now: 2, before: 3.5 });
});

test('the week runs Monday to Sunday and marks days still to come', () => {
  const days = weekDays([session('a', NOW - 1000, 80), session('b', NOW - 2 * DAY, 40)], emptyLearning(), NOW);
  assert.equal(days.length, 7);
  assert.equal(days[0].day, 1, 'Monday first');
  assert.equal(days[6].day, 0, 'Sunday last');
  assert.equal(days[0].start, weekStart(NOW));
  const today = days.find((d) => d.isToday)!;
  assert.equal(today.words, 80);
  assert.equal(days.filter((d) => d.future).length, 3, 'Friday to Sunday');
  assert.equal(days.reduce((a, d) => a + d.words, 0), 120);
});

test('practice answers count on their day; the improved target is listed', () => {
  const s = session('a', NOW - 2 * DAY);
  let l = ingest(emptyLearning(), s, s.createdAt);
  const id = l.skills[0].id;
  l = recordAttempt(l, id, { id: 'p1', at: NOW - 500, via: 'voice', ok: true, answer: 'I went' }, NOW - 500);
  const today = weekDays([s], l, NOW).find((d) => d.isToday)!;
  assert.equal(today.practiced, 1);
  assert.equal(today.practicedRight, 1);
  const detail = dayDetail([s], l, today.start);
  assert.equal(detail.improved[0].id, id);
  assert.equal(trendOf(l.skills[0], NOW), 'better');
});

test('a new mistake from this week is marked new, not improving', () => {
  const s = session('a', NOW - DAY);
  const l = ingest(emptyLearning(), s, s.createdAt);
  assert.equal(trendOf(l.skills[0], NOW), 'new');
});

test('today in numbers: only today, never the sample, fillers apart from mistakes', () => {
  const s = [session('a', NOW - 1000, 120, { fillers: 3 }), session('b', NOW - 2000, 30), session('old', NOW - 3 * DAY, 999, { fillers: 9 }), session('sample', NOW - 10, 500, { source: 'sample', fillers: 5 })];
  assert.deepEqual(todayNumbers(s, NOW), { sessions: 2, words: 150, mistakes: 2, fillers: 3 });
  assert.deepEqual(todayNumbers([session('old', NOW - 3 * DAY)], NOW), { sessions: 0, words: 0, mistakes: null, fillers: 0 });
  // A session the coach could not analyse has no corrections to count: no "0 mistakes" for it.
  const failed = session('f', NOW - 500, 40);
  failed.analysis = { ...failed.analysis, engine: 'offline', grammar: [] };
  assert.equal(todayNumbers([failed], NOW).mistakes, null);
  assert.equal(todayNumbers([failed, session('a', NOW - 1000, 120)], NOW).mistakes, 1);
});
