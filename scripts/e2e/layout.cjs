// Layout check on small phones: the bar (Home, Practice, Record in the exact middle, Records, Profile) and the screens at 320, 360 and 390 px wide,
// in all five app languages (Arabic is right to left). Fails on sideways scrolling, clipped tab labels
// or tabs that are too small to tap. No AI is involved.
// Usage: node scripts/e2e/layout.cjs <web export dir> [screenshot dir]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [ROOT, SHOTS] = process.argv.slice(2);
if (!ROOT) { console.error('usage: node scripts/e2e/layout.cjs <web export dir> [screenshot dir]'); process.exit(2); }
const PORT = 9700 + Math.floor(Math.random() * 200);
const srv = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'application/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
  r.end(fs.readFileSync(p));
}).listen(PORT);

const DAY = 864e5;
const tx = 'We was playing football in the park. Yesterday I go to school by bus.';
const S1 = { id: 's1', createdAt: Date.now() - DAY, context: 'casual', source: 'voice', durationSec: 9, transcript: tx, segments: [{ start: 0, end: 9, text: tx }], words: [], wordCount: 14, target: 'en',
  analysis: { engine: 'ai', overall: 6, level: 'B1', scores: { grammar: 5, vocabulary: 6, fluency: 7, clarity: 7 }, summary: 'Clear.', fillers: [], vocabulary: [], pronunciation: [], strengths: ['Clear'], nextStep: 'Agreement', improved: 'We were playing football in the park.', alternatives: [],
    grammar: [{ quote: 'We was playing football', fix: 'We were playing football', issue: 'Agreement', explanation: 'Plural.', time: 0 }, { quote: 'Yesterday I go to school', fix: 'Yesterday I went to school', issue: 'Past tense', explanation: 'Finished.', time: 3 }] } };
const PAGES = ['/intro', '/live-coach', '/home', '/learn', '/practice', '/records', '/skill?id=' + encodeURIComponent('en:agreement:was>were'), '/progress?id=' + encodeURIComponent('en:agreement:was>were'), '/profile', '/sessions', '/session/s1', '/master/s1', '/today', '/weekly', '/daily', '/notifications', '/meeting', '/present', '/mistakes', '/performance', '/scenario', '/scenario?id=sc1', '/talk?scene=custom&sid=sc2', '/call?scene=custom&sid=sc2', '/call?scene=interview', '/car'];
// Two scenarios the learner described (Create your own scenario), one with long Arabic text.
const SCENARIOS = [
  { id: 'sc1', at: Date.now() - 1000, voice: 'leo', kind: 'meeting', title: 'Selling my car to John', name: 'John', role: 'a buyer who wants a lower price', traits: 'Bargains hard, always in a hurry, friendly but stubborn.', topic: 'Selling my 2019 car', wants: 'A big discount', goal: 'Sell for 9,000 without losing him', notes: 'He already saw the car last week.', look: { age: 'older', hair: 'bald', beard: 'full', glasses: true, outfit: 'suit', mood: 'serious' } },
  { id: 'sc2', at: Date.now() - 2000, voice: 'sara', kind: 'interview', title: 'مقابلة عمل طويلة العنوان مع مديرة التوظيف في الشركة', name: 'الأستاذة سارة عبد الرحمن', role: 'مديرة التوظيف في شركة برمجيات كبيرة', traits: 'هادئة ودقيقة وتسأل أسئلة متابعة كثيرة', topic: 'وظيفة مهندس برمجيات', wants: '', goal: 'أن أشرح خبرتي بثقة', notes: '' },
];

(async () => {
  const b = await chromium.launch();
  let bad = 0, n = 0;
  for (const lang of ['en', 'ar', 'fr', 'es', 'de']) {
    for (const width of [320, 360, 390]) {
      const ctx = await b.newContext({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
      const p = await ctx.newPage();
      const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.addInitScript(([s, l, sc]) => { localStorage.setItem('lango:v1', JSON.stringify({ profile: { name: 'Sam', goal: 'casual', createdAt: Date.now() - 9 * 864e5, aiConsent: Date.now(), legal: { version: '2026-12-22', at: Date.now() }, voice: false, target: 'en', ratingAsked: Date.now(), voicePromptOff: 1, guideSeen: true, native: l, scenarios: sc }, sessions: [s], mastery: [], lang: l })); localStorage.setItem('lango:tourSeen', '1'); }, [S1, lang, SCENARIOS]);
      await p.route(/\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"why":"x","kind":"grammar","lang":"en"}' }));
      for (const page of PAGES) {
        const problems0 = [];
        await p.goto(`http://localhost:${PORT}${page}`);
        await p.waitForTimeout(page === '/home' ? 2500 : 1100);
        // The practice card is checked flipped: its back holds the mic, the explanation and the tries.
        if (page.startsWith('/skill') || page.startsWith('/master')) { await p.getByText(/^(Flip the card|اقلب البطاقة|Retourner la carte|Girar la tarjeta|Karte umdrehen)$/).first().click({ timeout: 5000 }).catch(() => problems0.push('the card could not be flipped')); await p.waitForTimeout(700); }
        const r = await p.evaluate(() => {
          const bar = document.querySelector('[role="tablist"]');
          const bb = bar ? bar.getBoundingClientRect() : null;
          const out = { sideways: document.documentElement.scrollWidth - window.innerWidth, tabs: [], barCx: bb ? Math.round((bb.left + bb.width / 2) * 10) / 10 : 0 };
          for (const el of document.querySelectorAll('[role="tab"]')) {
            const box = el.getBoundingClientRect();
            const label = [...el.querySelectorAll('*')].filter((x) => x.children.length === 0 && x.textContent.trim() && !/^[\uE000-\uF8FF\s]+$/.test(x.textContent)).pop();
            const lb = label ? label.getBoundingClientRect() : null;
            out.tabs.push({ text: label ? label.textContent : '', cx: Math.round((box.left + box.width / 2) * 10) / 10, w: Math.round(box.width), h: Math.round(box.height), clipped: label ? label.scrollWidth > label.clientWidth + 1 : false, outside: lb ? lb.left < box.left - 1 || lb.right > box.right + 1 : false, off: box.left < -1 || box.right > window.innerWidth + 1 });
          }
          return out;
        });
        n++;
        const tabbed = ['/home', '/learn', '/practice', '/profile', '/performance'].includes(page);
        const problems = [...problems0];
        if (r.sideways > 1) problems.push(`scrolls sideways by ${r.sideways}px`);
        if (tabbed) {
          // Home, Practice, Record (the raised button in the middle), Progress and Profile. Talk is opened from Practice.
          if (r.tabs.length !== 5) problems.push(`${r.tabs.length} tabs`);
          // Record must be the exact middle of the bar: as far from the left edge as from the right one.
          const mid = r.tabs[2];
          if (mid && Math.abs(mid.cx - r.barCx) > 1) problems.push(`Record is ${mid.cx - r.barCx}px off centre`);
          for (const t of r.tabs) { if (t.clipped || t.outside || t.off) problems.push(`tab "${t.text}" clipped`); if (t.h < 44 || t.w < 44) problems.push(`tab "${t.text}" is ${t.w}x${t.h}`); }
        }
        if (errs.length) problems.push('page error: ' + errs[0]);
        if (problems.length) { bad++; console.log('  FAIL', lang, width, page, problems.join('; ')); }
        if (SHOTS && width === 360 && ['/intro', '/home', '/learn', '/practice', '/profile', '/sessions', '/performance', '/session/s1', '/notifications'].includes(page)) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, `${lang}-${width}${page.replace(/\W/g, '-')}.png`) }); }
        if (page === '/learn' && width === 320) console.log('  tabs', lang, width, r.tabs.map((t) => `${t.text}(${t.w})`).join(' '));
      }
      await ctx.close();
    }
  }
  console.log(`${n - bad} of ${n} screens fit${bad ? `, ${bad} FAILED` : ''}`);
  await b.close(); srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('crashed:', e.message.split('\n')[0]); srv.close(); process.exit(1); });
