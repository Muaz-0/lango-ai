// Browser test of the Live Coach in a meeting: the small window that stays on top of a call on a laptop.
// MOCKED: every /api/ call gets a fixed answer, and the microphone is Chromium's fake one. Nothing here
// shows that a real meeting is heard well; it shows when the window opens, what it says and how it closes.
//
//   node scripts/e2e/meeting.cjs <web export dir> [folder for screenshots]
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/meeting.cjs <web export dir> [screenshots dir]'); process.exit(2); }
const PORT = 9300 + Math.floor(Math.random() * 400);
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);
const HOME = `http://localhost:${PORT}/home`;
let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 400)); };
const until = (p, re, ms = 8000) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: ms }).then(() => true, () => false);
const seed = (lang) => ({ profile: { name: 'Sam', goal: 'professional', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: lang }, sessions: [], mastery: [], lang });
/** The small window's page, or null. */
const small = (ctx) => ctx.pages().find((x) => x.url() === 'about:blank' && !x.isClosed()) || null;
// Headless Chromium opens the small window as large as the page, so it is first given its real size.
// `tall`: how far the button's bottom is past the window's bottom; `top`: where the first line starts.
const float = async (p) => {
  const s = small(p.context()); if (s) await s.setViewportSize({ width: 340, height: 132 }).catch(() => {});
  return p.evaluate(() => { const w = window.documentPictureInPicture && window.documentPictureInPicture.window; if (!w) return null; const b = w.document.querySelector('button').getBoundingClientRect(); const first = w.document.body.firstElementChild.getBoundingClientRect(); return { text: w.document.body.innerText, dir: w.document.documentElement.dir, lang: w.document.documentElement.lang, w: w.innerWidth, h: w.innerHeight, over: w.document.body.scrollWidth - w.innerWidth, tall: Math.round(b.bottom - w.innerHeight), top: Math.round(first.top) }; });
};

(async () => {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const open = async (lang, withWindow, ready = 'next meeting') => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'], locale: 'en-US', deviceScaleFactor: SHOTS ? 2 : 1 });
    await ctx.addInitScript(([s, keep]) => {
      localStorage.setItem('lango:tourSeen', '1');
      if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', s);
      if (!keep) { try { delete window.documentPictureInPicture; Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true }); delete window.documentPictureInPicture; } catch {} }
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.__mics = 0;
      navigator.mediaDevices.getUserMedia = (c) => { window.__mics++; return real(c); };
    }, [JSON.stringify(seed(lang)), withWindow]);
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    p.api = []; await p.route(/\/api\//, (r) => { p.api.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"text":"","duration":2}' }); });
    await p.goto(HOME);
    await until(p, new RegExp(ready));
    return { ctx, p };
  };

  console.log('A. A browser that cannot keep a window on top: the card is the old one');
  {
    const { ctx, p } = await open('en', false);
    const t = await p.evaluate(() => document.body.innerText);
    check('it offers the coach the old way', t.includes('Turn on Lango in your next meeting') && t.includes('Keep this page open while it listens.'), t.slice(0, 300));
    check('it does not promise a window on top', !t.includes('on top of your call'));
    await ctx.close();
  }

  console.log('B. A laptop browser that can: the coach goes into the meeting');
  {
    const { ctx, p } = await open('en', true);
    const has = await p.evaluate(() => 'documentPictureInPicture' in window);
    check('this Chromium has the on-top window', has);
    let t = await p.evaluate(() => document.body.innerText);
    check('the card offers the coach for a meeting', t.includes('Take Lango into your next meeting') && t.includes('It can stay on top of your call while you talk.') && t.includes('Leave this tab open behind your meeting.'), t.slice(0, 300));
    await p.waitForTimeout(1500);
    check('before the tap: no microphone, no AI call, no small window', (await p.evaluate(() => window.__mics)) === 0 && p.api.length === 0 && !(await float(p)), { api: p.api });
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'card-off.png'), clip: { x: 0, y: 0, width: 1280, height: 420 } }); }
    await p.getByRole('button', { name: 'Take Lango into your next meeting' }).click();
    check('the tap turns the coach on', await until(p, /Live Coach is listening/));
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 5000 }).catch(() => {});
    let f = await float(p);
    check('the small window opens with the same tap', !!f, f);
    check('it says the coach is listening, with the way to turn it off', !!f && f.text.includes('Live Coach is listening') && f.text.includes('Turn off Live Coach') && f.text.includes('Wear headphones'), f);
    check('nothing is cut off in it', !!f && f.w === 340 && f.over <= 0 && f.tall <= 0 && f.top >= 0, f);
    t = await p.evaluate(() => document.body.innerText);
    check('the card says where it is', t.includes('It is on top of your meeting. Leave this tab open behind it.') && !t.includes('Keep it on top of my meeting'));
    if (SHOTS) { await p.screenshot({ path: path.join(SHOTS, 'card-on.png'), clip: { x: 0, y: 0, width: 1280, height: 520 } }); const s = small(ctx); if (s) await s.screenshot({ path: path.join(SHOTS, 'window-en.png') }).catch(() => {}); }

    // The person closes the small window: the coach stays on and says so in Lango.
    await p.evaluate(() => window.documentPictureInPicture.window.close());
    check('closing the small window leaves the coach on, and the card offers it again', await until(p, /Keep it on top of my meeting/) && (await p.evaluate(() => document.body.innerText)).includes('Live Coach is listening'));
    await p.getByRole('button', { name: 'Keep it on top of my meeting' }).click();
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 5000 }).catch(() => {});
    check('a tap brings it back', !!(await float(p)));

    // Turning it off from the small window.
    await p.evaluate(() => { const w = window.documentPictureInPicture.window; w.document.querySelector('button').click(); });
    check('"Turn off" in the small window turns the coach off', await until(p, /Take Lango into your next meeting/));
    await p.waitForTimeout(300);
    check('and the small window closes', !(await float(p)));
    check('no page error', p.errs.length === 0, p.errs);
    await ctx.close();
  }

  console.log('C. The other languages: the small window fits, and Arabic reads right to left');
  for (const [lang, part] of [['ar', 'اجتماعك القادم'], ['fr', 'prochaine réunion'], ['es', 'próxima reunión'], ['de', 'nächstes Meeting']]) {
    const { ctx, p } = await open(lang, true, part);
    await p.getByRole('button').filter({ hasText: part }).first().click();
    await p.waitForFunction(() => !!window.documentPictureInPicture.window, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(600);
    const f = await float(p);
    check(`${lang}: it opens, in its language and direction, nothing cut off`, !!f && f.lang === lang && f.dir === (lang === 'ar' ? 'rtl' : 'ltr') && f.w === 340 && f.over <= 0 && f.tall <= 0 && f.top >= 0, f);
    if (SHOTS && lang === 'ar') { const s = small(ctx); if (s) await s.screenshot({ path: path.join(SHOTS, 'window-ar.png') }).catch(() => {}); }
    await ctx.close();
  }

  await browser.close(); server.close();
  console.log(bad ? `\n${bad} of ${n} checks FAILED` : `\nAll ${n} checks passed (mocked AI, fake microphone)`);
  process.exit(bad ? 1 : 0);
})();
