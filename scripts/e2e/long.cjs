// Browser test of two things, on a phone-sized screen:
//   1. Onboarding asks "Is English your native language?" and the answer is kept in the profile.
//   2. Recording has no 3-minute limit: it keeps going until the learner stops it.
//
// What is real and what is not:
//   A, B  no network at all (onboarding only).
//   C     REAL: the app's own recorder (Chromium microphone fed a speech file), the live speech-to-text
//         and the live AI analysis, for one recording longer than three minutes. This takes about 4 minutes.
//   D     MOCKED speech-to-text and analysis, and the page's clock is moved forward, to reach the
//         safety ceiling (the size of one upload) without waiting 12 minutes.
//
//   node scripts/e2e/long.cjs <web export dir> <speech.wav> [sections, e.g. AD to skip the 4 minute recording]
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const [ROOT, VOICE, ONLY = 'ABCD'] = process.argv.slice(2);
if (!ROOT || !VOICE) { console.error('usage: node scripts/e2e/long.cjs <web export dir> <speech.wav>'); process.exit(2); }
const LIVE = process.env.LANGO_API || 'https://lango-ai-alpha.vercel.app';
const PORT = 9300 + Math.floor(Math.random() * 400);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const URL0 = `http://localhost:${PORT}`;
let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 500)); };
const text = (p) => p.evaluate(() => document.body.innerText);
const until = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s[0], s[1]).test(document.body.innerText), [re.source, re.flags], { timeout: ms }).then(() => true, () => false);
const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1') || 'null'));
const btn = (p, name) => p.getByRole('button', { name }).filter({ visible: true }).first();

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${VOICE}`, '--autoplay-policy=no-user-gesture-required'] });
  const fresh = async (seed) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'], locale: 'en-US' });
    await ctx.addInitScript((seed) => { localStorage.setItem('lango:tourSeen', '1'); if (seed && !localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', seed); }, seed ? JSON.stringify(seed) : null);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    return { ctx, p };
  };

  if (ONLY.includes('A')) console.log('A. Onboarding: "No, English is not my native language"');
  if (ONLY.includes('A')) {
    const { ctx, p } = await fresh();
    const api = []; p.on('request', (r) => { if (r.url().includes('/api/')) api.push(r.url()); });
    await p.goto(URL0 + '/welcome');
    // Setup asks one question at a time: name, then language, then native language.
    await p.getByPlaceholder('Your first name').fill('Sam');
    for (let i = 0; i < 3 && !(await until(p, /Is English your native language\?/, 1500)); i++) await p.getByText('Next', { exact: true }).first().click().catch(() => {});
    let t = await text(p);
    check('the question is asked during onboarding', t.includes('Is English your native language?'));
    check('both answers are offered', t.includes('Yes, English is my native language') && t.includes('No, English is not my native language'));
    check('no language list before an answer', !t.includes('What is your native language?'));
    await p.getByText('No, English is not my native language').click();
    check('"No" asks which language it is', await until(p, /What is your native language\?/, 4000));
    await p.getByText('Español', { exact: true }).last().click();
    await p.getByText('Next', { exact: true }).first().click();
    await p.getByText('Finish setup', { exact: true }).click();
    await p.waitForURL(/\/santa|\/intro/, { timeout: 15000 }).catch(() => {});
    let d = await store(p);
    check('the answer is saved in the profile (native: es)', d?.profile?.native === 'es', d?.profile);
    check('the language being learned is not changed by it (target: en)', (d?.profile?.target || 'en') === 'en', d?.profile);
    await p.reload(); await until(p, /I am Santa Lango\.|conversations are where improvement begins/);
    d = await store(p);
    check('it is still there after closing and opening the app', d?.profile?.native === 'es' && d?.profile?.name === 'Sam', d?.profile);
    await p.goto(URL0 + '/profile'); await p.waitForTimeout(1500);
    check('returning learner is not sent back to onboarding', !/\/welcome/.test(p.url()), p.url());
    check('onboarding sent nothing to the AI', api.filter((u) => !/\/api\/health$/.test(u)).length === 0, api);
    check('no page errors', p.errs.length === 0, p.errs);
    await ctx.close();
  }

  if (ONLY.includes('C')) console.log('B. Onboarding: "Yes, English is my native language"');
  let yes;
  if (ONLY.includes('C')) {
    yes = await fresh(); const { p } = yes;
    await p.goto(URL0 + '/welcome');
    // Setup asks one question at a time: name, then language, then native language.
    await p.getByPlaceholder('Your first name').fill('Sam');
    for (let i = 0; i < 3 && !(await until(p, /Is English your native language\?/, 1500)); i++) await p.getByText('Next', { exact: true }).first().click().catch(() => {});
    await p.getByText('Yes, English is my native language').click();
    check('"Yes" asks nothing more', !(await text(p)).includes('What is your native language?'));
    await p.getByText('Next', { exact: true }).first().click();
    await p.getByText('Finish setup', { exact: true }).click();
    await p.waitForURL(/\/santa|\/intro/, { timeout: 15000 }).catch(() => {});
    const d = await store(p);
    check('saved in the profile (native: en)', d?.profile?.native === 'en', d?.profile);
  }

  if (ONLY.includes('C')) console.log('C. A recording longer than 3 minutes (REAL recorder, speech-to-text and AI analysis)');
  if (ONLY.includes('C')) {
    const { p } = yes;
    // Consent to send speech to the AI, as the learner would give it on the first recording.
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('lango:v1')); d.profile.aiConsent = Date.now(); d.profile.legal = { version: '2026-12-22', at: Date.now() }; d.profile.ratingAsked = Date.now(); localStorage.setItem('lango:v1', JSON.stringify(d)); });
    const sent = { bytes: 0, analyze: 0, status: {} };
    await p.route(/\/api\//, async (r) => {
      const u = new URL(r.request().url()).pathname.replace('/api/', '');
      if (u === 'transcribe' || u === 'analyze') {
        if (u === 'transcribe') sent.bytes = (r.request().postData() || '').length; else sent.analyze++;
        const res = await r.fetch({ url: `${LIVE}/api/${u}`, timeout: 90000 });
        sent.status[u] = res.status();
        return r.fulfill({ response: res });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, transcription: true }) });
    });
    await p.reload(); await until(p, /I am Santa Lango\.|conversations are where improvement begins/);
    check('nothing on the Record screen mentions a 3-minute limit', !/3:00|3 minutes|three minutes/i.test(await text(p)));
    await btn(p, 'Start recording').click();
    check('recording starts after the tap', await until(p, /Stop and analyze/, 10000));
    const t0 = Date.now();
    await until(p, /\b2:5[5-9]\b/, 200000);
    check('still recording just before 3:00', await btn(p, 'Stop recording').isVisible());
    const past = await until(p, /\b3:0[6-9]\b/, 30000);
    const t = await text(p);
    check('it keeps recording after 3:00 (timer shows 3:06 or more, mic still on)', past && /Stop and analyze/.test(t) && await btn(p, 'Stop recording').isVisible(), t.slice(0, 200));
    check('no "about to finish" note at 3 minutes', !/Less than a minute left/.test(t));
    await btn(p, 'Stop recording').click();
    const secs = (Date.now() - t0) / 1000;
    const saved = await p.waitForURL(/\/session\//, { timeout: 120000 }).then(() => true, () => false);
    check('speech-to-text answered (live)', sent.status.transcribe === 200, sent);
    check('the AI analysis answered (live)', sent.status.analyze === 200, sent);
    check('the report opens', saved, p.url());
    const d = await store(p); const s = d?.sessions?.[0];
    check('one session saved, longer than 3 minutes', d?.sessions?.length === 1 && s?.durationSec >= 185, { n: d?.sessions?.length, durationSec: s?.durationSec });
    check('with its transcript, word times and the recording', (s?.transcript || '').length > 200 && (s?.words || []).length > 100 && !!s?.audio, { chars: (s?.transcript || '').length, words: (s?.words || []).length, audio: s?.audio });
    const last = (s?.words || []).slice(-1)[0];
    check('the last word heard is after the 3 minute mark', !!last && last.e > 180, last);
    const audioBytes = Math.round((sent.bytes * 3) / 4);
    const kbps = (audioBytes * 8) / secs / 1000;
    console.log(`     upload ${(sent.bytes / 1e6).toFixed(2)} MB for ${Math.round(secs)} s of sound = ${kbps.toFixed(1)} kbps; 12 minutes would be ${((kbps * 1000 * 720) / 8 / 3 * 4 / 1e6).toFixed(2)} MB of the 4.4 MB one upload may carry`);
    check('12 minutes at the measured bitrate fits in one upload', (kbps * 1000 * 720) / 8 / 3 * 4 < 4_400_000, kbps);
    check('the report shows the analysis', /Your Analysis|Score breakdown/i.test(await text(p)));
    check('no page errors', p.errs.length === 0, p.errs);
    await yes.ctx.close();
  }

  if (ONLY.includes('D')) console.log('D. The safety ceiling (MOCKED speech-to-text and analysis, clock moved forward)');
  if (ONLY.includes('D')) {
    const USER = { profile: { name: 'Lina', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, target: 'en', native: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions: [], mastery: [], lang: 'en' };
    const { ctx, p } = await fresh(USER);
    const QUOTE = 'the amount of money', BETTER = 'the sum';
    await p.route(/\/api\//, (r) => {
      const u = new URL(r.request().url()).pathname.replace('/api/', '');
      const reply = (o) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (u === 'transcribe') return reply({ text: `We want to grow ${QUOTE} that we keep every year.`, segments: [{ start: 0, end: 4, text: `We want to grow ${QUOTE} that we keep every year.` }], words: [], detected: 'en', duration: 4 });
      if (u === 'analyze') return reply({ overall: 7, level: 'B2', scores: { grammar: 8, vocabulary: 6, fluency: 7, clarity: 8 }, summary: 'Clear.', fillers: [], grammar: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Word choice', improved: '', vocabulary: [{ quote: QUOTE, better: BETTER, explanation: 'Shorter.' }] });
      return reply({ ok: true, transcription: true });
    });
    await p.goto(URL0 + '/practice'); await until(p, /Start Recording/);
    await btn(p, 'Start recording').click();
    await until(p, /Stop and analyze/, 10000);
    await until(p, /\b0:02\b/, 10000);
    // The recorder measures its length with the clock: move the clock 11 minutes on (once it is really running).
    const jump = (ms) => p.evaluate((ms) => { const now = Date.now; const at = now(); Date.now = () => now.call(Date) + ms; return at; }, ms);
    await jump(11 * 60 * 1000 + 8000);
    const warned = await until(p, /Less than a minute left\. This recording will finish by itself\./, 8000);
    check('in the last minute the screen says the recording will finish by itself', warned && await btn(p, 'Stop recording').isVisible(), (await text(p)).slice(0, 300));
    await jump(60 * 1000);
    const saved = await p.waitForURL(/\/session\//, { timeout: 30000 }).then(() => true, () => false);
    const d = await store(p);
    check('at the ceiling it ends by itself and is coached like any other recording', saved && d?.sessions?.length === 1, { url: p.url(), n: d?.sessions?.length });
    // The second attempt (Practice this fix) has no 3:00 label either.
    if (saved) {
      await btn(p, 'Practice this fix').click().catch(() => {});
      await p.waitForURL(/\/retry\//, { timeout: 10000 }).catch(() => {});
      await until(p, /Tap the mic and say it again/, 8000);
      const t = await text(p);
      check('the second attempt shows a plain timer, no "/ 3:00"', /\/retry\//.test(p.url()) && /\b0:00\b/.test(t) && !/3:00/.test(t), t.slice(0, 300));
    } else check('the second attempt shows a plain timer, no "/ 3:00"', false, 'no session');
    check('no page errors', p.errs.length === 0, p.errs);
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${n - bad} of ${n} checks passed. Real: onboarding, and in C the recorder, speech-to-text and AI analysis. Mocked: speech-to-text and analysis in D.`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
