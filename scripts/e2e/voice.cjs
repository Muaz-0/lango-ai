// MOCKED browser test of voice setup and voice recognition on a phone-sized screen (390 x 844, touch).
// The microphone is Chromium's fake one playing a file, and every server answer in this file is a fixed fake
// (no request reaches PyannoteAI, Groq or the coach). So this proves the app's own behaviour: what it asks
// before recording, when it calls the server, what it stores, and what it leaves out. It does NOT prove
// that the real service recognises a real voice.
// Usage: node scripts/e2e/voice.cjs <web export dir> <speech.wav>
//   speech.wav: about 2 s of silence, then speech with pauses (16 kHz mono works).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT, VOICE] = process.argv.slice(2);
if (!ROOT || !VOICE) { console.error('usage: node scripts/e2e/voice.cjs <web export dir> <speech.wav>'); process.exit(2); }
const PORT = 9300 + Math.floor(Math.random() * 400);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const URL0 = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS;
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };

let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 700)); };
const DAY = 864e5;
const USER = (lang = 'en', extra = {}) => ({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), ...extra }, sessions: [], mastery: [], lang });

const MINE1 = 'Yesterday I goed to the market with my brother.';
const THEIRS = 'Did you buy anything nice over there?';
const MINE2 = 'Yes, I buyed two apple and some bread.';
const SEGS = [{ start: 0, end: 3, text: MINE1 }, { start: 3.2, end: 5, text: THEIRS }, { start: 5.3, end: 8, text: MINE2 }];
const TOKEN = 'v1.fake.sealed.voiceprint';
const mock = { calls: [], bodies: [], voiceOn: true, match: true, speakers: 'two' };
const reply = (r, obj, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
function handle(r) {
  const u = new URL(r.request().url()).pathname.replace('/api/', '');
  let body = {};
  try { body = r.request().postDataJSON() || {}; } catch { /* no body */ }
  mock.calls.push(u + (body.voiceAction ? ':' + body.voiceAction : ''));
  mock.bodies.push({ u, ...body, audio: body.audio ? `${body.audio.length} chars` : undefined });
  if (u === 'health') return reply(r, { ok: true, transcription: true, analysis: { provider: 'mock', model: 'mock' }, textCoach: false, voiceId: mock.voiceOn });
  if (u === 'transcribe') {
    if (body.voiceAction === 'enroll') return reply(r, { voiceprint: TOKEN, model: 'mock' });
    if (body.voiceAction === 'check') return reply(r, { speakers: { voices: 1, matched: mock.match, confidence: mock.match ? 88 : 31, mine: mock.match ? [[0, 5]] : [], others: [] } });
    const out = { text: `${MINE1} ${THEIRS} ${MINE2}`, segments: SEGS, words: [], detected: 'en', duration: 8 };
    if (body.voiceprint) {
      out.speakers = mock.speakers === 'two' ? { voices: 2, matched: true, confidence: 86, mine: [[0, 3.05], [5.2, 8]], others: [[3.1, 5.1]] }
        : mock.speakers === 'pending' ? { pending: 'ticket-1' }
        : { voices: 2, matched: false, confidence: 40, mine: [], others: [] };
    }
    if (body.voiceAction === 'result') return reply(r, { speakers: { voices: 2, matched: true, confidence: 86, mine: [[0, 3.05], [5.2, 8]], others: [[3.1, 5.1]] } });
    return reply(r, out);
  }
  if (u === 'analyze') return reply(r, { overall: 7, level: 'B1', scores: { grammar: 6, vocabulary: 7, fluency: 7, clarity: 8 }, summary: 'Good.', fillers: [], grammar: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Past tense.', improved: body.transcript, alternatives: [], engine: { provider: 'mock', model: 'mock' } });
  return reply(r, { ok: true });
}

// `known`: what an earlier health answer told this device about voice recognition on the server ('1', '0' or null for never asked).
async function open(browser, seed, width = 390, known = '1') {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, permissions: ['microphone'], ...(SHOTS ? { deviceScaleFactor: 2 } : null) });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  p.dialogs = [];
  p.on('dialog', (d) => { p.dialogs.push(d.message()); return d.accept(); });
  await p.addInitScript(([s, k]) => { if (s && !localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify(s)); localStorage.setItem('lango:tourSeen', '1'); if (k && !localStorage.getItem('lango:voiceReady')) localStorage.setItem('lango:voiceReady', k); }, [seed, known]);
  await p.route(/\/api\//, handle);
  return p;
}
const text = (p) => p.evaluate(() => document.body.innerText);
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1') || '{}'));
const until = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s[0], s[1]).test(document.body.innerText), [re.source, re.flags], { timeout: ms }).then(() => true, () => false);
const since = (i) => mock.calls.slice(i);
const btn = (p, label) => p.getByRole('button', { name: label, exact: true }).last();
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${VOICE}`] });

  console.log('\nA. Nothing happens before the learner agrees');
  let p = await open(browser, USER());
  let mark0 = mock.calls.length;
  await p.goto(`${URL0}/home`);
  check('Home offers the voice setup, with a way to skip it', await until(p, /Teach Lango your voice[\s\S]*Set it up[\s\S]*Not now/));
  check('the offer itself calls no server', since(mark0).length === 0, since(mark0));
  await shot(p, 'voice-0-home-offer');
  await p.getByText('Not now', { exact: true }).last().click();
  await p.waitForTimeout(500);
  check('"Not now" puts the offer away for good', !/Teach Lango your voice/.test(await text(p)) && (await stored(p)).profile.voicePromptOff > 0 && !(await stored(p)).profile.voiceId);
  await p.reload(); await until(p, /Sam/); await p.waitForTimeout(600);
  check('it does not come back after a reload', !/Teach Lango your voice/.test(await text(p)));
  await p.goto(`${URL0}/profile`);
  await until(p, /My voice/);
  check('Profile offers voice setup and says it is not on', /Teach Lango your voice, so it coaches only you/.test(await text(p)));
  let mark = mock.calls.length;
  await p.getByLabel('My voice').click();
  await until(p, /Teach Lango your voice\n/);
  let t = await text(p);
  check('the short notice names PyannoteAI, says it is biometric data, where it is kept, and that it can be deleted', /PyannoteAI/.test(t) && /biometric data/.test(t) && /kept on this device only/.test(t) && /delete it at any time/.test(t));
  check('opening the page calls no server and opens no microphone', since(mark).length === 0 && !/The microphone is on/.test(t), since(mark));
  await shot(p, 'voice-1-notice');
  await btn(p, 'Not now').click();
  await until(p, /Profile/);
  check('"Not now" leaves no voiceprint and no consent behind', !(await stored(p)).profile.voiceId && since(mark).length === 0);

  console.log('\nB. A server without voice recognition says so before anything is recorded');
  mock.voiceOn = false;
  await p.getByLabel('My voice').click();
  await until(p, /I agree, continue/);
  await btn(p, 'I agree, continue').click();
  check('the learner is told it is not set up', await until(p, /not set up on this server yet/));
  check('only the health check was called', since(mark).join() === 'health', since(mark));
  mock.voiceOn = true;

  console.log('\nC. Five sentences, one recording, one upload');
  p = await open(browser, USER());
  await p.goto(`${URL0}/home`);
  await until(p, /Set it up/);
  await p.getByText('Set it up', { exact: true }).last().click();
  check('"Set it up" on Home opens the notice first', await until(p, /I agree, continue/) && /voice$/.test(p.url()), p.url());
  mark = mock.calls.length;
  await btn(p, 'I agree, continue').click();
  check('after agreeing: a quiet place, and still no microphone', await until(p, /Find a quiet place/) && !/The microphone is on/.test(await text(p)));
  await shot(p, 'voice-2-ready');
  await btn(p, 'Start').click();
  check('the microphone starts only after the tap on Start', await until(p, /The microphone is on\./, 8000));
  check('the first sentence appears after the room check', await until(p, /Sentence 1 of 5[\s\S]*I am teaching Lango the sound of my voice\./, 8000));
  await shot(p, 'voice-3-sentence-1');
  check('Lango moves to the second sentence by itself', await until(p, /Sentence 2 of 5[\s\S]*Every morning I drink coffee/, 20000));
  await until(p, /Get ready|Say it now/, 3000);
  await shot(p, 'voice-4-sentence-2');
  check('all five sentences are heard and the voiceprint is made', await until(p, /Now let us check it/, 60000), (await text(p)).slice(0, 300));
  let enrollCalls = since(mark).filter((c) => c === 'transcribe:enroll');
  check('the clip was uploaded exactly once', enrollCalls.length === 1, since(mark));
  const sent = mock.bodies.filter((b) => b.voiceAction === 'enroll').pop();
  check('it is one audio file and carries no name or text', sent && /chars/.test(sent.audio) && Object.keys(sent).sort().join() === 'audio,mimeType,u,voiceAction', sent && Object.keys(sent));
  let d = await stored(p);
  check('the sealed voiceprint is stored on the device, turned on, with the consent time', d.profile.voiceId && d.profile.voiceId.token === TOKEN && d.profile.voiceId.on === true && d.profile.voiceId.consentAt > 0 && !d.profile.voiceId.checkedAt, d.profile.voiceId);
  await shot(p, 'voice-5-check');

  console.log('\nD. "That\'s you"');
  mark = mock.calls.length;
  check('the check does not record until the mic is tapped', /Tap to start/.test(await text(p)) && since(mark).length === 0);
  await p.getByLabel('Start', { exact: true }).click();
  check('it listens after the tap', await until(p, /Listening\.\.\. \d+ ?s/, 8000));
  check('it stops by itself and says "That\'s you"', await until(p, /That's you\./, 30000), (await text(p)).slice(0, 200));
  check('the match score shown is the one the server sent', /Match: 88 out of 100/.test(await text(p)));
  check('one check request, sent with the sealed voiceprint', since(mark).join() === 'transcribe:check' && mock.bodies[mock.bodies.length - 1].voiceprint === TOKEN, since(mark));
  d = await stored(p);
  check('the passed check is stored', d.profile.voiceId.checkedAt > 0 && d.profile.voiceId.confidence === 88, d.profile.voiceId);
  await shot(p, 'voice-6-thats-you');
  mock.match = false;
  await btn(p, 'Check again').click();
  await p.getByLabel('Start', { exact: true }).click();
  check('a voice that does not match is never called "you"', await until(p, /Lango is not sure that was you\./, 30000) && /Match: 31 out of 100/.test(await text(p)));
  await shot(p, 'voice-7-not-sure');
  mock.match = true;

  console.log('\nE. A recording with another person: only the learner is coached');
  await p.goto(`${URL0}/practice`);
  await p.getByLabel('Start recording').waitFor({ timeout: 15000 });
  mark = mock.calls.length;
  await p.getByLabel('Start recording').click();
  await p.getByLabel('Stop recording').waitFor({ timeout: 10000 });
  await p.waitForTimeout(4200);
  await p.getByLabel('Stop recording').click();
  check('the result opens', await until(p, /voices were heard/, 25000), (await text(p)).slice(0, 300));
  const tr = mock.bodies.filter((b) => b.u === 'transcribe' && !b.voiceAction).pop();
  const an = mock.bodies.filter((b) => b.u === 'analyze').pop();
  check('the recording went up once, with the voiceprint', since(mark).filter((c) => c === 'transcribe').length === 1 && tr.voiceprint === TOKEN, since(mark));
  check('the coach received only the learner\'s sentences', an && an.transcript.includes('goed') && an.transcript.includes('buyed') && !an.transcript.includes('Did you buy'), an && an.transcript);
  t = await text(p);
  check('the result says what was left out', /2 voices were heard\. Only yours was coached: 7 words from other voices were left out\./.test(t), t.match(/voices[^\n]*/));
  d = await stored(p);
  check('the session keeps the note and none of the other person\'s words', d.sessions[0].voiceId.state === 'mine' && d.sessions[0].voiceId.left === 7 && !JSON.stringify(d.sessions[0]).includes('Did you buy'), d.sessions[0].voiceId);
  await shot(p, 'voice-8-result');

  console.log('\nF. Not sure, slow, off, deleted');
  const record = async () => {
    await p.goto(`${URL0}/practice`);
    await p.getByLabel('Start recording').waitFor({ timeout: 15000 });
    await p.getByLabel('Start recording').click();
    await p.getByLabel('Stop recording').waitFor({ timeout: 10000 });
    await p.waitForTimeout(4200);
    await p.getByLabel('Stop recording').click();
  };
  mock.speakers = 'unsure';
  await record();
  check('when the voice is not found, the whole recording is coached and the result says so', await until(p, /was not sure which one is yours\. The whole recording was coached/, 25000) && mock.bodies.filter((b) => b.u === 'analyze').pop().transcript.includes('Did you buy'));
  mock.speakers = 'pending';
  mark = mock.calls.length;
  await record();
  check('an answer that was not ready with the transcript is asked for again', await until(p, /Only yours was coached/, 30000) && since(mark).includes('transcribe:result'), since(mark));
  mock.speakers = 'two';
  await p.goto(`${URL0}/voice`);
  await until(p, /Voice recognition is on/);
  check('the page shows the voiceprint date and the last check', /Voiceprint made on/.test(await text(p)) && /Last check passed: 88 out of 100/.test(await text(p)));
  await shot(p, 'voice-9-manage');
  await p.getByText('Off', { exact: true }).last().click();
  check('turning it off keeps the voiceprint', await until(p, /Voice recognition is off/) && (await stored(p)).profile.voiceId.on === false && (await stored(p)).profile.voiceId.token === TOKEN);
  mark = mock.calls.length;
  await record();
  await until(p, /Transcript/, 25000);
  const off = mock.bodies.filter((b) => b.u === 'transcribe' && !b.voiceAction).pop();
  check('while off, no voiceprint is sent and nothing is left out', !off.voiceprint && !(await stored(p)).sessions[0].voiceId && mock.bodies.filter((b) => b.u === 'analyze').pop().transcript.includes('Did you buy'), off);
  await p.goto(`${URL0}/voice`);
  await until(p, /Voice recognition is off/);
  await btn(p, 'Delete my voiceprint').click();
  check('deleting asks first, inside the page', await until(p, /Delete your voiceprint\?/) && !!(await stored(p)).profile.voiceId);
  await btn(p, 'Delete my voiceprint').click();
  check('the voiceprint is gone from the device', await until(p, /Your voiceprint was deleted\./) && (await stored(p)).profile.voiceId == null, (await stored(p)).profile.voiceId);
  check('no browser dialog was used', p.dialogs.length === 0, p.dialogs);
  check('no page errors', p.errs.length === 0, p.errs);

  console.log('\nG. Small phones and every app language');
  for (const lang of ['en', 'ar', 'fr', 'es', 'de']) {
    for (const width of [320, 360]) {
      const q = await open(browser, USER(lang), width);
      await q.goto(`${URL0}/voice`);
      await q.waitForTimeout(1500);
      const a = await sideways(q);
      if (SHOTS && width === 320) await shot(q, `voice-${lang}-320-notice`);
      const q2 = await open(browser, USER(lang, { voiceId: { token: TOKEN, consentAt: Date.now(), at: Date.now(), on: true, checkedAt: Date.now(), confidence: 88 } }), width);
      await q2.goto(`${URL0}/voice`);
      await q2.waitForTimeout(1500);
      const b = await sideways(q2);
      if (SHOTS && width === 320) await shot(q2, `voice-${lang}-320-manage`);
      check(`${lang} at ${width} px: no sideways scrolling on the notice or the voiceprint page`, a <= 0 && b <= 0 && q.errs.length + q2.errs.length === 0, { a, b, errs: [...q.errs, ...q2.errs] });
      await q.context().close();
      await q2.context().close();
    }
  }

  console.log('\nThe panel is offered only where the server is known to have voice recognition');
  for (const [k, name] of [[null, 'never asked'], ['0', 'not set up']]) {
    p = await open(browser, USER(), 390, k);
    mark = mock.calls.length;
    await p.goto(`${URL0}/home`);
    await until(p, /Sam/); await p.waitForTimeout(1500);
    check(`server ${name}: Home shows no voice panel and asks the server nothing`, !/Teach Lango your voice/.test(await text(p)) && since(mark).length === 0, since(mark));
  }
  await browser.close();
  srv.close();
  console.log(`\n${n - bad} of ${n} checks passed (mocked server, fake microphone).`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
