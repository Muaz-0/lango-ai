// A Santa call in a browser that, like an iPhone, refuses to play sound that no tap started
// (--autoplay-policy=user-gesture-required). REAL: Santa's voice, speech-to-text and the AI answer (live API).
// The fake microphone plays a short English answer. Counts the clips that really played vs. the ones refused.
//   node scripts/e2e/santa-audio.cjs <site URL, or "local:<web export dir>"> <speech.wav>
// Passes when Santa's lines are started and none is refused.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [SITE, VOICE] = process.argv.slice(2);
const LIVE = 'https://lango-ai-alpha.vercel.app';
let BASE = SITE, server;
if (SITE.startsWith('local:')) {
  const ROOT = path.resolve(SITE.slice(6)); const T = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf' };
  server = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(4555);
  BASE = 'http://localhost:4555';
}
const u = process.env.HTTPS_PROXY ? new URL(process.env.HTTPS_PROXY) : null;
(async () => {
  const b = await chromium.launch({ ...(u ? { proxy: { server: u.protocol + '//' + u.host, username: decodeURIComponent(u.username) || undefined, password: decodeURIComponent(u.password) || undefined, bypass: 'localhost' } } : null), args: ['--autoplay-policy=user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${VOICE}`] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    localStorage.setItem('lango:v1', JSON.stringify({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now(), aiConsent: Date.now(), target: 'en', native: 'en', ratingAsked: Date.now() }, sessions: [], mastery: [], lang: 'en' }));
    localStorage.setItem('lango:tourSeen', '1');
    window.__au = { ok: 0, refused: 0, played: [] };
    const play = HTMLMediaElement.prototype.play;
    // The iPhone rule (WebKit): an audio element may play only if a tap has started it at least once.
    const unlocked = new WeakSet();
    // "Inside a tap" = synchronously inside a pointer or click handler (WebKit's rule), cleared right after it.
    let inTap = false;
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchend', 'mousedown', 'mouseup']) window.addEventListener(ev, () => { inTap = true; setTimeout(() => { inTap = false; }, 0); }, true);
    HTMLMediaElement.prototype.play = function () {
      const el = this, src = String(el.currentSrc || el.src || '');
      (window.__au.log = window.__au.log || []).push([Math.round(performance.now() / 100) / 10, src.slice(0, 12), inTap, unlocked.has(el), el.tagName]);
      if (inTap) unlocked.add(el);
      if (!unlocked.has(el)) {
        if (src.startsWith('blob:')) { window.__au.refused++; window.__au.last = 'NotAllowedError'; }
        return Promise.reject(new DOMException('The request is not allowed by the user agent', 'NotAllowedError'));
      }
      const r = play.call(this);
      if (src.startsWith('blob:')) {
        r.then(() => { window.__au.ok++; const t0 = performance.now(); el.addEventListener('ended', () => window.__au.played.push(+(el.duration || 0).toFixed(2)), { once: true }); }, (e) => { window.__au.refused++; window.__au.last = e.name; });
      }
      return r;
    };
  });
  const speakCalls = []; const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  if (server) await p.route('**/api/**', async (r) => { const x = r.request().url().split('/api/')[1]; if (x.startsWith('speak')) speakCalls.push(JSON.parse(r.request().postData() || '{}').mood); const res = await r.fetch({ url: `${LIVE}/api/${x}`, timeout: 90000 }); return r.fulfill({ response: res }); });
  else p.on('request', (r) => { if (r.url().includes('/api/speak')) speakCalls.push(JSON.parse(r.postData() || '{}').mood); });
  await p.goto(BASE + '/santa');
  await p.getByText('Call Santa', { exact: true }).waitFor({ timeout: 30000 });
  await p.getByText('Call Santa', { exact: true }).click();
  const agree = p.getByText('I agree', { exact: true });
  if (await agree.waitFor({ timeout: 4000 }).then(() => true, () => false)) await agree.click();
  const t0 = Date.now(); const log = [];
  let lastLine = '';
  while (Date.now() - t0 < 75000) {
    await p.waitForTimeout(1000);
    const s = await p.evaluate(() => ({ au: window.__au, text: document.body.innerText }));
    const line = (s.text.match(/YOU SAID\n([^\n]+)/) || [])[1] || '';
    if (line && line !== lastLine) { log.push(`${((Date.now() - t0) / 1000).toFixed(0)} s heard: ${line}`); lastLine = line; }
    if (s.au.played.length >= 4 && line) break;
  }
  const s = await p.evaluate(() => window.__au);
  console.log(JSON.stringify({ site: SITE, clipsStarted: s.ok, clipsRefused: s.refused, playLog: s.log, refusal: s.last || null, clipsPlayedToEnd: s.played, moods: [...new Set(speakCalls)], speakRequests: speakCalls.length, heard: log, errors: errs.slice(0, 3) }, null, 1));
  await b.close(); if (server) server.close();
  const ok = s.ok >= 2 && s.refused === 0;
  console.log(ok ? 'PASS: Santa was heard' : 'FAIL: Santa was not heard');
  process.exit(ok ? 0 : 1);
})();
