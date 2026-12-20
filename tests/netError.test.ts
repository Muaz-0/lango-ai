import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromResponse, fromThrown, MAX_BODY_BYTES, MESSAGES, newRequestId, refLine, retryable } from '../src/lib/netError.ts';

test('our own API errors are shown as the server wrote them', () => {
  const f = fromResponse(422, { error: 'We could not read this recording. Please record again.', code: 'groq_400' });
  assert.equal(f.message, 'We could not read this recording. Please record again.');
  assert.equal(f.code, 'groq_400');
  assert.equal(retryable(f), false);
});

test('a protected Vercel preview says so instead of "something went wrong"', () => {
  const body = '{"message":"Protected by Vercel Authentication","error":{"code":"401","message":"Protected deployment"}}';
  const f = fromResponse(401, JSON.parse(body), body);
  assert.equal(f.kind, 'protected');
  assert.equal(f.message, MESSAGES.protected);
});

test('Vercel 413 (body over 4.5 MB, plain text) is a too-large recording', () => {
  const text = 'Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE\n\niad1::abc';
  const f = fromResponse(413, {}, text);
  assert.equal(f.kind, 'too_large');
  assert.equal(f.message, MESSAGES.tooLarge);
});

test('a function timeout (504) is reported as slow, other 5xx as a server problem', () => {
  assert.equal(fromResponse(504, {}, 'An error occurred with your deployment\n\nFUNCTION_INVOCATION_TIMEOUT').message, MESSAGES.slow);
  assert.equal(fromResponse(500, {}, 'Internal error').message, MESSAGES.server);
});

test('no answer at all: network or offline, and both are worth one more try; a timeout is not', () => {
  const net = fromThrown(new TypeError('Load failed'), true);
  assert.equal(net.message, MESSAGES.network);
  assert.equal(retryable(net), true);
  const off = fromThrown(new TypeError('Failed to fetch'), false);
  assert.equal(off.message, MESSAGES.offline);
  assert.equal(retryable(off), true);
  const slow = fromThrown(Object.assign(new Error('aborted'), { name: 'AbortError' }), true);
  assert.equal(slow.kind, 'timeout');
  assert.equal(retryable(slow), false);
});

test('request ids are short, safe and different', () => {
  const a = newRequestId();
  const b = newRequestId();
  assert.match(a, /^[a-z0-9]{6,14}$/);
  assert.notEqual(a, b);
  assert.equal(refLine('abc123', '/api/transcribe', { status: 413, kind: 'too_large' }), 'abc123 · transcribe · 413');
});

test('the client size guard stays under the measured Vercel limit', () => {
  assert.ok(MAX_BODY_BYTES < 4_500_000);
  // The longest recordings (src/lib/recordingLimit.ts: 12 minutes at 32 kbps, 6 minutes at 64 kbps) stay
  // under it once base64 encoded, even with 10% more bytes than the bitrate asks for.
  for (const [sec, bps] of [[720, 32000], [360, 64000]]) {
    assert.ok(Math.ceil((sec * bps * 1.1) / 8 / 3) * 4 < MAX_BODY_BYTES);
  }
});
