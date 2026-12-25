import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beforeAfter, board, buildLearning, droppedAudio, emptyLearning, forgetSession, ingest, keyOf, mergeLearning, learningForUpload, priority, recordAttempt, setConfident, setWhy, shownStatus, statusOf, SCHEDULE, planOf, recurring, setPlanned, todayCards } from '../src/lib/skills.ts';
import type { Learning, Session, SkillAttempt } from '../src/lib/types.ts';

const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 1, 12);
const LONG = 'so yesterday we went to the park with my family and then we had lunch together near the river and after that we walked home slowly because the weather was really nice and warm';

function session(id: string, day: number, grammar: { quote: string; fix: string; category?: string; rule?: string }[], o: Partial<Session> & { text?: string; engine?: 'ai' | 'offline'; fillers?: { word: string; count: number }[]; vocabulary?: { quote: string; better: string }[] } = {}): Session {
  return {
    id, createdAt: T0 + day * DAY, context: 'casual', source: 'voice', durationSec: 30, transcript: o.text ?? grammar.map((g) => g.quote).join('. '), segments: [], wordCount: 40,
    analysis: {
      overall: 6, level: 'B1', scores: { grammar: 6, vocabulary: 6, fluency: 6, clarity: 6 }, summary: '', fillers: o.fillers || [], pronunciation: [], strengths: [], nextStep: '', improved: '', engine: o.engine || 'ai',
      grammar: grammar.map((g) => ({ ...g, issue: 'x', explanation: 'because', time: null })) as Session['analysis']['grammar'],
      vocabulary: (o.vocabulary || []).map((v) => ({ ...v, explanation: '', time: null })),
    },
    ...(o.audio ? { audio: o.audio } : null), ...(o.words ? { words: o.words } : null), ...(o.skillId ? { skillId: o.skillId } : null), ...(o.source ? { source: o.source } : null), ...(o.target ? { target: o.target } : null),
  } as Session;
}
const answer = (n: number, day: number, ok: boolean, o: Partial<SkillAttempt> = {}): SkillAttempt => ({ id: `a${n}`, at: T0 + day * DAY, via: 'voice', ok, prompt: `sentence number ${n} about topic ${n}`, answer: 'x', ...o });
const WAS = 'en:agreement:was>were';

test('the same mistake in different sentences is one learning target', () => {
  const a = keyOf('en', { quote: 'We was playing', fix: 'We were playing' });
  const b = keyOf('en', { quote: 'They was working', fix: 'They were working' });
  const c = keyOf('en', { quote: 'My friends was waiting', fix: 'My friends were waiting' });
  assert.equal(a?.id, WAS);
  assert.equal(b?.id, WAS);
  assert.equal(c?.id, WAS);
  assert.equal(a?.before, 'was');
  assert.equal(a?.after, 'were');
});

test('categories: articles, prepositions, tense and the coach\'s own category', () => {
  assert.equal(keyOf('en', { quote: 'I have car', fix: 'I have a car' })?.id, 'en:article:0>a');
  assert.equal(keyOf('en', { quote: 'I am good in math', fix: 'I am good at math' })?.id, 'en:preposition:in>at');
  // Different verbs, same habit: one past tense target.
  assert.equal(keyOf('en', { quote: 'Yesterday I go home', fix: 'Yesterday I went home' })?.id, 'en:tense:past');
  assert.equal(keyOf('en', { quote: 'Last week I eat there', fix: 'Last week I ate there' })?.id, 'en:tense:past');
  assert.equal(keyOf('en', { quote: 'I live here since 2020', fix: 'I have lived here since 2020', category: 'tense', rule: 'Present perfect with since' })?.id, 'en:tense:present-perfect');
  // The coach's category wins over the guess, and a fix that changes nothing is not a mistake.
  assert.equal(keyOf('fr', { quote: 'je suis allé à le marché', fix: 'je suis allé au marché', category: 'article' })?.id, 'fr:article:à_le>au');
  assert.equal(keyOf('en', { quote: 'I went home.', fix: 'I went home' }), null);
});

test('occurrences and sessions are counted once, also when a session is read twice', () => {
  const s1 = session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }, { quote: 'they was late', fix: 'they were late' }]);
  const s2 = session('s2', 1, [{ quote: 'My friends was waiting', fix: 'My friends were waiting' }]);
  let l = buildLearning([s2, s1]);
  const sk = l.skills.find((x) => x.id === WAS)!;
  assert.equal(l.skills.length, 1);
  assert.equal(sk.count, 3);
  assert.equal(sk.from.length, 2);
  assert.equal(sk.firstAt, s1.createdAt);
  assert.equal(sk.lastAt, s2.createdAt);
  assert.equal(sk.examples[0].sessionId, 's2');
  assert.deepEqual(l.seen.sort(), ['s1', 's2']);
  // The same session again (analysed again) changes nothing.
  l = ingest(l, s1);
  assert.equal(l.skills.find((x) => x.id === WAS)!.count, 3);
  // Samples never count.
  assert.equal(ingest(emptyLearning(), session('demo', 0, [{ quote: 'We was', fix: 'We were' }], { source: 'sample' })).skills.length, 0);
});

test('the link to the recording is kept: session id and the exact seconds', () => {
  const s = session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }], { audio: 'idb:session-s1' });
  s.analysis.grammar[0].span = { start: 2.1, end: 3.4 };
  const sk = ingest(emptyLearning(), s).skills[0];
  assert.deepEqual(sk.examples[0], { sessionId: 's1', at: s.createdAt, quote: 'We was playing', fix: 'We were playing', why: 'because', span: { start: 2.1, end: 3.4 }, kind: 'grammar' });
});

test('one right answer is not mastery, and "I\'m confident" is not mastery either', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  assert.equal(l.skills[0].status, 'discovered');
  l = recordAttempt(l, WAS, answer(1, 1, true));
  assert.equal(l.skills[0].status, 'learning');
  l = setConfident(l, WAS, T0 + 1 * DAY);
  assert.equal(l.skills[0].status, 'learning');
  assert.equal(shownStatus(l.skills[0], T0 + 1 * DAY), 'confident');
  l = recordAttempt(l, WAS, answer(2, 1, true));
  assert.equal(l.skills[0].status, 'improving');
  // Three right answers on one day, no real recording yet: still not mastered.
  l = recordAttempt(l, WAS, answer(3, 1, true));
  assert.equal(statusOf(l.skills[0]), 'improving');
});

test('mastery needs different sentences, different days, a real recording and a delayed correct use', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  l = recordAttempt(l, WAS, answer(1, 1, true));
  l = recordAttempt(l, WAS, answer(2, 1, true));
  l = recordAttempt(l, WAS, answer(3, 2, true));
  assert.equal(l.skills[0].status, 'improving');
  // A recording now would not be enough: the practice answers are only one day apart.
  assert.equal(ingest(l, session('early', 3, [], { text: `${LONG} and we were very happy` })).skills[0].status, 'improving');
  l = recordAttempt(l, WAS, answer(4, 4, true));
  assert.equal(l.skills[0].status, 'improving');
  // A normal recording a day later: "we were" is used and the mistake is not flagged.
  l = ingest(l, session('s2', 5, [], { text: `${LONG} and we were very happy` }));
  const sk = l.skills[0];
  assert.equal(sk.usedRight, 1);
  assert.equal(sk.attempts[0].via, 'recording');
  assert.equal(sk.attempts[0].sessionId, 's2');
  assert.equal(sk.status, 'mastered');
  assert.ok(sk.masteredAt);
});

test('a recording without the right words, a short one, or one the AI did not check gives no credit', () => {
  const base = recordAttempt(ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }])), WAS, answer(1, 1, true));
  assert.equal(ingest(base, session('s2', 3, [], { text: LONG })).skills[0].usedRight, 0);
  assert.equal(ingest(base, session('s3', 3, [], { text: 'my friends were happy' })).skills[0].usedRight, 0);
  assert.equal(ingest(base, session('s4', 3, [], { text: `${LONG} we were happy`, engine: 'offline' })).skills[0].usedRight, 0);
  assert.equal(ingest(base, session('s5', 3, [], { text: `${LONG} we were happy` })).skills[0].usedRight, 1);
  // Typed text and chats are not recordings.
  assert.equal(ingest(base, session('s6', 3, [], { text: `${LONG} we were happy`, source: 'text' })).skills[0].usedRight, 0);
  assert.equal(ingest(base, session('s7', 3, [], { text: `${LONG} we were happy`, source: 'talk' })).skills[0].usedRight, 0);
});

test('a mistake that comes back ends the streak and brings the review forward', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  l = recordAttempt(l, WAS, answer(1, 1, true));
  l = recordAttempt(l, WAS, answer(2, 1, true));
  assert.equal(l.skills[0].streak, 2);
  assert.equal(l.skills[0].reviewAt, T0 + 1 * DAY + SCHEDULE[1] * DAY);
  l = ingest(l, session('s2', 2, [{ quote: 'they was tired', fix: 'they were tired' }]));
  const sk = l.skills[0];
  assert.equal(sk.streak, 0);
  assert.equal(sk.relapses, 1);
  assert.equal(sk.status, 'learning');
  assert.equal(sk.reviewAt, T0 + 3 * DAY);
  assert.equal(shownStatus(sk, T0 + 4 * DAY), 'review');
  // A wrong practice answer does the same.
  const w = recordAttempt(recordAttempt(l, WAS, answer(3, 3, true)), WAS, answer(4, 3, false));
  assert.equal(w.skills[0].streak, 0);
  assert.equal(w.skills[0].wrong, 1);
});

test('priority is not frequency alone', () => {
  const now = T0 + 10 * DAY;
  // Said five times in one old recording, against said twice in two recent recordings.
  const old = ingest(emptyLearning(), session('o', -40, Array.from({ length: 5 }, (_, i) => ({ quote: `I have car ${i}`, fix: `I have a car ${i}` }))));
  const recent = buildLearning([session('r1', 8, [{ quote: 'We was playing', fix: 'We were playing' }]), session('r2', 9, [{ quote: 'they was late', fix: 'they were late' }])]);
  assert.ok(priority(recent.skills[0], now) > priority(old.skills[0], now));
  // Right answers lower it, a relapse raises it again.
  let l = recordAttempt(recordAttempt(recent, WAS, answer(1, 9, true)), WAS, answer(2, 9, true));
  assert.ok(priority(l.skills[0], now) < priority(recent.skills[0], now));
  l = ingest(l, session('r3', 9.5, [{ quote: 'you was right', fix: 'you were right' }]));
  assert.ok(priority(l.skills[0], now) > priority(recent.skills[0], now));
});

test('the board: top mistakes, today, improving, mastered and what is next', () => {
  let l = buildLearning([
    session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }, { quote: 'I have car', fix: 'I have a car' }], { vocabulary: [{ quote: 'very good', better: 'excellent' }] }),
    session('s2', 1, [{ quote: 'they was late', fix: 'they were late' }], { target: 'fr' } as Partial<Session>),
  ]);
  const b = board(l, 'en', T0 + 2 * DAY);
  assert.equal(b.total, 3);
  assert.equal(b.next?.id, WAS);
  assert.ok(b.top.some((s) => s.category === 'vocabulary'));
  assert.equal(board(l, 'fr', T0 + 2 * DAY).total, 1);
  assert.equal(board(emptyLearning(), 'en').next, null);
  l = recordAttempt(recordAttempt(l, WAS, answer(1, 1, true)), WAS, answer(2, 1, true));
  const b2 = board(l, 'en', T0 + 2 * DAY);
  assert.deepEqual(b2.improving.map((s) => s.id), [WAS]);
  assert.ok(!b2.top.some((s) => s.id === WAS));
});

test('fillers become a target at three in one recording, and a clean recording counts for it', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [], { text: LONG, fillers: [{ word: 'like', count: 4 }, { word: 'um', count: 1 }] }));
  assert.deepEqual(l.skills.map((s) => s.id), ['en:filler:like']);
  assert.equal(l.skills[0].count, 4);
  l = ingest(l, session('s2', 1, [], { text: LONG, engine: 'offline', fillers: [] }));
  assert.equal(l.skills[0].usedRight, 1);
});

test('before and after: the first recorded mistake and the latest correct recording, never an invented one', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }], { audio: 'idb:s1' }));
  assert.equal(beforeAfter(l.skills[0]).after, null);
  l = recordAttempt(l, WAS, answer(1, 1, false, { audio: 'idb:try1' }));
  assert.equal(beforeAfter(l.skills[0]).after, null);
  l = recordAttempt(l, WAS, answer(2, 1, true, { via: 'text' }));
  assert.equal(beforeAfter(l.skills[0]).after, null);
  l = recordAttempt(l, WAS, answer(3, 2, true, { audio: 'idb:try3' }));
  const ba = beforeAfter(l.skills[0]);
  assert.equal(ba.before?.sessionId, 's1');
  assert.equal(ba.after?.audio, 'idb:try3');
});

test('sync: recordings stay on the device, answers from both devices are kept', () => {
  let local: Learning = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  local = recordAttempt(local, WAS, answer(1, 1, true, { audio: 'idb:mine' }), T0 + DAY);
  const up = learningForUpload(local)!;
  assert.equal(up.skills[0].attempts[0].audio, null);
  const remote = recordAttempt(up, WAS, answer(2, 2, true), T0 + 2 * DAY);
  const merged = mergeLearning(local, remote)!;
  assert.equal(merged.skills[0].right, 2);
  assert.equal(merged.skills[0].attempts.find((a) => a.id === 'a1')?.audio, 'idb:mine');
  assert.equal(mergeLearning(local, undefined), local);
});

test('a saved explanation stays with its target and changes nothing about the learning', () => {
  const l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  const kept = setWhy(l, WAS, { lang: 'ar', text: 'why', src: 'We were playing' });
  assert.deepEqual(kept.skills[0].why, { lang: 'ar', text: 'why', src: 'We were playing' });
  assert.equal(kept.skills[0].updatedAt, l.skills[0].updatedAt);
  assert.equal(kept.skills[0].status, l.skills[0].status);
  // A later mistake or answer keeps it.
  const later = recordAttempt(ingest(kept, session('s2', 1, [{ quote: 'They was late', fix: 'They were late' }])), WAS, answer(1, 1, true));
  assert.equal(later.skills[0].why?.text, 'why');
});

/* ---- Cases found by the Mobile Performance Guardian review ---- */

test('a device that only rebuilt old history cannot erase practice done on another device', () => {
  const s1 = session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]);
  // The phone: three right answers, with its own recordings.
  let phone = buildLearning([s1]);
  for (const n of [1, 2, 3]) phone = recordAttempt(phone, WAS, answer(n, n, true, { audio: `rec-${n}` }), T0 + n * DAY);
  // The laptop still had the old data and builds its profile much later.
  const laptop = buildLearning([s1]);
  assert.equal(laptop.skills[0].updatedAt, s1.createdAt);
  // The laptop syncs (it receives the phone's upload), then the phone receives the laptop's copy back.
  const onLaptop = mergeLearning(laptop, learningForUpload(phone))!;
  assert.equal(onLaptop.skills[0].right, 3);
  assert.equal(onLaptop.skills[0].attempts.length, 3);
  const onPhone = mergeLearning(phone, learningForUpload(onLaptop))!;
  const sk = onPhone.skills[0];
  assert.equal(sk.right, 3);
  assert.equal(sk.streak, 3);
  assert.equal(sk.attempts.length, 3);
  assert.deepEqual(sk.attempts.map((a) => a.audio), ['rec-3', 'rec-2', 'rec-1']);
  assert.equal(sk.status, phone.skills[0].status);
});

test('answers given on two devices are joined, and a newer mistake still ends the streak', () => {
  const s1 = session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]);
  const a = recordAttempt(recordAttempt(buildLearning([s1]), WAS, answer(1, 1, true)), WAS, answer(2, 2, true));
  const b = recordAttempt(buildLearning([s1]), WAS, answer(3, 3, false));
  const m = mergeLearning(a, b)!.skills[0];
  assert.equal(m.attempts.length, 3);
  assert.equal(m.right, 2);
  assert.equal(m.wrong, 1);
  assert.equal(m.streak, 0);
  assert.deepEqual(mergeLearning(b, a)!.skills[0].attempts.map((x) => x.id), ['a3', 'a2', 'a1']);
  // Recordings each device has that the other does not are all counted.
  const c = ingest(buildLearning([s1]), session('s2', 1, [{ quote: 'they was late', fix: 'they were late' }]));
  const d = ingest(buildLearning([s1]), session('s3', 2, [{ quote: 'you was right', fix: 'you were right' }]));
  const cd = mergeLearning(c, d)!.skills[0];
  assert.equal(cd.count, 3);
  assert.equal(cd.from.length, 3);
  assert.equal(cd.examples.length, 3);
  assert.equal(cd.before, 'was');
});

test('a fix said back in Paragraph Mastery keeps its recording when the list is full', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  l = recordAttempt(l, WAS, { id: 'fix-1', at: T0 + DAY, via: 'repeat', ok: true, answer: 'We were playing', audio: 'journey-clip' });
  l = recordAttempt(l, WAS, answer(0, 1, true, { audio: 'old-practice' }));
  const dropped: string[] = [];
  for (let n = 1; n <= 30; n++) {
    const next = recordAttempt(l, WAS, answer(n, 2, true));
    dropped.push(...droppedAudio(l, next));
    l = next;
  }
  assert.equal(l.skills[0].attempts.some((a) => a.id === 'fix-1'), false);
  assert.deepEqual(dropped, ['old-practice']);
});

test('a sentence said back on a practice card gives up its recording when the list is full', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  l = recordAttempt(l, WAS, { id: 'card-1', at: T0 + DAY, via: 'repeat', ok: false, answer: 'We was playing', audio: 'idb:card-abc' });
  l = recordAttempt(l, WAS, { id: 'fix-1', at: T0 + DAY, via: 'repeat', ok: true, answer: 'We were playing', audio: 'idb:fix-s1-0-abc' });
  const dropped: string[] = [];
  for (let n = 1; n <= 30; n++) {
    const next = recordAttempt(l, WAS, answer(n, 2, true));
    dropped.push(...droppedAudio(l, next));
    l = next;
  }
  assert.deepEqual(dropped, ['idb:card-abc']);
});

test('ordinary recordings never push practice answers out of the list', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  for (const n of [1, 2, 3]) l = recordAttempt(l, WAS, answer(n, 1, true));
  for (let n = 0; n < 30; n++) l = ingest(l, session(`r${n}`, 2 + n, [], { text: `${LONG} and we were happy` }));
  const sk = l.skills[0];
  assert.equal(sk.attempts.filter((a) => a.via !== 'recording').length, 3);
  assert.equal(sk.attempts.filter((a) => a.via === 'recording').length, 6);
  assert.equal(sk.usedRight, 30);
});

test('a recording analysed again is not counted twice, and a guess the AI coach withdraws is removed', () => {
  // The on-device check first: it quotes two words and guesses at a second mistake.
  const first = session('s1', 0, [{ quote: 'we was', fix: 'we were' }, { quote: 'I go', fix: 'I went' }], { engine: 'offline' });
  let l = ingest(emptyLearning(), first);
  assert.equal(l.skills.length, 2);
  // Then the full AI coaching of the same recording: a longer quote, and no second mistake.
  const again = session('s1', 0, [{ quote: 'We was buying apples', fix: 'We were buying apples' }]);
  l = ingest(l, again);
  assert.equal(l.skills.length, 1);
  const sk = l.skills[0];
  assert.equal(sk.id, WAS);
  assert.equal(sk.count, 1);
  assert.equal(sk.from.length, 1);
  assert.deepEqual(sk.examples.map((e) => e.quote), ['We was buying apples']);
  // A target that was practiced is kept even when its only recording no longer shows the mistake.
  let p = recordAttempt(ingest(emptyLearning(), first), 'en:tense:past', answer(1, 1, true));
  const before = p.skills.length;
  p = ingest(p, again);
  assert.equal(p.skills.length, before);
  // An on-device re-read never removes what the AI coach found.
  const ai = ingest(emptyLearning(), session('s9', 0, [{ quote: 'We was late', fix: 'We were late' }]));
  assert.equal(ingest(ai, session('s9', 0, [], { engine: 'offline' })).skills.length, 1);
});

test('quick typed answers and an unrelated recording do not make a target mastered', () => {
  const THE = keyOf('en', { quote: 'I went to park', fix: 'I went to the park' })!.id;
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'I went to park', fix: 'I went to the park' }]));
  // Three typed answers within three minutes.
  for (const n of [1, 2, 3]) l = recordAttempt(l, THE, { ...answer(n, 1, true, { via: 'typed' }), at: T0 + DAY + n * 60000 });
  // Two days later: a recording about something else. It contains "the", as almost every recording does.
  l = ingest(l, session('s2', 3, [], { text: 'last week I talked to the manager about my new job and he said that the company wants to open another office in the north of the country next year' }));
  const sk = l.skills.find((x) => x.id === THE)!;
  assert.equal(sk.usedRight, 0);
  assert.notEqual(sk.status, 'mastered');
  // The same word next to the learner's own noun is evidence.
  const used = ingest(l, session('s3', 4, [], { text: `${LONG} and the park was full of people` })).skills.find((x) => x.id === THE)!;
  assert.equal(used.usedRight, 1);
  // Still not mastered: every practice answer was on the same day.
  assert.notEqual(used.status, 'mastered');
});

test('clean recordings alone, with no practice, do not show a target as improving', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  l = ingest(l, session('s2', 1, [], { text: `${LONG} and we were happy` }));
  l = ingest(l, session('s3', 2, [], { text: `${LONG} and we were tired` }));
  assert.equal(l.skills[0].usedRight, 2);
  assert.equal(l.skills[0].status, 'learning');
  assert.equal(recordAttempt(l, WAS, answer(1, 3, true)).skills[0].status, 'improving');
});

test('an older recording that arrives late is not a relapse', () => {
  let l = ingest(emptyLearning(), session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]));
  l = recordAttempt(l, WAS, answer(1, 5, true));
  l = recordAttempt(l, WAS, answer(2, 6, true));
  // A recording from day 2 only reaches this device now.
  l = ingest(l, session('old', 2, [{ quote: 'they was late', fix: 'they were late' }]));
  assert.equal(l.skills[0].streak, 2);
  assert.equal(l.skills[0].relapses, 0);
  assert.equal(l.skills[0].status, 'improving');
  assert.equal(l.skills[0].count, 2);
});

test('deleting a recording takes its sentences out of the learning profile', () => {
  let l = buildLearning([
    session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }, { quote: 'Yesterday I go home', fix: 'Yesterday I went home' }]),
    session('s2', 1, [{ quote: 'they was late', fix: 'they were late' }]),
  ]);
  l = recordAttempt(l, 'en:tense:past', answer(1, 2, true));
  const out = forgetSession(l, 's1');
  const was = out.skills.find((x) => x.id === WAS)!;
  assert.deepEqual(was.examples.map((e) => e.sessionId), ['s2']);
  assert.deepEqual(was.from, ['s2']);
  // Practiced targets stay, without the deleted sentence.
  const past = out.skills.find((x) => x.id === 'en:tense:past')!;
  assert.equal(past.examples.length, 0);
  assert.equal(past.attempts.length, 1);
  assert.equal(JSON.stringify(out).includes('Yesterday I go home'), false);
  // A target that only that recording supported is gone, and other recordings are untouched.
  assert.equal(forgetSession(buildLearning([session('s1', 0, [{ quote: 'We was', fix: 'We were' }])]), 's1').skills.length, 0);
  assert.equal(forgetSession(l, 'nope'), l);
});

test('the training plan keeps what was chosen, across two devices, without touching the learning', () => {
  const s = { id: 'a', target: 'en', status: 'learning', count: 3, from: ['x'], lastAt: T0, attempts: [], relapses: 0, streak: 0, category: 'tense', reviewAt: null, confidentAt: null, examples: [], rightPrompts: [], rightDays: [], updatedAt: T0, right: 0, wrong: 0, usedRight: 0, firstAt: T0, before: 'go', after: 'went', step: 0 } as never;
  const l = { v: 1 as const, skills: [s], seen: [] };
  const added = setPlanned(l, ['a'], true, T0 + 1);
  assert.deepEqual(planOf(added, 'en', T0 + 2).map((x) => x.id), ['a']);
  assert.equal(added.skills[0].count, 3);
  const removed = setPlanned(added, ['a'], false, T0 + 3);
  assert.equal(planOf(removed, 'en', T0 + 4).length, 0);
  // The other device still has the older "added": the later removal wins.
  assert.equal(planOf(mergeLearning(added, removed)!, 'en', T0 + 4).length, 0);
  assert.equal(planOf(mergeLearning(removed, added)!, 'en', T0 + 4).length, 0);
  assert.equal(recurring(l, 'en', T0 + 1).length, 1);
  assert.equal(recurring(l, 'en', T0 + 40 * 864e5).length, 0);
});

test('today\'s cards are one per sentence, from tries that are stored for that day', () => {
  let l = buildLearning([session('s1', 0, [{ quote: 'We was playing', fix: 'We were playing' }]), session('s2', 1, [{ quote: 'My friends was waiting', fix: 'My friends were waiting' }]), session('s3', 0, [{ quote: 'I go yesterday', fix: 'I went yesterday' }])]);
  assert.equal(l.skills.length, 2);
  const a = WAS;
  const b = l.skills.find((x) => x.id !== WAS)!.id;
  const now = T0 + 5 * DAY;
  const waiting = { quote: 'My friends was waiting', fix: 'My friends were waiting' };
  const say = (n: number, ago: number, ok: boolean, o: Partial<SkillAttempt>) => ({ ...answer(n, 5, ok, { via: 'repeat', ...o }), at: now - ago });
  assert.deepEqual(todayCards(l.skills, now), []);
  l = recordAttempt(l, a, answer(1, 4, true, { via: 'repeat', audio: 'idb:card-old', card: waiting }), T0 + 4 * DAY);
  assert.deepEqual(todayCards(l.skills, now), [], 'a try from yesterday is not today');
  // Two different sentences of the same habit are two cards, each with its own sentence and its own recording.
  l = recordAttempt(l, a, say(2, 5000, false, { answer: 'My friends was waiting', audio: 'idb:card-1', card: waiting }), now);
  l = recordAttempt(l, a, say(3, 4000, true, { answer: 'My friends were waiting', audio: 'idb:card-2', card: waiting }), now);
  l = recordAttempt(l, a, say(4, 3000, true, { answer: 'We were playing', audio: 'idb:fix-1', card: { quote: 'We was playing', fix: 'We were playing' } }), now);
  // A try saved by an older version has no sentence with it: it is placed by what was heard.
  l = recordAttempt(l, b, say(5, 2000, true, { answer: 'I went yesterday.', audio: 'idb:card-3' }), now);
  l = recordAttempt(l, b, say(6, 1500, false, { answer: 'I go', audio: 'idb:card-4' }), now);
  l = recordAttempt(l, b, { ...answer(7, 5, true, { via: 'voice' }), at: now - 500 }, now);
  const t = todayCards(l.skills, now);
  assert.deepEqual(t.map((c) => [c.skill.id, c.quote, c.fix, c.tries, c.fixed, c.firstTry, c.after?.audio]), [
    [a, 'My friends was waiting', 'My friends were waiting', 2, true, false, 'idb:card-2'],
    [a, 'We was playing', 'We were playing', 1, true, true, 'idb:fix-1'],
    [b, 'I go yesterday', 'I went yesterday', 1, true, true, 'idb:card-3'],
  ]);
  assert.equal(t[0].before?.sessionId, 's2', 'the before recording is the one of that sentence');
});
