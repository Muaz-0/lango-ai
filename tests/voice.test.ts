// Voice recognition: the rules of the voice setup, which sentences are kept when other people spoke,
// that the voiceprint never leaves the device with account sync, and the server's own checks.
// No request here reaches PyannoteAI: its answers are fixed examples in the shape its service sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHRASES, RULES, nextPhrase, resume, ringOf, startEnroll, tick, voiceLevel, type Enroll } from '../src/lib/voiceEnroll.ts';
import { keepMine, NO_ANSWER, type Speakers } from '../src/lib/voiceId.ts';
import { forUpload, mergeData, type SyncData } from '../src/lib/syncMerge.ts';

/** Feeds `ms` of sound at one loudness, in 100 ms readings, stopping when the phase changes. */
function feed(s: Enroll, level: number, ms: number): Enroll {
  const phase = s.phase;
  for (let t = 0; t < ms && s.phase === phase; t += 100) s = tick(s, level, 100);
  return s;
}
const quietRoom = () => feed(startEnroll(5), 0.05, 5000);

test('every language has five sentences to read', () => {
  for (const l of ['en', 'ar', 'fr', 'es', 'de'] as const) assert.equal(PHRASES[l].length, 5, l);
});

test('a quiet room goes straight to the first sentence, a loud one asks first', () => {
  const s = quietRoom();
  assert.equal(s.phase, 'say');
  assert.equal(s.totalMs, RULES.roomMs);
  const loud = feed(startEnroll(5), 0.5, 5000);
  assert.equal(loud.phase, 'noisy');
  assert.equal(resume(loud).phase, 'say', '"Continue anyway" starts the first sentence');
  assert.ok(voiceLevel(0.5) > voiceLevel(0.05), 'a loud room needs a louder voice');
});

test('a sentence counts after enough voice followed by a pause, never on a cough', () => {
  let s = quietRoom();
  s = feed(s, 0.6, 400);
  s = feed(s, 0.05, 2000);
  assert.equal(s.phase, 'say', 'a cough and silence is not a sentence');
  s = feed(s, 0.6, 2500);
  assert.equal(s.phase, 'say', 'still speaking');
  s = feed(s, 0.05, 2000);
  assert.equal(s.phase, 'heard');
  assert.ok(ringOf(s) > 0.19 && ringOf(s) < 0.21, 'one fifth of the ring');
  s = nextPhrase(s);
  assert.equal(s.phase, 'say');
  assert.equal(s.index, 1);
  assert.equal(s.voicedMs, 0);
});

test('silence is a missed sentence, and trying again keeps the same sentence', () => {
  let s = feed(quietRoom(), 0.05, 20000);
  assert.equal(s.phase, 'missed');
  assert.equal(s.index, 0);
  s = resume(s);
  assert.equal(s.phase, 'say');
  assert.equal(s.index, 0);
});

test('five sentences finish the setup inside the 30 second limit', () => {
  let s = quietRoom();
  for (let i = 0; i < 5; i++) {
    s = feed(s, 0.05, 600);
    s = feed(s, 0.6, 3200);
    s = feed(s, 0.05, 3000);
    if (i < 4) { assert.equal(s.phase, 'heard', `sentence ${i + 1}`); s = nextPhrase(s); }
  }
  assert.equal(s.phase, 'done');
  assert.equal(ringOf(s), 1);
  assert.ok(s.totalMs <= 30000, `${s.totalMs} ms recorded`);
  assert.ok(s.totalVoicedMs >= 15000);
});

test('a clip that runs out of time is used only when it holds enough voice', () => {
  // Slow reader with long sentences: the clip fills up before the fifth sentence.
  let slow = quietRoom();
  while (slow.phase === 'say' || slow.phase === 'heard') {
    if (slow.phase === 'heard') { slow = nextPhrase(slow); continue; }
    slow = feed(slow, 0.6, 6500);
    slow = feed(slow, 0.05, 3000);
  }
  assert.equal(slow.phase, 'done');
  assert.ok(slow.totalMs <= RULES.budgetMs + 100);
  assert.ok(slow.totalVoicedMs >= RULES.enoughVoicedMs);
  // Mostly silence with many retries: start over instead of making a weak voiceprint.
  let weak = quietRoom();
  for (let i = 0; i < 12 && (weak.phase === 'say' || weak.phase === 'missed'); i++) weak = weak.phase === 'missed' ? resume(weak) : feed(weak, 0.05, 20000);
  assert.equal(weak.phase, 'restart');
});

const heard = {
  text: 'I goed to the market yesterday. Did you buy anything? Yes, I buyed two apple.',
  segments: [
    { start: 0, end: 3, text: 'I goed to the market yesterday.' },
    { start: 3.2, end: 5, text: 'Did you buy anything?' },
    { start: 5.3, end: 8, text: 'Yes, I buyed two apple.' },
  ],
  words: [{ w: 'I', s: 0, e: 0.2 }, { w: 'goed', s: 0.3, e: 0.7 }, { w: 'Did', s: 3.2, e: 3.5 }, { w: 'anything', s: 4.4, e: 5 }, { w: 'Yes', s: 5.3, e: 5.6 }],
};
const sp = (o: Partial<Speakers>): Speakers => ({ voices: 2, matched: true, confidence: 88, mine: [[0, 3.05], [5.2, 8]], others: [[3.1, 5.1]], ...o });

test('only the learner\'s own sentences are kept, with their words and times', () => {
  const { heard: h, note } = keepMine(heard, sp({}));
  assert.equal(h.text, 'I goed to the market yesterday. Yes, I buyed two apple.');
  assert.deepEqual(h.segments.map((g) => g.start), [0, 5.3]);
  assert.deepEqual(h.words!.map((w) => w.w), ['I', 'goed', 'Yes']);
  assert.deepEqual(note, { state: 'mine', voices: 2, confidence: 88, left: 4 });
});

test('speaking time is the learner\'s own once other voices are left out', () => {
  // 8 seconds were recorded; the learner spoke two sentences of 3 and 2.7 seconds.
  assert.equal(keepMine({ ...heard, duration: 8 }, sp({})).heard.duration, 5.7);
  // Nothing left out: the length of the recording stays as it was.
  assert.equal(keepMine({ ...heard, duration: 8 }, sp({ matched: false, mine: [], others: [] })).heard.duration, 8);
  assert.equal(NO_ANSWER.state, 'unavailable');
});

test('when the voice is not found nothing is left out, and the result says so', () => {
  const { heard: h, note } = keepMine(heard, sp({ matched: false, confidence: 41, mine: [], others: [] }));
  assert.equal(h, heard);
  assert.deepEqual(note, { state: 'unsure', voices: 2, confidence: 41, left: 0 });
});

test('no answer about the voices leaves the recording as it is, with no claim', () => {
  assert.deepEqual(keepMine(heard, null), { heard, note: null });
  assert.equal(keepMine(heard, sp({ voices: 1, others: [] })).note?.left, 0);
});

test('a sentence in doubt stays with the learner', () => {
  // The middle sentence is more the learner than the other voice: it is kept.
  const { heard: h } = keepMine(heard, sp({ mine: [[0, 4.2], [5.2, 8]], others: [[4.2, 5]] }));
  assert.equal(h.segments.length, 3);
});

test('the voiceprint stays on the device: never uploaded, never replaced by another device', () => {
  const voiceId = { token: 'v1.a.b.c', consentAt: 1, at: 2, on: true };
  const local: SyncData = { profile: { name: 'Sam', goal: 'casual', createdAt: 1, updatedAt: 5, voiceId }, sessions: [], mastery: [] };
  assert.equal(forUpload(local).profile!.voiceId, undefined);
  assert.ok(!JSON.stringify(forUpload(local)).includes('v1.a.b.c'));
  const remote: SyncData = { profile: { name: 'Samira', goal: 'casual', createdAt: 1, updatedAt: 9 }, sessions: [], mastery: [] };
  const merged = mergeData(local, remote);
  assert.equal(merged.profile!.name, 'Samira');
  assert.deepEqual(merged.profile!.voiceId, voiceId);
  // The other way round: a device without a voiceprint does not receive one.
  assert.equal(mergeData(remote, forUpload(local)).profile!.voiceId, undefined);
});

/* ------------------------------------------------------------ server */

test('a sealed voiceprint opens only with this server\'s secret, and a changed one is refused', async () => {
  const { seal, unseal, jobTicket, readTicket } = await import('../api/_lib/voiceprint.js');
  const t = seal('raw-voiceprint-text');
  assert.ok(!t.includes('raw-voiceprint-text'));
  assert.equal(unseal(t), 'raw-voiceprint-text');
  assert.equal(unseal(t.slice(0, -3) + 'AAA'), null);
  assert.equal(unseal('not a token'), null);
  const ticket = jobTicket('identify', 'job-123');
  assert.deepEqual(readTicket(ticket), { kind: 'identify', jobId: 'job-123' });
  assert.equal(readTicket(ticket.replace(/.$/, (c: string) => (c === 'A' ? 'B' : 'A'))), null);
  assert.equal(readTicket('abc.def'), null);
});

test('PyannoteAI\'s answer is read into who spoke when, and a weak match is never the learner', async () => {
  const { readIdentify } = await import('../api/_lib/voiceprint.js');
  const output = {
    diarization: [{ speaker: 'SPEAKER_00', start: 0, end: 3 }, { speaker: 'SPEAKER_01', start: 3.1, end: 5 }, { speaker: 'SPEAKER_00', start: 5.02, end: 8 }],
    identification: [
      { speaker: 'learner', start: 0, end: 3, diarizationSpeaker: 'SPEAKER_00', match: 'learner' },
      { speaker: 'SPEAKER_01', start: 3.1, end: 5, diarizationSpeaker: 'SPEAKER_01', match: null },
      { speaker: 'learner', start: 5.02, end: 8, diarizationSpeaker: 'SPEAKER_00', match: 'learner' },
    ],
    voiceprints: [{ speaker: 'SPEAKER_00', match: 'learner', confidence: { learner: 86.4 } }, { speaker: 'SPEAKER_01', match: null, confidence: { learner: 12 } }],
  };
  assert.deepEqual(readIdentify(output, 60, 5), { voices: 2, matched: true, confidence: 86, threshold: 60, heardSec: 5.98, short: false, mine: [[0, 3], [5.02, 8]], others: [[3.1, 5]] });
  // Too little of that voice to trust the score (6 seconds, 10 needed): not the learner, and it says why.
  const thin = readIdentify(output, 60, 10);
  assert.equal(thin.matched, false);
  assert.equal(thin.short, true);
  assert.deepEqual(thin.mine, []);
  // The same answer under a stricter threshold: nobody is the learner, and nothing is marked as theirs.
  const strict = readIdentify(output, 90, 5);
  assert.equal(strict.matched, false);
  assert.deepEqual(strict.mine, []);
  // An empty or unexpected answer is "not found", never a match.
  assert.equal(readIdentify({}, 60).matched, false);
  assert.equal(readIdentify(null, 60).matched, false);
});

test('without a PyannoteAI key the voice routes answer "not set up" and call nothing', async () => {
  const res = () => ({ statusCode: 0, headers: {} as Record<string, string>, body: '', setHeader(k: string, v: string) { this.headers[k.toLowerCase()] = v; }, end(b: string) { this.body = b; } });
  const realFetch = globalThis.fetch;
  let called = 0;
  globalThis.fetch = (async () => { called++; return new Response('{}'); }) as typeof fetch;
  const saved = { a: process.env.PYANNOTE_API_KEY, b: process.env.PYANNOTEAI_API_KEY };
  delete process.env.PYANNOTE_API_KEY;
  delete process.env.PYANNOTEAI_API_KEY;
  const log = console.log;
  console.log = () => {};
  try {
    const { default: handler } = await import('../api/transcribe.js');
    const r = res();
    await handler({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.1' }, body: { voiceAction: 'enroll', audio: 'AAAA' } }, r);
    assert.equal(r.statusCode, 503);
    assert.equal(JSON.parse(r.body).code, 'voice_off');
    assert.equal(called, 0);
  } finally {
    console.log = log;
    globalThis.fetch = realFetch;
    if (saved.a) process.env.PYANNOTE_API_KEY = saved.a;
    if (saved.b) process.env.PYANNOTEAI_API_KEY = saved.b;
  }
});
