// Browser test of "Listen to what you said" on the Practice this fix screen, on a phone-sized screen.
// REAL in this test: the recording (the app's own recorder, fed a speech file as the microphone), the
// speech-to-text with word times (the live /api/transcribe), the stored audio and its playback.
// MOCKED in this test: the coaching (/api/analyze), which returns one fixed word-choice fix, so the
// screen under test always has the same phrase to play.
// Usage: node scripts/e2e/hear.cjs <web export dir> <speech.wav>
// The speech must contain: "grow the amount of money that we actually get to keep".
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT, VOICE] = process.argv.slice(2);
if (!ROOT || !VOICE) { console.error('usage: node scripts/e2e/hear.cjs <web export dir> <speech.wav>'); process.exit(2); }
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
const SHOTS = process.env.SHOTS;
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(300); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 700)); };
const near = (a, b, tol = 0.03) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;

const QUOTE = 'grow the amount of money that we actually get to keep';
const BETTER = 'increase the amount of money we retain';
const USER = { profile: { name: 'Lina', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', native: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions: [], mastery: [], lang: 'en' };
const calls = [];
const reply = (r, obj, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
async function handle(r) {
  const u = new URL(r.request().url()).pathname.replace('/api/', '');
  calls.push(u);
  // Real speech-to-text, so the word times are the real ones for this very recording.
  if (u === 'transcribe') {
    const res = await r.fetch({ url: `${LIVE}/api/transcribe` });
    return r.fulfill({ response: res });
  }
  if (u === 'analyze') {
    return reply(r, { overall: 7, level: 'B2', scores: { grammar: 8, vocabulary: 6, fluency: 7, clarity: 8 }, summary: 'Clear.', fillers: [], grammar: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Word choice', improved: '', alternatives: [], engine: { provider: 'mock', model: 'mock' },
      vocabulary: [{ quote: QUOTE, better: BETTER, explanation: "'Increase' is more precise than 'grow' for money." }] });
  }
  return reply(r, { ok: true, transcription: true });
}

// Watches the page's sound engine: what was decoded, what part was played, and whether it is still sounding.
function spy() {
  const c = (window.__clip = { starts: [], stops: 0, decodes: 0, active: false, ended: 0, fade: [] });
  // The volume changes scheduled for a clip (its fade in and fade out).
  const mk = AudioContext.prototype.createGain;
  AudioContext.prototype.createGain = function (...a) { c.fade = []; return mk.apply(this, a); };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime']) {
    const f = AudioParam.prototype[k];
    AudioParam.prototype[k] = function (v, t) { c.fade.push({ ramp: k !== 'setValueAtTime', v, t }); return f.call(this, v, t); };
  }
  const dec = AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData = function (...a) { c.decodes++; return dec.apply(this, a); };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
    c.starts.push({ offset, duration: duration === undefined ? null : duration, total: this.buffer.duration, at: this.context.currentTime, fade: c.fade.map((e) => ({ ramp: e.ramp, v: e.v, t: e.t - this.context.currentTime })) });
    c.fade = [];
    c.node = this; c.ctx = this.context; c.active = true;
    this.addEventListener('ended', () => { if (c.node === this) c.active = false; c.ended++; c.endedAt = this.context.currentTime; });
    return start.call(this, when, offset, duration);
  };
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (...a) { c.stops++; return stop.apply(this, a); };
}
const clipState = (p) => p.evaluate(() => { const c = window.__clip; return { starts: c.starts, stops: c.stops, decodes: c.decodes, active: c.active, ended: c.ended, ctx: c.ctx ? c.ctx.state : null, now: c.ctx ? c.ctx.currentTime : null, endedAt: c.endedAt }; });
/** The slice that was last played, as a 16-bit mono wav in base64. */
const lastSlice = (p, whole = false) => p.evaluate((whole) => {
  const c = window.__clip; const s = c.starts[c.starts.length - 1]; const b = c.node.buffer;
  const from = whole ? 0 : Math.floor(s.offset * b.sampleRate); const to = whole ? b.length : Math.min(b.length, Math.floor((s.offset + (s.duration ?? b.duration)) * b.sampleRate));
  const pad = whole ? 0 : Math.floor(0.8 * b.sampleRate);
  const data = new Float32Array(to - from + pad * 2);
  data.set(b.getChannelData(0).subarray(from, to), pad);
  // The same fade in and out the app scheduled, so this is the sound as it was heard.
  const ev = whole ? [] : s.fade || [];
  const vol = (t) => {
    let v = 1;
    for (let i = 0; i < ev.length; i++) {
      if (ev[i].t <= t) { v = ev[i].v; continue; }
      if (ev[i].ramp && i > 0) { const a = ev[i - 1]; v = a.v + (ev[i].v - a.v) * ((t - a.t) / (ev[i].t - a.t)); }
      break;
    }
    return v;
  };
  if (ev.length) for (let i = pad; i < data.length - pad; i++) data[i] *= vol((i - pad) / b.sampleRate);
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const w = (o, t) => [...t].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + data.length * 2, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, b.sampleRate, true); out.setUint32(28, b.sampleRate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
  let bin = ''; const u8 = new Uint8Array(out.buffer); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
}, whole);

async function open(browser, seed, { width = 390, height = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, permissions: ['microphone'], ...(SHOTS ? { deviceScaleFactor: 2 } : null) });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript((s) => { if (s && !localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify(s)); localStorage.setItem('lango:tourSeen', '1'); }, seed);
  await p.addInitScript(spy);
  await p.route(/\/api\//, handle);
  return p;
}
const text = (p) => p.evaluate(() => document.body.innerText);
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1') || '{}'));
const until = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s[0], s[1]).test(document.body.innerText), [re.source, re.flags], { timeout: ms }).then(() => true, () => false);
const norm = (w) => String(w).toLowerCase().replace(/[^a-z']/g, '');
// Only what is on screen: the Record tab stays mounted underneath the practice screen.
const btn = (p, name) => p.getByRole('button', { name, exact: true }).filter({ visible: true });
const mic = (p, label) => p.getByLabel(label, { exact: true }).filter({ visible: true });
const LISTEN = 'Listen to what you said';
const GONE = /Original audio is unavailable for this recording\./;
/** Opens the practice screen of a session copy made by changing the stored one. */
async function openCopy(p, id, change) {
  await p.evaluate(([newId, fn]) => {
    const d = JSON.parse(localStorage.getItem('lango:v1'));
    const copy = JSON.parse(JSON.stringify(d.sessions.find((s) => s.audio && s.words)));
    copy.id = newId; delete copy.retry;
    new Function('s', fn)(copy);
    d.sessions = d.sessions.filter((s) => s.id !== newId).concat(copy);
    localStorage.setItem('lango:v1', JSON.stringify(d));
  }, [id, change]);
  await p.goto(`${URL0}/retry/${id}`);
  await until(p, /YOU SAID/);
  await p.waitForTimeout(500);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${VOICE}`, '--autoplay-policy=no-user-gesture-required'] });

  console.log('\nA. Record a session with the real recorder and real speech-to-text');
  let p = await open(browser, USER);
  await p.goto(`${URL0}/practice`);
  await mic(p, 'Start recording').waitFor({ timeout: 20000 });
  await mic(p, 'Start recording').scrollIntoViewIfNeeded();
  await mic(p, 'Start recording').click();
  await mic(p, 'Stop recording').waitFor({ timeout: 10000 });
  await p.waitForTimeout(13600);
  await mic(p, 'Stop recording').click();
  const done = await until(p, /Your top fix to practice/, 90000);
  let d = await stored(p);
  let s = d.sessions[0];
  check('the recording was analysed and shows a fix to practice', done && !!s, (await text(p)).slice(0, 300));
  if (!s) { await browser.close(); process.exit(1); }
  check('the original recording is kept on this device', typeof s.audio === 'string' && s.audio.startsWith('idb:'), s.audio);
  check('real word times came back from speech-to-text', Array.isArray(s.words) && s.words.length > 20, s.words && s.words.length);
  const said = s.words.map((w) => norm(w.w));
  const want = QUOTE.split(' ');
  const at = said.findIndex((_, i) => want.every((w, k) => said[i + k] === w));
  check('the phrase is in the transcript, word for word', at >= 0, s.transcript);
  if (at < 0) { await browser.close(); process.exit(1); }
  const first = s.words[at], last = s.words[at + want.length - 1];
  console.log(`       the phrase was said from ${first.s}s to ${last.e}s of a ${s.durationSec}s recording`);

  console.log('\nB. Practice this fix: hear the original phrase');
  await btn(p, 'Practice this fix').click();
  await until(p, /TRY SAYING/);
  await p.waitForTimeout(600);
  let t = await text(p);
  check('the screen opens with the original phrase and the correction', /retry\//.test(p.url()) && t.includes(QUOTE) && t.includes(BETTER) && /YOU SAID/.test(t) && /TRY SAYING/.test(t));
  check('a "Listen to what you said" control is next to the original phrase', (await btn(p, LISTEN).count()) === 1);
  let c = await clipState(p);
  check('opening the screen loads and plays no recording', c.decodes === 0 && c.starts.length === 0 && (await p.evaluate(() => document.querySelectorAll('audio').length)) === 0, c);
  check('the microphone does not start by itself', (await mic(p, 'Stop recording').count()) === 0 && (await mic(p, 'Start recording').count()) === 1);
  await shot(p, '1-ready');
  const before = calls.length;
  await btn(p, LISTEN).click();
  await p.waitForFunction(() => window.__clip.starts.length === 1, null, { timeout: 10000 }).catch(() => {});
  c = await clipState(p);
  const st = c.starts[0] || {};
  check('playback starts at the first word of the phrase, not at the start of the recording', near(st.offset, first.s - 0.04, 0.011), { played: st, phrase: [first.s, last.e] });
  check('playback is set to stop at the end of its last word, before the pause that follows', near(st.offset + st.duration, Math.min(last.e, last.s + 0.8) + 0.05, 0.011), { played: st, phrase: [first.s, last.e] });
  check('only the phrase is played, not the whole recording', st.duration < st.total / 2, st);
  const fd = st.fade || [];
  check('the cut fades in and out, so neighbouring words are not heard', fd.length === 4 && fd[0].v === 0 && fd[1].ramp && fd[1].v === 1 && near(fd[1].t - fd[0].t, 0.04, 0.005) && fd[3].ramp && fd[3].v === 0 && near(fd[3].t - fd[2].t, 0.05, 0.005), fd);
  check('the control shows it is playing, with Pause and a restart button', (await btn(p, 'Pause').count()) === 1 && (await btn(p, 'Play from the start').count()) === 1 && c.active && c.ctx === 'running', c);
  check('playing the original sends nothing to the server', calls.length === before, calls.slice(before));
  await shot(p, '2-playing');

  await p.waitForTimeout(900);
  await btn(p, 'Pause').click();
  await btn(p, 'Resume').waitFor({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(300);
  const held = await clipState(p);
  await p.waitForTimeout(1000);
  c = await clipState(p);
  check('Pause holds the sound where it is', (await btn(p, 'Resume').count()) === 1 && c.ctx === 'suspended' && near(c.now, held.now, 0.02) && c.starts.length === 1, { held: held.now, later: c.now, ctx: c.ctx });
  await shot(p, '3-paused');
  await btn(p, 'Resume').click();
  await btn(p, 'Pause').waitFor({ timeout: 5000 }).catch(() => {});
  c = await clipState(p);
  check('Resume carries on from the same place, without starting over', c.ctx === 'running' && c.starts.length === 1 && c.active, c);
  const fin = await btn(p, 'Listen again').waitFor({ timeout: 15000 }).then(() => true, () => false);
  c = await clipState(p);
  check('it stops by itself at the end of the phrase and offers "Listen again"', fin && !c.active && near(c.endedAt - st.at, st.duration, 0.3), { played: c.endedAt - st.at, wanted: st.duration });
  await shot(p, '4-finished');

  await btn(p, 'Listen again').click();
  await p.waitForFunction(() => window.__clip.starts.length === 2, null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(700);
  await btn(p, 'Play from the start').click();
  await p.waitForFunction(() => window.__clip.starts.length === 3, null, { timeout: 10000 }).catch(() => {});
  c = await clipState(p);
  check('replay starts the same phrase again from its beginning', c.starts.length === 3 && c.starts.every((x) => near(x.offset, st.offset, 0.001)) && c.active, c.starts);
  check('the recording was decoded once, not once per play', c.decodes === 1, c.decodes);

  // The real proof that the right part of the learner's own recording is played: send the slice itself to speech-to-text
  // (with 0.8 s of silence added before and after, which speech-to-text needs for a clip this short).
  const wav = await lastSlice(p);
  if (SHOTS) { fs.writeFileSync(path.join(SHOTS, 'played-slice.wav'), Buffer.from(wav, 'base64')); fs.writeFileSync(path.join(SHOTS, 'whole.wav'), Buffer.from(await lastSlice(p, true), 'base64')); }
  const r = await fetch(`${LIVE}/api/transcribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audio: wav, mimeType: 'audio/wav', language: 'en', force: true }) });
  const heard = await r.json().catch(() => ({}));
  const got = String(heard.text || '').toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  console.log(`       speech-to-text of the played slice: ${JSON.stringify(heard.text)}`);
  check('REAL: the played slice contains the whole original phrase', r.ok && got.includes(QUOTE), { status: r.status, got });
  check('REAL: the played slice holds nothing but the phrase', got === QUOTE, got);

  console.log('\nC. Leaving the screen stops the playback');
  await p.waitForTimeout(300);
  c = await clipState(p);
  check('(the phrase is still playing before leaving)', c.active, c);
  await p.goBack();
  await until(p, /Your top fix to practice/);
  await p.waitForTimeout(300);
  c = await clipState(p);
  check('going back stops the sound at once', !c.active && /session\//.test(p.url()), { active: c.active, url: p.url() });

  console.log('\nD. The second attempt is not disturbed');
  await btn(p, 'Practice this fix').click();
  await until(p, /TRY SAYING/);
  await btn(p, LISTEN).click();
  await p.waitForFunction(() => window.__clip.active, null, { timeout: 10000 }).catch(() => {});
  const startsBefore = (await clipState(p)).starts.length;
  await mic(p, 'Start recording').click();
  await mic(p, 'Stop recording').waitFor({ timeout: 10000 });
  c = await clipState(p);
  check('starting to record stops the original audio', !c.active, c);
  const off = await btn(p, LISTEN).first().evaluate((el) => el.getAttribute('aria-disabled') === 'true' || el.disabled === true).catch(() => null);
  await btn(p, LISTEN).first().click({ force: true }).catch(() => {});
  await p.waitForTimeout(500);
  c = await clipState(p);
  check('while recording, the listen control is off and plays nothing', off === true && c.starts.length === startsBefore && !c.active && (await mic(p, 'Stop recording').count()) === 1, { off, starts: c.starts.length, startsBefore });
  await shot(p, '5-recording');
  await p.waitForTimeout(13000);
  await mic(p, 'Stop recording').click();
  const second = await until(p, /YOUR SECOND ATTEMPT/, 90000);
  d = await stored(p);
  const after = d.sessions.find((x) => x.id === s.id);
  check('the second attempt is analysed and shown on the results', second, (await text(p)).slice(0, 300));
  check('it is saved inside the original session, with no new session in the history', d.sessions.length === 1 && !!after.retry && after.retry.transcript.length > 10, { sessions: d.sessions.length, retry: !!after.retry });
  check('the original recording and its word times are untouched', after.audio === s.audio && after.words.length === s.words.length && after.transcript === s.transcript);
  await btn(p, 'Try it again').click();
  await until(p, /TRY SAYING/);
  await btn(p, LISTEN).click();
  await p.waitForFunction((k) => window.__clip.starts.length > k && window.__clip.active, startsBefore, { timeout: 10000 }).catch(() => {});
  c = await clipState(p);
  check('after a second attempt the original phrase still plays from the same place', c.active && near(c.starts[c.starts.length - 1].offset, st.offset, 0.001), c.starts.slice(-1));
  await p.goBack();

  console.log('\nE. No recording: a clear message, never a play button that does nothing');
  await openCopy(p, 'no-audio', 's.audio = null;');
  t = await text(p);
  check('a session without a recording says the original audio is unavailable', GONE.test(t) && (await btn(p, LISTEN).count()) === 0 && t.includes(QUOTE) && t.includes(BETTER), t.slice(0, 300));
  check('the second attempt can still be recorded', (await mic(p, 'Start recording').count()) === 1);
  await shot(p, '6-unavailable');
  await openCopy(p, 'deleted-audio', "s.audio = 'idb:session-that-was-deleted';");
  t = await text(p);
  check('a recording that was deleted says so too, with no play button', GONE.test(t) && (await btn(p, LISTEN).count()) === 0, t.slice(0, 300));

  console.log('\nF. Without word times: the sentence, and only then the whole recording');
  const k = at + want.length;
  await openCopy(p, 'no-words', `const w = s.words; s.segments = [{ start: w[0].s, end: w[${at - 6}].e, text: w.slice(0, ${at - 5}).map((x) => x.w).join(' ') }, { start: w[${at - 5}].s, end: w[${k - 1}].e, text: w.slice(${at - 5}, ${k}).map((x) => x.w).join(' ') }, { start: w[${k}].s, end: w[w.length - 1].e, text: w.slice(${k}).map((x) => x.w).join(' ') }]; delete s.words;`);
  let mark = (await clipState(p)).starts.length;
  await btn(p, LISTEN).click();
  await p.waitForFunction((m) => window.__clip.starts.length > m, mark, { timeout: 10000 }).catch(() => {});
  c = await clipState(p);
  let lastStart = c.starts[c.starts.length - 1];
  const seg = [s.words[at - 5].s, s.words[k - 1].e];
  check('with no word times it plays the sentence the phrase was in', c.starts.length === mark + 1 && near(lastStart.offset, seg[0] - 0.2) && near(lastStart.offset + lastStart.duration, seg[1] + 0.3), { lastStart, seg });
  await openCopy(p, 'one-segment', 'delete s.words; s.segments = [{ start: 0, end: s.durationSec, text: s.transcript }];');
  mark = (await clipState(p)).starts.length;
  check('with no usable times the control says it plays the full recording', (await btn(p, 'Hear the full recording').count()) === 1 && (await btn(p, LISTEN).count()) === 0);
  await btn(p, 'Hear the full recording').click();
  await p.waitForFunction((m) => window.__clip.starts.length > m, mark, { timeout: 10000 }).catch(() => {});
  c = await clipState(p);
  lastStart = c.starts[c.starts.length - 1];
  check('and then it plays the recording from its start', c.starts.length === mark + 1 && lastStart.offset === 0 && lastStart.duration === null, lastStart);
  await btn(p, 'Pause').click().catch(() => {});

  console.log('\nG. A filler-word fix has no phrase to play');
  await openCopy(p, 'filler', "s.transcript = 'So um I think um we should um go now'; s.analysis.vocabulary = []; s.analysis.fillers = [{ word: 'um', count: 3 }];");
  t = await text(p);
  check('the filler practice is unchanged: no listen control and no "unavailable" message', /You said "um" 3 times/.test(t) && (await btn(p, LISTEN).count()) === 0 && !GONE.test(t), t.slice(0, 300));
  check('no page errors', p.errs.length === 0, p.errs);

  console.log('\nH. Small phone and other languages');
  const fits = async (q, label) => q.evaluate((lab) => {
    const vw = innerWidth; const out = [];
    for (const el of document.querySelectorAll('[role="button"]')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (r.left < -0.5 || r.right > vw + 0.5) out.push([el.getAttribute('aria-label'), Math.round(r.left), Math.round(r.right)]);
    }
    const b = [...document.querySelectorAll('[role="button"]')].find((el) => el.getAttribute('aria-label') === lab);
    return { out, scroll: document.documentElement.scrollWidth > vw + 1, found: !!b, h: b ? Math.round(b.getBoundingClientRect().height) : 0 };
  }, label);
  const LABELS = { ar: ['استمع إلى ما قلته', 'إيقاف مؤقت', 'تشغيل من البداية', 'الصوت الأصلي غير متوفر لهذا التسجيل.'], fr: ['Écoute ce que tu as dit', 'Pause', 'Relancer depuis le début', 'L’audio d’origine n’est pas disponible pour cet enregistrement.'], es: ['Escucha lo que dijiste', 'Pausa', 'Reproducir desde el principio', 'El audio original no está disponible para esta grabación.'], de: ['Höre, was du gesagt hast', 'Pause', 'Von vorn abspielen', 'Der Originalton ist für diese Aufnahme nicht verfügbar.'] };
  for (const lang of ['ar', 'fr', 'es', 'de']) {
    const seed = { ...d, lang, profile: { ...d.profile, native: lang } };
    const q = await open(browser, seed, { width: 320, height: 568 });
    await q.goto(`${URL0}/retry/${s.id}`);
    await q.waitForTimeout(2500);
    const [listen, pause, again, gone] = LABELS[lang];
    const tx = await text(q);
    // A fresh browser profile has no recording, so this one shows the unavailable message in its language.
    check(`${lang}: at 320 px the message for a missing recording is translated and fits`, tx.includes(gone) && !(await fits(q, listen)).scroll && (await fits(q, listen)).out.length === 0, tx.slice(0, 200));
    await q.context().close();
    // Same language in the first browser, where the recording exists.
    await p.setViewportSize({ width: 320, height: 568 });
    await p.evaluate((l) => { const x = JSON.parse(localStorage.getItem('lango:v1')); x.lang = l; localStorage.setItem('lango:v1', JSON.stringify(x)); }, lang);
    await p.goto(`${URL0}/retry/${s.id}`);
    await p.waitForTimeout(2500);
    const f = await fits(p, listen);
    check(`${lang}: the listen control is translated and fits at 320 px`, f.found && !f.scroll && f.out.length === 0 && f.h >= 40, f);
    await btn(p, listen).click();
    await btn(p, pause).waitFor({ timeout: 8000 }).catch(() => {});
    const g = await fits(p, pause);
    const hasAgain = (await btn(p, again).count()) === 1;
    check(`${lang}: while playing, Pause and restart fit at 320 px`, g.found && hasAgain && !g.scroll && g.out.length === 0, { g, hasAgain });
    if (lang === 'ar') await shot(p, '7-arabic-320');
    await btn(p, pause).click().catch(() => {});
  }
  check('no page errors at the end', p.errs.length === 0, p.errs);

  await browser.close();
  console.log(`\n${n - bad} of ${n} checks passed. Real: recording, speech-to-text (${calls.filter((x) => x === 'transcribe').length + 1} calls), stored audio, playback. Mocked: the coaching.`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
