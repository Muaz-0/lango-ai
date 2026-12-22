import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOTICE_CHANGED, POLICY_VERSION, acceptStep, acceptVoiceprint, hasDocuments, hasRecordingConsent, stepsNeeded, voiceprintAgreed, withdrawVoiceprint } from '../src/lib/consentState.ts';
import { forUpload, mergeData, mergeLegal, mergeVoiceprint, type SyncData } from '../src/lib/syncMerge.ts';
import { allRecordings, recordingUsers, withoutRecordings } from '../src/lib/forget.ts';
import type { Learning, Mastery, Profile, Session } from '../src/lib/types.ts';

const base: Profile = { name: 'Sam', goal: 'casual', createdAt: 1 };
const NOW = NOTICE_CHANGED + 5 * 864e5;

test('a new learner is asked for the documents first, then for recording, as two separate steps', () => {
  assert.deepEqual(stepsNeeded(base), ['documents', 'recording']);
  assert.deepEqual(stepsNeeded(null), ['documents', 'recording']);
});

test('someone who allowed AI processing before is not locked out: only the documents are new', () => {
  const old: Profile = { ...base, aiConsent: NOW };
  assert.equal(hasRecordingConsent(old), true);
  assert.deepEqual(stepsNeeded(old), ['documents']);
});

test('an agreement from before the list of AI services changed is asked again, with the documents', () => {
  assert.deepEqual(stepsNeeded({ ...base, aiConsent: NOTICE_CHANGED - 1 }), ['documents', 'recording']);
});

test('each step stores its own record with the version and the time, and nothing about voice recognition', () => {
  const docs = acceptStep('documents', NOW);
  assert.deepEqual(docs, { legal: { version: POLICY_VERSION, at: NOW } });
  const rec = acceptStep('recording', NOW + 1);
  assert.deepEqual(rec, { aiConsent: NOW + 1, aiConsentVersion: POLICY_VERSION });
  const p = { ...base, ...docs, ...rec };
  assert.deepEqual(stepsNeeded(p), []);
  assert.equal(p.voiceprint, undefined);
  assert.equal(voiceprintAgreed(p), false);
});

test('agreeing to the documents alone does not allow recording', () => {
  const p = { ...base, ...acceptStep('documents', NOW) };
  assert.equal(hasDocuments(p), true);
  assert.deepEqual(stepsNeeded(p), ['recording']);
});

test('documents accepted in an older version are asked again', () => {
  assert.deepEqual(stepsNeeded({ ...base, aiConsent: NOW, legal: { version: '2020-01-01', at: 5 } }), ['documents']);
});

test('the voiceprint agreement is only an agreement: status waiting, and withdrawing keeps the date', () => {
  const v = acceptVoiceprint(NOW);
  assert.deepEqual(v, { consentAt: NOW, policyVersion: POLICY_VERSION, status: 'waiting' });
  assert.equal(voiceprintAgreed({ voiceprint: v }), true);
  const w = withdrawVoiceprint(v, NOW + 9);
  assert.equal(w.status, 'withdrawn');
  assert.equal(w.withdrawnAt, NOW + 9);
  assert.equal(voiceprintAgreed({ voiceprint: w }), false);
  // Declining or withdrawing never changes what is needed to record.
  assert.deepEqual(stepsNeeded({ ...base, ...acceptStep('documents', NOW), ...acceptStep('recording', NOW), voiceprint: w }), []);
});

test('two devices: a withdrawal is not undone by the other device editing its profile later', () => {
  const v = acceptVoiceprint(100);
  const withdrew: Profile = { ...base, voiceprint: withdrawVoiceprint(v, 200), updatedAt: 200 };
  const other: Profile = { ...base, name: 'Samira', voiceprint: v, updatedAt: 900 };
  const out = mergeData({ profile: other, sessions: [], mastery: [] }, { profile: withdrew, sessions: [], mastery: [] });
  assert.equal(out.profile?.name, 'Samira', 'the newer profile still wins for the rest');
  assert.equal(out.profile?.voiceprint?.status, 'withdrawn');
  assert.equal(mergeVoiceprint(undefined, undefined), undefined);
  assert.equal(mergeVoiceprint(v, null), v);
});

test('two devices: the documents accepted on one are kept, and old data without these fields still merges', () => {
  const legal = { version: POLICY_VERSION, at: 50 };
  const a: Profile = { ...base, updatedAt: 9 };
  const b: Profile = { ...base, legal, aiConsent: NOW, aiConsentVersion: POLICY_VERSION, voiceAsked: 7, updatedAt: 3 };
  const out = mergeData({ profile: a, sessions: [], mastery: [] }, { profile: b, sessions: [], mastery: [] }).profile!;
  assert.deepEqual(out.legal, legal);
  assert.equal(out.aiConsent, NOW);
  assert.equal(out.aiConsentVersion, POLICY_VERSION);
  assert.equal(out.voiceAsked, 7);
  const plain = mergeData({ profile: a, sessions: [], mastery: [] }, { profile: { ...base, updatedAt: 1 }, sessions: [], mastery: [] }).profile!;
  assert.equal('legal' in plain, false);
  assert.equal('voiceprint' in plain, false);
  assert.deepEqual(mergeLegal({ version: '2026-12-22', at: 9 }, { version: '2027-01-01', at: 3 }), { version: '2027-01-01', at: 3 });
});

const s = (id: string, audio?: string | null) => ({ id, createdAt: 1, audio, transcript: `text ${id}`, analysis: {} } as unknown as Session);
const item = (o: object = {}) => ({ quote: 'I go', fix: 'I went', issue: '', explanation: '', span: null, attempts: 1, misses: 0, hints: 0, verified: true, ...o });
const data = () => ({
  sessions: [s('a', 'idb:a'), s('b', 'idb:b'), s('c')],
  mastery: [{ id: 'm', sessionId: 'a', originalAudio: 'idb:a', items: [item({ audio: 'idb:fix', audioVerified: true, lastTry: 'idb:try' })], final: { audio: 'idb:final', transcript: 't', at: 1, live: true }, status: 'mastered', updatedAt: 1 } as unknown as Mastery],
  learning: { v: 1, skills: [{ id: 'k', attempts: [{ id: 'x', audio: 'idb:ans' }, { id: 'y', audio: 'idb:fix' }] }] } as unknown as Learning,
});

test('deleting one recording: nothing that played it still points at it, and the text stays', () => {
  const d = data();
  assert.deepEqual(recordingUsers(d, 'a'), { ref: 'idb:a', library: true });
  assert.deepEqual(recordingUsers(d, 'b'), { ref: 'idb:b', library: false });
  assert.deepEqual(recordingUsers(d, 'c'), { ref: null, library: false });
  const out = withoutRecordings(d, new Set(['idb:a']));
  assert.equal(out.sessions[0].audio, null);
  assert.equal(out.sessions[0].transcript, 'text a');
  assert.equal(out.mastery[0].originalAudio, null, 'the library paragraph played the same file');
  assert.equal(out.mastery[0].items[0].audio, 'idb:fix', 'the fix said back is another file and stays');
  assert.equal(out.mastery[0].final?.audio, 'idb:final');
  assert.equal(out.sessions[1], d.sessions[1], 'other sessions are untouched');
  assert.equal(out.learning.skills[0], d.learning.skills[0]);
});

test('deleting all recordings clears every reference and keeps every record', () => {
  const d = data();
  assert.deepEqual(allRecordings(d).sort(), ['idb:a', 'idb:ans', 'idb:b', 'idb:final', 'idb:fix', 'idb:try']);
  const out = withoutRecordings(d, 'all');
  assert.deepEqual(allRecordings(out), []);
  assert.equal(out.sessions.length, 3);
  assert.equal(out.mastery[0].items[0].verified, true, 'what was practiced stays');
  assert.equal(out.mastery[0].items[0].audioVerified, false);
  assert.equal(out.mastery[0].final?.transcript, 't');
  assert.equal(out.learning.skills[0].attempts.length, 2);
});

test('the copy sent to an account still carries no recording', () => {
  const d: SyncData = { profile: { ...base, voiceprint: acceptVoiceprint(1) }, sessions: [s('a', 'idb:a')], mastery: [] };
  assert.equal(forUpload(d).sessions[0].audio, undefined);
});
