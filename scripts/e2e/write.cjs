// The reviewer's steps on the fixed build: new learner, English, Professional, a 20-word sentence with errors, "Check my English".
// The browser refuses every browser pop-up (like the reviewer's). Coaching in case 2 is REAL (forwarded to the live API); cases 3-4 are MOCKED failures.
// Usage: node scripts/e2e/write.cjs <web export dir>   (needs network to the live API for case 2)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(process.argv[2] || ''); if (!process.argv[2]) { console.error('usage: node scripts/e2e/write.cjs <web export dir>'); process.exit(2); }
const PORT = 4300 + Math.floor(Math.random() * 600);
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf' };
const server = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(PORT);
const BASE = `http://localhost:${PORT}`, LIVE = process.env.LANGO_API || 'https://lango-ai-alpha.vercel.app';
const SENT = 'Yesterday I go to office and my manager he say me that the report is not finish yet so I must do again';
let pass = 0, fail = 0; const check = (n, c, d) => { c ? pass++ : fail++; console.log(`${c ? '  ok  ' : '  FAIL'} ${n}${c || d === undefined ? '' : '  ' + JSON.stringify(d).slice(0, 300)}`); };
const proxy = process.env.HTTPS_PROXY && (() => { const u = new URL(process.env.HTTPS_PROXY); return { server: u.protocol + '//' + u.host, username: decodeURIComponent(u.username) || undefined, password: decodeURIComponent(u.password) || undefined }; })();
(async () => {
  const b = await chromium.launch(proxy ? { proxy: { ...proxy, bypass: 'localhost' } } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const seed = { profile: { name: 'Sam', goal: 'work', createdAt: Date.now(), voice: false, target: 'en', native: 'en', ratingAsked: Date.now(), voicePromptOff: 1 }, sessions: [], mastery: [], lang: 'en' };
  await p.addInitScript((s) => { if (!localStorage.getItem('lango:v1')) localStorage.setItem('lango:v1', JSON.stringify(s)); localStorage.setItem('lango:tourSeen', '1'); }, seed);
  const dialogs = []; p.on('dialog', (d) => { dialogs.push(d.type()); d.dismiss(); });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const calls = []; let mode = 'live';
  await p.route('**/api/**', async (r) => {
    const u = r.request().url().split('/api/')[1]; calls.push(u.split('?')[0]);
    if (u.startsWith('analyze') && mode === 'abort') return r.abort('internetdisconnected');
    if (u.startsWith('analyze') && mode === '500') return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"provider down"}' });
    const res = await r.fetch({ url: `${LIVE}/api/${u}`, timeout: 90000 }); return r.fulfill({ response: res });
  });
  const text = () => p.evaluate(() => document.body.innerText);
  const go = async () => { await p.goto(BASE + '/write?context=work'); await p.getByText('Check my English').waitFor({ timeout: 20000 }).catch(() => {}); await p.getByPlaceholder(/./).first().fill(SENT); };

  console.log('1. First tap: the consent question is shown inside the page, "Not now" explains why nothing happened');
  await go();
  await p.getByText('Professional', { exact: true }).click();
  await p.getByText('Check my English', { exact: true }).click();
  const card = await p.getByText('Before Lango coaches you').waitFor({ timeout: 3000 }).then(() => true, () => false);
  check('the consent question appears in the page', card);
  check('no browser pop-up was used', dialogs.length === 0, dialogs);
  await p.getByText('Not now', { exact: true }).last().click(); await p.waitForTimeout(500);
  check('declining shows a clear message on the screen', /Nothing was sent\. Lango needs your OK/.test(await text()));
  check('declining sends nothing', !calls.includes('analyze'), calls);

  console.log('2. Agree: a spinner shows, then the REAL coach answers');
  calls.length = 0;
  await p.getByText('Check my English', { exact: true }).click();
  await p.getByText('I agree', { exact: true }).click();
  const t0 = Date.now(); await p.waitForTimeout(300);
  const during = await text();
  check('a progress screen shows while the coach works', /Analy|Checking|Reading|coach/i.test(during) && !/Nothing was sent/.test(during), during.slice(0, 200));
  await p.waitForURL(/\/session\//, { timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const res = await text();
  check('REAL: the result opens with the coach feedback', /\/session\//.test(p.url()) && calls.includes('analyze') && !/did not finish/.test(res), { url: p.url(), calls, head: res.slice(0, 300) });
  console.log(`       result after ${((Date.now() - t0) / 1000).toFixed(1)} s; first lines: ${JSON.stringify(res.replace(/\s+/g, ' ').slice(0, 260))}`);
  const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('lango:v1')).profile.aiConsent);
  check('the OK is remembered', !!stored);

  console.log('3. MOCKED: no connection to the coach');
  mode = 'abort'; await go(); calls.length = 0;
  await p.getByText('Check my English', { exact: true }).click();
  await p.waitForTimeout(4000);
  let t3 = await text();
  check('the learner sees that the coach could not be reached', /(connection|offline|internet|reach|did not finish|try again)/i.test(t3), t3.slice(0, 400));
  check('no consent question the second time', !/Before Lango coaches you/.test(t3));

  console.log('4. MOCKED: the coach answers with an error');
  mode = '500'; await go();
  await p.getByText('Check my English', { exact: true }).click();
  await p.waitForTimeout(4000);
  const t4 = await text();
  check('the learner sees that the AI coaching failed, with a reference', /did not finish|went wrong|try again/i.test(t4) && /Ref/.test(t4), t4.slice(0, 400));
  check('no page errors', errs.length === 0, errs);
  console.log(`\n${pass} of ${pass + fail} checks passed. Real: consent card, browser, coaching in case 2. Mocked: failures in cases 3 and 4.`);
  await b.close(); server.close(); process.exit(fail ? 1 : 0);
})();
