// The API's input checks: broken JSON, oversized input, other sites, and too many requests.
// Nothing here reaches an outside service: every request is refused before any AI call.
import { test } from 'node:test';
import assert from 'node:assert/strict';

type Res = { statusCode: number; headers: Record<string, string>; body: string; setHeader(k: string, v: string): void; end(b: string): void };
const res = (): Res => ({ statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } });
const req = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', headers, body });
const quiet = async (fn: () => Promise<unknown>) => {
  const l = console.log; const e = console.error;
  console.log = () => {}; console.error = () => {};
  try { await fn(); } finally { console.log = l; console.error = e; }
};

test('invalid JSON is a 400, not a 502', async () => {
  for (const route of ['analyze', 'transcribe', 'speak', 'practice', 'plan']) {
    process.env.GROQ_API_KEY = 'test-key';
    const { default: handler } = await import(`../api/${route}.js`);
    const r = res();
    await quiet(() => handler(req('{"transcript": "hello', { 'x-forwarded-for': `10.0.0.${route.length}` }), r));
    assert.equal(r.statusCode, 400, route);
    assert.equal(JSON.parse(r.body).code, 'bad_json', route);
  }
});

test('an overlong transcript and an oversized recording are refused before any AI call', async () => {
  const realFetch = globalThis.fetch;
  let called = 0;
  globalThis.fetch = (async () => { called++; return new Response('{}'); }) as typeof fetch;
  try {
    const { default: analyze, MAX_TRANSCRIPT } = await import('../api/analyze.js');
    const r = res();
    await quiet(() => analyze(req({ transcript: 'word '.repeat(MAX_TRANSCRIPT / 4) }, { 'x-forwarded-for': '10.1.0.1' }), r));
    assert.equal(r.statusCode, 413);
    process.env.GROQ_API_KEY = 'test-key';
    const { default: transcribe, MAX_AUDIO_BYTES } = await import('../api/transcribe.js');
    const r2 = res();
    await quiet(() => transcribe(req({ audio: 'A'.repeat(Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 1000) }, { 'x-forwarded-for': '10.1.0.2' }), r2));
    assert.equal(r2.statusCode, 413);
    assert.equal(called, 0, 'no AI call');
  } finally { globalThis.fetch = realFetch; }
});

test('CORS: own pages and the phone apps are served, other sites are refused', async () => {
  const { cors, originAllowed } = await import('../api/_lib/util.js');
  assert.ok(originAllowed('', ''), 'phone apps send no Origin');
  assert.ok(originAllowed('https://lango-ai-alpha.vercel.app'));
  assert.ok(originAllowed('https://preview-abc.vercel.app', 'preview-abc.vercel.app'), 'the page own host');
  assert.ok(originAllowed('http://localhost:8081'));
  assert.ok(!originAllowed('https://evil.example', 'lango-ai-alpha.vercel.app'));
  assert.ok(!originAllowed('http://lango-ai-alpha.vercel.app'), 'not over plain http');
  const ok = res();
  assert.equal(cors(ok, { headers: { origin: 'https://lango-ai-alpha.vercel.app' } }), true);
  assert.equal(ok.headers['access-control-allow-origin'], 'https://lango-ai-alpha.vercel.app');
  const native = res();
  assert.equal(cors(native, { headers: {} }), true);
  assert.equal(native.headers['access-control-allow-origin'], undefined);

  const { default: analyze } = await import('../api/analyze.js');
  const r = res();
  await quiet(() => analyze(req({ transcript: 'one two three four' }, { origin: 'https://evil.example', host: 'lango-ai-alpha.vercel.app' }), r));
  assert.equal(r.statusCode, 403);
  assert.equal(r.headers['access-control-allow-origin'], undefined);
});

test('one address is limited per route; another address is not affected (in-memory counter)', async () => {
  const { overLimit, LIMITS } = await import('../api/_lib/rateLimit.js');
  const a = { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } };
  let last = res();
  for (let i = 0; i < LIMITS.feedback; i++) {
    last = res();
    assert.equal(await overLimit(a, last, 'feedback'), false, `request ${i + 1}`);
  }
  last = res();
  await quiet(() => overLimit(a, last, 'feedback'));
  assert.equal(last.statusCode, 429);
  assert.ok(Number(last.headers['retry-after']) > 0);
  assert.equal(await overLimit({ headers: { 'x-forwarded-for': '203.0.113.10' } }, res(), 'feedback'), false);
  assert.equal(await overLimit(a, res(), 'report'), false, 'each route has its own count');
});
