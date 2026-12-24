// "Create your own scenario": the brief, the saved list and joining two devices. No AI is involved here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isStartWord, briefReady, canAddScenario, cleanBrief, liveScenarios, removeScenario, saveScenario, voiceFor, type Scenario } from '../src/lib/scenarios.ts';
import { mergeData, mergeScenarios, type SyncData } from '../src/lib/syncMerge.ts';

const sc = (id: string, at: number, o: Partial<Scenario> = {}): Scenario => ({ id, at, voice: 'leo', kind: 'meeting', title: `Talk ${id}`, name: 'John', role: 'a buyer', traits: '', topic: 'selling my car', wants: '', goal: '', notes: '', ...o });

test('a brief keeps only known fields, cut to their limits', () => {
  const b = cleanBrief({ kind: 'hack', name: `  John\n${'x'.repeat(80)}`, topic: 'car', extra: 'ignored', traits: 7 });
  assert.equal(b?.kind, 'meeting');
  assert.equal(b?.name.length, 30);
  assert.equal(b?.traits, '');
  assert.equal('extra' in (b as object), false);
  assert.equal(cleanBrief({ title: 'only a title' }), null, 'nothing to play');
  assert.equal(cleanBrief('John'), null);
});

test('a scenario can start only when we know who and what about', () => {
  assert.equal(briefReady(cleanBrief({ name: 'John' })), false);
  assert.equal(briefReady(cleanBrief({ topic: 'the car' })), false);
  assert.equal(briefReady(cleanBrief({ role: 'my manager', topic: 'a raise' })), true);
});

test('the suggested voice follows the person described, and a chosen voice is kept', () => {
  assert.equal(voiceFor('male'), 'leo');
  assert.equal(voiceFor('female'), 'maya');
  assert.equal(voiceFor(null), 'maya');
  assert.equal(voiceFor('male', 'sara'), 'sara');
});

test('saving replaces the same scenario and never removes another one', () => {
  let list: Scenario[] = [];
  for (let i = 1; i <= 10; i++) list = saveScenario(list, sc(`s${i}`, i));
  list = saveScenario(list, sc('s10', 11, { title: 'Changed' }));
  const live = liveScenarios(list);
  assert.equal(live.length, 10, 'nothing is dropped to make room');
  assert.equal(canAddScenario(list), false, 'a new one is refused instead');
  assert.equal(canAddScenario(list.slice(0, 7)), true);
  assert.equal(live[0].title, 'Changed');
  assert.equal(live.filter((s) => s.id === 's10').length, 1);
  assert.equal(liveScenarios(undefined).length, 0, 'accounts from before this feature');
});

test('deleting removes what was written about the person', () => {
  const list = removeScenario([sc('a', 1, { traits: 'stubborn', notes: 'owes me money' })], 'a', 5);
  assert.equal(liveScenarios(list).length, 0);
  assert.deepEqual([list[0].gone, list[0].name, list[0].traits, list[0].notes, list[0].topic], [true, '', '', '', '']);
});

test('two devices: scenarios from both are kept, and a deletion is not undone by the other device', () => {
  const merged = mergeScenarios([sc('a', 1), sc('b', 2)], [sc('c', 3), sc('a', 4, { title: 'Newer' })])!;
  assert.deepEqual(liveScenarios(merged).map((s) => s.id), ['a', 'c', 'b']);
  assert.equal(liveScenarios(merged)[0].title, 'Newer');
  const deleted = removeScenario([sc('a', 1)], 'a', 9);
  assert.equal(liveScenarios(mergeScenarios(deleted, [sc('a', 1)])).length, 0);
  const sameTime = removeScenario([sc('a', 1)], 'a', 1);
  assert.equal(liveScenarios(mergeScenarios([sc('a', 1)], sameTime)).length, 0);
  assert.equal(liveScenarios(mergeScenarios(sameTime, [sc('a', 1)])).length, 0);
  const many = Array.from({ length: 8 }, (_, i) => sc(`l${i}`, i));
  const more = Array.from({ length: 8 }, (_, i) => sc(`r${i}`, i));
  assert.equal(liveScenarios(mergeScenarios(many, more)).length, 16, 'both devices keep all of theirs');

  const local: SyncData = { profile: { name: 'Sam', goal: 'casual', createdAt: 1, updatedAt: 5, scenarios: [sc('mine', 2)] }, sessions: [], mastery: [] };
  const remote: SyncData = { profile: { name: 'Sam', goal: 'casual', createdAt: 1, updatedAt: 9, scenarios: [sc('theirs', 3)] }, sessions: [], mastery: [] };
  assert.deepEqual(liveScenarios(mergeData(local, remote).profile?.scenarios).map((s) => s.id), ['theirs', 'mine']);
  const none = mergeData({ ...local, profile: { ...local.profile!, scenarios: undefined } }, { ...remote, profile: { ...remote.profile!, scenarios: undefined } });
  assert.equal(none.profile!.scenarios, undefined, 'no empty list is added');
});

test('"start" alone starts the rehearsal; a sentence with the word in it is a description', () => {
  for (const s of ['Start', 'start!', " Let's start. ", 'Start, please', "Okay, let's start", 'ابدأ', 'إبدأ', 'يلا نبدأ', 'يلا نبلّش', 'ستارت', 'ابدأ المكالمة', "C'est parti", 'Commençons', 'Démarre', 'Empecemos', 'Iniciar', 'Los geht\'s', 'Leg los', 'Probe starten']) assert.equal(isStartWord(s), true, s);
  for (const s of ['', 'Go', 'Los', 'Vamos', 'يلا', 'He will start the meeting late', 'start with the price then the car', 'John', 'we start at nine']) assert.equal(isStartWord(s), false, s);
});
