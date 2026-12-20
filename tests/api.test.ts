// The serverless handlers with the outside services replaced by stubs (mocked: no real Groq or LLM calls).
import { test } from 'node:test';
import assert from 'node:assert/strict';

type Res = { statusCode: number; headers: Record<string, string>; body: string; setHeader(k: string, v: string): void; end(b: string): void };
const res = (): Res => ({ statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } });
const req = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', headers, body });

const logs: string[] = [];
const origLog = console.log;
const origErr = console.error;
function capture() {
  logs.length = 0;
  console.log = (...a: unknown[]) => { logs.push(a.join(' ')); };
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
}
function release() { console.log = origLog; console.error = origErr; }

const audio = Buffer.alloc(4000, 7).toString('base64');

test('transcribe echoes the request id and logs timing without content', async () => {
  process.env.GROQ_API_KEY = 'test-key';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ text: 'hello there my friend', language: 'english', duration: 4.2, segments: [{ start: 0, end: 4, text: 'hello there my friend', avg_logprob: -0.2, no_speech_prob: 0 }], words: [{ word: 'hello', start: 0, end: 0.4 }] }), { status: 200 })) as typeof fetch;
  const { default: handler } = await import('../api/transcribe.js');
  const r = res();
  capture();
  try {
    await handler(req({ audio, mimeType: 'audio/webm;codecs=opus', language: 'en' }, { 'x-request-id': 'abc123xyz' }), r);
  } finally { release(); globalThis.fetch = realFetch; }
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['x-request-id'], 'abc123xyz');
  const line = JSON.parse(logs.find((l) => l.includes('"route":"transcribe"'))!);
  assert.equal(line.rid, 'abc123xyz');
  assert.equal(line.status, 200);
  assert.equal(line.mime, 'audio/webm');
  assert.equal(line.bytes, 4000);
  assert.equal(typeof line.ms, 'number');
  assert.doesNotMatch(logs.join('\n'), /hello there|test-key/, 'no transcript or key in the logs');
});

test('a file Groq cannot decode is a 422 "could not read", not "service is busy"', async () => {
  process.env.GROQ_API_KEY = 'test-key';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{"error":{"message":"could not process file"}}', { status: 400 })) as typeof fetch;
  const { default: handler } = await import('../api/transcribe.js');
  const r = res();
  capture();
  try { await handler(req({ audio, mimeType: 'audio/mp4', language: 'en' }), r); } finally { release(); globalThis.fetch = realFetch; }
  assert.equal(r.statusCode, 422);
  assert.equal(JSON.parse(r.body).code, 'groq_400');
  assert.match(JSON.parse(r.body).error, /could not read this recording/);
  assert.ok(r.headers['x-request-id'], 'a server-made id when the app sent none');
});

test('a missing transcription key is named in the answer', async () => {
  delete process.env.GROQ_API_KEY;
  const { default: handler } = await import('../api/transcribe.js');
  const r = res();
  capture();
  try { await handler(req({ audio }), r); } finally { release(); }
  assert.equal(r.statusCode, 503);
  assert.equal(JSON.parse(r.body).code, 'no_key');
});

test('an unsafe request id from outside is replaced', async () => {
  const { trace } = await import('../api/_lib/util.js');
  const r = res();
  const { rid } = trace(req({}, { 'x-request-id': '<script>alert(1)</script>' }), r, 'x');
  assert.match(rid, /^[a-z0-9]+$/);
});

test("today's plan falls back to the usual models when Shelled is down, and still runs every step (mocked)", async () => {
  process.env.SHELLED_LLM_KEY = 'test-shelled';
  process.env.NEBIUS_API_KEY = 'test-nebius';
  delete process.env.SHELLED_API_KEY;
  const realFetch = globalThis.fetch;
  const answer = (content: object) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 });
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('shelled.ai')) throw new TypeError('fetch failed');
    const prompt = JSON.parse(String(init?.body)).messages[0].content as string;
    if (prompt.includes('planning today')) return answer({ focus: 'Past tense', why: 'You used the present for yesterday.', pattern: 'I went' });
    if (prompt.includes('checking an exercise')) return answer({ ok: true, problems: [] });
    return answer({ task: 'Tell me about last weekend.', examples: ['I went out.', 'I saw a film.', 'I met Sam.'] });
  }) as typeof fetch;
  const { default: handler } = await import('../api/plan.js');
  const r = res();
  const t0 = Date.now();
  capture();
  try {
    await handler(req({ target: 'en', lang: 'en', issues: [{ issue: 'Past tense', quote: 'I go', fix: 'I went', sessions: 2 }], sessions: 2 }), r);
  } finally { release(); globalThis.fetch = realFetch; }
  assert.equal(r.statusCode, 200, r.body);
  const out = JSON.parse(r.body);
  assert.deepEqual(out.steps.map((s: { step: string }) => s.step), ['plan', 'write', 'check']);
  assert.ok(out.steps.every((s: { engine: string }) => s.engine === 'nebius'), 'says which engine really ran');
  assert.equal(out.checked, true);
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(r.headers['x-request-id']);
});
