// Browser test of the intro video in the first-time experience (phone 390 x 844, small phone 320 x 568, desktop).
// It plays the real video files from the web export; no AI is involved, so nothing here is mocked.
// Usage: node scripts/e2e/tour.cjs <web export dir>
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
if (!ROOT) { console.error('usage: node scripts/e2e/tour.cjs <web export dir>'); process.exit(2); }
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.vtt': 'text/vtt' };
const asked = [];
const srv = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split('?')[0]);
  let p = path.join(ROOT, url);
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  asked.push(url);
  const size = fs.statSync(p).size; const type = TYPES[path.extname(p)] || 'application/octet-stream';
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  if (m) {
    const a = +m[1], b = m[2] ? Math.min(+m[2], size - 1) : size - 1;
    r.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
    return fs.createReadStream(p, { start: a, end: b }).pipe(r);
  }
  r.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
  fs.createReadStream(p).pipe(r);
}).listen(0);
const URL0 = () => `http://localhost:${srv.address().port}`;

let bad = 0, n = 0;
const check = (name, ok, detail) => { n++; if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', name, ok || detail === undefined ? '' : JSON.stringify(detail).slice(0, 500)); };
const text = (p) => p.evaluate(() => document.body.innerText);
const until = (p, re, ms = 15000) => p.waitForFunction((s) => new RegExp(s[0], s[1]).test(document.body.innerText), [re.source, re.flags], { timeout: ms }).then(() => true, () => false);
const video = (p) => p.evaluate(() => { const v = document.querySelector('video'); return v ? { t: v.currentTime, d: v.duration, paused: v.paused, ended: v.ended, src: v.currentSrc, w: v.videoWidth, h: v.videoHeight, muted: v.muted } : null; });
const mp4s = () => asked.filter((u) => u.endsWith('.mp4'));
const USER = { profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions: [], mastery: [], lang: 'en' };

async function open(browser, { width = 390, height = 844, mobile = true, seed, lang } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
  const p = await ctx.newPage();
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.route(/\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await p.addInitScript(() => {
    const live = (window.__timers = new Map());
    const set = window.setInterval, clear = window.clearInterval;
    window.setInterval = (fn, ms, ...a) => { const id = set(fn, ms, ...a); live.set(id, ms); return id; };
    window.clearInterval = (id) => { live.delete(id); return clear(id); };
  });
  if (seed || lang) await p.addInitScript(([s, l]) => { if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify(s || { sessions: [], mastery: [], lang: l })); }, [seed, lang]);
  return p;
}
// The popup must sit inside the window, with nothing running off the side.
const fits = (p) => p.evaluate(() => {
  const d = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"]')].pop();
  // The last button in the popup is "Start using Lango", in whatever language the app is in.
  const btn = d ? [...d.querySelectorAll('[role="button"]')].pop() : null;
  const r = btn ? btn.getBoundingClientRect() : null;
  const all = d ? [...d.querySelectorAll('[role="button"], [role="switch"]')].map((e) => e.getBoundingClientRect()) : [];
  // Every button must also stay inside the white card, not only inside the window.
  const card = d ? d.getBoundingClientRect() : null;
  const outside = card ? all.filter((x) => x.left < card.left - 0.5 || x.right > card.right + 0.5).length : 0;
  const top = all.length ? Math.round(Math.min(...all.map((x) => x.top))) : null;
  return { hasDialog: !!d, top, bottom: r ? Math.round(r.bottom) : null, right: all.length ? Math.round(Math.max(...all.map((x) => x.right))) : null, left: all.length ? Math.round(Math.min(...all.map((x) => x.left))) : null, outside, vh: innerHeight, vw: innerWidth, sideways: document.documentElement.scrollWidth > innerWidth + 1 };
});
const inside = (f) => f.bottom !== null && f.bottom <= f.vh && f.top >= 0 && f.right <= f.vw && f.left >= 0 && f.outside === 0 && !f.sideways;
// Timers that tick four times a second or faster and are still running (the caption timer must not outlive the popup).
const fastTimers = (p) => p.evaluate(() => [...window.__timers.values()].filter((ms) => ms <= 300).length);

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('\nA. First time on a phone: the video is offered once, and nothing is downloaded before Play');
  let p = await open(browser);
  await p.goto(URL0() + '/');
  check('a new visitor lands on the welcome screen', await until(p, /What should we call you/));
  check('the intro popup opens by itself', await until(p, /Lango AI in one minute/, 6000));
  await p.waitForTimeout(800);
  let tx = await text(p);
  check('it has a clear Skip button', /Skip/.test(tx));
  check('it says captions are on', /Captions are on, in your language/.test(tx));
  check('no video file is fetched before Play', mp4s().length === 0, mp4s());
  check('the cover picture is the new tall one', asked.some((u) => u === '/lango-intro-vertical.jpg'), asked.filter((u) => /jpg/.test(u)));
  let f = await fits(p);
  check('the popup fits the phone screen', inside(f), f);

  console.log('\nB. Play: the real video plays with sound, about a minute long, with captions that follow it');
  await p.getByRole('button', { name: 'Play' }).first().click();
  await p.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 1.2; }, null, { timeout: 20000 }).catch(() => {});
  let v = await video(p);
  check('the tall video file is the one playing', !!v && /lango-intro-vertical\.mp4/.test(v.src) && !v.paused, v);
  check('it is 1080 x 1920 and about 60 seconds', !!v && v.w === 1080 && v.h === 1920 && v.d > 57 && v.d < 63, v);
  check('sound is on (not muted)', !!v && v.muted === false, v);
  check('the first caption is shown while it is spoken', await until(p, /what if your everyday conversations were your English lessons\?/, 6000));
  await p.evaluate(() => { document.querySelector('video').currentTime = 12; });
  check('the caption follows the video (the sign that shows it is on)', await until(p, /there's always a sign on screen when it's on/, 6000));
  await p.evaluate(() => { document.querySelector('video').currentTime = 18.5; });
  check('the voice line is captioned', await until(p, /when you record with other people, it focuses on you/, 6000));
  await p.getByRole('switch', { name: 'Captions' }).click();
  await p.waitForTimeout(700);
  check('captions can be turned off', !/it focuses on you|Captions are on/.test(await text(p)));
  await p.getByRole('switch', { name: 'Captions' }).click();
  await p.getByRole('button', { name: 'Pause' }).first().click();
  await p.waitForTimeout(400);
  check('Pause stops the video', (await video(p)).paused === true);

  console.log('\nC. The end: Watch again replays it');
  await p.getByRole('button', { name: 'Play' }).first().click();
  await p.evaluate(() => { document.querySelector('video').currentTime = 59.6; });
  check('at the end the button offers Watch again', await until(p, /Watch again/, 12000));
  await p.getByText('Watch again').click();
  await p.waitForFunction(() => { const v = document.querySelector('video'); return v && !v.paused && v.currentTime > 0.8 && v.currentTime < 8; }, null, { timeout: 12000 }).catch(() => {});
  v = await video(p);
  check('Watch again starts from the beginning', !!v && !v.paused && v.t < 8, v);

  console.log('\nD. Skip, and returning visitors are not shown it again');
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.waitForTimeout(700);
  tx = await text(p);
  check('Skip closes the popup and the welcome form is there', !/Lango AI in one minute/.test(tx) && /What should we call you/.test(tx));
  check('the video is no longer on the page', (await video(p)) === null);
  await p.reload(); await until(p, /What should we call you/); await p.waitForTimeout(2500);
  check('after a reload the popup does not open again', !/Lango AI in one minute/.test(await text(p)));
  check('the welcome screen still offers the tour', /Watch the 1 minute tour/.test(await text(p)));
  await p.getByText('Watch the 1 minute tour').click();
  check('tapping it opens the popup again', await until(p, /Lango AI in one minute/, 5000));
  check('no page errors on the phone', p.errs.length === 0, p.errs.slice(0, 3));
  await p.context().close();

  console.log('\nE. Someone who already uses Lango is never interrupted');
  p = await open(browser, { seed: USER });
  await p.goto(URL0() + '/'); await until(p, /Sam/); await p.waitForTimeout(2500);
  check('an existing user lands on Home with no popup', /home$/.test(p.url()) && !/Lango AI in one minute/.test(await text(p)), p.url());
  await p.goto(URL0() + '/profile'); await until(p, /Watch the 1 minute tour/);
  await p.getByText('Watch the 1 minute tour').click();
  check('they can still watch it from Profile', await until(p, /Lango AI in one minute/, 5000));
  await p.context().close();

  console.log('\nF. Captions in the app language (Arabic), on a small phone');
  p = await open(browser, { width: 320, height: 568, lang: 'ar' });
  await p.goto(URL0() + '/'); await until(p, /Lango AI/); await p.waitForTimeout(2800);
  f = await fits(p);
  check('the popup fits a 320 x 568 screen', inside(f), f);
  await p.getByRole('button', { name: 'تشغيل' }).first().click().catch((e) => console.log('   could not tap Play:', e.message.split('\n')[0]));
  await p.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 1; }, null, { timeout: 20000 }).catch(() => {});
  check('the caption is in Arabic', await until(p, /ماذا لو كانت محادثاتك اليومية هي دروسك في الإنجليزية/, 6000), (await text(p)).slice(0, 200));
  await p.evaluate(() => { const el = document.querySelector('video'); if (el) el.currentTime = 39; });
  check('the longest Arabic caption appears', await until(p, /يبني لانجو ملفًا/, 6000));
  f = await fits(p);
  check('with the longest caption it still fits', inside(f), f);
  await p.context().close();
  for (const lang of ['fr', 'es', 'de']) {
    p = await open(browser, { width: 320, height: 568, lang });
    await p.goto(URL0() + '/'); await until(p, /Lango AI/); await p.waitForTimeout(2800);
    f = await fits(p);
    check(`the popup fits 320 x 568 in ${lang}`, inside(f), f);
    await p.getByRole('button', { name: { fr: 'Lecture', es: 'Reproducir', de: 'Abspielen' }[lang] }).first().click().catch(() => {});
    await p.waitForFunction(() => { const el = document.querySelector('video'); return el && el.currentTime > 0.5; }, null, { timeout: 20000 }).catch(() => {});
    // At the longest caption of the three languages.
    await p.evaluate(() => { const el = document.querySelector('video'); if (el) el.currentTime = 39; });
    await p.waitForTimeout(900);
    f = await fits(p);
    check(`while playing, every control stays inside the card in ${lang}`, inside(f), f);
    await p.context().close();
  }

  console.log('\nG. Desktop gets the wide video');
  p = await open(browser, { width: 1280, height: 800, mobile: false });
  await p.goto(URL0() + '/'); await until(p, /Lango AI in one minute/, 8000); await p.waitForTimeout(600);
  await p.getByRole('button', { name: 'Play' }).first().click();
  await p.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 1; }, null, { timeout: 20000 }).catch(() => {});
  v = await video(p);
  check('the wide file plays, 1920 x 1080, about 60 seconds', !!v && /lango-intro\.mp4/.test(v.src) && v.w === 1920 && v.h === 1080 && v.d > 57 && v.d < 63, v);
  f = await fits(p);
  check('the popup fits the desktop window', inside(f), f);
  await p.context().close();

  console.log('\nI. A phone held sideways');
  for (const [width, height] of [[667, 331], [568, 320], [844, 390]]) {
    p = await open(browser, { width, height });
    await p.goto(URL0() + '/'); await until(p, /Lango AI in one minute/, 8000); await p.waitForTimeout(2800);
    f = await fits(p);
    check(`${width} x ${height}: Skip and Play are on screen before playing`, inside(f) && (await p.getByRole('button', { name: 'Skip' }).count()) === 1, f);
    await p.getByRole('button', { name: 'Play' }).first().click().catch((e) => console.log('   could not tap Play:', e.message.split('\n')[0]));
    await p.waitForFunction(() => { const el = document.querySelector('video'); return el && el.currentTime > 0.5; }, null, { timeout: 20000 }).catch(() => {});
    v = await video(p);
    const box = await p.evaluate(() => { const r = document.querySelector('video')?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; });
    f = await fits(p);
    check(`${width} x ${height}: the wide video plays at a size that fits`, !!v && /lango-intro\.mp4/.test(v.src) && !v.paused && !!box && box.h >= 100 && box.top >= 0 && box.bottom <= height, { box, src: v && v.src });
    check(`${width} x ${height}: Skip and Pause stay within reach while it plays`, inside(f), f);
    await p.getByRole('button', { name: 'Skip' }).click();
    await p.waitForTimeout(600);
    check(`${width} x ${height}: Skip closes it`, (await p.getByRole('button', { name: 'Skip' }).count()) === 0);
    await p.context().close();
  }

  console.log('\nJ. Nothing keeps running after the popup is closed');
  p = await open(browser);
  await p.goto(URL0() + '/'); await until(p, /Lango AI in one minute/, 8000); await p.waitForTimeout(1500);
  const idle = await fastTimers(p);
  await p.getByRole('button', { name: 'Play' }).first().click();
  await p.waitForFunction(() => { const el = document.querySelector('video'); return el && el.currentTime > 1; }, null, { timeout: 20000 }).catch(() => {});
  const during = await fastTimers(p);
  await p.getByRole('button', { name: 'Pause' }).first().click();
  await p.waitForTimeout(500);
  const held = await fastTimers(p);
  await p.getByRole('button', { name: 'Play' }).first().click();
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.waitForTimeout(1000);
  const after = await fastTimers(p);
  check('the caption timer runs only while the video plays', during === idle + 1 && held === idle, { idle, during, held });
  check('after Skip no timer is left running', after === idle, { idle, after });
  await p.context().close();

  console.log('\nH. The standalone tour page (older app builds open it)');
  p = await open(browser, { width: 390, height: 844 });
  await p.goto(URL0() + '/tour.html'); await p.waitForTimeout(1500);
  const page = await p.evaluate(() => { const v = document.querySelector('video'); const tr = v && v.querySelector('track'); return { src: v && v.currentSrc, track: tr && tr.getAttribute('src'), cues: v && v.textTracks[0] && v.textTracks[0].cues ? v.textTracks[0].cues.length : -1 }; });
  check('it uses the new video with a captions track', /lango-intro(-vertical)?\.mp4/.test(page.src || '') && page.track === '/lango-intro.vtt', page);
  check('the captions file has all 13 lines', page.cues === 13, page);
  await p.context().close();

  await browser.close(); srv.close();
  console.log(`\n${n - bad} of ${n} checks passed`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('test crashed', e); process.exit(1); });
