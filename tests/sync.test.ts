import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forUpload, mergeData, type SyncData } from '../src/lib/syncMerge.ts';
import type { Mastery, Session } from '../src/lib/types.ts';

const s = (id: string, t: number, audio?: string) => ({ id, createdAt: t, audio, analysis: {} } as unknown as Session);
const item = (o: object = {}) => ({ quote: 'I go', fix: 'I went', issue: '', explanation: '', span: null, attempts: 1, misses: 0, hints: 0, verified: false, ...o });
const m = (sid: string, o: Partial<Mastery>) => ({ id: `m-${sid}`, sessionId: sid, items: [item()], status: 'practicing', updatedAt: 1, ...o } as Mastery);

test('sign in never loses sessions from either device', () => {
  const local: SyncData = { profile: { name: 'Sam', goal: 'casual', createdAt: 1, updatedAt: 5 }, sessions: [s('a', 3, 'idb:a'), s('b', 2)], mastery: [] };
  const remote: SyncData = { profile: { name: 'Samira', goal: 'casual', createdAt: 1, updatedAt: 9 }, sessions: [s('b', 2), s('c', 1)], mastery: [] };
  const out = mergeData(local, remote);
  assert.deepEqual(out.sessions.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(out.sessions[0].audio, 'idb:a', 'the local recording is kept');
  assert.equal(out.profile?.name, 'Samira', 'the newer profile wins');
});

test('a correction verified on either device stays verified, local audio stays', () => {
  const local: SyncData = { profile: null, sessions: [], mastery: [m('a', { items: [item({ audio: 'file:x', audioVerified: true, verified: true, verifiedAt: 10 })], updatedAt: 2 })] };
  const remote: SyncData = { profile: null, sessions: [], mastery: [m('a', { items: [item({ attempts: 4 })], status: 'mastered', rounds: 1, completedAt: 20, updatedAt: 3 })] };
  const out = mergeData(local, remote).mastery[0];
  assert.equal(out.status, 'mastered');
  assert.equal(out.items[0].verified, true);
  assert.equal(out.items[0].audio, 'file:x');
  assert.equal(out.items[0].attempts, 4);
});

test('uploads never include recordings or device reminders', () => {
  const d: SyncData = {
    profile: { name: 'Sam', goal: 'casual', createdAt: 1, reminder: { hour: 7, minute: 0, days: [1], ids: ['n1'], createdAt: 1 } },
    sessions: [s('a', 1, 'idb:a')],
    mastery: [m('a', { originalAudio: 'idb:a', final: { audio: 'idb:f', transcript: 'x', at: 1, live: true }, items: [item({ audio: 'idb:i', lastTry: 'idb:t' })] })],
  };
  const up = JSON.stringify(forUpload(d));
  assert.doesNotMatch(up, /idb:/);
  assert.equal(forUpload(d).profile?.reminder, null);
});

test('no remote data keeps local as is', () => {
  const local: SyncData = { profile: null, sessions: [s('a', 1)], mastery: [] };
  assert.equal(mergeData(local, null), local);
});

test('a Learning Loop second attempt survives sign in from either device', () => {
  const retry = (t: number) => ({ createdAt: t, transcript: `try ${t}` }) as unknown as Session['retry'];
  const local: SyncData = { profile: null, sessions: [{ ...s('a', 3, 'idb:a'), retry: retry(10) }, s('b', 2)], mastery: [] };
  const remote: SyncData = { profile: null, sessions: [{ ...s('a', 3), retry: retry(20) }, { ...s('b', 2), retry: retry(5) }], mastery: [] };
  const out = mergeData(local, remote);
  const a = out.sessions.find((x) => x.id === 'a')!;
  const b = out.sessions.find((x) => x.id === 'b')!;
  assert.equal(a.retry?.createdAt, 20, 'the newer attempt from the other device wins');
  assert.equal(a.audio, 'idb:a', 'the local recording is still kept');
  assert.equal(b.retry?.createdAt, 5, 'an attempt made only on the other device is kept');
});
