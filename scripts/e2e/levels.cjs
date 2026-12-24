// MOCKED browser test of the level on the Practice page: the medal at the top, the levels it opens, the points
// shown after a right answer and the screen for a new level. The server is mocked (no real AI), and the saved
// profile is given 140 points by hand so that one right answer reaches Silver.
// Usage: node scripts/e2e/levels.cjs <web export dir> [screenshot dir]
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const [ROOT, OUT] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/levels.cjs <web export dir> [screenshot dir]'); process.exit(2); }
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const PORT = 9400 + Math.floor(Math.random() * 200);
http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'application/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(fs.readFileSync(p)); }).listen(PORT);
const DAY = 864e5;
const words = (t) => t.split(' ').map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.35 }));
const session = (id, ago, transcript, grammar, improved) => ({ id, createdAt: Date.now() - ago, context: 'casual', source: 'voice', durationSec: 9, transcript, segments: [{ start: 0, end: 9, text: transcript }], words: words(transcript), wordCount: 14, target: 'en', analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved, alternatives: [], grammar } });
const S1 = session('s1', 3 * DAY, 'We was playing football in the park. Yesterday I go to school by bus.', [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Subject-verb agreement', explanation: 'x', time: 0 }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school', issue: 'Past tense', explanation: 'x', time: 3 }], 'We were playing football in the park.');
const S2 = session('s2', DAY, 'They was working late at the office. My friends was waiting outside for me.', [{ quote: 'They was working late', fix: 'They were working late', issue: 'Subject-verb agreement', explanation: 'x', time: 0 }, { quote: 'My friends was waiting', fix: 'My friends were waiting', issue: 'Subject-verb agreement', explanation: 'x', time: 3 }], 'They were working late.');
const user = (lang) => ({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * DAY, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: lang }, sessions: [S2, S1], mastery: [], lang });
const reply = (r, o) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
function handle(r) { let b = {}; try { b = r.request().postDataJSON() || {}; } catch {} 
  if (b.mode === 'challenge') return reply(r, { prompt: 'Say what you were doing yesterday.', answer: 'We were playing football yesterday.', topic: 'Friends' });
  if (b.mode === 'evaluate') return reply(r, { ok: true, meaning: 'yes', target: true, repeated: false, natural: true, part: '', better: '', feedback: 'Correct.', hint: '' });
  if (b.mode === 'explain') return reply(r, { why: 'We is plural.', kind: 'grammar', lang: 'en' });
  return reply(r, { ok: true }); }
let bad = 0; const check = (n, ok, d) => { if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', n, ok ? '' : JSON.stringify(d || '').slice(0, 400)); };
const text = (p) => p.evaluate(() => document.body.innerText);
(async () => {
  const b = await chromium.launch();
  for (const [lang, width] of [['en', 390], ['en', 320], ['ar', 360], ['de', 320], ['es', 320], ['fr', 320]]) {
    const ctx = await b.newContext({ viewport: { width, height: width === 320 ? 568 : 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); const calls = [];
    await p.addInitScript((s) => { if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify(s)); localStorage.setItem('lango:tourSeen', '1'); }, user(lang));
    await p.route(/\/api\//, (r) => { calls.push(r.request().url()); return handle(r); });
    await p.goto(`http://localhost:${PORT}/learn`); await p.waitForTimeout(2500);
    if (lang === 'en' && width === 390) {
      // Give the saved profile 140 points (7 different right sentences on each of its 2 targets), then load again.
      await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('lango:v1')); for (const s of d.learning.skills) s.rightPrompts = Array.from({ length: 7 }, (_, i) => 'sentence ' + i); localStorage.setItem('lango:v1', JSON.stringify(d)); });
      await p.goto(`http://localhost:${PORT}/learn`); await p.waitForTimeout(2500);
    }
    let t = await text(p);
    const side = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`${lang} ${width}: no sideways scroll, no server call, no page error`, side <= 1 && calls.length === 0 && errs.length === 0, [side, calls, errs]);
    if (OUT) await p.screenshot({ path: `${OUT}/${lang}-${width}-1-page.png` });
    await p.getByRole('button', { name: /See your levels|Stufen|مستوياتك|niveles|niveaux/ }).click(); await p.waitForTimeout(900);
    t = await text(p);
    check(`${lang} ${width}: the medal opens the levels`, /How you earn points|So sammelst du Punkte|كيف تكسب النقاط|ganas puntos|gagner des points/.test(t) && /2500/.test(t), t.slice(0, 300));
    const cut = await p.evaluate(() => [...document.querySelectorAll('[role="dialog"] *')].filter((e) => e.children.length === 0 && e.textContent.trim() && (e.getBoundingClientRect().right > window.innerWidth + 1 || e.getBoundingClientRect().left < -1)).map((e) => e.textContent));
    check(`${lang} ${width}: nothing in the sheet leaves the screen`, cut.length === 0, cut);
    if (OUT) await p.screenshot({ path: `${OUT}/${lang}-${width}-2-levels.png` });
    await p.getByText(/^(Got it|Verstanden|فهمت|Entendido|Compris)$/).last().click(); await p.waitForTimeout(600);
    if (lang === 'en' && width === 390) {
      check('140 points shows Bronze with 10 to Silver', /10 points to Silver/.test(await text(p)));
      await p.getByText('was → were').last().click();
      await p.getByText('Give me a sentence', { exact: true }).click({ timeout: 15000 });
      await p.getByText('Type', { exact: true }).click();
      await p.getByLabel('Type your sentence').fill('We were playing football yesterday');
      await p.getByText('Check my answer', { exact: true }).click(); await p.waitForTimeout(3500);
      await p.evaluate(() => { window.__mark = 1; }); await p.goBack(); await p.waitForTimeout(1500);
      t = await text(p);
      check('reaching 150 points shows the level-up screen once', /You moved up/.test(t) && /Silver/.test(t) && /Next: Gold at 500 points/.test(t), t.slice(0, 400));
      if (OUT) await p.screenshot({ path: `${OUT}/en-390-4-level-up.png` });
      await p.getByText('Keep going', { exact: true }).last().click(); await p.evaluate(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop > 0) e.scrollTop = 0; }); await p.waitForTimeout(500);
      t = await text(p);
      check('back on Practice: +10 points, 150, and the next goal is Gold', /\+10 points/.test(t) && /350 points to Gold/.test(t) && !/You moved up/.test(t), t.slice(0, 300));
      if (OUT) await p.screenshot({ path: `${OUT}/en-390-3-earned.png` });
      check('no page errors in the whole flow', errs.length === 0, errs);
    }
    await ctx.close();
  }
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
})();
