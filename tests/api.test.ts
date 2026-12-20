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

/* Personal practice (mocked: the model's answers are stubs, so this checks our own rules, not the model). */
async function practice(body: object, model: (system: string, user: string) => object) {
  process.env.NEBIUS_API_KEY = 'test-nebius';
  delete process.env.SHELLED_API_KEY;
  const realFetch = globalThis.fetch;
  let system = '';
  globalThis.fetch = (async (_url: string | URL, init?: RequestInit) => {
    const m = JSON.parse(String(init?.body)).messages;
    system = m[0].content;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(model(m[0].content, m[1].content)) } }] }), { status: 200 });
  }) as typeof fetch;
  const { default: handler } = await import('../api/practice.js');
  const r = res();
  capture();
  const seen = [...logs];
  try { await handler(req(body), r); seen.push(...logs); } finally { release(); globalThis.fetch = realFetch; }
  return { status: r.statusCode, out: JSON.parse(r.body), system, logs: seen.join('\n') };
}
const WERE = { category: 'agreement', before: 'was', after: 'were', quote: 'we was playing', fix: 'we were playing' };

test('practice challenge: a native language sentence, earlier ones are avoided, nothing personal is logged (mocked)', async () => {
  const r = await practice({ mode: 'challenge', target: 'en', native: 'ar', level: 'A2', skill: WERE, avoid: ['الجملة القديمة'], topic: 'travel' },
    () => ({ prompt: 'كنا أنا وأصدقائي نلعب كرة القدم عندما بدأ المطر.', answer: 'My friends and I were playing football when it started raining.', topic: 'كرة القدم' }));
  assert.equal(r.status, 200, JSON.stringify(r.out));
  assert.match(r.out.prompt, /كرة القدم/);
  assert.equal(r.out.answer, 'My friends and I were playing football when it started raining.');
  assert.match(r.system, /native language is Arabic/);
  assert.match(r.system, /often says "was" in English where "were" is right/);
  assert.match(r.system, /الجملة القديمة/);
  assert.match(r.system, /on this topic: travel/);
  assert.ok(!r.logs.includes('كرة') && !r.logs.includes('football') && !r.logs.includes('we was'), 'no exercise text in the logs');
  assert.match(r.logs, /"mode":"challenge"/);
});

test('practice challenge for a native speaker asks for an instruction, not a translation (mocked)', async () => {
  const r = await practice({ mode: 'challenge', target: 'en', native: 'en', skill: WERE }, () => ({ prompt: 'Say what you and your friends did at the park when the rain began.', answer: 'We were playing when it began to rain.', topic: 'park' }));
  assert.equal(r.status, 200);
  assert.match(r.system, /short instruction in English/);
  assert.ok(!/translate it into/.test(r.system));
});

test('replacing the practiced word is refused with an explanation instead of silently removing it (mocked)', async () => {
  const r = await practice({ mode: 'challenge', change: 'replace', base: 'كنا نلعب', word: 'كنا', target: 'en', native: 'ar', skill: WERE }, () => ({ prompt: '', answer: '', isTarget: true, note: 'هذه الكلمة هي ما تتدرب عليه.' }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.out, { isTarget: true, note: 'هذه الكلمة هي ما تتدرب عليه.' });
});

test('word help never hands over the practiced word (mocked)', async () => {
  const a = await practice({ mode: 'word', base: 'كنا نلعب كرة القدم', word: 'كنا', target: 'en', native: 'ar', skill: WERE }, () => ({ meaning: 'were', note: 'فعل الكون في الماضي.', isTarget: true }));
  assert.equal(a.out.meaning, '');
  assert.equal(a.out.isTarget, true);
  const b = await practice({ mode: 'word', base: 'كنا نلعب كرة القدم', word: 'نلعب', target: 'en', native: 'ar', skill: WERE }, () => ({ meaning: 'playing', note: 'اللعب.', isTarget: false }));
  assert.equal(b.out.meaning, 'playing');
});

test('evaluate: another correct answer passes; a repeated mistake fails and points at words really said (mocked)', async () => {
  const base = { mode: 'evaluate', target: 'en', native: 'ar', skill: WERE, prompt: 'كنا نلعب', reference: 'We were playing.' };
  const good = await practice({ ...base, answer: 'me and my friends were playing outside' }, () => ({ meaning: 'yes', target: true, repeated: false, natural: true, part: '', better: '', feedback: 'أحسنت.', hint: 'x' }));
  assert.equal(good.out.ok, true);
  assert.equal(good.out.hint, '');
  assert.match(good.system, /Never ask for this exact wording/);
  const bad = await practice({ ...base, answer: 'we was playing football' }, () => ({ meaning: 'yes', target: false, repeated: true, natural: false, part: 'we was', better: 'we were', feedback: 'انتبه.', hint: 'الفاعل جمع.' }));
  assert.equal(bad.out.ok, false);
  assert.equal(bad.out.part, 'we was');
  assert.equal(bad.out.better, 'we were');
  assert.equal(bad.out.hint, 'الفاعل جمع.');
  // Words the learner never said are not pointed at.
  const made = await practice({ ...base, answer: 'we was playing football' }, () => ({ meaning: 'yes', target: false, repeated: true, part: 'they was', better: 'they were', feedback: 'x', hint: 'y' }));
  assert.equal(made.out.part, '');
  // Right target but the wrong meaning is still a pass on the target only when the meaning is not "no".
  const off = await practice({ ...base, answer: 'they were at school' }, () => ({ meaning: 'no', target: true, repeated: false, feedback: 'x', hint: 'y' }));
  assert.equal(off.out.ok, false);
  const empty = await practice({ ...base, answer: '' }, () => ({}));
  assert.equal(empty.status, 400);
});

test('explain: in the native language, and a provider failure is a clear 502 (mocked)', async () => {
  const r = await practice({ mode: 'explain', target: 'en', native: 'fr', quote: 'we was playing', fix: 'we were playing' }, () => ({ why: "On dit 'were' avec 'we'.", kind: 'grammar' }));
  assert.equal(r.status, 200);
  assert.equal(r.out.lang, 'fr');
  assert.match(r.system, /Explain this one change in French/);
  process.env.NEBIUS_API_KEY = 'test-nebius';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{"error":"nope"}', { status: 401 })) as typeof fetch;
  const { default: handler } = await import('../api/practice.js');
  const out = res();
  capture();
  try { await handler(req({ mode: 'explain', quote: 'a b', fix: 'a c' }), out); } finally { release(); globalThis.fetch = realFetch; }
  assert.equal(out.statusCode, 502);
  assert.match(JSON.parse(out.body).error, /busy/);
});

test('analysis keeps the habit category and rule the model gives, and drops unknown ones (mocked)', async () => {
  process.env.NEBIUS_API_KEY = 'test-nebius';
  const realFetch = globalThis.fetch;
  let prompt = '';
  globalThis.fetch = (async (_u: string | URL, init?: RequestInit) => {
    prompt = JSON.parse(String(init?.body)).messages[1].content;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ scores: {}, overall: 6, grammar: [
      { quote: 'we was playing', issue: 'Agreement', fix: 'we were playing', explanation: 'Plural subject.', category: 'agreement', rule: 'was/were with plural subject' },
      { quote: 'I go home', issue: 'Tense', fix: 'I went home', explanation: 'Past.', category: 'nonsense' },
    ], vocabulary: [] }) } }] }), { status: 200 });
  }) as typeof fetch;
  const { analyzeSpeech } = await import('../api/_lib/speech.js');
  let out;
  capture();
  try { out = await analyzeSpeech({ transcript: 'yesterday we was playing and then I go home', lang: 'ar' }); } finally { release(); globalThis.fetch = realFetch; }
  assert.equal(out.grammar[0].category, 'agreement');
  assert.equal(out.grammar[0].rule, 'was/were with plural subject');
  assert.equal(out.grammar[1].category, undefined);
  assert.match(prompt, /"category": "agreement"/);
});
