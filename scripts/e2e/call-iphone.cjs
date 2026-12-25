// A rehearsal call (src/components/CallScreen.tsx) as an iPhone browser would run it: from "Start the call"
// through three answers with nothing pressed, then "End call" and the report.
// THIS IS NOT A REAL IPHONE. It is Chromium that says it is one, with the strict sound rules of those phones
// written on top of it (function `strict`, the same as in santa-iphone.cjs, where each rule is explained):
// refuse, cut, asleep, call, mute, taken, and slow (a slower voice).
// MOCKED: every /api answer. The other voice is a tone of a known length, and what the person says is a tone too.
// REAL: the call screen, its player, its recorder and the way it notices that an answer is over.
// Usage: node scripts/e2e/call-iphone.cjs <web export dir> [rules, e.g. refuse+cut]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [ROOT, ONLY] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/call-iphone.cjs <web export dir> [rules]'); process.exit(2); }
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
// The person: 3.5 seconds of talking, then 4 of quiet, again and again.
const MIC = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'call-')), 'mic.wav');
fs.writeFileSync(MIC, wav(60, (t) => (t % 7.5 < 3.5 ? 0.35 + 0.25 * Math.sin(t * 9) : 0.001), 48000));
const LINE_SEC = 2.4;
const VOICE = wav(LINE_SEC, () => 0.3).toString('base64');

/** The phone's rules, and a diary of what was really heard. */
function strict(rules) {
  const has = (x) => rules.includes(x);
  const log = (window.__log = { lines: [], refused: 0, cuts: 0, asleep: 0, mics: 0, heardWhileTalking: 0 });
  const tracks = new Set();
  const live = () => [...tracks].some((t) => t.readyState === 'live');
  const playing = new Set();
  const contexts = new Set();
  const outputs = new Set();
  let muted = false;
  let direct = false;
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...a) { if (to === this.context.destination) direct = true; return connect.call(this, to, ...a); };
  let armed = 0;
  // The browser's own answer is no use here: the test's questions to the page count as taps for it.
  let tapped = -1e9;
  let lastEnd = -1e9;
  window.addEventListener('click', (e) => { if (e.isTrusted) tapped = performance.now(); }, true);
  const inTap = () => performance.now() - tapped < 5000;
  let called = false;
  const real = { play: HTMLMediaElement.prototype.play, pause: HTMLMediaElement.prototype.pause, resume: AudioContext.prototype.resume, suspend: AudioContext.prototype.suspend, start: AudioBufferSourceNode.prototype.start };
  const line = (length) => { const x = { length, heard: 0, open: true }; log.lines.push(x); return x; };

  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    const s = await gum(c);
    log.mics++;
    for (const t of s.getTracks()) {
      tracks.add(t);
      const stop = t.stop.bind(t);
      t.stop = () => {
        const was = t.readyState === 'live';
        stop();
        if (!was || live()) return;
        armed = Date.now() + 8000;
        if (has('asleep')) for (const x of contexts) { log.asleep++; real.suspend.call(x); }
      };
    }
    return s;
  };

  HTMLMediaElement.prototype.play = function () {
    const el = this;
    if (el.srcObject || el.tagName !== 'AUDIO') { if (el.srcObject) outputs.add(el); if (muted) return Promise.reject(new DOMException('not allowed', 'NotAllowedError')); return real.play.call(el); }
    if (has('refuse') && !el.__ok && !inTap() && performance.now() - lastEnd > 1000 && !live()) {
      log.refused++;
      line(2.4).open = false;
      return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
    }
    el.__ok = true;
    if (!el.__line) {
      el.__line = line(2.4);
      const read = () => { el.__line.heard = Math.max(el.__line.heard, el.currentTime); };
      el.addEventListener('timeupdate', read);
      el.addEventListener('ended', () => { read(); el.__line.open = false; playing.delete(el); lastEnd = performance.now(); });
    }
    playing.add(el);
    return real.play.call(el);
  };
  const Ctx = window.AudioContext;
  window.AudioContext = class extends Ctx { constructor(...a) { super(...a); contexts.add(this); } };
  AudioContext.prototype.resume = function () {
    // Only a tap wakes a sound engine, or the microphone being connected.
    if (has('asleep') && !inTap() && !live()) return new Promise(() => {});
    return real.resume.call(this);
  };
  AudioBufferSourceNode.prototype.start = function (...a) {
    // A line that goes on after an interruption is the same line.
    const x = a[1] > 0 ? log.lines[log.lines.length - 1] : line(this.buffer.duration);
    const node = this;
    Object.assign(x, { node, engine: true, open: true, context: this.context, from: this.context.currentTime });
    this.addEventListener('ended', () => { if (x.node === node) x.open = false; });
    return real.start.apply(this, a);
  };

  setInterval(() => {
    const talking = [...playing].filter((e) => !e.paused && e.currentTime > 0.8);
    const engine = log.lines.find((x) => x.engine && x.open);
    if (engine) {
      // Heard only while something really puts it out.
      const now = engine.context.currentTime;
      if (direct || [...outputs].some((e) => !e.paused)) engine.heard = Math.min(engine.length, engine.heard + now - engine.from);
      engine.from = now;
    }
    if (has('mute') && !muted && log.lines.length === 2 && engine?.heard > 0.8) { muted = true; log.cuts++; for (const e of outputs) real.pause.call(e); }
    const mine = [...tracks].find((t) => t.readyState === 'live' && t.enabled);
    if (has('taken') && mine && !log.taken) { log.taken = true; setTimeout(() => { mine.stop(); mine.dispatchEvent(new Event('ended')); }, 2000); }
    if (has('cut') && Date.now() < armed && talking.length) { armed = 0; for (const e of talking) { log.cuts++; real.pause.call(e); } }
    if (has('call') && !called && log.lines.length === 3 && (talking.length || engine)) {
      called = true;
      setTimeout(() => { log.cuts++; for (const e of playing) real.pause.call(e); for (const c of contexts) real.suspend.call(c); for (const e of outputs) real.pause.call(e); }, 700);
    }
    // While he talks nothing may reach the page from the microphone.
    if ((talking.length || engine) && [...tracks].some((t) => t.readyState === 'live' && t.enabled)) log.heardWhileTalking++;
  }, 50);
  window.__mic = () => ({ live: live(), open: [...tracks].some((t) => t.readyState === 'live' && t.enabled) });
}

const USER = { profile: { name: 'Lina', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', native: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions: [], mastery: [], lang: 'en' };
let bad = 0;
const check = (name, ok, detail) => { if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)); };

async function call(browser, rules) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, permissions: ['microphone'], userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  let sent = 0;
  let replies = 0;
  let wraps = 0;
  await p.addInitScript((s) => { localStorage.setItem('lango:v1', JSON.stringify(s)); localStorage.setItem('lango:tourSeen', '1'); }, rules.includes('slow') ? { ...USER, profile: { ...USER.profile, slowVoice: true } } : USER);
  await p.addInitScript(strict, rules);
  await p.route(/\/api\//, async (r) => {
    const u = new URL(r.request().url()).pathname;
    const json = (o) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/speak')) return json({ audio: VOICE, mimeType: 'audio/wav', voice: 'mock' });
    if (u.endsWith('/transcribe')) { sent++; return json({ text: 'I have five years of experience and I led a small team on a hard project.', duration: 3.5 }); }
    if (u.endsWith('/agent')) {
      let body = {};
      try { body = JSON.parse(r.request().postData() || '{}'); } catch {}
      if (body.mode === 'scene') return json({ reply: 'Welcome. Tell me about yourself.' });
      if (body.mode === 'chat') { replies++; return json({ reply: `Thank you. And question ${replies}?`, correction: null, pronunciation: null, phrase: null }); }
      if (body.mode === 'wrap') { wraps++; return json({ handled: 'You answered every question.', confidence: [], summary: 'Clear answers.', wins: [], next: [], practice: [], scores: { grammar: 7, vocabulary: 7, fluency: 7, clarity: 7 }, overall: 7 }); }
    }
    return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"mock"}' });
  });
  // Opened by its address, so it waits for the tap.
  await p.goto(`http://localhost:${server.address().port}/call?scene=interview`);
  await p.getByText('Start the call').click();
  // From here nothing is pressed until three answers have been answered.
  const t0 = Date.now();
  const seen = new Set();
  while (Date.now() - t0 < 75000) {
    const x = await p.evaluate(() => document.body.innerText);
    for (const s of ['Listening. I answer when you stop talking.', 'Listening. Tap the microphone when you are done.', 'Microphone off. Tap it to talk.', 'Could not start the microphone']) if (x.includes(s)) seen.add(s);
    if (replies >= 3 && /Listening\. I answer/.test(x)) break;
    await p.waitForTimeout(150);
  }
  const during = await p.evaluate(() => ({ ...window.__log, lines: window.__log.lines.map((x) => ({ length: x.length, heard: x.heard })) }));
  await p.getByRole('button', { name: 'End call' }).last().click();
  await p.waitForFunction(() => /YOUR REHEARSAL REPORT/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(800);
  const report = await p.evaluate(() => /YOUR REHEARSAL REPORT/.test(document.body.innerText));
  const log = await p.evaluate(() => window.__log);
  const mic = await p.evaluate(() => window.__mic());
  await ctx.close();
  const name = rules.join('+') || 'plain';
  const lost = during.lines.filter((x) => x.heard < x.length - 0.3).map((x) => +x.heard.toFixed(2));
  console.log(`\n${name}: ${during.lines.length} lines, ${sent} answers sent, ${Math.round((Date.now() - t0) / 1000)} s, microphone connected ${log.mics}x, sound stopped ${log.cuts}x, refused ${log.refused}x`);
  check('every line is heard to its end', during.lines.length >= 4 && !lost.length, { lines: during.lines.length, 'seconds heard of the cut ones': lost, of: LINE_SEC });
  check('three answers end by themselves, with no tap', replies >= 3 && !seen.has('Microphone off. Tap it to talk.') && !seen.has('Listening. Tap the microphone when you are done.'), { sent, replies, seen: [...seen] });
  check('End call makes the report', report && wraps === 1, { report, wraps });
  check('the microphone hears nothing while the other voice talks', log.heardWhileTalking === 0, log.heardWhileTalking);
  check('the microphone is disconnected after the call', !mic.live, mic);
  check('no page errors', !errs.length, errs);
}

server.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${MIC}`, '--autoplay-policy=no-user-gesture-required'] });
  const sets = ONLY ? [ONLY.split('+').filter((x) => x !== 'plain')] : [[], ['refuse'], ['cut'], ['asleep'], ['call'], ['mute'], ['taken'], ['slow'], ['refuse', 'cut', 'asleep', 'call']];
  // Three at a time: more would slow each other's sound down.
  for (let i = 0; i < sets.length; i += 3) await Promise.all(sets.slice(i, i + 3).map((r) => call(browser, r).catch((e) => check(r.join('+') || 'plain', false, e.message))));
  await browser.close();
  server.close();
  console.log(bad ? `\n${bad} checks failed` : '\nall checks passed  (not a real iPhone, all AI answers mocked)');
  process.exit(bad ? 1 : 0);
});
