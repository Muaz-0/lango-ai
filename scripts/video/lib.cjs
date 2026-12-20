// Shared helpers: serves the built app, replays REAL AI answers saved from the live site.
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const S = __dirname; const ROOT = path.join(S, 'app');
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
function serve(port) {
  return http.createServer((q, r) => {
    let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
    r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
    r.end(fs.readFileSync(p));
  }).listen(port);
}
const T = JSON.parse(fs.readFileSync(path.join(S, 'data', 'transcripts.json'), 'utf8'));
const data = (n) => JSON.parse(fs.readFileSync(path.join(S, 'data', n + '.json'), 'utf8'));
const words = (t, dur) => { const w = t.split(' '); const step = dur / w.length; return w.map((x, i) => ({ w: x, s: +(i * step).toFixed(2), e: +(i * step + step * 0.85).toFixed(2) })); };
const state = { which: 'today', delay: 0, log: [], last: {} };
const reply = (r, obj, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
// A practice or translation request is answered by the live site once, then replayed from disk.
async function live(u, body) {
  const key = crypto.createHash('sha1').update(u + JSON.stringify(body)).digest('hex').slice(0, 12);
  const f = path.join(S, 'data', `live-${u}-${body.mode || ''}-${key}.json`);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const res = await fetch('https://lango-ai-alpha.vercel.app/api/' + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = { status: res.status, body: await res.json().catch(() => ({})) };
  if (res.ok) fs.writeFileSync(f, JSON.stringify(j, null, 1));
  console.log('   live call', u, body.mode || '', res.status);
  return j;
}
async function handle(r) {
  const u = new URL(r.request().url()).pathname.replace('/api/', '');
  let body = {};
  try { body = r.request().postDataJSON() || {}; } catch { /* multipart */ }
  state.log.push(u + (body.mode ? ':' + body.mode : ''));
  if (u === 'health') return reply(r, { ok: true, transcription: true, analysis: { provider: 'nebius', model: 'openai/gpt-oss-120b' }, textCoach: true });
  if (u === 'transcribe') { const t = T[state.which]; const dur = Math.round(t.split(' ').length / 2.4); return reply(r, { text: t, segments: [{ start: 0, end: dur, text: t }], words: words(t, dur), detected: 'en', duration: dur }); }
  if (u === 'analyze') { if (state.delay) await new Promise((x) => setTimeout(x, state.delay)); return reply(r, data('analyze-' + state.which)); }
  if (u === 'practice' || (u === 'agent' && body.mode === 'translate')) { const j = await live(u, body); state.last[u + ':' + (body.mode || '')] = j.body; return reply(r, j.body, j.status); }
  if (u === 'speak') return body.check ? reply(r, { ok: true }) : reply(r, { error: 'off' }, 502);
  return reply(r, { ok: true });
}
async function open({ dsf = 3, width = 390, height = 844 } = {}) {
  const port = 9477;
  const srv = serve(port);
  const ctx = await chromium.launchPersistentContext(path.join(S, 'profile'), {
    viewport: { width, height }, isMobile: true, hasTouch: true, permissions: ['microphone'], deviceScaleFactor: dsf, timezoneId: 'Asia/Dubai', locale: 'en-US',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(S, 'mic.wav')}`],
  });
  const p = ctx.pages()[0] || await ctx.newPage();
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.route(/\/api\//, handle);
  const base = `http://localhost:${port}`;
  // The same address every run, so the browser profile (stored account, recordings) carries over.
  return { p, ctx, srv, base };
}
const until = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s[0], s[1]).test(document.body.innerText), [re.source, re.flags], { timeout: ms }).then(() => true, () => false);
const text = (p) => p.evaluate(() => document.body.innerText);
// The whole page of a screen in one picture: the window is made as tall as the scrolling content.
async function tall(p, name, marks = []) {
  const extra = await p.evaluate(() => { let best = 0; for (const e of document.querySelectorAll('div')) { const d = e.scrollHeight - e.clientHeight; if (d > best && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) best = d; } return best; });
  const h = 844 + extra;
  await p.setViewportSize({ width: 390, height: h });
  await p.waitForTimeout(700);
  await p.screenshot({ path: path.join(S, 'shots', name + '.png') });
  const pos = await p.evaluate((marks) => { const out = {}; for (const m of marks) { const el = [...document.querySelectorAll('div,span')].filter((e) => e.children.length === 0 && e.textContent.trim() === m)[0]; if (el) { const r = el.getBoundingClientRect(); out[m] = { y: Math.round(r.top), x: Math.round(r.left), h: Math.round(r.height) }; } } return out; }, marks);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  const info = { name, height: h, pos };
  fs.writeFileSync(path.join(S, 'shots', name + '.json'), JSON.stringify(info, null, 1));
  console.log('  tall', name, h, JSON.stringify(pos));
  return info;
}
module.exports = { tall, open, until, text, state, S, T, fs, path };
