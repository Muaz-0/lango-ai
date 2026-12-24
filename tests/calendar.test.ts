// The calendar rules: which Google events count as meetings, which meeting is next, when to remind, and what
// is said after a meeting. No network and no AI: the Google answers and the sessions here are made up for the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOf, cleanEvents, dayMeetings, fromGoogle, isStale, lastEnded, minutesUntil, nextMeeting, nextWake, phaseOf, recapOf, sceneFor, sessionsIn, REMIND_BEFORE } from '../src/lib/calendar.ts';

const MIN = 60000;
const T0 = Date.parse('2026-12-24T09:00:00Z');
const iso = (t: number) => new Date(t).toISOString();
const g = (id: string, start: number, mins: number, extra: object = {}) => ({ id, summary: `Meeting ${id}`, status: 'confirmed', start: { dateTime: iso(start) }, end: { dateTime: iso(start + mins * MIN) }, attendees: [{ self: true, responseStatus: 'accepted' }, { responseStatus: 'accepted' }], ...extra });
const session = (id: string, at: number, a: object = {}, extra: object = {}) => ({ id, createdAt: at, context: 'professional', source: 'voice', durationSec: 60, transcript: 'x', segments: [], wordCount: 50, analysis: { overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 5, fluency: 5, clarity: 5 }, summary: '', fillers: [], grammar: [], vocabulary: [], pronunciation: [], strengths: [], nextStep: '', improved: '', engine: 'ai', ...a }, ...extra }) as any;

test('only real meetings are kept from a Google answer', () => {
  const list = fromGoogle([
    g('b', T0 + 60 * MIN, 30),
    g('a', T0, 15),
    g('allday', T0, 30, { start: { date: '2026-12-24' }, end: { date: '2026-12-25' } }),
    g('cancelled', T0, 30, { status: 'cancelled' }),
    g('declined', T0, 30, { attendees: [{ self: true, responseStatus: 'declined' }, {}] }),
    g('focus', T0, 30, { eventType: 'focusTime' }),
    g('alone', T0, 30, { attendees: undefined }),
    g('call', T0 + 120 * MIN, 30, { attendees: undefined, hangoutLink: 'https://meet.google.com/x' }),
    g('a', T0, 15),
    { id: 'broken' }, null, 'text',
  ]);
  assert.deepEqual(list.map((e) => e.id), ['a', 'b', 'call']);
  assert.equal(list[0].title, 'Meeting a');
  assert.deepEqual(fromGoogle(undefined), []);
  assert.equal(fromGoogle([g('long', T0, 30, { summary: 'x'.repeat(200) })])[0].title.length, 80);
  assert.equal(fromGoogle([g('untitled', T0, 30, { summary: undefined })])[0].title, '');
});

test('saved meetings that are malformed are dropped', () => {
  assert.deepEqual(cleanEvents([{ id: 'a', title: 't', start: 1, end: 2 }, { id: 'b', title: 't', start: 2, end: 2 }, { id: 3 }, null]), [{ id: 'a', title: 't', start: 1, end: 2 }]);
  assert.deepEqual(cleanEvents('nope'), []);
});

const A = { id: 'a', title: 'Daily stand-up', start: T0, end: T0 + 15 * MIN };
const B = { id: 'b', title: 'Client call', start: T0 + 60 * MIN, end: T0 + 90 * MIN };

test('phases, the next meeting and the one that just ended', () => {
  assert.equal(phaseOf(A, T0 - 11 * MIN), 'later');
  assert.equal(phaseOf(A, T0 - REMIND_BEFORE), 'soon');
  assert.equal(phaseOf(A, T0), 'now');
  assert.equal(phaseOf(A, A.end), 'over');
  assert.equal(nextMeeting([B, A], T0 - MIN)?.id, 'a');
  assert.equal(nextMeeting([B, A], T0 + 5 * MIN)?.id, 'a');
  assert.equal(nextMeeting([B, A], T0 + 20 * MIN)?.id, 'b');
  assert.equal(nextMeeting([B, A], B.end), null);
  assert.equal(lastEnded([A, B], T0 + 20 * MIN)?.id, 'a');
  assert.equal(lastEnded([A, B], T0 + 5 * MIN), null);
  assert.equal(lastEnded([A], A.end + 4 * 60 * MIN), null);
  assert.equal(minutesUntil(T0, T0 - 20000), 1);
  assert.equal(minutesUntil(T0, T0 - 9.5 * MIN), 10);
});

test('the app wakes for the next reminder or the end of a meeting, whichever is first', () => {
  assert.deepEqual(nextWake([A, B], T0 - 30 * MIN), { at: T0 - REMIND_BEFORE, kind: 'remind', event: A });
  assert.deepEqual(nextWake([A, B], T0), { at: A.end + 3 * MIN, kind: 'recap', event: A });
  assert.deepEqual(nextWake([A, B], T0 + 30 * MIN), { at: B.start - REMIND_BEFORE, kind: 'remind', event: B });
  assert.equal(nextWake([A, B], B.end + 10 * MIN), null);
});

test('what was heard in a meeting: voice sessions said during it, nothing else', () => {
  // durationSec is 60: a session stamped at T was said from T - 1 min.
  const list = [session('in', T0 + 5 * MIN), session('ending', A.end + 30000), session('after', A.end + 12 * MIN), session('before', T0 - 7 * MIN), session('talk', T0 + 5 * MIN, {}, { source: 'talk' }), session('sample', T0 + 5 * MIN, {}, { source: 'sample' })];
  assert.deepEqual(sessionsIn(A, list).map((s) => s.id), ['in', 'ending']);
});

test('something recorded after a meeting, or in the next one, is not that meeting', () => {
  // A recording made by hand 12 minutes after the meeting ended.
  assert.equal(recapOf(A, [session('later', A.end + 12 * MIN, { grammar: [{ quote: 'a', fix: 'b', explanation: '', issue: '', time: 0 }] })]), null);
  // Back to back: a five minute Live Coach session from the end of the first, saved two minutes into the second.
  const next = { id: 'n', title: 'Next', start: A.end, end: A.end + 30 * MIN };
  const tail = session('tail', A.end + 2 * MIN, {}, { durationSec: 300, live: true });
  assert.equal(recapOf(A, [tail])?.sessions, 1);
  assert.equal(recapOf(next, [tail]), null);
});

test('"nothing to correct" is only for speech the AI coach analysed', () => {
  assert.equal(recapOf(A, [session('ai', T0 + 5 * MIN)])?.analysed, true);
  assert.equal(recapOf(A, [session('off', T0 + 5 * MIN, { engine: 'offline' })])?.analysed, false);
});

test('after a meeting: something said well first, then one correction, only from saved coaching', () => {
  const s1 = session('s1', T0 + 5 * MIN, { strengths: ['', 'You explained the delay clearly.'], grammar: [{ quote: 'I have went', fix: 'I have gone', explanation: 'Past participle.', issue: 'Tense', time: 1 }] });
  const s2 = session('s2', T0 + 10 * MIN, { strengths: ['Good pace.'], grammar: [{ quote: 'he go', fix: 'he goes', explanation: '', issue: '', time: 1 }] });
  assert.deepEqual(recapOf(A, [s1, s2]), { sessions: 2, analysed: true, words: 100, well: 'You explained the delay clearly.', fix: { quote: 'I have went', better: 'I have gone', why: 'Past participle.', sessionId: 's1' } });
  // A better word is offered when there is no grammar correction.
  const v = session('v', T0 + 5 * MIN, { vocabulary: [{ quote: 'very big', better: 'huge', explanation: 'Stronger.', time: 1 }] });
  assert.deepEqual(recapOf(A, [v])?.fix, { quote: 'very big', better: 'huge', why: 'Stronger.', sessionId: 'v' });
  assert.equal(recapOf(A, [v])?.well, null);
});

test('nothing is made up for a meeting Lango did not hear', () => {
  assert.equal(recapOf(A, []), null);
  assert.equal(recapOf(A, [session('other', T0 + 5 * 60 * MIN)]), null);
  const clean = recapOf(A, [session('clean', T0 + 5 * MIN)]);
  assert.deepEqual(clean, { sessions: 1, analysed: true, words: 50, well: null, fix: null });
});

test('the meetings of one day', () => {
  const day = new Date(T0); day.setHours(0, 0, 0, 0);
  const tomorrow = { id: 't', title: 'Later', start: day.getTime() + 30 * 60 * MIN, end: day.getTime() + 31 * 60 * MIN };
  const list = dayMeetings([A, B, tomorrow], [session('in', T0 + 5 * MIN)], day.getTime());
  assert.deepEqual(list.map((m) => [m.event.id, m.recap?.sessions ?? 0]), [['a', 1], ['b', 0]]);
});

test('a rehearsal is suggested from the title, or none', () => {
  assert.equal(sceneFor('Daily stand-up'), 'standup');
  assert.equal(sceneFor('Team Standup'), 'standup');
  assert.equal(sceneFor('1:1 Sara / Omar'), 'manager');
  assert.equal(sceneFor('Client call: delivery'), 'client');
  assert.equal(sceneFor('Pitch to the board'), 'idea');
  assert.equal(sceneFor('Lunch'), null);
  assert.equal(sceneFor(''), null);
});

test('how old the saved calendar is', () => {
  assert.deepEqual(ageOf(T0, T0 + MIN), { text: 'Updated just now' });
  assert.deepEqual(ageOf(T0, T0 + 12 * MIN), { text: 'Updated {n} min ago', vars: { n: 12 } });
  assert.deepEqual(ageOf(T0, T0 + 60 * MIN), { text: 'Updated 1 hour ago' });
  assert.deepEqual(ageOf(T0, T0 + 5 * 60 * MIN), { text: 'Updated {n} hours ago', vars: { n: 5 } });
  assert.deepEqual(ageOf(T0, T0 + 30 * 60 * MIN), { text: 'Updated yesterday' });
  assert.deepEqual(ageOf(T0, T0 + 80 * 60 * MIN), { text: 'Updated {n} days ago', vars: { n: 3 } });
  assert.equal(isStale(T0, T0 + 23 * 60 * MIN), false);
  assert.equal(isStale(T0, T0 + 25 * 60 * MIN), true);
});
