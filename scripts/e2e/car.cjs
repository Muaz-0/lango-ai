// Car mode (src/components/CarScreen.tsx) from "Start the drive" to the summary, with nothing pressed in between.
// MOCKED: every /api answer. The coach's voice is a tone of a known length, what the person "says" is a tone
// from a file, and what the transcription "heard" is written in each run below. No real AI and no real voice.
// REAL: the screen, its player, its recorder, the way it notices that an answer is over, the check of the
// answer, and what is saved to the learning profile.
// NOT A REAL PHONE OR CAR: Chromium on this machine. The "iphone" run only says it is an iPhone, so the app
// takes its iPhone path (one muted microphone connection); the strict sound rules of those phones are in
// santa-iphone.cjs and call-iphone.cjs, not here.
// Usage: node scripts/e2e/car.cjs <web export dir> [screenshot dir]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/car.cjs <web export dir> [screenshot dir]'); process.exit(2); }
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
});

/** A mono 16-bit wav; `loud(t)` is the loudness (0 to 1) at second t. */
function wav(seconds, loud, rate = 16000) {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * loud(i / rate) * 32000), 44 + i * 2);
  return b;
}
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'car-'));
// The person: 2.5 seconds of talking, then 4 of quiet, again and again. And a person who says nothing.
const MIC = path.join(TMP, 'mic.wav');
fs.writeFileSync(MIC, wav(60, (t) => (t % 6.5 < 2.5 ? 0.35 + 0.25 * Math.sin(t * 9) : 0.001), 48000));
const SILENT = path.join(TMP, 'silent.wav');
fs.writeFileSync(SILENT, wav(60, () => 0.0005, 48000));
const LINE_SEC = 1.2;
const VOICE = wav(LINE_SEC, () => 0.3).toString('base64');
// The learner's own earlier recording, 6 seconds, kept in the browser as the app keeps it.
const OWN = wav(6, () => 0.3).toString('base64');

const DAY = 864e5;
const tx = 'We was playing football in the park. Yesterday I go to school by bus.';
const session = (own) => ({ id: 's1', createdAt: Date.now() - DAY, context: 'casual', source: 'voice', durationSec: 6, transcript: tx, segments: [{ start: 0, end: 6, text: tx }], words: [], wordCount: 14, target: 'en', ...(own ? { audio: 'idb:car-s1' } : null),
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved: '', alternatives: [],
    grammar: [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Agreement', explanation: 'Plural.', time: 0, ...(own ? { span: { start: 0.4, end: 1.9 } } : null) }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school', issue: 'Past tense', explanation: 'Finished.', time: 3, ...(own ? { span: { start: 3, end: 4.6 } } : null) }] } });
const user = (lang, own, extra) => ({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', native: lang, ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, ...extra }, sessions: [session(own)], mastery: [], lang });

/** A diary of what sounded and when the microphone was open. */
function diary() {
  const log = (window.__log = { lines: 0, own: 0, mics: 0, heardWhileTalking: 0 });
  const tracks = new Set();
  const playing = new Set();
  const sources = new Set();
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); log.mics++; for (const t of s.getTracks()) tracks.add(t); return s; };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const el = this;
    if (el.tagName === 'AUDIO' && !el.srcObject && !el.__seen) { el.__seen = true; log.lines++; playing.add(el); el.addEventListener('ended', () => playing.delete(el)); el.addEventListener('pause', () => playing.delete(el)); }
    return play.call(el);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    // The coach's lines are 1.2 seconds long; anything else from the sound engine is the learner's own recording
    // (or, on the iPhone path, a line played through the call's output).
    if (Math.abs(this.buffer.duration - 1.2) < 0.05) log.lines++; else log.own++;
    sources.add(this);
    this.addEventListener('ended', () => sources.delete(this));
    return start.apply(this, a);
  };
  setInterval(() => {
    const talking = [...playing].some((e) => !e.paused && !e.ended && e.currentTime > 0.1) || sources.size > 0;
    // While anything is being played, nothing may reach the page from the microphone.
    if (talking && [...tracks].some((t) => t.readyState === 'live' && t.enabled)) log.heardWhileTalking++;
  }, 50);
  window.__mic = () => ({ live: [...tracks].some((t) => t.readyState === 'live'), open: [...tracks].some((t) => t.readyState === 'live' && t.enabled) });
}

let bad = 0;
const check = (name, ok, detail) => { if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 700)); };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1';

/** Opens the app as one learner. `answers`: what the transcription "hears", take after take. */
async function open(browser, o) {
  const ctx = await browser.newContext({ viewport: { width: o.width || 390, height: 760 }, isMobile: true, hasTouch: true, permissions: ['microphone'], deviceScaleFactor: SHOTS ? 2 : 1, ...(o.iphone ? { userAgent: IPHONE } : null) });
  const p = await ctx.newPage();
  const s = { p, ctx, errs: [], sent: 0, other: [], spoken: [] };
  p.on('pageerror', (e) => s.errs.push(e.message));
  await p.addInitScript(([u, own]) => {
    localStorage.setItem('lango:v1', JSON.stringify(u));
    localStorage.setItem('lango:tourSeen', '1');
    if (own) {
      const req = indexedDB.open('lango-audio', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('clips');
      req.onsuccess = () => { const bytes = Uint8Array.from(atob(own), (c) => c.charCodeAt(0)); req.result.transaction('clips', 'readwrite').objectStore('clips').put(new Blob([bytes], { type: 'audio/wav' }), 'car-s1'); };
    }
  }, [user(o.lang || 'en', !!o.own, o.profile), o.own ? OWN : null]);
  await p.addInitScript(diary);
  await p.route(/\/api\//, async (r) => {
    const u = new URL(r.request().url()).pathname;
    const json = (x) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.endsWith('/speak')) { try { s.spoken.push(JSON.parse(r.request().postData()).text); } catch {} return json({ audio: VOICE, mimeType: 'audio/wav', voice: 'mock' }); }
    if (u.endsWith('/transcribe')) { const text = (o.answers || [])[s.sent++] ?? ''; return json({ text, duration: 2.5 }); }
    s.other.push(u);
    return json({ ok: true });
  });
  await p.goto(`http://localhost:${server.address().port}/car`);
  await p.waitForFunction(() => /Car mode|وضع السيارة/.test(document.body.innerText), null, { timeout: 20000 });
  return s;
}
const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const text = (p) => p.evaluate(() => document.body.innerText);
const stored = (p) => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('lango:v1')); return (d.learning?.skills || []).map((k) => ({ id: k.id, right: k.right, wrong: k.wrong, attempts: k.attempts.map((a) => ({ via: a.via, ok: a.ok, audio: !!a.audio, prompt: a.prompt })) })); });
/** Waits, with nothing pressed, until the summary shows (or the time is up). Notes each state the screen showed. */
async function ride(s, ms, names) {
  const seen = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const x = await text(s.p);
    for (const w of ['Listen', 'Your turn', 'Checking...', 'Paused', 'Tap the', 'The microphone is on. Say the sentence.']) if (x.includes(w)) { if (!seen.has(w) && names?.[w]) await shot(s.p, names[w]); seen.add(w); }
    if (x.includes('Your drive')) break;
    if (names?.until && x.includes(names.until)) break;
    await s.p.waitForTimeout(120);
  }
  return { seen, sec: Math.round((Date.now() - t0) / 1000) };
}

async function drive(browser) {
  console.log('\nA drive with the learner\'s own recording: a wrong try, then right, then right');
  const s = await open(browser, { own: true, answers: ['We was playing football.', 'Um, we were playing football.', 'Yesterday I went to school.'] });
  await shot(s.p, 'en-390-1-start');
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 110000, { Listen: 'en-390-2-listen', 'The microphone is on. Say the sentence.': 'en-390-3-your-turn', 'Checking...': 'en-390-4-checking' });
  await s.p.waitForTimeout(1200);
  const end = await text(s.p);
  await shot(s.p, 'en-390-5-summary');
  const log = await s.p.evaluate(() => window.__log);
  const mic = await s.p.evaluate(() => window.__mic());
  const skills = await stored(s.p);
  console.log(`  ${r.sec} s, ${s.sent} answers written down, ${s.spoken.length} voice lines asked for, own recording played ${log.own}x`);
  check('the drive runs to its summary with nothing pressed after Start', end.includes('Your drive') && end.includes('2 of 2 said right'), end.slice(0, 200));
  check('three answers were written down, and no AI was asked to check them', s.sent === 3 && s.other.length === 0, { sent: s.sent, other: s.other });
  check('the learner\'s own recording was played for both cards', log.own === 2, log);
  check('the coach said the right sentence, and said it again after the wrong try', s.spoken.includes('Say it like this: We were playing football') && s.spoken.includes('Almost. Listen again: We were playing football'), s.spoken);
  check('no line was asked for twice', new Set(s.spoken).size === s.spoken.length, s.spoken);
  check('the coach greets the learner by name and says nothing needs touching', s.spoken.some((x) => x.startsWith('Hi Sam. Car mode is on, and you do not need to touch anything.')), s.spoken[0]);
  check('the screen never asked for a tap', !r.seen.has('Paused') && !r.seen.has('Tap the'), [...r.seen]);
  check('both answers are saved with their recordings, as right', skills.length === 2 && skills.every((k) => k.right === 1 && k.wrong === 0 && k.attempts[0]?.ok && k.attempts[0].audio && k.attempts[0].via === 'voice'), skills);
  check('points come from the saved answers: +20', end.includes('+20 points'), end.slice(0, 200));
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the microphone is closed after the drive', !mic.live, mic);
  check('the screen showed when the microphone was on', r.seen.has('The microphone is on. Say the sentence.') && r.seen.has('Listen'), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function words(browser) {
  console.log('\nNo recording kept, and the learner says "say it again", "skip" and "stop"');
  const s = await open(browser, { answers: ['Say it again.', 'Skip', 'Stop.'] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 90000);
  await s.p.waitForTimeout(800);
  const end = await text(s.p);
  const log = await s.p.evaluate(() => window.__log);
  const skills = await stored(s.p);
  console.log(`  ${r.sec} s, ${s.sent} answers written down`);
  check('with no recording the coach quotes the words', s.spoken.includes('You said: We was playing football') && log.own === 0, s.spoken);
  check('"stop" ends the drive, and "skip" is shown as skipped', end.includes('Your drive') && end.includes('Skipped') && end.includes('0 of 1 said right'), end.slice(0, 240));
  check('nothing was saved as an answer', skills.every((k) => k.attempts.length === 0), skills);
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function iphone(browser) {
  console.log('\nThe iPhone path (Chromium that says it is an iPhone): one microphone connection, muted between turns');
  const s = await open(browser, { iphone: true, own: true, answers: ['We were playing football.', 'Yesterday I go to school.', 'Yesterday I go to school.'] });
  const first = await text(s.p);
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 110000);
  await s.p.waitForTimeout(1200);
  const end = await text(s.p);
  const log = await s.p.evaluate(() => window.__log);
  const mic = await s.p.evaluate(() => window.__mic());
  const skills = await stored(s.p);
  console.log(`  ${r.sec} s, ${s.sent} answers written down, microphone connected ${log.mics}x`);
  check('the start screen says the phone shows its microphone sign for the whole drive', first.includes('microphone sign for the whole drive'), first.slice(0, 300));
  check('the drive ends by itself: one right, one left for another day', end.includes('1 of 2 said right') && end.includes('Comes back another day'), end.slice(0, 240));
  check('the card missed twice is saved as not yet right', skills.some((k) => k.wrong === 1 && k.attempts[0] && !k.attempts[0].ok), skills);
  check('the microphone was connected once', log.mics === 1, log.mics);
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the microphone is disconnected after the drive', !mic.live, mic);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function noTap(browser) {
  console.log('\nOpening the page, and ending early');
  const s = await open(browser, { answers: ['We were playing football.'] });
  await s.p.waitForTimeout(3000);
  const log = await s.p.evaluate(() => window.__log);
  check('opening car mode starts nothing: no request, no microphone, no sound', s.sent === 0 && s.spoken.length === 0 && s.other.length === 0 && log.mics === 0 && log.lines === 0, { sent: s.sent, spoken: s.spoken.length, log });
  await s.p.getByText('Start the drive').click();
  await ride(s, 30000, { until: 'The microphone is on. Say the sentence.' });
  await s.p.getByRole('button', { name: 'End the drive' }).click();
  await s.p.waitForTimeout(1500);
  const end = await text(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  check('End the drive stops at once, sends nothing, and closes the microphone', end.includes('Your drive') && s.sent === 0 && !mic.live, { end: end.slice(0, 120), sent: s.sent, mic });
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function silence(browser) {
  console.log('\nA person who says nothing: the drive ends by itself, with no tap');
  const s = await open(browser, { answers: ['should never be asked'] });
  await s.p.getByText('Start the drive').click();
  const r = await ride(s, 150000);
  await s.p.waitForTimeout(1500);
  const end = await text(s.p);
  const mic = await s.p.evaluate(() => window.__mic());
  console.log(`  ${r.sec} s`);
  check('the coach says the sentence once more, then leaves the card', s.spoken.includes('I did not hear you. Say: We were playing football') && s.spoken.includes('I still cannot hear you. Next one.'), s.spoken);
  check('after two silent cards it says so and ends by itself, and nothing was sent', end.includes('Your drive') && s.sent === 0 && !mic.live && s.spoken.some((x) => x.startsWith('I cannot hear you, so we stop here')), { sent: s.sent, mic, spoken: s.spoken, end: end.slice(0, 120) });
  check('the screen never asked for a tap', !r.seen.has('Paused') && !/Tap the/.test(end), [...r.seen]);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

/** The page is hidden or shown again, as when another app comes in front. */
const hide = (p, hidden) => p.evaluate((h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);

async function leaving(browser) {
  console.log('\nLeaving the app for a moment in the middle of an answer');
  const s = await open(browser, { answers: ['We were playing football.', 'Yesterday I went to school.'] });
  await s.p.getByText('Start the drive').click();
  await ride(s, 30000, { until: 'The microphone is on. Say the sentence.' });
  await hide(s.p, true);
  await s.p.waitForTimeout(2500);
  const gone = await s.p.evaluate(() => window.__mic());
  const sentAway = s.sent;
  const saidAway = s.spoken.length;
  await s.p.waitForTimeout(2500);
  check('while the app is not in front the microphone is closed, and nothing is sent or said', !gone.live && sentAway === 0 && s.sent === 0 && s.spoken.length === saidAway, { gone, sent: s.sent });
  await hide(s.p, false);
  const r = await ride(s, 90000);
  await s.p.waitForTimeout(1000);
  const end = await text(s.p);
  const log = await s.p.evaluate(() => window.__log);
  check('back in the app it says so and goes on by itself to the end, with no tap', s.spoken.includes('Welcome back. Let us go on.') && end.includes('2 of 2 said right'), { spoken: s.spoken, end: end.slice(0, 120) });
  check('the microphone hears nothing while anything is played', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('no page errors', !s.errs.length, s.errs);
  await s.ctx.close();
}

async function looks(browser) {
  if (!SHOTS) return;
  for (const [lang, width] of [['ar', 390], ['en', 320]]) {
    const s = await open(browser, { lang, width, own: true, answers: ['We were playing football.', 'Yesterday I went to school.'] });
    await s.p.waitForTimeout(600);
    await shot(s.p, `${lang}-${width}-1-start`);
    await s.p.locator('[role="button"]').filter({ hasText: lang === 'ar' ? 'ابدأ الرحلة' : 'Start the drive' }).click();
    const t0 = Date.now();
    let turn = false;
    while (Date.now() - t0 < 90000) {
      const x = await text(s.p);
      if (!turn && x.includes(lang === 'ar' ? 'الميكروفون يعمل' : 'The microphone is on')) { turn = true; await shot(s.p, `${lang}-${width}-3-your-turn`); }
      if (x.includes(lang === 'ar' ? 'رحلتك' : 'Your drive')) break;
      await s.p.waitForTimeout(150);
    }
    await s.p.waitForTimeout(1000);
    await shot(s.p, `${lang}-${width}-5-summary`);
    await s.ctx.close();
  }
}

const launch = (mic) => chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${mic}`, '--autoplay-policy=no-user-gesture-required'] });
server.listen(0, async () => {
  const run = async (f, b) => f(b).catch((e) => check(f.name, false, e.message.split('\n')[0]));
  let b = await launch(MIC);
  await Promise.all([run(drive, b), run(words, b)]);
  await Promise.all([run(iphone, b), run(noTap, b)]);
  await run(leaving, b);
  await run(looks, b);
  await b.close();
  b = await launch(SILENT);
  await run(silence, b);
  await b.close();
  server.close();
  console.log(bad ? `\n${bad} checks failed` : '\nall checks passed  (not a real phone or car, all AI answers and voices mocked)');
  process.exit(bad ? 1 : 0);
});
