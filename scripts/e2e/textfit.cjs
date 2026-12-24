// Text fit check: on small phones, in every app language, no text may be cut off, leave its box, run off
// the screen or sit on top of other text. Folded sections are opened first, so what is inside them is
// checked too. No AI is involved (every /api call is answered by a fixed reply).
// Usage: node scripts/e2e/textfit.cjs <web export dir> [screenshot dir]
//   LANGS=en,de WIDTHS=320,390 PAGES=/home,/profile narrow the run.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT0, SHOTS] = process.argv.slice(2);
// Resolved, so C:/x, ./x and x/ all work (the file server compares against path.join results).
const ROOT = ROOT0 ? path.resolve(ROOT0) : '';
if (!ROOT || !fs.existsSync(path.join(ROOT, 'index.html'))) { console.error('usage: node scripts/e2e/textfit.cjs <web export dir> [screenshot dir]'); process.exit(2); }
const PORT = 9300 + Math.floor(Math.random() * 200);
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'application/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);

const DAY = 864e5;
const tx = 'We was playing football in the park. Yesterday I go to school by bus.';
const S1 = { id: 's1', createdAt: Date.now() - DAY, context: 'casual', source: 'voice', durationSec: 9, transcript: tx, segments: [{ start: 0, end: 9, text: tx }], words: [], wordCount: 14, target: 'en',
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [{ quote: 'a very good game', better: 'a great game', explanation: 'More precise.', time: 5 }], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved: 'We were playing football in the park.',
    grammar: [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Agreement', explanation: 'Plural.', time: 0 }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school', issue: 'Past tense', explanation: 'Finished.', time: 3 }] } };
const SKILL = encodeURIComponent('en:agreement:was>were');
const ALL = ['/intro', '/home', '/learn', '/practice', '/sessions', '/profile', '/session/s1', '/talk', '/weekly', '/daily', '/notifications', '/records', `/skill?id=${SKILL}`, `/progress?id=${SKILL}`, '/library', '/account', '/feedback', '/write', '/demo', '/mistakes/grammar'];
// The same screens for someone who has not recorded yet, and the first screens of someone brand new.
const EMPTY = ['/home', '/learn', '/sessions', '/profile', '/practice'];
const FRESH = ['/welcome'];
const list = (v, d) => (v ? v.split(',') : d);
const LANGS = list(process.env.LANGS, ['en', 'ar', 'fr', 'es', 'de']);
const WIDTHS = list(process.env.WIDTHS, ['320', '360', '390']).map(Number);
const PAGES = list(process.env.PAGES, ALL);
// The learner's own words may be shortened to one or two lines in a list; that is the design, not a fault.
const OWN_WORDS = /We was playing|We were playing|Yesterday I go|Yesterday I went|was → were|go → went/;

/** Runs in the page: every piece of text that does not fit. */
function audit(ownWords) {
  const own = new RegExp(ownWords);
  const vw = window.innerWidth;
  const icon = (t) => /^[\uE000-\uF8FF\s]+$/.test(t) || [...t].every((c) => c.codePointAt(0) >= 0xf0000 || /\s/.test(c));
  const shown = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  // The part of the page that scrolls: text further down is not "outside" it, and a header that stays in
  // place while the page moves under it is not "on top of" the page.
  const scroller = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const o = getComputedStyle(e).overflowY;
      if (o === 'auto' || o === 'scroll') return e;
    }
    return null;
  };
  const texts = [];
  for (const el of document.querySelectorAll('body *')) {
    const mine = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (!mine || icon(mine)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !shown(el)) continue;
    texts.push({ el, r, text: (el.textContent || '').trim().slice(0, 60), sc: scroller(el), inline: getComputedStyle(el).display === 'inline' });
  }
  const out = [];
  const add = (kind, t, extra) => out.push(`${kind}: "${t.text}"${extra ? ` (${extra})` : ''}`);
  for (const t of texts) {
    const { el, r } = t;
    const cs = getComputedStyle(el);
    if (el.closest('input, textarea')) continue;
    // Cut: the text is longer than the room it was given.
    const cutAcross = el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible';
    const cutDown = el.scrollHeight > el.clientHeight + 2 && cs.overflowY !== 'visible';
    if ((cutAcross || cutDown) && !own.test(t.text)) add('cut', t, cutAcross ? `${el.scrollWidth - el.clientWidth}px too wide` : 'lines hidden');
    // Off the screen sideways. The next card of a row that is swiped sideways waits off screen by design.
    const swiped = (() => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if ((o === 'auto' || o === 'scroll') && e.scrollWidth > e.clientWidth + 1) return true; } return false; })();
    if (!swiped && (r.right > vw + 1 || r.left < -1)) add('off screen', t, `${Math.round(r.left)} to ${Math.round(r.right)} of ${vw}`);
    // Outside its box: the nearest parent that draws a background, a border or clips.
    for (let b = el.parentElement; b && b !== document.body; b = b.parentElement) {
      const bs = getComputedStyle(b);
      if (b === t.sc) break;
      const drawn = (bs.backgroundColor !== 'rgba(0, 0, 0, 0)' && bs.backgroundColor !== 'transparent') || parseFloat(bs.borderTopWidth) > 0 || bs.backgroundImage !== 'none';
      if (!drawn) continue;
      const br = b.getBoundingClientRect();
      if (br.width < 2) break;
      const by = Math.max(br.left - r.left, r.right - br.right, br.top - r.top, r.bottom - br.bottom);
      if (by > 1.5 && bs.position !== 'fixed' && cs.position !== 'absolute') add('outside its box', t, `${Math.round(by)}px`);
      break;
    }
  }
  // On top of each other: two texts that are not part of one another and share real area.
  const free = texts.filter((t) => !t.el.closest('[role="tablist"]'));
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      const a = free[i], b = free[j];
      if (a.el.contains(b.el) || b.el.contains(a.el) || a.sc !== b.sc) continue;
      // Words inside one sentence (a highlighted word in a line of text) share their line boxes.
      if ((a.inline || b.inline) && a.el.parentElement === b.el.parentElement) continue;
      if (a.inline && a.el.parentElement === b.el) continue;
      if (b.inline && b.el.parentElement === a.el) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 3 && h > 3 && w * h > 0.15 * Math.min(a.r.width * a.r.height, b.r.width * b.r.height)) out.push(`overlap: "${a.text}" and "${b.text}"`);
    }
  }
  // A page with no text at all did not load: that is a failure, never a pass.
  if (!texts.length) out.push('nothing on the page: the app did not load');
  return [...new Set(out)];
}

(async () => {
  const b = await chromium.launch();
  let bad = 0, n = 0;
  for (const lang of LANGS) {
    for (const width of WIDTHS) {
     for (const who of process.env.PAGES ? ['used'] : ['used', 'empty', 'fresh']) {
      const ctx = await b.newContext({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: 'reduce' });
      const p = await ctx.newPage();
      await p.addInitScript(([s, l, w]) => {
        if (w === 'fresh') localStorage.setItem('lango:v1', JSON.stringify({ profile: null, sessions: [], mastery: [], lang: l }));
        else localStorage.setItem('lango:v1', JSON.stringify({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: l }, sessions: w === 'used' ? [s] : [], mastery: [], lang: l }));
        localStorage.setItem('lango:tourSeen', '1');
      }, [S1, lang, who]);
      await p.route(/\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"why":"x","kind":"grammar","lang":"en"}' }));
      for (const page of who === 'used' ? PAGES : who === 'empty' ? EMPTY : FRESH) {
        await p.goto(`http://localhost:${PORT}${page}`);
        await p.waitForTimeout(page === '/home' ? 2500 : 1200);
        // Open every folded section, so what is inside is checked as well.
        for (let round = 0; round < 3; round++) {
          const closed = await p.locator('[aria-expanded="false"]:visible').all();
          if (!closed.length) break;
          for (const c of closed) await c.click({ timeout: 2000 }).catch(() => {});
          await p.waitForTimeout(250);
        }
        const problems = await p.evaluate(audit, OWN_WORDS.source);
        n++;
        const name = who === 'used' ? page : `${page} (${who === 'empty' ? 'no sessions yet' : 'new visitor'})`;
        if (problems.length) { bad++; console.log(`  FAIL ${lang} ${width} ${name}`); for (const x of problems.slice(0, 12)) console.log('       ' + x); }
        if (SHOTS && (problems.length || width === 320)) {
          fs.mkdirSync(SHOTS, { recursive: true });
          // The page scrolls inside the app, so make the window as tall as the content for one whole picture.
          const tall = await p.evaluate(() => Math.max(700, ...[...document.querySelectorAll('div')].filter((d) => { const s = getComputedStyle(d); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 5 && d.getBoundingClientRect().width > 0; }).map((d) => d.scrollHeight + 160)));
          await p.setViewportSize({ width, height: Math.min(tall, 6000) });
          await p.waitForTimeout(200);
          await p.screenshot({ path: path.join(SHOTS, `${lang}-${width}${page.replace(/\W/g, '-')}${who === 'used' ? '' : '-' + who}.png`) });
          await p.setViewportSize({ width, height: 700 });
        }
      }
      await ctx.close();
     }
    }
  }
  console.log(`${n - bad} of ${n} screens have every text in place${bad ? `, ${bad} FAILED` : ''}`);
  await b.close(); srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('crashed:', e.message.split('\n')[0]); srv.close(); process.exit(1); });
