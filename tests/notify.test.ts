// Notification rules on the app side (routing, quiet hours, report times) and on the server side
// (token checks, weekly due logic, dead tokens), plus the push endpoint with delivery switched off and on.
// The Expo push service is mocked here: no real notification is sent by these tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dailyAt, dailyText, deliveryTime, inQuiet, prefsOf, routeFor, weeklyAt } from '../src/lib/notify.ts';
// @ts-expect-error plain JavaScript module without types
import { cleanPrefs, deadTokens, deliveryEnabled, dueWeekly, localTime, message, validToken } from '../api/_lib/push.js';

const exists = { skill: (id: string) => id === 'sk1', session: (id: string) => id === 's1' };

test('a tapped notification opens its own screen, never just Home', () => {
  assert.equal(routeFor({ type: 'weekly' }, exists), '/weekly');
  assert.equal(routeFor({ type: 'daily', day: 1766145600000 }, exists), '/daily?day=1766145600000');
  assert.equal(routeFor({ type: 'daily' }, exists), '/daily');
  assert.equal(routeFor({ type: 'practice', skillId: 'sk1' }, exists), '/skill?id=sk1');
  assert.equal(routeFor({ type: 'practice' }, exists), '/learn');
  assert.equal(routeFor({ type: 'mistake', skillId: 'sk1' }, exists), '/skill?id=sk1');
  assert.equal(routeFor({ type: 'vocabulary' }, exists), '/records');
  assert.equal(routeFor({ type: 'achievement', skillId: 'sk1' }, exists), '/skill?id=sk1');
});

test('content that no longer exists falls back to a safe screen', () => {
  assert.equal(routeFor({ type: 'mistake', skillId: 'gone' }, exists), '/learn');
  assert.equal(routeFor({ type: 'mistake', sessionId: 's1' }, exists), '/session/s1');
  assert.equal(routeFor({ type: 'mistake', sessionId: 'deleted' }, exists), '/learn');
  assert.equal(routeFor({ type: 'achievement', skillId: 'gone' }, exists), '/records');
  assert.equal(routeFor(null, exists), '/practice');
  assert.equal(routeFor({ url: 'https://evil.example' }, exists), '/practice');
  // Reminders scheduled by the previous version carry a url.
  assert.equal(routeFor({ url: '/practice' }, exists), '/practice');
});

test('quiet hours, including across midnight', () => {
  assert.equal(inQuiet(23, 0, 22, 8), true);
  assert.equal(inQuiet(7, 59, 22, 8), true);
  assert.equal(inQuiet(8, 0, 22, 8), false);
  assert.equal(inQuiet(13, 0, 12, 14), true);
  assert.equal(inQuiet(13, 0, 9, 9), false);
  assert.deepEqual(deliveryTime({ hour: 23, quietStart: 22, quietEnd: 8 }), { hour: 8, minute: 0 });
  assert.deepEqual(deliveryTime({ hour: 19, minute: 30 }), { hour: 19, minute: 30 });
});

test('everything is off until the learner turns it on', () => {
  const p = prefsOf(undefined);
  assert.equal(p.daily || p.weekly || p.practice || p.achievements, false);
  assert.equal(dailyAt(Date.now(), 500, undefined), null);
  assert.equal(weeklyAt(Date.now(), undefined), null);
});

test('daily report: only on days with speech, at the chosen time still ahead', () => {
  const morning = new Date(2026, 11, 20, 9, 0).getTime();
  const at = dailyAt(morning, 120, { daily: true, hour: 20, minute: 0 });
  assert.equal(new Date(at!).getHours(), 20);
  assert.equal(new Date(at!).getDate(), 20);
  assert.equal(dailyAt(morning, 0, { daily: true, hour: 20 }), null, 'nothing spoken: no report');
  const late = new Date(2026, 11, 20, 21, 0).getTime();
  assert.equal(dailyAt(late, 120, { daily: true, hour: 20, quietStart: 23, quietEnd: 7 }), null, 'time passed');
  // Chosen 23:00 inside quiet hours 22 to 8: next morning at 8.
  const next = dailyAt(late, 120, { daily: true, hour: 23, quietStart: 22, quietEnd: 8 })!;
  assert.equal(new Date(next).getHours(), 8);
  assert.equal(new Date(next).getDate(), 21);
  const t = dailyText(3044, 2);
  assert.equal(t.vars.words, 3044);
});

test('weekly report: the coming Sunday at the chosen time', () => {
  const wed = new Date(2026, 11, 16, 10, 0).getTime();
  const at = new Date(weeklyAt(wed, { weekly: true, hour: 18 })!);
  assert.equal(at.getDay(), 0);
  assert.equal(at.getHours(), 18);
  const sundayLate = new Date(2026, 11, 20, 19, 0).getTime();
  const nextWeek = new Date(weeklyAt(sundayLate, { weekly: true, hour: 18 })!);
  assert.equal(nextWeek.getDate(), 27);
});

test('server: tokens, choices and the weekly run', () => {
  assert.equal(validToken('ExponentPushToken[abcdefgh1234]'), true);
  assert.equal(validToken('ExponentPushToken[x]'), false);
  assert.equal(validToken('not a token'), false);
  assert.deepEqual(cleanPrefs({ daily: 'yes', hour: 99 }).daily, false);
  assert.equal(cleanPrefs({ hour: 99 }).hour, 20);
  // Sunday 20 December 2026, 18:05 UTC; device in UTC wants 18:00.
  const now = Date.UTC(2026, 11, 20, 18, 5);
  const rec = { prefs: { weekly: true, hour: 18, minute: 0 }, tzOffset: 0 };
  assert.equal(dueWeekly(rec, now), true);
  assert.equal(dueWeekly({ ...rec, lastWeekly: '2026-12-20' }, now), false, 'once per day');
  assert.equal(dueWeekly({ ...rec, prefs: { weekly: false, hour: 18 } }, now), false);
  // A device two hours ahead of UTC (offset -120) is at 20:05.
  assert.equal(dueWeekly({ prefs: { weekly: true, hour: 20 }, tzOffset: -120 }, now), true);
  assert.equal(localTime(now, -120).hour, 20);
  const m = message('ExponentPushToken[abcdefgh1234]', 'weekly');
  assert.equal(m.data.type, 'weekly');
  const dead = deadTokens([m, { ...m, to: 'ExponentPushToken[zzzzzzzz9999]' }], [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }]);
  assert.deepEqual(dead, ['ExponentPushToken[zzzzzzzz9999]']);
  assert.equal(deliveryEnabled(undefined), false);
  assert.equal(deliveryEnabled('1'), false);
  assert.equal(deliveryEnabled('true'), true);
});

type Res = { statusCode: number; headers: Record<string, string>; body: string; setHeader(k: string, v: string): void; end(b: string): void };
const res = (): Res => ({ statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } });
const req = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', headers, body });

test('push endpoint: delivery stays off by default and never calls Expo (mocked)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lango-push-'));
  process.env.TMPDIR = dir;
  delete process.env.VERCEL;
  delete process.env.PUSH_NOTIFICATIONS_ENABLED;
  process.env.PUSH_ADMIN_SECRET = 'test-admin-secret';
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response(JSON.stringify({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] }), { status: 200 }); }) as typeof fetch;
  const log = console.log;
  console.log = () => {};
  try {
    const { default: handler } = await import('../api/push.js');
    const token = 'ExponentPushToken[abcdefgh1234]';
    let r = res();
    await handler(req({ action: 'register', token, platform: 'ios', tzOffset: 0, prefs: { weekly: true } }), r);
    assert.equal(r.statusCode, 200);
    assert.equal(JSON.parse(r.body).delivery, false);

    r = res();
    await handler(req({ action: 'register', token: 'bad' }), r);
    assert.equal(r.statusCode, 400);

    r = res();
    await handler(req({ action: 'send', tokens: [token], kind: 'weekly' }), r);
    assert.equal(r.statusCode, 401, 'admin only');

    r = res();
    await handler(req({ action: 'send', tokens: [token], kind: 'weekly' }, { authorization: 'Bearer test-admin-secret' }), r);
    assert.deepEqual(JSON.parse(r.body), { ok: true, dryRun: true, count: 1 });
    assert.equal(calls, 0, 'nothing sent while delivery is off');

    // Switched on (mocked Expo answers that the device is gone): the dead token is removed.
    process.env.PUSH_NOTIFICATIONS_ENABLED = 'true';
    r = res();
    await handler(req({ action: 'send', tokens: [token], kind: 'weekly' }, { authorization: 'Bearer test-admin-secret' }), r);
    const out = JSON.parse(r.body);
    assert.equal(out.dryRun, false);
    assert.equal(out.removed, 1);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = realFetch;
    console.log = log;
    delete process.env.PUSH_NOTIFICATIONS_ENABLED;
  }
});
